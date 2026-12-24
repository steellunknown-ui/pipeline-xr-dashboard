export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease?: string;
  raw: string;
}

export interface SecurityAdvisoryItem {
  id?: number;
  title?: string;
  severity?: string;
  vulnerable_versions?: string;
  url?: string;
  packageName: string;
}

export interface PackageUpgradePlan {
  name: string;
  from: string;
  to: string;
  reason: string;
  severity: string;
  advisories: SecurityAdvisoryItem[];
}

export interface SecurityScanResult {
  hasVulnerability: boolean;
  upgrades: PackageUpgradePlan[];
  advisories: SecurityAdvisoryItem[];
  checkedPackages: number;
}

const NPM_REGISTRY_BASE = "https://registry.npmjs.org";
const NPM_BULK_ADVISORY_URL = `${NPM_REGISTRY_BASE}/-/npm/v1/security/advisories/bulk`;

export function parseSemver(input: string): ParsedSemver | null {
  const cleaned = String(input || "")
    .trim()
    .replace(/^[v=^~<>]+/, "")
    .trim();
  const m = cleaned.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?/);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: m[2] !== undefined ? Number(m[2]) : 0,
    patch: m[3] !== undefined ? Number(m[3]) : 0,
    prerelease: m[4],
    raw: `${Number(m[1])}.${m[2] !== undefined ? Number(m[2]) : 0}.${m[3] !== undefined ? Number(m[3]) : 0}${m[4] ? `-${m[4]}` : ""}`,
  };
}

export function compareSemver(a: ParsedSemver, b: ParsedSemver): number {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;
  // Stable releases sort higher than prereleases of the same core version
  if (!a.prerelease && b.prerelease) return 1;
  if (a.prerelease && !b.prerelease) return -1;
  if (!a.prerelease && !b.prerelease) return 0;
  return String(a.prerelease).localeCompare(String(b.prerelease));
}

function matchesComparator(version: ParsedSemver, token: string): boolean {
  const trimmed = token.trim();
  if (!trimmed || trimmed === "*" || trimmed.toLowerCase() === "x") return true;

  if (trimmed.startsWith(">=")) {
    const v = parseSemver(trimmed.slice(2));
    return v ? compareSemver(version, v) >= 0 : false;
  }
  if (trimmed.startsWith("<=")) {
    const v = parseSemver(trimmed.slice(2));
    return v ? compareSemver(version, v) <= 0 : false;
  }
  if (trimmed.startsWith(">")) {
    const v = parseSemver(trimmed.slice(1));
    return v ? compareSemver(version, v) > 0 : false;
  }
  if (trimmed.startsWith("<")) {
    const v = parseSemver(trimmed.slice(1));
    return v ? compareSemver(version, v) < 0 : false;
  }
  if (trimmed.startsWith("^")) {
    const v = parseSemver(trimmed.slice(1));
    if (!v) return false;
    if (compareSemver(version, v) < 0) return false;
    if (v.major > 0) return version.major === v.major;
    if (v.minor > 0) return version.major === 0 && version.minor === v.minor;
    return version.major === 0 && version.minor === 0 && version.patch === v.patch;
  }
  if (trimmed.startsWith("~")) {
    const v = parseSemver(trimmed.slice(1));
    if (!v) return false;
    return (
      compareSemver(version, v) >= 0 &&
      version.major === v.major &&
      version.minor === v.minor
    );
  }
  const exact = parseSemver(trimmed);
  return exact ? compareSemver(version, exact) === 0 : false;
}

export function satisfiesSemverRange(versionStr: string, range: string): boolean {
  const version = parseSemver(versionStr);
  if (!version) return false;
  const normalized = String(range || "").trim();
  if (!normalized || normalized === "*") return true;

  const orBranches = normalized.split("||").map((b) => b.trim()).filter(Boolean);
  return orBranches.some((branch) => {
    const tokens = branch
      .replace(/(>=|<=|>|<|=)\s+/g, "$1")
      .split(/\s+/)
      .filter(Boolean);
    return tokens.every((tok) => matchesComparator(version, tok));
  });
}

