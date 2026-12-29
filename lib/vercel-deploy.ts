import crypto from "crypto";
import JSZip from "jszip";
import {
  buildAutoRoutingConfig,
  detectProjectRuntime,
} from "./runtime-detector.ts";

const IGNORED_PREFIXES = [
  ".git/",
  "node_modules/",
  ".next/",
  ".vercel/",
  ".turbo/",
  ".cache/",
  "__pycache__/",
  ".venv/",
  "venv/",
  ".pytest_cache/",
  ".mypy_cache/",
  ".ruff_cache/",
  "target/",
];

function isIgnoredArchivePath(cleanPath: string): boolean {
  if (!cleanPath) return true;
  if (IGNORED_PREFIXES.some((prefix) => cleanPath.startsWith(prefix))) return true;
  const lower = cleanPath.toLowerCase();
  if (lower.endsWith(".pyc") || lower.endsWith(".pyo")) return true;
  return (
    cleanPath.includes("/node_modules/") ||
    cleanPath.includes("/.git/") ||
    cleanPath.includes("/.next/") ||
    cleanPath.includes("/.vercel/") ||
    cleanPath.includes("/__pycache__/") ||
    cleanPath.includes("/.venv/") ||
    cleanPath.includes("/venv/") ||
    cleanPath.includes("/target/")
  );
}

export function buildNamespacedVercelSlug(userId: string, projectName: string): string {
  const shortUser = userId.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 8) || "user";
  const base = projectName
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "app";
  return `pxr-${shortUser}-${base}`.slice(0, 52);
}

export function buildCleanVercelSlugCandidates(projectName: string, userId = ""): string[] {
  const base = projectName
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 36) || "app";

  const shortSuffix = userId.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 4);
  const candidates = [
    base,
    `pxr-${base}`,
    `${base}-app`,
    `${base}-xr`,
    `${base}-web`,
  ];
  if (shortSuffix) {
    candidates.push(`pxr-${base}-${shortSuffix}`);
  }
  // Deduplicate and enforce Vercel project name length limits
  return Array.from(
    new Set(candidates.map((c) => c.replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 52)))
  ).filter((c) => c.length >= 2);
}

