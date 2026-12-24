import { detectProjectRuntime } from "./runtime-detector.ts";

export const IGNORED_UPLOAD_DIRS = new Set([
  // JS / TS
  "node_modules",
  ".git",
  ".next",
  "dist",
  "build",
  ".turbo",
  ".vercel",
  ".cache",
  "coverage",
  // Python
  "__pycache__",
  ".venv",
  "venv",
  ".pytest_cache",
  ".mypy_cache",
  ".ruff_cache",
  ".eggs",
  // Rust / IDE
  "target",
  ".idea",
  ".vscode",
]);

export const IGNORED_UPLOAD_FILES = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);

const IGNORED_EXTENSIONS = [".pyc", ".pyo"];

export function shouldIgnoreUploadPath(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized) return true;

  const segments = normalized.split("/");
  const fileName = segments[segments.length - 1];
  if (IGNORED_UPLOAD_FILES.has(fileName)) return true;

  const lowerName = fileName.toLowerCase();
  if (IGNORED_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) return true;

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

export function detectFriendlyStack(
  pkgRaw: string | null,
  extra?: {
    filePaths?: string[];
    requirementsTxtRaw?: string | null;
    pyprojectTomlRaw?: string | null;
    pipfileRaw?: string | null;
    goModRaw?: string | null;
    gemfileRaw?: string | null;
    cargoTomlRaw?: string | null;
  }
): string {
  if (extra) {
    return detectProjectRuntime({
      filePaths: extra.filePaths || (pkgRaw ? ["package.json"] : []),
      packageJsonRaw: pkgRaw,
      requirementsTxtRaw: extra.requirementsTxtRaw,
      pyprojectTomlRaw: extra.pyprojectTomlRaw,
      pipfileRaw: extra.pipfileRaw,
      goModRaw: extra.goModRaw,
      gemfileRaw: extra.gemfileRaw,
      cargoTomlRaw: extra.cargoTomlRaw,
    }).displayName;
  }

  if (!pkgRaw) return "Static HTML / CSS / JS";
  return detectProjectRuntime({
    filePaths: ["package.json"],
    packageJsonRaw: pkgRaw,
  }).displayName;
}