export function detectSecurityUpgradeFromLogs(logs: string): {
  isSecurityError: boolean;
  suspectedPackage: string | null;
  detectedVersion: string | null;
} {
  const text = String(logs || "");
  const isSecurityError =
    /SecurityFatalError|affected by a known security vulnerability|next upgrade --agent=security|security\/advisories\/bulk/i.test(
      text
    );

  if (!isSecurityError) {
    return { isSecurityError: false, suspectedPackage: null, detectedVersion: null };
  }

  const nextVersionMatch = text.match(/Next\.js\s+(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/i);
  if (nextVersionMatch || /upgrade Next\.js|next upgrade/i.test(text)) {
    return {
      isSecurityError: true,
      suspectedPackage: "next",
      detectedVersion: nextVersionMatch?.[1] || null,
    };
  }

  return { isSecurityError: true, suspectedPackage: null, detectedVersion: null };
}

export async function verifyPackageVersionPublished(
  packageName: string,
  version: string
): Promise<boolean> {
  try {
    const res = await fetch(
      `${NPM_REGISTRY_BASE}/${encodeURIComponent(packageName)}/${encodeURIComponent(version)}`,
      {
        headers: { "User-Agent": "Pipeline-XR" },
        signal: AbortSignal.timeout(6000),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

function normalizeDeclaredVersion(spec: string): string | null {
  const trimmed = String(spec || "").trim();
  if (!trimmed || /^(workspace:|file:|link:|git\+|http)/i.test(trimmed)) return null;
  if (trimmed === "latest" || trimmed === "*") return null;
  const parsed = parseSemver(trimmed);
  return parsed ? parsed.raw : null;
}

export async function queryNpmBulkAdvisories(
  packages: Record<string, string[]>
): Promise<Record<string, Array<Omit<SecurityAdvisoryItem, "packageName">>>> {
  if (Object.keys(packages).length === 0) return {};
  try {
    const res = await fetch(NPM_BULK_ADVISORY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Pipeline-XR" },
      body: JSON.stringify(packages),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return {};
    const data = await res.json();
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

export async function resolveSafePackageVersion(
  packageName: string,
  currentVersion: string,
  advisories: SecurityAdvisoryItem[]
): Promise<string | null> {
  const current = parseSemver(currentVersion);
  if (!current) return null;

  try {
    const res = await fetch(`${NPM_REGISTRY_BASE}/${encodeURIComponent(packageName)}`, {
      headers: { Accept: "application/vnd.npm.install-v1+json", "User-Agent": "Pipeline-XR" },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const meta = (await res.json()) as {
      "dist-tags"?: Record<string, string>;
      versions?: Record<string, { deprecated?: string }>;
    };

    const versionKeys = Object.keys(meta.versions || {});
    const stableCandidates = versionKeys
      .filter((v) => !meta.versions?.[v]?.deprecated)
      .map((v) => parseSemver(v))
      .filter((v): v is ParsedSemver => Boolean(v && !v.prerelease));

    const isVulnerable = (v: ParsedSemver) =>
      advisories.some(
        (adv) => adv.vulnerable_versions && satisfiesSemverRange(v.raw, adv.vulnerable_versions)
      );

    // 1. Prefer highest safe version within the same major version and newer than current
    const sameMajorSafe = stableCandidates
      .filter((v) => v.major === current.major && compareSemver(v, current) > 0 && !isVulnerable(v))
      .sort(compareSemver);

    if (sameMajorSafe.length > 0) {
      return sameMajorSafe[sameMajorSafe.length - 1].raw;
    }

    // 2. Fallback to dist-tags.latest if safe and newer
    const latestTag = meta["dist-tags"]?.latest;
    const latestParsed = latestTag ? parseSemver(latestTag) : null;
    if (latestParsed && compareSemver(latestParsed, current) > 0 && !isVulnerable(latestParsed)) {
      return latestParsed.raw;
    }

    // 3. Fallback to highest safe stable version newer than current across majors
    const newerSafe = stableCandidates
      .filter((v) => compareSemver(v, current) > 0 && !isVulnerable(v))
      .sort(compareSemver);

    return newerSafe.length > 0 ? newerSafe[newerSafe.length - 1].raw : null;
  } catch {
    return null;
  }
}

export async function scanPackageJsonSecurity(
  pkgRaw: string,
  options: {
    forceUpgradePackage?: string | null;
    detectedVersion?: string | null;
    onlyCoreFrameworks?: boolean;
  } = {}
): Promise<SecurityScanResult> {
  let parsed: {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  try {
    parsed = JSON.parse(pkgRaw);
  } catch {
    return { hasVulnerability: false, upgrades: [], advisories: [], checkedPackages: 0 };
  }

  const allDeps: Record<string, string> = {
    ...(parsed.dependencies || {}),
    ...(parsed.devDependencies || {}),
  };

  const CORE_PACKAGES = new Set([
    "next",
    "react",
    "react-dom",
    "vite",
    "astro",
    "nuxt",
    "@sveltejs/kit",
    "@remix-run/react",
  ]);

  const payload: Record<string, string[]> = {};
  for (const [name, spec] of Object.entries(allDeps)) {
    if (options.onlyCoreFrameworks && !CORE_PACKAGES.has(name) && name !== options.forceUpgradePackage) {
      continue;
    }
    const ver =
      name === options.forceUpgradePackage && options.detectedVersion
        ? options.detectedVersion
        : normalizeDeclaredVersion(spec);
    if (ver) payload[name] = [ver];
  }

  const bulk = await queryNpmBulkAdvisories(payload);
  const allAdvisories: SecurityAdvisoryItem[] = [];
  const upgrades: PackageUpgradePlan[] = [];

  for (const [pkgName, list] of Object.entries(bulk)) {
    if (!Array.isArray(list) || list.length === 0) continue;
    const pkgAdvisories: SecurityAdvisoryItem[] = list.map((a) => ({
      ...a,
      packageName: pkgName,
    }));
    allAdvisories.push(...pkgAdvisories);

    const currentVer = payload[pkgName]?.[0];
    if (!currentVer) continue;
    const targetVer = await resolveSafePackageVersion(pkgName, currentVer, pkgAdvisories);
    if (targetVer && targetVer !== currentVer) {
      const topSeverity =
        pkgAdvisories.find((a) => a.severity === "critical")?.severity ||
        pkgAdvisories.find((a) => a.severity === "high")?.severity ||
        pkgAdvisories[0]?.severity ||
        "high";

      upgrades.push({
        name: pkgName,
        from: allDeps[pkgName] || currentVer,
        to: targetVer,
        severity: topSeverity,
        reason: pkgAdvisories[0]?.title
          ? `${pkgName}@${currentVer} affected by "${pkgAdvisories[0].title}". Upgrade to verified safe version ${targetVer}.`
          : `${pkgName}@${currentVer} affected by a security advisory. Upgrade to ${targetVer}.`,
        advisories: pkgAdvisories,
      });
    }
  }

  // If build logs explicitly flagged a vulnerable package (e.g. Next.js SecurityFatalError)
  // even when the bulk endpoint didn't list it or timed out, resolve latest safe version directly.
  if (
    options.forceUpgradePackage &&
    !upgrades.some((u) => u.name === options.forceUpgradePackage) &&
    allDeps[options.forceUpgradePackage]
  ) {
    const pkgName = options.forceUpgradePackage;
    const currentVer =
      options.detectedVersion || normalizeDeclaredVersion(allDeps[pkgName]) || "";
    const matchingAdvs = allAdvisories.filter((a) => a.packageName === pkgName);
    const targetVer = currentVer
      ? await resolveSafePackageVersion(pkgName, currentVer, matchingAdvs)
      : null;

    if (targetVer && targetVer !== currentVer) {
      upgrades.push({
        name: pkgName,
        from: allDeps[pkgName],
        to: targetVer,
        severity: matchingAdvs[0]?.severity || "high",
        reason: `Build blocked by security advisory on ${pkgName}@${currentVer}. Upgrading to verified safe release ${targetVer}.`,
        advisories: matchingAdvs,
      });
    }
  }

  // Keep eslint-config-next in lockstep when upgrading next — only if that version actually exists on npm
  const nextUpgrade = upgrades.find((u) => u.name === "next");
  if (nextUpgrade && allDeps["eslint-config-next"] && !upgrades.some((u) => u.name === "eslint-config-next")) {
    const exactPublished = await verifyPackageVersionPublished("eslint-config-next", nextUpgrade.to);
    let eslintTarget: string | null = exactPublished ? nextUpgrade.to : null;
    if (!eslintTarget) {
      const currentEslint = normalizeDeclaredVersion(allDeps["eslint-config-next"]);
      if (currentEslint) {
        eslintTarget = await resolveSafePackageVersion("eslint-config-next", currentEslint, []);
      }
    }
    if (eslintTarget && eslintTarget !== allDeps["eslint-config-next"]) {
      upgrades.push({
        name: "eslint-config-next",
        from: allDeps["eslint-config-next"],
        to: eslintTarget,
        severity: "info",
        reason: exactPublished
          ? `Matched eslint-config-next to next@${eslintTarget} to prevent lint/config version mismatch.`
          : `Updated eslint-config-next to latest published compatible version ${eslintTarget}.`,
        advisories: [],
      });
    }
  }

  return {
    hasVulnerability: upgrades.length > 0 || allAdvisories.length > 0,
    upgrades,
    advisories: allAdvisories,
    checkedPackages: Object.keys(payload).length,
  };
}

export function applyPackageJsonUpgrade(
  pkgRaw: string,
  upgrades: Array<{ name: string; to: string }>
): {
  updatedContent: string;
  changed: Array<{ name: string; from: string; to: string }>;
} {
  const pkg = JSON.parse(pkgRaw) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    [key: string]: unknown;
  };
  const changed: Array<{ name: string; from: string; to: string }> = [];

  for (const up of upgrades) {
    if (pkg.dependencies && Object.prototype.hasOwnProperty.call(pkg.dependencies, up.name)) {
      const from = pkg.dependencies[up.name];
      if (from !== up.to) {
        pkg.dependencies[up.name] = up.to;
        changed.push({ name: up.name, from, to: up.to });
      }
    } else if (
      pkg.devDependencies &&
      Object.prototype.hasOwnProperty.call(pkg.devDependencies, up.name)
    ) {
      const from = pkg.devDependencies[up.name];
      if (from !== up.to) {
        pkg.devDependencies[up.name] = up.to;
        changed.push({ name: up.name, from, to: up.to });
      }
    }
  }

  const trailingNewline = pkgRaw.endsWith("\n") ? "\n" : "";
  const updatedContent = `${JSON.stringify(pkg, null, 2)}${trailingNewline}`;
  return { updatedContent, changed };
}
