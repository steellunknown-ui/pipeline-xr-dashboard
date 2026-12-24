"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import JSZip from "jszip";
import { motion, AnimatePresence } from "framer-motion";
import {
  CheckCircle2,
  FileArchive,
  FolderOpen,
  KeyRound,
  Layers,
  Loader2,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  detectFriendlyStack,
  formatByteSize,
  IGNORED_UPLOAD_DIRS,
  shouldIgnoreUploadPath,
} from "@/lib/zip-client-pack";

type Stage = "idle" | "packing" | "ready" | "deploying" | "launched";

interface SecurityUpgradeSuggestion {
  name: string;
  from: string;
  to: string;
  severity: string;
  reason: string;
}

interface PackedProject {
  zipBlob: Blob;
  zipFileName: string;
  defaultName: string;
  includedCount: number;
  skippedCount: number;
  stackLabel: string;
  packedBytes: number;
  pkgPath?: string | null;
}

function readAllDirectoryEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve, reject) => {
    const entries: FileSystemEntry[] = [];
    const readNext = () => {
      reader.readEntries(
        (batch) => {
          if (batch.length === 0) {
            resolve(entries);
          } else {
            entries.push(...batch);
            readNext();
          }
        },
        (err) => reject(err)
      );
    };
    readNext();
  });
}

function readFileEntry(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => {
    entry.file(resolve, reject);
  });
}

async function collectFilesFromEntry(
  entry: FileSystemEntry,
  prefix: string,
  out: Array<{ relPath: string; file: File }>,
  stats: { skipped: number }
): Promise<void> {
  if (entry.isDirectory) {
    if (IGNORED_UPLOAD_DIRS.has(entry.name)) {
      stats.skipped += 1;
      return;
    }
    const dirReader = (entry as FileSystemDirectoryEntry).createReader();
    const children = await readAllDirectoryEntries(dirReader);
    const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
    for (const child of children) {
      await collectFilesFromEntry(child, nextPrefix, out, stats);
    }
    return;
  }

  if (entry.isFile) {
    const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (shouldIgnoreUploadPath(relPath)) {
      stats.skipped += 1;
      return;
    }
    const file = await readFileEntry(entry as FileSystemFileEntry);
    out.push({ relPath, file });
  }
}

