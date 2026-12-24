import { createClient } from "@supabase/supabase-js";
import JSZip from "jszip";

export function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Server storage credentials are not configured.");
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function resolveStorageLocation(zipUrl: string): { bucket: string; objectPath: string } {
  const trimmed = zipUrl.trim();
  const publicMatch = trimmed.match(
    /\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+?)(?:\?|$)/
  );
  if (publicMatch) {
    return {
      bucket: publicMatch[1],
      objectPath: decodeURIComponent(publicMatch[2]),
    };
  }
  if (trimmed.startsWith("deployments/")) {
    return { bucket: "deployments", objectPath: trimmed.slice("deployments/".length) };
  }
  if (trimmed.startsWith("pipeline-xr-uploads/")) {
    return {
      bucket: "pipeline-xr-uploads",
      objectPath: trimmed.slice("pipeline-xr-uploads/".length),
    };
  }
  return { bucket: "deployments", objectPath: trimmed.replace(/^\/+/, "") };
}

export function isZipSourceProject(
  deployment: { source?: string | null },
  project?: {
    source_type?: string | null;
    zip_url?: string | null;
    github_repo_full_name?: string | null;
    github_repo_url?: string | null;
  } | null
): boolean {
  if (deployment?.source === "zip") return true;
  if (project?.source_type === "zip" && Boolean(project?.zip_url)) return true;
  if (!project?.github_repo_full_name && !project?.github_repo_url && Boolean(project?.zip_url)) {
    return true;
  }
  return false;
}

export async function downloadProjectZipBuffer(zipUrl: string): Promise<Buffer> {
  const supabase = getAdminSupabase();
  const { bucket, objectPath } = resolveStorageLocation(zipUrl);
  const { data: zipBlob, error } = await supabase.storage.from(bucket).download(objectPath);

  if (error || !zipBlob) {
    throw new Error(
      `Failed to load project archive from workspace storage: ${error?.message || "file missing"}`
    );
  }
  return Buffer.from(await zipBlob.arrayBuffer());
}

export async function uploadPatchedProjectZip(zipUrl: string, patchedBuffer: Buffer): Promise<void> {
  const supabase = getAdminSupabase();
  const { bucket, objectPath } = resolveStorageLocation(zipUrl);
  const { error } = await supabase.storage.from(bucket).upload(objectPath, patchedBuffer, {
    contentType: "application/zip",
    upsert: true,
  });

  if (error) {
    throw new Error(`Failed to update patched project archive: ${error.message}`);
  }
}

export function detectCommonZipRootPrefix(paths: string[]): string {
  const normalized = paths.map((p) => p.replace(/\\/g, "/").replace(/^\/+/, "")).filter(Boolean);
  if (normalized.length === 0) return "";
  const topSegments = new Set(
    normalized.map((p) => {
      const idx = p.indexOf("/");
      return idx > 0 ? p.slice(0, idx) : "";
    })
  );
  if (topSegments.size === 1) {
    const only = Array.from(topSegments)[0];
    if (only && !normalized.some((p) => !p.includes("/"))) {
      return `${only}/`;
    }
  }
  return "";
}

export async function patchZipArchiveBuffer(
  zipBuffer: Buffer,
  overrides: Record<string, string>,
  options: { deleteFiles?: string[] } = {}
): Promise<Buffer> {
  const zip = await JSZip.loadAsync(zipBuffer);
  const existingFilePaths: string[] = [];
  zip.forEach((rawPath, entry) => {
    if (!entry.dir) existingFilePaths.push(rawPath);
  });

  const commonRoot = detectCommonZipRootPrefix(existingFilePaths);

  if (options.deleteFiles && options.deleteFiles.length > 0) {
    for (const delPath of options.deleteFiles) {
      const cleanDel = delPath.replace(/\\/g, "/").replace(/^\/+/, "");
      if (!cleanDel) continue;
      const targetDel = commonRoot && !cleanDel.startsWith(commonRoot)
        ? `${commonRoot}${cleanDel}`
        : cleanDel;
      zip.remove(targetDel);
      zip.remove(cleanDel);
    }
  }

  for (const [relPath, content] of Object.entries(overrides)) {
    const cleanPath = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
    if (!cleanPath) continue;
    const targetPath = commonRoot && !cleanPath.startsWith(commonRoot)
      ? `${commonRoot}${cleanPath}`
      : cleanPath;
    zip.file(targetPath, content);
  }

  return zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}