export async function resolveAndEnsureCleanVercelProject(params: {
  vercelToken: string;
  projectName: string;
  userId: string;
  takenSlugs?: Set<string>;
  teamId?: string;
  framework?: string | null;
}): Promise<{ projectId: string | null; slug: string }> {
  const { vercelToken, projectName, userId, takenSlugs, teamId, framework } = params;
  const teamQ = teamId ? `?teamId=${teamId}` : "";
  const candidates = buildCleanVercelSlugCandidates(projectName, userId);

  for (const candidate of candidates) {
    if (takenSlugs?.has(candidate)) continue;

    // Check if another account/project already exists with this name in this team
    const checkRes = await fetch(
      `https://api.vercel.com/v9/projects/${encodeURIComponent(candidate)}${teamQ}`,
      { headers: { Authorization: `Bearer ${vercelToken}` } }
    );

    if (checkRes.ok) {
      // Name already exists inside our team — skip if it belongs to another Pipeline XR user
      continue;
    }

    const createRes = await fetch(`https://api.vercel.com/v9/projects${teamQ}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${vercelToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: candidate,
        ...(framework ? { framework } : {}),
      }),
    });

    if (createRes.ok) {
      const created = await createRes.json();
      return { projectId: created.id || null, slug: candidate };
    }

    // Conflict (409) means name is already taken on Vercel; try next clean candidate
    if (createRes.status === 409) continue;
    // Any other transient/non-conflict error: stop loop and return fallback
    break;
  }

  const fallback = buildNamespacedVercelSlug(userId, projectName);
  const fallbackId = await ensureVercelProject(vercelToken, fallback, teamId, framework);
  return { projectId: fallbackId, slug: fallback };
}

export function detectFrameworkFromPackageJson(pkgRaw: string): string | null {
  try {
    const pkg = JSON.parse(pkgRaw) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      scripts?: Record<string, string>;
    };
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    if (deps.next) return "nextjs";
    if (deps["@sveltejs/kit"]) return "sveltekit";
    if (deps.nuxt || deps.nuxt3) return "nuxtjs";
    if (deps.astro) return "astro";
    if (deps["@remix-run/react"] || String(pkg.scripts?.build || "").includes("remix")) return "remix";
    if (deps.gatsby) return "gatsby";
    if (deps.vite) return "vite";
    if (deps["@angular/core"]) return "angular";
    return null;
  } catch {
    return null;
  }
}

export async function ensureVercelProject(
  vercelToken: string,
  projectSlug: string,
  teamId?: string,
  framework?: string | null
): Promise<string | null> {
  const teamQ = teamId ? `?teamId=${teamId}` : "";

  const checkRes = await fetch(`https://api.vercel.com/v9/projects/${encodeURIComponent(projectSlug)}${teamQ}`, {
    headers: { Authorization: `Bearer ${vercelToken}` },
  });

  if (checkRes.ok) {
    const existing = await checkRes.json();
    if (framework && existing.framework !== framework) {
      await fetch(`https://api.vercel.com/v9/projects/${encodeURIComponent(projectSlug)}${teamQ}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${vercelToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ framework }),
      }).catch(() => {});
    }
    return existing.id || null;
  }

  const createRes = await fetch(`https://api.vercel.com/v9/projects${teamQ}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${vercelToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: projectSlug,
      ...(framework ? { framework } : {}),
    }),
  });

  if (createRes.ok) {
    const created = await createRes.json();
    return created.id || null;
  }

  return null;
}

export async function syncEnvVarsToVercel(
  vercelToken: string,
  projectSlug: string,
  envVars: Array<{ key: string; value: string }>,
  teamId?: string
): Promise<void> {
  if (envVars.length === 0) return;
  const teamQ = teamId ? `?teamId=${teamId}` : "";

  let existingEnvs: Array<{ id: string; key: string }> = [];
  try {
    const envsRes = await fetch(`https://api.vercel.com/v9/projects/${encodeURIComponent(projectSlug)}/env${teamQ}`, {
      headers: { Authorization: `Bearer ${vercelToken}` },
    });
    if (envsRes.ok) {
      const data = await envsRes.json();
      existingEnvs = data.envs || [];
    }
  } catch {
    // ignore fetch error and attempt POST
  }

  for (const e of envVars) {
    const existing = existingEnvs.find((v) => v.key === e.key);
    if (existing) {
      await fetch(
        `https://api.vercel.com/v9/projects/${encodeURIComponent(projectSlug)}/env/${existing.id}${teamQ}`,
        {
          method: "PATCH",
          headers: { Authorization: `Bearer ${vercelToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            value: e.value,
            type: "encrypted",
            target: ["production", "preview", "development"],
          }),
        }
      );
    } else {
      await fetch(`https://api.vercel.com/v10/projects/${encodeURIComponent(projectSlug)}/env${teamQ}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${vercelToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          key: e.key,
          value: e.value,
          type: "encrypted",
          target: ["production", "preview", "development"],
        }),
      });
    }
  }
}

interface UploadedVercelFile {
  file: string;
  sha: string;
  size: number;
}

async function uploadSingleFileToVercel(
  vercelToken: string,
  filePath: string,
  content: Buffer,
  teamId?: string
): Promise<UploadedVercelFile> {
  const sha = crypto.createHash("sha1").update(content).digest("hex");
  const teamQ = teamId ? `?teamId=${teamId}` : "";

  const res = await fetch(`https://api.vercel.com/v2/files${teamQ}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${vercelToken}`,
      "Content-Type": "application/octet-stream",
      "x-vercel-digest": sha,
      "Content-Length": String(content.length),
    },
    body: new Uint8Array(content),
  });

  if (!res.ok && res.status !== 409) {
    const msg = await res.text().catch(() => res.statusText);
    throw new Error(`Vercel file upload failed for ${filePath} (${res.status}): ${msg}`);
  }

  return { file: filePath, sha, size: content.length };
}

