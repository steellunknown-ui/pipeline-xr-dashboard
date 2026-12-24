export const IGNORED_UPLOAD_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  "build",
  ".turbo",
  ".vercel",
  ".cache",
  "coverage",
  "__pycache__",
  ".idea",
  ".vscode",
]);

export const IGNORED_UPLOAD_FILES = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);

export function shouldIgnoreUploadPath(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized) return true;

  const segments = normalized.split("/");
  const fileName = segments[segments.length - 1];
  if (IGNORED_UPLOAD_FILES.has(fileName)) return true;

  // Check every folder segment in the path
  for (let i = 0; i < segments.length; i++) {
    if (IGNORED_UPLOAD_DIRS.has(segments[i])) return true;
  }

  return false;
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function detectFriendlyStack(pkgRaw: string | null): string {
  if (!pkgRaw) return "Static HTML / CSS / JS";
  try {
    const pkg = JSON.parse(pkgRaw) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    if (deps.next) return "Next.js";
    if (deps.vite && deps.react) return "Vite + React";
    if (deps.vite && deps.vue) return "Vite + Vue";
    if (deps.vite) return "Vite";
    if (deps["@sveltejs/kit"]) return "SvelteKit";
    if (deps.nuxt || deps.nuxt3) return "Nuxt";
    if (deps.astro) return "Astro";
    if (deps["@remix-run/react"]) return "Remix";
    if (deps.react) return "React App";
    return "Node / Web App";
  } catch {
    return "Web Project";
  }
}
