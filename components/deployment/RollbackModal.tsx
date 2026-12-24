"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ExternalLink,
  GitBranch,
  GitCommit,
  Loader2,
  Package,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface RollbackVersionInfo {
  deployment_id: string;
  status: string;
  branch: string;
  commit_sha: string;
  source: string;
  created_at: string;
  deployment_url?: string | null;
}

interface RollbackModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deploymentId: string | null;
  mode?: "self" | "previous";
}

function formatDateTime(iso?: string) {
  if (!iso) return "Unknown time";
  return new Date(iso).toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function VersionCard({
  label,
  tone,
  info,
}: {
  label: string;
  tone: "current" | "target";
  info: RollbackVersionInfo;
}) {
  const isOk = info.status === "success" || info.status === "completed";
  return (
    <div
      className={
        tone === "target"
          ? "rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/30"
          : "rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-zinc-900"
      }
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          {label}
        </span>
        {isOk ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-3 w-3" />
            Passed
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-red-700 dark:text-red-400">
            <XCircle className="h-3 w-3" />
            {info.status}
          </span>
        )}
      </div>

      <div className="space-y-1.5 text-xs text-zinc-700 dark:text-zinc-300">
        <div className="flex items-center gap-1.5">
          <GitBranch className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <span className="font-mono font-semibold text-zinc-950 dark:text-white">
            {info.branch}
          </span>
          <span className="text-zinc-400">·</span>
          <GitCommit className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <span className="font-mono">{info.commit_sha.slice(0, 7)}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <span>{formatDateTime(info.created_at)}</span>
        </div>
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="inline-flex items-center gap-1.5 capitalize text-zinc-500">
            <Package className="h-3.5 w-3.5" />
            {info.source === "zip" ? "Uploaded Archive" : "GitHub Repo"}
          </span>
          {info.deployment_url && isOk && (
            <a
              href={info.deployment_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline dark:text-sky-400"
            >
              Preview
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

export function RollbackModal({
  open,
  onOpenChange,
  deploymentId,
  mode = "previous",
}: RollbackModalProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("Project");
  const [reason, setReason] = useState("");
  const [currentInfo, setCurrentInfo] = useState<RollbackVersionInfo | null>(null);
  const [targetInfo, setTargetInfo] = useState<RollbackVersionInfo | null>(null);

  useEffect(() => {
    if (!open || !deploymentId) return;
    let active = true;

    async function loadPreview() {
      setLoading(true);
      setError(null);
      setCurrentInfo(null);
      setTargetInfo(null);
      try {
        const res = await fetch(`/api/deployments/${deploymentId}/rollback`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ confirm: false, mode }),
        });
        const data = await res.json();
        if (!active) return;
        if (!res.ok || !data.success) {
          setError(data.error || "No previous working deployment found.");
          return;
        }
        setProjectName(data.project_name || "Project");
        setReason(data.reason || "");
        setCurrentInfo(data.current_deployment || null);
        setTargetInfo(data.rollback_to || null);
      } catch {
        if (active) setError("Could not load rollback preview. Please try again.");
      } finally {
        if (active) setLoading(false);
      }
    }

    loadPreview();
    return () => {
      active = false;
    };
  }, [open, deploymentId, mode]);

  async function handleConfirmRollback() {
    if (!deploymentId || !targetInfo || executing) return;
    setExecuting(true);
    try {
      const res = await fetch(`/api/deployments/${deploymentId}/rollback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirm: true,
          mode,
          targetDeploymentId: targetInfo.deployment_id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.deployment?.id) {
        toast.error(data.error || "Rollback failed to start.");
        return;
      }
      toast.success("Rollback started! Streaming live logs...");
      onOpenChange(false);
      router.push(`/dashboard/deployments/${data.deployment.id}/logs`);
    } catch {
      toast.error("Network error while starting rollback.");
    } finally {
      setExecuting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px] rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-950 text-white dark:bg-white dark:text-zinc-950">
              <RotateCcw className="h-4 w-4" />
            </span>
            Roll back {projectName}
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span>Loading previous working version…</span>
          </div>
        ) : error ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
            {error}
          </div>
        ) : (
          <div className="space-y-4">
            {reason && (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">{reason}</p>
            )}

            <div className="space-y-2.5">
              {currentInfo && (
                <VersionCard
                  label="Current Latest Version"
                  tone="current"
                  info={currentInfo}
                />
              )}
              {currentInfo && targetInfo && (
                <div className="flex justify-center">
                  <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
                    Restoring to
                    <ArrowRight className="h-3 w-3 rotate-90" />
                  </span>
                </div>
              )}
              {targetInfo && (
                <VersionCard
                  label="Selected Working Version"
                  tone="target"
                  info={targetInfo}
                />
              )}
            </div>

            <div className="flex items-start gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
              <span>
                Safe rollback: Pipeline XR creates a fresh deployment from the working version
                above. Your newer deployment history and logs are never deleted.
              </span>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={executing}
          >
            Cancel
          </Button>
          {!error && targetInfo && (
            <Button
              type="button"
              onClick={handleConfirmRollback}
              disabled={loading || executing}
              className="bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {executing ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Starting Rollback…
                </>
              ) : (
                <>
                  <RotateCcw className="mr-2 h-4 w-4" />
                  Confirm Rollback
                </>
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