export interface DeployableFileEntry {
  path: string;
  content: Buffer;
}

export async function extractDeployableFilesFromZip(
  zipBuffer: Buffer,
  options: {
    stripGithubWrapper?: boolean;
    autoStripCommonRoot?: boolean;
    fileOverrides?: Record<string, string>;
  } = {}
): Promise<DeployableFileEntry[]> {
  const zip = await JSZip.loadAsync(zipBuffer);
  const rawFiles: Array<{ path: string; entry: JSZip.JSZipObject }> = [];

  zip.forEach((rawPath, entry) => {
    if (entry.dir) return;
    const normalized = rawPath.replace(/\\/g, "/").replace(/^\/+/, "");
    if (!normalized) return;
    rawFiles.push({ path: normalized, entry });
  });

  // Detect common wrapper folder for user-uploaded zips when autoStripCommonRoot is enabled
  let commonRootPrefix = "";
  if (options.autoStripCommonRoot && rawFiles.length > 0) {
    const firstSegments = new Set(
      rawFiles.map((f) => {
        const idx = f.path.indexOf("/");
        return idx > 0 ? f.path.slice(0, idx) : "";
      })
    );
    if (firstSegments.size === 1) {
      const only = Array.from(firstSegments)[0];
      if (only && !rawFiles.some((f) => !f.path.includes("/"))) {
        commonRootPrefix = `${only}/`;
      }
    }
  }

  const fileMap = new Map<string, Buffer>();
  for (const { path: rawPath, entry } of rawFiles) {
    let cleanPath = rawPath;
    if (options.stripGithubWrapper) {
      const slashIdx = rawPath.indexOf("/");
      cleanPath = slashIdx >= 0 ? rawPath.slice(slashIdx + 1) : rawPath;
    } else if (commonRootPrefix && rawPath.startsWith(commonRootPrefix)) {
      cleanPath = rawPath.slice(commonRootPrefix.length);
    }

    if (!cleanPath || isIgnoredArchivePath(cleanPath)) continue;
    fileMap.set(cleanPath, await entry.async("nodebuffer"));
  }

  if (options.fileOverrides) {
    for (const [overridePath, overrideContent] of Object.entries(options.fileOverrides)) {
      fileMap.set(overridePath.replace(/\\/g, "/"), Buffer.from(overrideContent, "utf8"));
    }
  }

  return Array.from(fileMap.entries()).map(([filePath, content]) => ({
    path: filePath,
    content,
  }));
}