export function DragDropUploader({ onDeployed }: { onDeployed?: () => void }) {
  const router = useRouter();
  const zipInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [stage, setStage] = useState<Stage>("idle");
  const [packed, setPacked] = useState<PackedProject | null>(null);
  const [projectName, setProjectName] = useState("");
  const [showEnvBox, setShowEnvBox] = useState(false);
  const [envText, setEnvText] = useState("");
  const [scanProgress, setScanProgress] = useState(0);
  const [securityChecking, setSecurityChecking] = useState(false);
  const [securityUpgrading, setSecurityUpgrading] = useState(false);
  const [securityUpgrades, setSecurityUpgrades] = useState<SecurityUpgradeSuggestion[]>([]);
  const [securityApplied, setSecurityApplied] = useState(false);

  async function runPreDeploySecurityCheck(pkgRaw: string | null) {
    setSecurityUpgrades([]);
    setSecurityApplied(false);
    if (!pkgRaw) return;
    setSecurityChecking(true);
    try {
      const res = await fetch("/api/projects/security-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageJsonRaw: pkgRaw }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success && Array.isArray(data.upgrades) && data.upgrades.length > 0) {
        setSecurityUpgrades(data.upgrades);
      }
    } catch {
      // Non-blocking check
    } finally {
      setSecurityChecking(false);
    }
  }

  async function handleUpgradeSecurityBeforeDeploy() {
    if (!packed?.pkgPath || securityUpgrades.length === 0) return;
    setSecurityUpgrading(true);
    try {
      const zip = await JSZip.loadAsync(packed.zipBlob);
      const pkgEntry = zip.file(packed.pkgPath);
      if (!pkgEntry) {
        toast.error("Could not locate package.json in archive.");
        return;
      }
      const rawPkg = await pkgEntry.async("string");
      const parsed = JSON.parse(rawPkg) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };

      for (const up of securityUpgrades) {
        if (parsed.dependencies && Object.prototype.hasOwnProperty.call(parsed.dependencies, up.name)) {
          parsed.dependencies[up.name] = up.to;
        } else if (
          parsed.devDependencies &&
          Object.prototype.hasOwnProperty.call(parsed.devDependencies, up.name)
        ) {
          parsed.devDependencies[up.name] = up.to;
        }
      }

      zip.file(packed.pkgPath, `${JSON.stringify(parsed, null, 2)}\n`);
      const lockPath = packed.pkgPath.includes("/")
        ? `${packed.pkgPath.slice(0, packed.pkgPath.lastIndexOf("/") + 1)}package-lock.json`
        : "package-lock.json";
      zip.remove(lockPath);

      const updatedBlob = await zip.generateAsync({
        type: "blob",
        compression: "DEFLATE",
        compressionOptions: { level: 6 },
      });

      setPacked((prev) =>
        prev ? { ...prev, zipBlob: updatedBlob, packedBytes: updatedBlob.size } : prev
      );
      setSecurityApplied(true);
      toast.success(
        `Upgraded ${securityUpgrades.map((u) => `${u.name}@${u.to}`).join(", ")} in archive!`
      );
    } catch {
      toast.error("Failed to upgrade package.json automatically.");
    } finally {
      setSecurityUpgrading(false);
    }
  }

  async function processZipFile(file: File) {
    setStage("packing");
    setScanProgress(20);
    try {
      const sourceZip = await JSZip.loadAsync(file);
      const cleanZip = new JSZip();
      let includedCount = 0;
      let skippedCount = 0;
      let pkgRaw: string | null = null;
      let pkgPath: string | null = null;
      let requirementsTxtRaw: string | null = null;
      let pyprojectTomlRaw: string | null = null;
      let pipfileRaw: string | null = null;
      let goModRaw: string | null = null;
      let gemfileRaw: string | null = null;
      let cargoTomlRaw: string | null = null;
      const includedPaths: string[] = [];

      const entries = Object.entries(sourceZip.files).filter(([, obj]) => !obj.dir);
      const total = Math.max(entries.length, 1);

      for (let i = 0; i < entries.length; i++) {
        const [rawPath, obj] = entries[i];
        if (shouldIgnoreUploadPath(rawPath)) {
          skippedCount += 1;
          continue;
        }
        const buf = await obj.async("uint8array");
        cleanZip.file(rawPath, buf);
        includedCount += 1;
        includedPaths.push(rawPath);
        const fileName = rawPath.split("/").pop()?.toLowerCase() || "";
        if (fileName === "package.json" && !pkgRaw) {
          pkgRaw = new TextDecoder().decode(buf);
          pkgPath = rawPath;
        } else if (fileName === "requirements.txt" && !requirementsTxtRaw) {
          requirementsTxtRaw = new TextDecoder().decode(buf);
        } else if (fileName === "pyproject.toml" && !pyprojectTomlRaw) {
          pyprojectTomlRaw = new TextDecoder().decode(buf);
        } else if (fileName === "pipfile" && !pipfileRaw) {
          pipfileRaw = new TextDecoder().decode(buf);
        } else if (fileName === "go.mod" && !goModRaw) {
          goModRaw = new TextDecoder().decode(buf);
        } else if (fileName === "gemfile" && !gemfileRaw) {
          gemfileRaw = new TextDecoder().decode(buf);
        } else if (fileName === "cargo.toml" && !cargoTomlRaw) {
          cargoTomlRaw = new TextDecoder().decode(buf);
        }
        if (i % 10 === 0) {
          setScanProgress(20 + Math.round((i / total) * 55));
        }
      }

      if (includedCount === 0) {
        toast.error("No deployable files found inside archive.");
        setStage("idle");
        return;
      }

      setScanProgress(85);
      const cleanBlob = await cleanZip.generateAsync({
        type: "blob",
        compression: "DEFLATE",
        compressionOptions: { level: 6 },
      });

      const baseName = file.name.replace(/\.zip$/i, "");
      setPacked({
        zipBlob: cleanBlob,
        zipFileName: file.name,
        defaultName: baseName,
        includedCount,
        skippedCount,
        stackLabel: detectFriendlyStack(pkgRaw, {
          filePaths: includedPaths,
          requirementsTxtRaw,
          pyprojectTomlRaw,
          pipfileRaw,
          goModRaw,
          gemfileRaw,
          cargoTomlRaw,
        }),
        packedBytes: cleanBlob.size,
        pkgPath,
      });
      setProjectName(baseName);
      setScanProgress(100);
      setStage("ready");
      runPreDeploySecurityCheck(pkgRaw);
    } catch {
      toast.error("Could not inspect ZIP archive.");
      setStage("idle");
    }
  }

  async function packFileList(
    files: Array<{ relPath: string; file: File }>,
    rootFolderName: string,
    initialSkipped: number
  ) {
    setStage("packing");
    setScanProgress(15);
    try {
      const zip = new JSZip();
      let includedCount = 0;
      let skippedCount = initialSkipped;
      let pkgRaw: string | null = null;
      let pkgPath: string | null = null;
      let requirementsTxtRaw: string | null = null;
      let pyprojectTomlRaw: string | null = null;
      let pipfileRaw: string | null = null;
      let goModRaw: string | null = null;
      let gemfileRaw: string | null = null;
      let cargoTomlRaw: string | null = null;
      const includedPaths: string[] = [];

      // Strip shared folder root if every file starts with "<rootFolderName>/"
      const stripPrefix =
        rootFolderName &&
        files.length > 0 &&
        files.every((f) => f.relPath.startsWith(`${rootFolderName}/`))
          ? `${rootFolderName}/`
          : "";

      const total = Math.max(files.length, 1);
      for (let i = 0; i < files.length; i++) {
        const { relPath, file } = files[i];
        const cleanPath = stripPrefix ? relPath.slice(stripPrefix.length) : relPath;
        if (!cleanPath || shouldIgnoreUploadPath(cleanPath)) {
          skippedCount += 1;
          continue;
        }
        const buf = await file.arrayBuffer();
        zip.file(cleanPath, buf);
        includedCount += 1;
        includedPaths.push(cleanPath);
        const lowerName = cleanPath.toLowerCase();
        if (lowerName === "package.json" && !pkgRaw) {
          pkgRaw = new TextDecoder().decode(buf);
          pkgPath = cleanPath;
        } else if (lowerName === "requirements.txt" && !requirementsTxtRaw) {
          requirementsTxtRaw = new TextDecoder().decode(buf);
        } else if (lowerName === "pyproject.toml" && !pyprojectTomlRaw) {
          pyprojectTomlRaw = new TextDecoder().decode(buf);
        } else if (lowerName === "pipfile" && !pipfileRaw) {
          pipfileRaw = new TextDecoder().decode(buf);
        } else if (lowerName === "go.mod" && !goModRaw) {
          goModRaw = new TextDecoder().decode(buf);
        } else if (lowerName === "gemfile" && !gemfileRaw) {
          gemfileRaw = new TextDecoder().decode(buf);
        } else if (lowerName === "cargo.toml" && !cargoTomlRaw) {
          cargoTomlRaw = new TextDecoder().decode(buf);
        }
        if (i % 8 === 0) {
          setScanProgress(20 + Math.round((i / total) * 55));
        }
      }

      if (includedCount === 0) {
        toast.error("Selected folder contains no deployable source files.");
        setStage("idle");
        return;
      }

      setScanProgress(85);
      const zipBlob = await zip.generateAsync({
        type: "blob",
        compression: "DEFLATE",
        compressionOptions: { level: 6 },
      });

      const cleanName = (rootFolderName || "my-project").replace(/[^a-zA-Z0-9-_]/g, "-");
      setPacked({
        zipBlob,
        zipFileName: `${cleanName}.zip`,
        defaultName: cleanName,
        includedCount,
        skippedCount,
        stackLabel: detectFriendlyStack(pkgRaw, {
          filePaths: includedPaths,
          requirementsTxtRaw,
          pyprojectTomlRaw,
          pipfileRaw,
          goModRaw,
          gemfileRaw,
          cargoTomlRaw,
        }),
        packedBytes: zipBlob.size,
        pkgPath,
      });
      setProjectName(cleanName);
      setScanProgress(100);
      setStage("ready");
      runPreDeploySecurityCheck(pkgRaw);
    } catch {
      toast.error("Failed to package project folder.");
      setStage("idle");
    }
  }

  async function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);

    const items = Array.from(e.dataTransfer.items || []);
    const entries = items
      .map((item) => item.webkitGetAsEntry?.())
      .filter((entry): entry is FileSystemEntry => Boolean(entry));

    if (entries.length === 1 && entries[0].isDirectory) {
      const stats = { skipped: 0 };
      const collected: Array<{ relPath: string; file: File }> = [];
      setStage("packing");
      setScanProgress(8);
      await collectFilesFromEntry(entries[0], "", collected, stats);
      await packFileList(collected, entries[0].name, stats.skipped);
      return;
    }

    if (entries.length > 0 && entries.some((en) => en.isDirectory)) {
      const stats = { skipped: 0 };
      const collected: Array<{ relPath: string; file: File }> = [];
      setStage("packing");
      setScanProgress(8);
      for (const entry of entries) {
        await collectFilesFromEntry(entry, "", collected, stats);
      }
      await packFileList(collected, "dropped-project", stats.skipped);
      return;
    }

    const files = Array.from(e.dataTransfer.files || []);
    const zipFile = files.find((f) => f.name.toLowerCase().endsWith(".zip"));
    if (zipFile) {
      await processZipFile(zipFile);
      return;
    }

    if (files.length > 0) {
      await packFileList(
        files.map((f) => ({ relPath: f.name, file: f })),
        files.length === 1 ? files[0].name.replace(/\.[^.]+$/, "") : "static-drop",
        0
      );
      return;
    }

    toast.error("Drop a project folder (e.g. Vite + React, Next.js, HTML) or a .zip file.");
  }

  function handleZipInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) processZipFile(file);
  }

  async function handleFolderInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const rawFiles = Array.from(e.target.files || []);
    e.target.value = "";
    if (rawFiles.length === 0) return;

    const firstRel = (rawFiles[0] as File & { webkitRelativePath?: string }).webkitRelativePath || "";
    const rootName = firstRel.split("/")[0] || "project";

    let skipped = 0;
    const filtered: Array<{ relPath: string; file: File }> = [];
    for (const f of rawFiles) {
      const relPath = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      if (shouldIgnoreUploadPath(relPath)) {
        skipped += 1;
        continue;
      }
      filtered.push({ relPath, file: f });
    }

    await packFileList(filtered, rootName, skipped);
  }

  async function handleDeployNow() {
    if (!packed) return;
    setStage("deploying");
    try {
      const formData = new FormData();
      formData.append("file", packed.zipBlob, packed.zipFileName);
      formData.append("projectName", projectName.trim() || packed.defaultName);
      if (envText.trim()) {
        formData.append("envText", envText.trim());
      }

      const res = await fetch("/api/projects/zip-deploy", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error || "Deployment failed to start.");
        setStage("ready");
        return;
      }

      setStage("launched");
      toast.success("Project launched! Streaming live build logs...");
      setTimeout(() => {
        onDeployed?.();
        router.push(`/dashboard/deployments/${data.deploymentId}/logs`);
      }, 650);
    } catch {
      toast.error("Network error starting deployment.");
      setStage("ready");
    }
  }

  function resetDrop() {
    setPacked(null);
    setProjectName("");
    setEnvText("");
    setShowEnvBox(false);
    setScanProgress(0);
    setSecurityUpgrades([]);
    setSecurityApplied(false);
    setStage("idle");
  }

  return (
    <div className="space-y-4">
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip"
        className="hidden"
        onChange={handleZipInputChange}
      />
      <input
        ref={folderInputRef}
        type="file"
        // @ts-expect-error webkitdirectory is standard in modern browsers for folder picking
        webkitdirectory=""
        directory=""
        multiple
        className="hidden"
        onChange={handleFolderInputChange}
      />

      <AnimatePresence mode="wait">
        {stage === "idle" && (
          <motion.div
            key="dropzone-idle"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98 }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`relative overflow-hidden rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
              isDragging
                ? "border-primary bg-primary/10 shadow-inner"
                : "border-border bg-muted/20 hover:border-primary/50"
            }`}
          >
            <motion.div
              animate={
                isDragging
                  ? { scale: [1, 1.08, 1], y: [0, -6, 0] }
                  : { y: [0, -4, 0] }
              }
              transition={{ duration: isDragging ? 0.6 : 2.6, repeat: Infinity }}
              className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary shadow-sm"
            >
              <UploadCloud className="h-7 w-7" />
            </motion.div>

            <h3 className="text-base font-semibold text-foreground">
              {isDragging ? "Drop to pack & deploy instantly" : "Drop a Project Folder or .ZIP Archive"}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs text-muted-foreground leading-relaxed">
              Supports <span className="font-medium text-foreground">Vite + React, Next.js, Astro, and Static HTML/CSS/JS</span>.
              Heavy folders like <code className="rounded bg-muted px-1 py-0.5">node_modules</code> &{" "}
              <code className="rounded bg-muted px-1 py-0.5">.git</code> are automatically skipped before upload.
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => folderInputRef.current?.click()}
              >
                <FolderOpen className="mr-2 h-4 w-4" />
                Select Folder
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => zipInputRef.current?.click()}
              >
                <FileArchive className="mr-2 h-4 w-4" />
                Choose .ZIP
              </Button>
            </div>
          </motion.div>
        )}

        {stage === "packing" && (
          <motion.div
            key="dropzone-packing"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="rounded-2xl border border-primary/30 bg-primary/5 p-8 text-center space-y-4"
          >
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 1.6, repeat: Infinity, ease: "linear" }}
              className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-primary/15 text-primary"
            >
              <Layers className="h-6 w-6" />
            </motion.div>
            <div>
              <p className="text-sm font-semibold text-foreground">
                Scanning source tree & skipping heavy dependencies...
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Filtering out node_modules, .git, and build caches cleanly in browser
              </p>
            </div>
            <div className="mx-auto h-2 max-w-xs overflow-hidden rounded-full bg-muted">
              <motion.div
                className="h-full bg-primary"
                initial={{ width: "10%" }}
                animate={{ width: `${scanProgress}%` }}
                transition={{ duration: 0.25 }}
              />
            </div>
          </motion.div>
        )}

        {(stage === "ready" || stage === "deploying" || stage === "launched") && packed && (
          <motion.div
            key="dropzone-ready"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl border border-border bg-card p-5 shadow-sm space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600">
                  {stage === "launched" ? (
                    <motion.div
                      initial={{ y: 8, opacity: 0 }}
                      animate={{ y: -2, opacity: 1 }}
                      transition={{ type: "spring", stiffness: 260 }}
                    >
                      <CheckCircle2 className="h-6 w-6" />
                    </motion.div>
                  ) : (
                    <Sparkles className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">{packed.zipFileName}</span>
                    <Badge variant="secondary" className="text-[11px]">
                      {packed.stackLabel}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {packed.includedCount} source file(s) • {formatByteSize(packed.packedBytes)} packed
                    {packed.skippedCount > 0 && (
                      <span className="text-emerald-600 font-medium">
                        {" "}
                        • Skipped {packed.skippedCount} ignored/cache item(s)
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {stage === "ready" && (
                <button
                  type="button"
                  onClick={resetDrop}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label="Clear selected package"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {securityChecking && (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Scanning framework dependencies for known security advisories...
              </div>
            )}

            {!securityChecking && securityUpgrades.length > 0 && (
              <div
                className={`rounded-lg border px-3.5 py-3 text-xs space-y-2 ${
                  securityApplied
                    ? "border-emerald-300 bg-emerald-50/70 text-emerald-900"
                    : "border-amber-300 bg-amber-50/80 text-amber-900"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="font-semibold flex items-center gap-1.5">
                      {securityApplied ? (
                        <ShieldCheck className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <ShieldAlert className="h-4 w-4 text-amber-600" />
                      )}
                      {securityApplied
                        ? "Security Upgrade Applied — Ready to Deploy"
                        : "Security Advisory Detected Before Deploy"}
                    </p>
                    <p className="opacity-90 font-mono text-[11px]">
                      {securityUpgrades.map((u) => `${u.name}: ${u.from} → ${u.to}`).join(" • ")}
                    </p>
                  </div>
                  {!securityApplied && stage === "ready" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleUpgradeSecurityBeforeDeploy}
                      disabled={securityUpgrading}
                      className="h-7 text-xs border-amber-500/50 bg-white hover:bg-amber-100 text-amber-900"
                    >
                      {securityUpgrading ? (
                        <>
                          <Loader2 className="h-3 w-3 mr-1.5 animate-spin" />
                          Upgrading...
                        </>
                      ) : (
                        "Auto-Upgrade Before Deploy"
                      )}
                    </Button>
                  )}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground" htmlFor="drop-project-name">
                Project Name
              </label>
              <input
                id="drop-project-name"
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                disabled={stage !== "ready"}
                className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                placeholder="my-vite-react-app"
              />
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowEnvBox((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {showEnvBox ? "Hide Environment Variables" : "+ Add .env / API Keys (Optional)"}
              </button>

              {showEnvBox && (
                <div className="mt-2 space-y-1.5">
                  <textarea
                    value={envText}
                    onChange={(e) => setEnvText(e.target.value)}
                    disabled={stage !== "ready"}
                    rows={3}
                    placeholder={"VITE_API_URL=https://...\nAPI_SECRET=your_secret_value"}
                    className="w-full rounded-md border border-border bg-background p-2.5 text-xs font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                  <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                    Automatically split, encrypted at rest, and synced before build.
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              {stage === "ready" && (
                <Button type="button" variant="ghost" size="sm" onClick={resetDrop}>
                  Cancel
                </Button>
              )}
              <Button
                type="button"
                onClick={handleDeployNow}
                disabled={stage !== "ready" || !projectName.trim()}
                className="min-w-[165px]"
              >
                {stage === "deploying" ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Uploading & Launching...
                  </>
                ) : stage === "launched" ? (
                  <>
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    Redirecting to Logs...
                  </>
                ) : (
                  <>
                    <motion.span
                      animate={{ y: [0, -1.5, 0] }}
                      transition={{ duration: 1.5, repeat: Infinity }}
                      className="mr-2 inline-flex"
                    >
                      <Rocket className="h-4 w-4" />
                    </motion.span>
                    Deploy Project Now
                  </>
                )}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
