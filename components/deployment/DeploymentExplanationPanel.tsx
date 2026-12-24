"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Brain,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  FolderArchive,
  Github,
  ListChecks,
  Loader2,
  Sparkles,
  Terminal,
  Wand2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import type { RichDeploymentExplanation } from "@/lib/deployment-explainer";

interface DeploymentExplanationPanelProps {
  deploymentId: string;
  isOpen: boolean;
  onClose: () => void;
}

interface ExplanationMetadata {
  projectName: string;
  source: "zip" | "github";
  sourceLabel: string;
  framework?: string | null;
  branch?: string | null;
  environment?: string;
  status: string;
  liveUrl?: string | null;
  durationSeconds?: number | null;
  totalLogLines: number;
  errorLogLines: number;
  createdAt?: string;
}

export default function DeploymentExplanationPanel({
  deploymentId,
  isOpen,
  onClose,
}: DeploymentExplanationPanelProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<ExplanationMetadata | null>(null);
  const [explanation, setExplanation] = useState<RichDeploymentExplanation | null>(null);

  useEffect(() => {
    if (!isOpen || !deploymentId) return;
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/deployments/${deploymentId}/analysis`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!active) return;

        if (!res.ok || !data?.success || !data.explanation) {
          throw new Error(data?.error || "Could not load deployment explanation.");
        }
        setMetadata(data.metadata || null);
        setExplanation(data.explanation as RichDeploymentExplanation);
      } catch (err: unknown) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Could not load deployment details right now."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [isOpen, deploymentId]);

  const status = explanation?.status || metadata?.status || "unknown";
  const isFailed = status === "failed";
  const isSuccess = status === "success";
  const isActive = status === "building" || status === "pending" || status === "queued";

  function handleCopyErrors() {
    if (!explanation?.keyErrorLines?.length) return;
    navigator.clipboard.writeText(explanation.keyErrorLines.join("\n"));
    toast.success("Copied error lines to clipboard");
  }

  function handleGoToLogs(focusAiFix = false) {
    onClose();
    router.push(
      focusAiFix
        ? `/dashboard/deployments/${deploymentId}/logs#ai-fix-agent-card`
        : `/dashboard/deployments/${deploymentId}/logs`
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[88vh] flex flex-col p-0 overflow-hidden gap-0">
        {/* Header */}
        <DialogHeader className="px-6 pt-5 pb-4 border-b border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <Brain className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-lg font-bold leading-tight">
                  Deployment Explanation
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  {metadata
                    ? `${metadata.projectName} • Plain-English A-to-Z Breakdown`
                    : "Plain-English A-to-Z Breakdown"}
                </DialogDescription>
              </div>
            </div>

            {explanation && (
              <Badge
                variant="outline"
                className={
                  isFailed
                    ? "border-red-300 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900"
                    : isSuccess
                    ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900"
                    : "border-blue-300 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900"
                }
              >
                {isFailed && <XCircle className="h-3.5 w-3.5 mr-1" />}
                {isSuccess && <CheckCircle2 className="h-3.5 w-3.5 mr-1" />}
                {isActive && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
                {status.charAt(0).toUpperCase() + status.slice(1)}
              </Badge>
            )}
          </div>

          {metadata && (
            <div className="flex flex-wrap items-center gap-2 mt-3 text-[11px] text-muted-foreground">
              <Badge variant="secondary" className="text-[11px] font-medium gap-1">
                {metadata.source === "zip" ? (
                  <FolderArchive className="h-3 w-3" />
                ) : (
                  <Github className="h-3 w-3" />
                )}
                {metadata.sourceLabel}
              </Badge>
              {metadata.framework && (
                <Badge variant="outline" className="text-[11px] uppercase">
                  {metadata.framework}
                </Badge>
              )}
              {metadata.branch && (
                <span className="font-mono bg-muted px-2 py-0.5 rounded">{metadata.branch}</span>
              )}
              {metadata.durationSeconds !== null && metadata.durationSeconds !== undefined && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {metadata.durationSeconds}s
                </span>
              )}
              <span>
                {metadata.totalLogLines} log line(s)
                {metadata.errorLogLines > 0 ? ` · ${metadata.errorLogLines} error(s)` : ""}
              </span>
            </div>
          )}
        </DialogHeader>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 bg-background">
          {loading && (
            <div className="space-y-4">
              <Skeleton className="h-24 w-full rounded-xl" />
              <Skeleton className="h-28 w-full rounded-xl" />
              <Skeleton className="h-24 w-full rounded-xl" />
            </div>
          )}

          {!loading && error && (
            <div className="rounded-xl border border-red-200 bg-red-50/70 p-4 text-sm text-red-700 space-y-2">
              <p className="font-semibold flex items-center gap-2">
                <XCircle className="h-4 w-4 shrink-0" />
                Couldn&apos;t load explanation
              </p>
              <p className="text-xs">{error}</p>
            </div>
          )}

          {!loading && !error && explanation && (
            <>
              {/* Plain-English Summary Hero Card */}
              <div
                className={`rounded-xl border p-4 space-y-2 ${
                  isFailed
                    ? "border-red-200 bg-red-50/60 dark:border-red-900/60 dark:bg-red-950/25"
                    : isSuccess
                    ? "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/60 dark:bg-emerald-950/25"
                    : "border-blue-200 bg-blue-50/60 dark:border-blue-900/60 dark:bg-blue-950/25"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {explanation.category}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Sparkles className="h-3 w-3 text-primary" />
                    {explanation.aiGenerated ? "AI Summary" : "Log Breakdown"}
                  </span>
                </div>
                <h3 className="text-base font-bold text-foreground leading-snug">
                  {explanation.headline}
                </h3>
                <p className="text-sm text-foreground/85 leading-relaxed">
                  {explanation.plainSummary}
                </p>
              </div>

              {/* A to Z: What Happened */}
              <section className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-primary" />
                  Step-by-Step: What Happened (A → Z)
                </h4>
                <div className="rounded-xl border border-border bg-card divide-y divide-border">
                  {explanation.whatWentWrong.map((step, i) => (
                    <div key={i} className="flex items-start gap-3 p-3.5 text-sm">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-bold text-foreground mt-0.5">
                        {i + 1}
                      </span>
                      <p className="text-foreground/90 leading-relaxed">{step}</p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Exact Error From Logs */}
              {explanation.keyErrorLines && explanation.keyErrorLines.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <Terminal className="h-3.5 w-3.5 text-red-500" />
                      Exact Error From Your Logs
                    </h4>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs gap-1"
                      onClick={handleCopyErrors}
                    >
                      <Copy className="h-3 w-3" />
                      Copy Error
                    </Button>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 font-mono text-xs text-red-300 space-y-1 max-h-[160px] overflow-y-auto whitespace-pre-wrap break-words">
                    {explanation.keyErrorLines.map((line, i) => (
                      <div key={i}>{line}</div>
                    ))}
                  </div>
                </section>
              )}

              {/* How to Fix It */}
              <section className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <ListChecks className="h-3.5 w-3.5 text-emerald-600" />
                  {isSuccess ? "What To Do Next" : "How To Fix It (Simple Steps)"}
                </h4>
                <div className="rounded-xl border border-border bg-card p-3.5 space-y-2.5">
                  {explanation.howToFixSteps.map((step, i) => (
                    <div key={i} className="flex items-start gap-2.5 text-sm">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                      <p className="text-foreground/90 leading-relaxed">{step}</p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Beginner Glossary */}
              {explanation.glossary && explanation.glossary.length > 0 && (
                <section className="space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <BookOpen className="h-3.5 w-3.5 text-indigo-500" />
                    Technical Terms in Simple Words
                  </h4>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {explanation.glossary.map((item, i) => (
                      <div
                        key={i}
                        className="rounded-lg border border-border bg-muted/40 p-3 space-y-1"
                      >
                        <p className="text-xs font-semibold text-foreground">{item.term}</p>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          {item.meaning}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3.5 border-t border-border bg-card">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleGoToLogs(false)}
              className="gap-1.5"
            >
              <FileText className="h-3.5 w-3.5" />
              View Full Logs
            </Button>

            {isFailed && (
              <Button
                type="button"
                size="sm"
                onClick={() => handleGoToLogs(true)}
                className="gap-1.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white border-0"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Fix with AI Agent
              </Button>
            )}

            {isSuccess && metadata?.liveUrl && (
              <Button asChild size="sm" className="gap-1.5">
                <a href={metadata.liveUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="h-3.5 w-3.5" />
                  Visit Live Site
                </a>
              </Button>
            )}
          </div>

          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