export async function deployFileMapToVercel(params: {
  vercelToken: string;
  projectSlug: string;
  fileEntries: DeployableFileEntry[];
  environment?: string;
  teamId?: string;
  meta?: Record<string, string>;
  onProgress?: (msg: string) => Promise<void>;
}): Promise<{ id: string; url: string | null; projectId: string | null; framework: string | null }> {
  const {
    vercelToken,
    projectSlug,
    fileEntries,
    environment = "production",
    teamId,
    meta = {},
    onProgress,
  } = params;

  if (fileEntries.length === 0) {
    throw new Error("Archive contains no deployable files.");
  }

  if (onProgress) {
    await onProgress(`📦 Packaged ${fileEntries.length} project files. Uploading to Pipeline XR build cluster...`);
  }

  const filePaths = fileEntries.map((f) => f.path);
  const findText = (target: string) => {
    const hit = fileEntries.find((f) => f.path.toLowerCase() === target.toLowerCase());
    return hit ? hit.content.toString("utf8") : null;
  };

  const detectedRuntime = detectProjectRuntime({
    filePaths,
    packageJsonRaw: findText("package.json"),
    requirementsTxtRaw: findText("requirements.txt"),
    pyprojectTomlRaw: findText("pyproject.toml"),
    pipfileRaw: findText("Pipfile"),
    goModRaw: findText("go.mod"),
    gemfileRaw: findText("Gemfile"),
    cargoTomlRaw: findText("Cargo.toml"),
  });
  const detectedFramework = detectedRuntime.frameworkPreset;

  const hasVercelConfig = fileEntries.some((f) => f.path.toLowerCase() === "vercel.json");
  const autoRoutingJson = buildAutoRoutingConfig(detectedRuntime, hasVercelConfig);
  const effectiveEntries = autoRoutingJson
    ? [...fileEntries, { path: "vercel.json", content: Buffer.from(autoRoutingJson, "utf8") }]
    : fileEntries;

  const uploadedFiles: UploadedVercelFile[] = [];
  const BATCH_SIZE = 10;
  for (let i = 0; i < effectiveEntries.length; i += BATCH_SIZE) {
    const batch = effectiveEntries.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async ({ path, content }) => uploadSingleFileToVercel(vercelToken, path, content, teamId))
    );
    uploadedFiles.push(...results);
  }

  await ensureVercelProject(vercelToken, projectSlug, teamId, detectedFramework);
  if (onProgress) {
    await onProgress(
      `🔍 Detected stack: ${detectedRuntime.displayName}${detectedRuntime.entrypoint ? ` (${detectedRuntime.entrypoint})` : ""} — configuring Pipeline XR runtime...`
    );
  }

  const teamQ = teamId ? `&teamId=${teamId}` : "";
  const deployRes = await fetch(
    `https://api.vercel.com/v13/deployments?skipAutoDetectionConfirmation=1${teamQ}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${vercelToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: projectSlug,
        files: uploadedFiles,
        target: environment === "production" ? "production" : undefined,
        projectSettings: {
          framework: detectedFramework,
        },
        meta,
      }),
    }
  );

  if (!deployRes.ok) {
    const errText = await deployRes.text().catch(() => deployRes.statusText);
    throw new Error(`Build cluster API returned ${deployRes.status}: ${errText}`);
  }

  const deployData = await deployRes.json();
  return {
    id: deployData.id,
    url: deployData.url ? `https://${deployData.url}` : null,
    projectId: deployData.projectId || null,
    framework: detectedFramework,
  };
}

export async function deployZipBufferToVercel(params: {
  vercelToken: string;
  projectSlug: string;
  zipBuffer: Buffer;
  environment?: string;
  teamId?: string;
  projectName?: string;
  onProgress?: (msg: string) => Promise<void>;
}): Promise<{ id: string; url: string | null; projectId: string | null; framework: string | null }> {
  const fileEntries = await extractDeployableFilesFromZip(params.zipBuffer, {
    autoStripCommonRoot: true,
  });

  return deployFileMapToVercel({
    vercelToken: params.vercelToken,
    projectSlug: params.projectSlug,
    fileEntries,
    environment: params.environment,
    teamId: params.teamId,
    meta: {
      pipelineXrSource: "zip-upload",
      ...(params.projectName ? { pipelineXrProject: params.projectName } : {}),
    },
    onProgress: params.onProgress,
  });
}

export async function deployGithubRepoTarballToVercel(params: {
  vercelToken: string;
  projectSlug: string;
  owner: string;
  repo: string;
  branch: string;
  githubToken?: string | null;
  environment?: string;
  teamId?: string;
  fileOverrides?: Record<string, string>;
  onProgress?: (msg: string) => Promise<void>;
}): Promise<{ id: string; url: string | null; projectId: string | null }> {
  const {
    vercelToken,
    projectSlug,
    owner,
    repo,
    branch,
    githubToken,
    environment = "production",
    teamId,
    fileOverrides,
    onProgress,
  } = params;

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Pipeline-XR",
  };
  if (githubToken) {
    headers.Authorization = `token ${githubToken}`;
  }

  const zipUrl = `https://api.github.com/repos/${owner}/${repo}/zipball/${encodeURIComponent(branch)}`;
  const zipRes = await fetch(zipUrl, { headers, redirect: "follow" });

  if (!zipRes.ok) {
    const errBody = await zipRes.text().catch(() => zipRes.statusText);
    throw new Error(
      `Failed to download repository ${owner}/${repo}@${branch} from GitHub (${zipRes.status}): ${errBody}`
    );
  }

  const zipBuffer = Buffer.from(await zipRes.arrayBuffer());
  const fileEntries = await extractDeployableFilesFromZip(zipBuffer, {
    stripGithubWrapper: true,
    fileOverrides,
  });

  if (fileEntries.length === 0) {
    throw new Error(`Repository ${owner}/${repo}@${branch} has no deployable files.`);
  }

  return deployFileMapToVercel({
    vercelToken,
    projectSlug,
    fileEntries,
    environment,
    teamId,
    meta: {
      pipelineXrRepo: `${owner}/${repo}`,
      pipelineXrBranch: branch,
    },
    onProgress,
  });
}

export async function waitForCloudSandboxDeployment(params: {
  deploymentId: string;
  vercelToken: string;
  teamId?: string;
  onLog: (line: string, level: "info" | "error") => void;
  isAborted?: () => boolean;
}): Promise<{ state: "READY" | "ERROR" | "CANCELED"; url: string | null; logs: string[] }> {
  const { deploymentId, vercelToken, teamId, onLog, isAborted } = params;
  const teamQ = teamId ? `?teamId=${teamId}` : "";
  const seenEventIds = new Set<string>();
  const collectedLogs: string[] = [];

  for (let tick = 0; tick < 90; tick++) {
    if (isAborted?.()) {
      return { state: "CANCELED", url: null, logs: collectedLogs };
    }

    try {
      const eventsRes = await fetch(
        `https://api.vercel.com/v3/deployments/${deploymentId}/events${teamQ ? `${teamQ}&limit=100` : "?limit=100"}`,
        { headers: { Authorization: `Bearer ${vercelToken}` } }
      );
      if (eventsRes.ok) {
        const events = (await eventsRes.json()) as Array<{
          id?: string;
          serial?: string;
          type?: string;
          text?: string;
          payload?: { text?: string };
        }>;
        if (Array.isArray(events)) {
          for (const ev of events) {
            const evKey = ev.serial || ev.id || `${ev.type}-${ev.text || ev.payload?.text}`;
            if (seenEventIds.has(evKey)) continue;
            seenEventIds.add(evKey);
            const rawText = (ev.text || ev.payload?.text || "").trim();
            if (!rawText) continue;
            for (const line of rawText.split(/\r?\n/)) {
              const trimmed = line.trimEnd();
              if (!trimmed) continue;
              collectedLogs.push(trimmed);
              const isErr =
                ev.type === "stderr" ||
                /(error:|failed to compile|turbopack build failed|exited with 1)/i.test(trimmed);
              onLog(trimmed, isErr ? "error" : "info");
            }
          }
        }
      }

      const statusRes = await fetch(
        `https://api.vercel.com/v13/deployments/${deploymentId}${teamQ}`,
        { headers: { Authorization: `Bearer ${vercelToken}` } }
      );
      if (statusRes.ok) {
        const statusData = (await statusRes.json()) as { readyState?: string; url?: string };
        if (statusData.readyState === "READY") {
          return {
            state: "READY",
            url: statusData.url ? `https://${statusData.url}` : null,
            logs: collectedLogs,
          };
        }
        if (statusData.readyState === "ERROR" || statusData.readyState === "CANCELED") {
          return {
            state: statusData.readyState,
            url: null,
            logs: collectedLogs,
          };
        }
      }
    } catch {
      // Transient polling error; retry on next tick
    }

    await new Promise((r) => setTimeout(r, 2000));
  }

  return { state: "ERROR", url: null, logs: collectedLogs };
}

/**
 * Deletes a temporary cloud sandbox preview deployment so the hosting account
 * never accumulates stale preview builds or wastes storage/quota.
 */
export async function deleteVercelDeployment(
  vercelToken: string,
  deploymentId: string,
  teamId?: string
): Promise<boolean> {
  if (!vercelToken || !deploymentId) return false;
  const teamQ = teamId ? `?teamId=${teamId}` : "";
  try {
    const res = await fetch(
      `https://api.vercel.com/v13/deployments/${encodeURIComponent(deploymentId)}${teamQ}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${vercelToken}` },
      }
    );
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

export interface CustomDomainDnsRecord {
  type: string;
  name: string;
  value: string;
  reason?: string;
}

export interface CustomDomainInfo {
  name: string;
  verified: boolean;
  apexName?: string;
  dnsRecords: CustomDomainDnsRecord[];
  createdAt?: number;
}

const DOMAIN_LABEL_REGEX = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/**
 * Normalizes and strictly validates a user-supplied custom domain.
 */
export function validateCustomDomain(rawDomain: string): {
  valid: boolean;
  domain: string;
  error?: string;
} {
  let cleaned = (rawDomain || "").trim().toLowerCase();
  cleaned = cleaned.replace(/^https?:\/\//i, "").replace(/\/.*$/, "").replace(/:\d+$/, "");
  cleaned = cleaned.replace(/\.$/, "");

  if (!cleaned) {
    return { valid: false, domain: "", error: "Please enter a domain name." };
  }
  if (cleaned.length > 253 || !cleaned.includes(".")) {
    return {
      valid: false,
      domain: cleaned,
      error: "Enter a valid domain like example.com or app.example.com.",
    };
  }
  if (
    cleaned.includes("localhost") ||
    cleaned.startsWith("*.") ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(cleaned)
  ) {
    return {
      valid: false,
      domain: cleaned,
      error: "Wildcard domains, IP addresses, and localhost are not supported.",
    };
  }
  if (cleaned.endsWith(".vercel.app")) {
    return {
      valid: false,
      domain: cleaned,
      error: "Please enter your own custom domain (for example, app.yourdomain.com).",
    };
  }

  const labels = cleaned.split(".");
  if (
    labels.length < 2 ||
    labels.some((label) => !DOMAIN_LABEL_REGEX.test(label)) ||
    !/^[a-z]{2,24}$/.test(labels[labels.length - 1])
  ) {
    return {
      valid: false,
      domain: cleaned,
      error: "Domain contains invalid characters or an invalid top-level domain.",
    };
  }

  return { valid: true, domain: cleaned };
}

function buildRecommendedDnsRecords(
  domain: string,
  apexName?: string,
  verification?: Array<{ type?: string; domain?: string; value?: string; reason?: string }>
): CustomDomainDnsRecord[] {
  const records: CustomDomainDnsRecord[] = [];
  const isApex = !apexName || domain === apexName;

  if (isApex) {
    records.push({
      type: "A",
      name: "@",
      value: "76.76.21.21",
      reason: "Points your root domain to the Pipeline XR edge network.",
    });
  } else {
    const sub = domain.slice(0, -(apexName.length + 1)) || "www";
    records.push({
      type: "CNAME",
      name: sub,
      value: "cname.vercel-dns.com",
      reason: "Routes this subdomain to your live Pipeline XR deployment.",
    });
  }

  if (Array.isArray(verification)) {
    for (const v of verification) {
      if (v?.type && v?.domain && v?.value) {
        records.push({
          type: String(v.type).toUpperCase(),
          name: String(v.domain),
          value: String(v.value),
          reason: v.reason || "Ownership verification record required to activate SSL.",
        });
      }
    }
  }

  return records;
}

function sanitizeDomainApiError(rawMessage: string): string {
  return (rawMessage || "Could not update custom domain.")
    .replace(/\bvercel\b/gi, "Pipeline XR")
    .trim();
}

export async function listCustomDomainsFromVercel(
  vercelToken: string,
  projectSlug: string,
  teamId?: string
): Promise<CustomDomainInfo[]> {
  const teamQ = teamId ? `?teamId=${teamId}` : "";
  const res = await fetch(
    `https://api.vercel.com/v9/projects/${encodeURIComponent(projectSlug)}/domains${teamQ}`,
    { headers: { Authorization: `Bearer ${vercelToken}` } }
  );
  if (res.status === 404) return [];
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(sanitizeDomainApiError(err?.error?.message || "Failed to load domains."));
  }
  const data = (await res.json()) as {
    domains?: Array<{
      name: string;
      verified?: boolean;
      apexName?: string;
      verification?: Array<{ type?: string; domain?: string; value?: string; reason?: string }>;
      createdAt?: number;
    }>;
  };
  return (data.domains || [])
    .filter((d) => d?.name && !d.name.endsWith(".vercel.app"))
    .map((d) => ({
      name: d.name,
      verified: Boolean(d.verified),
      apexName: d.apexName,
      dnsRecords: buildRecommendedDnsRecords(d.name, d.apexName, d.verification),
      createdAt: d.createdAt,
    }));
}

export async function addCustomDomainToVercel(
  vercelToken: string,
  projectSlug: string,
  domain: string,
  teamId?: string
): Promise<CustomDomainInfo> {
  const teamQ = teamId ? `?teamId=${teamId}` : "";
  const res = await fetch(
    `https://api.vercel.com/v10/projects/${encodeURIComponent(projectSlug)}/domains${teamQ}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${vercelToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: domain }),
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    name?: string;
    verified?: boolean;
    apexName?: string;
    verification?: Array<{ type?: string; domain?: string; value?: string; reason?: string }>;
    createdAt?: number;
    error?: { message?: string; code?: string };
  };
  if (!res.ok) {
    throw new Error(sanitizeDomainApiError(data?.error?.message || "Failed to attach domain."));
  }
  const name = data.name || domain;
  return {
    name,
    verified: Boolean(data.verified),
    apexName: data.apexName,
    dnsRecords: buildRecommendedDnsRecords(name, data.apexName, data.verification),
    createdAt: data.createdAt,
  };
}

export async function verifyCustomDomainOnVercel(
  vercelToken: string,
  projectSlug: string,
  domain: string,
  teamId?: string
): Promise<CustomDomainInfo> {
  const teamQ = teamId ? `?teamId=${teamId}` : "";
  const res = await fetch(
    `https://api.vercel.com/v9/projects/${encodeURIComponent(projectSlug)}/domains/${encodeURIComponent(domain)}/verify${teamQ}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${vercelToken}` },
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    name?: string;
    verified?: boolean;
    apexName?: string;
    verification?: Array<{ type?: string; domain?: string; value?: string; reason?: string }>;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(sanitizeDomainApiError(data?.error?.message || "DNS verification failed."));
  }
  const name = data.name || domain;
  return {
    name,
    verified: Boolean(data.verified),
    apexName: data.apexName,
    dnsRecords: buildRecommendedDnsRecords(name, data.apexName, data.verification),
  };
}

export async function removeCustomDomainFromVercel(
  vercelToken: string,
  projectSlug: string,
  domain: string,
  teamId?: string
): Promise<boolean> {
  const teamQ = teamId ? `?teamId=${teamId}` : "";
  const res = await fetch(
    `https://api.vercel.com/v9/projects/${encodeURIComponent(projectSlug)}/domains/${encodeURIComponent(domain)}${teamQ}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${vercelToken}` },
    }
  );
  return res.ok || res.status === 404;
}
