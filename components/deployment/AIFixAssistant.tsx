"use client";

import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Loader2,
  Wand2,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  Terminal,
  Play,
  GitCommit,
  RefreshCw,
  Lock,
  Copy,
  Download,
} from "lucide-react";
import { DiffViewer } from "./DiffViewer";
import { formatLogsForCopy, isErrorLogLine } from "@/lib/log-copy";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";

interface AIFixAssistantProps {
  deploymentId: string;
  projectId: string;
  projectSource?: string;
  onFixApplied?: () => void;
  onOpenGuide?: () => void;
  strategy?: "direct_push" | "pull_request";
  aiFixStatus?: string | null;
  terminalLogs?: string;
}

interface PatchPlan {
  type?: string;
  file: string;
  sourceMode?: "zip" | "github";
  reason: string;
  confidence: number;
  oldCode: string;
  newCode: string;
  beforeFileContent?: string;
  afterFileContent?: string;
  lineStart?: number;
  lineEnd?: number;
  securityUpgrades?: Array<{ name: string; from: string; to: string }>;
  advisories?: Array<{ title?: string; severity?: string }>;
  needsLockfileSync?: boolean;
}

type AssistantStep =
  | "idle"
  | "investigating"
  | "review"
  | "verifying_build"
  | "build_failed_retry"
  | "build_passed"
  | "applying"
  | "success"
  | "error";

const MAX_FIX_ATTEMPTS = 5;

async function readSseStream(
  res: Response,
  onEvent: (data: Record<string, unknown>) => void
) {
  const reader = res.body?.getReader();
  if (!reader) throw new Error("Response stream unavailable");

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() || "";

    for (const chunk of chunks) {
      const line = chunk
        .split("\n")
        .find((l) => l.startsWith("data: "));
      if (!line) continue;
      try {
        const parsed = JSON.parse(line.slice(6));
        onEvent(parsed);
      } catch {
        // ignore malformed chunk
      }
    }
  }
}

export function AIFixAssistant({
  deploymentId,
  projectId,
  projectSource,
  onFixApplied,
  onOpenGuide,
  aiFixStatus,
  terminalLogs,
}: AIFixAssistantProps) {
  const router = useRouter();
  const [step, setStep] = useState<AssistantStep>("idle");
  const [repoPermissionGranted, setRepoPermissionGranted] = useState(false);
  const [plan, setPlan] = useState<PatchPlan | null>(null);
  const isZipSource = projectSource === "zip" || plan?.sourceMode === "zip";
  const [attempt, setAttempt] = useState(1);
  const [errorMsg, setErrorMsg] = useState("");
  const [strategy, setStrategy] = useState<"direct_push" | "pull_request">("direct_push");

  const [actionLog, setActionLog] = useState<Array<{ text: string; level?: string }>>([]);
  const [buildLog, setBuildLog] = useState<Array<{ text: string; level?: string }>>([]);
  const [patchedFiles, setPatchedFiles] = useState<Record<string, string>>({});
  const [removeStaleLockfile, setRemoveStaleLockfile] = useState(false);
  const [lastFailedBuildLogs, setLastFailedBuildLogs] = useState("");
  const [lastErrorSummary, setLastErrorSummary] = useState("");
  const [mergingPr, setMergingPr] = useState(false);
  const [redeployingAfterPush, setRedeployingAfterPush] = useState(false);
  const [prMerged, setPrMerged] = useState(false);
  const [pushResultInfo, setPushResultInfo] = useState<{
    commitSha?: string;
    prUrl?: string | null;
    prNumber?: number | null;
    branch?: string;
    pushLogs?: string[];
  } | null>(null);

  const aiTerminalRef = useRef<HTMLDivElement>(null);
  const pinnedToBottomRef = useRef(true);
  const [showJumpToBottom, setShowJumpToBottom] = useState(false);

  const handleTerminalScroll = () => {
    const el = aiTerminalRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    pinnedToBottomRef.current = nearBottom;
    setShowJumpToBottom(!nearBottom);
  };

  const jumpTerminalToBottom = () => {
    const el = aiTerminalRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    pinnedToBottomRef.current = true;
    setShowJumpToBottom(false);
  };

  useEffect(() => {
    if (aiFixStatus === "env_error") {
      setErrorMsg(
        "These environment variables are missing or invalid. Please add them in Project Settings → Environment Variables and deploy again."
      );
      setStep("error");
    }
  }, [aiFixStatus]);

  useEffect(() => {
    const el = aiTerminalRef.current;
    if (!el || !pinnedToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [actionLog, buildLog]);

  const startInvestigation = async (retryContext?: {
    previousBuildLogs: string;
    previousFilePath: string;
    previousPatchedContent: string;
    nextAttempt: number;
  }) => {
    if (!repoPermissionGranted && !retryContext) {
      toast.error(
        isZipSource
          ? "Please grant permission to inspect your uploaded archive first."
          : "Please grant permission to inspect your GitHub repository first."
      );
      return;
    }

    const activeAttempt = retryContext?.nextAttempt ?? 1;
    setAttempt(activeAttempt);
    pinnedToBottomRef.current = true;
    setShowJumpToBottom(false);
    setStep("investigating");
    setErrorMsg("");
    setActionLog([]);

    try {
      const res = await fetch("/api/ai-fix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deploymentId,
          consentGranted: true,
          attempt: activeAttempt,
          previousBuildLogs: retryContext?.previousBuildLogs,
          previousFilePath: retryContext?.previousFilePath,
          previousPatchedContent: retryContext?.previousPatchedContent,
          fallbackTerminalLogs: terminalLogs,
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => `HTTP ${res.status}`);
        throw new Error(errText);
      }

      let gotTerminalEvent = false;
      await readSseStream(res, (data) => {
        if (data.type === "step" && typeof data.text === "string") {
          setActionLog((prev) => [...prev, { text: data.text as string, level: "info" }]);
        } else if (data.type === "FIX_READY" && data.fix) {
          gotTerminalEvent = true;
          const nextPlan = data.fix as PatchPlan;
          setPlan(nextPlan);
          if (nextPlan.file && (nextPlan.afterFileContent || nextPlan.newCode)) {
            setPatchedFiles((prev) => ({
              ...prev,
              [nextPlan.file]: nextPlan.afterFileContent || nextPlan.newCode,
            }));
          }
          setStep("review");
        } else if (data.type === "ENV_ERROR" || data.type === "error") {
          gotTerminalEvent = true;
          setErrorMsg(String(data.message || "AI analysis failed"));
          setStep("error");
        }
      });

      if (!gotTerminalEvent) {
        throw new Error("AI stream ended before returning a patch.");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "AI engine error";
      setErrorMsg(msg);
      setStep("error");
    }
  };

  const startBuildVerification = async () => {
    if (!plan) return;
    const patchedContent = plan.afterFileContent || plan.newCode;
    if (!patchedContent) {
      toast.error("No patched file content available to verify.");
      return;
    }

    pinnedToBottomRef.current = true;
    setShowJumpToBottom(false);
    setStep("verifying_build");
    setBuildLog([]);
    setLastErrorSummary("");

    try {
      const res = await fetch("/api/ai-fix/verify-build", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deploymentId,
          filePath: plan.file,
          newContent: patchedContent,
          fileOverrides: { ...patchedFiles, [plan.file]: patchedContent },
          attempt,
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => `HTTP ${res.status}`);
        throw new Error(errText);
      }

      let resolved = false;
      await readSseStream(res, (data) => {
        if (data.type === "log" && typeof data.text === "string") {
          setBuildLog((prev) => [
            ...prev,
            { text: data.text as string, level: String(data.level || "info") },
          ]);
        } else if (data.type === "BUILD_PASSED") {
          resolved = true;
          if (data.updatedFiles && typeof data.updatedFiles === "object") {
            setPatchedFiles((prev) => ({
              ...prev,
              ...(data.updatedFiles as Record<string, string>),
            }));
          }
          if (data.removeStaleLockfile) {
            setRemoveStaleLockfile(true);
          }
          setStep("build_passed");
          toast.success(
            isZipSource
              ? "Build passed! Ready to save fix to workspace."
              : "Build passed! Ready to push to main."
          );
        } else if (data.type === "BUILD_FAILED") {
          resolved = true;
          setLastFailedBuildLogs(String(data.buildLogs || ""));
          setLastErrorSummary(String(data.errorSummary || "npm run build failed."));
          setStep("build_failed_retry");
          toast.error("Verification build failed. AI can generate an updated fix.");
        }
      });

      if (!resolved) {
        throw new Error("Verification stream ended unexpectedly.");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Build verification failed";
      setLastErrorSummary(msg);
      setLastFailedBuildLogs(msg);
      setStep("build_failed_retry");
    }
  };

  const handleRetryWithAI = async () => {
    if (!plan) return;
    if (attempt >= MAX_FIX_ATTEMPTS) {
      toast.error(`Reached maximum ${MAX_FIX_ATTEMPTS} AI verification attempts.`);
      return;
    }
    await startInvestigation({
      previousBuildLogs: lastFailedBuildLogs || lastErrorSummary,
      previousFilePath: plan.file,
      previousPatchedContent: plan.afterFileContent || plan.newCode,
      nextAttempt: attempt + 1,
    });
  };

  const handlePushToMain = async (strategyOverride?: "direct_push" | "pull_request") => {
    if (!plan) return;
    const activeStrategy = strategyOverride ?? strategy;
    setStrategy(activeStrategy);
    setStep("applying");
    setPrMerged(false);

    try {
      const res = await fetch("/api/ai-fix/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "push",
          deploymentId,
          strategy: activeStrategy,
          fixData: {
            ...plan,
            removeStaleLockfile: removeStaleLockfile || Boolean(plan.needsLockfileSync && !patchedFiles["package-lock.json"]),
            fileOverrides: {
              ...patchedFiles,
              [plan.file]: plan.afterFileContent || plan.newCode,
            },
          },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to push verified fix");
      }

      setPushResultInfo({
        commitSha: data.commitSha,
        prUrl: data.prUrl,
        prNumber: data.prNumber,
        branch: data.branch || "main",
        pushLogs: Array.isArray(data.pushLogs)
          ? data.pushLogs
          : [
            "We are pushing your code to main...",
            `Code pushed to main cleanly (${String(data.commitSha || "").slice(0, 7)}).`,
          ],
      });
      setStep("success");
      toast.success(
        isZipSource
          ? "Patched file saved to workspace archive! Click Redeploy Project."
          : activeStrategy === "direct_push"
            ? "Code pushed to main! Click Redeploy Project to start the build."
            : "Pull Request created! Merge it and click Redeploy Project."
      );

      if (onFixApplied) onFixApplied();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to push fix";
      toast.error(msg);
      setErrorMsg(msg);
      setStep("build_passed");
    }
  };

  const handleAutoMergePr = async () => {
    if (!pushResultInfo?.prNumber) return;
    setMergingPr(true);
    try {
      const res = await fetch("/api/ai-fix/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "merge_pr",
          deploymentId,
          prNumber: pushResultInfo.prNumber,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to merge PR");
      }
      setPrMerged(true);
      setPushResultInfo((prev) => ({
        ...prev,
        commitSha: data.commitSha || prev?.commitSha,
        pushLogs: [...(prev?.pushLogs || []), ...(data.pushLogs || [])],
      }));
      toast.success(`PR #${pushResultInfo.prNumber} merged into ${pushResultInfo.branch || "main"}!`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "PR merge failed");
    } finally {
      setMergingPr(false);
    }
  };

  const handleManualRedeploy = async () => {
    setRedeployingAfterPush(true);
    try {
      const res = await fetch(`/api/deployments/${deploymentId}/redeploy`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.newDeploymentId) {
        throw new Error(data.error || "Failed to trigger redeployment");
      }
      toast.success("Redeployment started! Streaming live build logs...");
      router.push(`/dashboard/deployments/${data.newDeploymentId}/logs`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Redeploy failed");
      setRedeployingAfterPush(false);
    }
  };

  // 1. IDLE / PERMISSION GATE
  if (step === "idle" || step === "error") {
    return (
      <Card id="ai-fix-agent-card" className="relative overflow-hidden border-amber-200/50 bg-gradient-to-br from-amber-50/80 to-orange-50/50 dark:from-amber-950/30 dark:to-zinc-900 backdrop-blur-xl shadow-lg">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
              <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center shadow-inner">
                <Wand2 className="h-4 w-4 text-white" />
              </div>
              Autonomous AI Self-Healing Fixer
            </CardTitle>
            {onOpenGuide && (
              <Button type="button" variant="outline" size="sm" onClick={onOpenGuide} className="text-xs">
                How AI Agent Works
              </Button>
            )}
          </div>
          <CardDescription className="text-amber-700/90 dark:text-amber-200/70">
            {isZipSource ? (
              <>
                Pipeline XR AI reads your failure logs, inspects the broken file inside your uploaded
                archive, shows a Before/After diff, verifies <code>npm run build</code>, and saves
                the fix only after you approve.
              </>
            ) : (
              <>
                Pipeline XR AI reads your failure logs, inspects the broken file with your permission,
                shows a Before/After diff, verifies <code>npm run build</code>, and pushes to{" "}
                <code>main</code> only after you approve.
              </>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {errorMsg && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Attention Needed</AlertTitle>
              <AlertDescription>{errorMsg}</AlertDescription>
            </Alert>
          )}

          <div className="flex items-start space-x-3 rounded-lg border border-amber-300/60 dark:border-amber-800/60 bg-white/70 dark:bg-zinc-950/60 p-4">
            <Checkbox
              id="repo-read-permission"
              checked={repoPermissionGranted}
              onCheckedChange={(c) => setRepoPermissionGranted(!!c)}
              className="mt-1"
            />
            <div className="space-y-1">
              <Label
                htmlFor="repo-read-permission"
                className="text-sm font-semibold cursor-pointer flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5 text-amber-600" />
                {isZipSource
                  ? "Grant permission to inspect your uploaded archive & diagnose logs"
                  : "Grant permission to read my GitHub repository & diagnose logs"}
              </Label>
              <p className="text-xs text-muted-foreground">
                {isZipSource
                  ? "AI will inspect files in your uploaded archive to diagnose the error and will not overwrite anything until you verify and confirm."
                  : (
                    <>
                      AI will only read files to diagnose the error and will never commit to{" "}
                      <code>main</code> until you verify the build and confirm.
                    </>
                  )}
              </p>
            </div>
          </div>

          <Button
            onClick={() => startInvestigation()}
            disabled={!repoPermissionGranted}
            className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white shadow-md border-0"
          >
            <Sparkles className="mr-2 h-4 w-4" />
            Analyze Logs &amp; Generate Fix
          </Button>
        </CardContent>
      </Card>
    );
  }

  // 2. LIVE AI INVESTIGATION TERMINAL
  if (step === "investigating") {
    return (
      <Card className="border-indigo-200/50 bg-gradient-to-br from-indigo-50/50 to-blue-50/50 dark:from-indigo-950/30 dark:to-zinc-950 shadow-lg">
        <CardHeader>
          <CardTitle className="flex items-center justify-between text-indigo-800 dark:text-indigo-300">
            <span className="flex items-center gap-2">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
              AI Agent Investigating (Attempt #{attempt})...
            </span>
            <Badge variant="outline">Pipeline XR AI</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="relative">
          <div
            ref={aiTerminalRef}
            onScroll={handleTerminalScroll}
            className="bg-black/95 p-4 rounded-lg border border-zinc-800 font-mono text-xs sm:text-sm space-y-2 h-[240px] overflow-y-auto"
          >
            <div className="text-zinc-500 flex items-center gap-2 mb-3 border-b border-zinc-800 pb-2">
              <Terminal className="h-4 w-4" /> pipeline-xr-ai-agent
            </div>
            {actionLog.map((log, i) => (
              <div key={i} className="text-green-400">
                {log.text}
              </div>
            ))}
            <div className="text-zinc-500 animate-pulse">_</div>
          </div>
          {showJumpToBottom && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={jumpTerminalToBottom}
              className="mt-2 text-xs"
            >
              Jump to latest AI log
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  // 3. DIFF REVIEW (BEFORE / AFTER) + VERIFY BUILD TRIGGER
  if (step === "review" && plan) {
    const changesForDiff = [
      {
        filePath: plan.file,
        reason: plan.reason,
        before: plan.oldCode || plan.beforeFileContent || "",
        after: plan.newCode || plan.afterFileContent || "",
      },
    ];

    return (
      <Card className="border-blue-200/60 dark:border-blue-900/50 shadow-xl">
        <CardHeader>
          <div className="flex justify-between items-start gap-4">
            <div>
              <CardTitle className="text-xl flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-blue-500" />
                {plan.type === "SECURITY_UPGRADE"
                  ? "Verified Security & Stack Upgrade"
                  : `Proposed Code Fix (Attempt #${attempt})`}
              </CardTitle>
              <CardDescription className="mt-1.5 text-sm">{plan.reason}</CardDescription>
            </div>
            <Badge variant="secondary" className="px-3 py-1">
              Confidence: {plan.confidence}%
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {plan.type === "SECURITY_UPGRADE" && plan.securityUpgrades && plan.securityUpgrades.length > 0 && (
            <div className="flex flex-wrap gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
              {plan.securityUpgrades.map((up) => (
                <Badge key={up.name} variant="outline" className="font-mono text-xs">
                  {up.name}: {up.from} → {up.to}
                </Badge>
              ))}
              {plan.needsLockfileSync && (
                <span className="text-[11px] text-muted-foreground self-center ml-1">
                  package-lock.json will be synced automatically during verification.
                </span>
              )}
            </div>
          )}
          <DiffViewer changes={changesForDiff} />

          <Alert className="border-blue-500/30 bg-blue-500/5">
            <Play className="h-4 w-4 text-blue-500" />
            <AlertTitle>Step 1: Verify `npm run build` before touching main</AlertTitle>
            <AlertDescription className="text-xs">
              Pipeline XR will test this exact patch in an isolated preview build and stream live{" "}
              <code>npm run build</code> logs so you know it compiles before pushing to{" "}
              <code>main</code>.
            </AlertDescription>
          </Alert>
        </CardContent>
        <CardFooter className="flex flex-wrap justify-between gap-2 border-t pt-4">
          <Button variant="ghost" onClick={() => setStep("idle")}>
            Cancel
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (!isZipSource) setStrategy("pull_request");
                setStep("build_passed");
              }}
            >
              {isZipSource ? "Skip Sandbox & Review Save" : "Skip Sandbox & Review PR Options"}
            </Button>
            <Button
              type="button"
              onClick={startBuildVerification}
              className="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white gap-2"
            >
              <Play className="h-4 w-4" />
              Run npm run build Verification
            </Button>
          </div>
        </CardFooter>
      </Card>
    );
  }

  // 4. LIVE NPM RUN BUILD VERIFICATION TERMINAL
  if (step === "verifying_build") {
    const buildErrorCount = buildLog.filter((l) => isErrorLogLine(l)).length;
    const copySandboxLogs = (errorsOnly: boolean) => {
      const { formatted, count } = formatLogsForCopy(buildLog, errorsOnly);
      if (!count) {
        toast.info(errorsOnly ? "No error lines to copy" : "No logs to copy");
        return;
      }
      navigator.clipboard.writeText(formatted);
      toast.success(`Copied ${count} ${errorsOnly ? "error " : ""}line(s) with line numbers`);
    };

    return (
      <Card className="border-indigo-500/40 shadow-xl">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
              Running Isolated npm run build (Attempt #{attempt})...
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">
                {buildLog.length} lines · {buildErrorCount} errors
              </Badge>
              <Button type="button" size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => copySandboxLogs(false)}>
                <Copy className="w-3 h-3" /> Copy All ({buildLog.length})
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs gap-1 text-red-500 border-red-500/30"
                disabled={buildErrorCount === 0}
                onClick={() => copySandboxLogs(true)}
              >
                <Copy className="w-3 h-3" /> Copy Errors ({buildErrorCount})
              </Button>
              <Badge variant="outline">main branch untouched</Badge>
            </div>
          </div>
          <CardDescription>
            Streaming live backend AI &amp; build output while verifying your patch.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div
            ref={aiTerminalRef}
            onScroll={handleTerminalScroll}
            className="bg-black p-4 rounded-lg border border-zinc-800 font-mono text-xs space-y-1.5 h-[300px] overflow-y-auto"
          >
            {buildLog.map((l, i) => (
              <div
                key={i}
                className={
                  l.level === "error"
                    ? "text-red-400"
                    : l.level === "success"
                      ? "text-green-400 font-semibold"
                      : "text-zinc-300"
                }
              >
                <span className="text-zinc-600 select-none mr-2">L{String(i + 1).padStart(3, "0")}</span>
                {l.text}
              </div>
            ))}
            <div className="text-zinc-500 animate-pulse">_</div>
          </div>
          {showJumpToBottom && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={jumpTerminalToBottom}
              className="mt-2 text-xs"
            >
              Jump to latest sandbox log
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  // 5. BUILD FAILED AGAIN -> SHOW ERROR + ASK TO FIX AGAIN
  if (step === "build_failed_retry" && plan) {
    const failedLines = (lastFailedBuildLogs || lastErrorSummary || "")
      .split(/\r?\n/)
      .filter(Boolean)
      .map((text) => ({ text }));
    const failedErrCount = failedLines.filter((e) => isErrorLogLine(e)).length;
    const copyFailedLogs = (errorsOnly: boolean) => {
      const { formatted, count } = formatLogsForCopy(failedLines, errorsOnly);
      if (!count) {
        toast.info(errorsOnly ? "No error lines matched" : "No logs to copy");
        return;
      }
      navigator.clipboard.writeText(formatted);
      toast.success(`Copied ${count} ${errorsOnly ? "error " : ""}line(s) with line numbers`);
    };

    return (
      <Card className="border-red-500/50 shadow-xl">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-red-500">
              <AlertTriangle className="h-5 w-5" />
              Verification Build Failed Again (Attempt #{attempt})
            </CardTitle>
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => copyFailedLogs(false)}>
                <Copy className="w-3 h-3" /> Copy All ({failedLines.length})
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs gap-1 text-red-500 border-red-500/30"
                disabled={failedErrCount === 0}
                onClick={() => copyFailedLogs(true)}
              >
                <Copy className="w-3 h-3" /> Copy Errors ({failedErrCount})
              </Button>
            </div>
          </div>
          <CardDescription>
            <code>main</code> was NOT modified. AI can inspect these new build errors and generate an
            updated Before/After fix.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="bg-black p-3 rounded-lg border border-red-900/50 font-mono text-xs text-red-300 max-h-[200px] overflow-y-auto whitespace-pre-wrap">
            {lastErrorSummary || "Build failed during verification."}
          </div>
        </CardContent>
        <CardFooter className="flex flex-wrap justify-between gap-2 border-t pt-4">
          <Button variant="ghost" onClick={() => setStep("review")}>
            Back to Current Diff
          </Button>
          <Button
            onClick={handleRetryWithAI}
            disabled={attempt >= MAX_FIX_ATTEMPTS}
            className="bg-amber-600 hover:bg-amber-700 text-white gap-2"
          >
            <RefreshCw className="h-4 w-4" />
            {attempt >= MAX_FIX_ATTEMPTS
              ? "Max Attempts Reached"
              : `Yes, Fix It Again (Attempt #${attempt + 1})`}
          </Button>
        </CardFooter>
      </Card>
    );
  }

  // 6. BUILD PASSED -> ASK USER TO PUSH TO MAIN OR SAVE ARCHIVE & REDEPLOY
  if ((step === "build_passed" || step === "applying") && plan) {
    return (
      <Card className="border-green-500/50 shadow-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-green-600 dark:text-green-400">
            <CheckCircle2 className="h-6 w-6" />
            {isZipSource
              ? "Verified Build Passed! Save Patch to Workspace Archive?"
              : "Verified Build Passed! Ready to Push to Main?"}
          </CardTitle>
          <CardDescription>
            Your patched code in <code>{plan.file}</code> passed <code>npm run build</code> cleanly.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <DiffViewer
            changes={[
              {
                filePath: plan.file,
                reason: plan.reason,
                before: plan.oldCode || plan.beforeFileContent || "",
                after: plan.newCode || plan.afterFileContent || "",
              },
            ]}
          />

          {isZipSource ? (
            <div className="p-3.5 rounded-lg border border-green-500/40 bg-green-500/5 text-xs text-muted-foreground">
              Clicking confirm saves this verified fix into your Drag &amp; Drop workspace archive so
              you can click <strong>Redeploy Project Now</strong> or download the patched <code>.zip</code>.
            </div>
          ) : (
            <RadioGroup
              value={strategy}
              onValueChange={(v) => setStrategy(v as "direct_push" | "pull_request")}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              <Label
                htmlFor="push-main"
                className={`flex items-start gap-2.5 p-3.5 rounded-lg border cursor-pointer ${strategy === "direct_push" ? "border-green-500 bg-green-500/5" : "border-border"
                  }`}
              >
                <RadioGroupItem value="direct_push" id="push-main" className="mt-0.5" />
                <div>
                  <p className="font-semibold text-sm">Push to main</p>
                  <p className="text-xs text-muted-foreground">
                    Commits verified fix to your branch cleanly (auto-pulls if remote advanced), then lets you click Redeploy.
                  </p>
                </div>
              </Label>
              <Label
                htmlFor="push-pr"
                className={`flex items-start gap-2.5 p-3.5 rounded-lg border cursor-pointer ${strategy === "pull_request" ? "border-green-500 bg-green-500/5" : "border-border"
                  }`}
              >
                <RadioGroupItem value="pull_request" id="push-pr" className="mt-0.5" />
                <div>
                  <p className="font-semibold text-sm">Create Pull Request</p>
                  <p className="text-xs text-muted-foreground">
                    Opens a GitHub PR with the verified patch so you can merge manually.
                  </p>
                </div>
              </Label>
            </RadioGroup>
          )}
        </CardContent>
        <CardFooter className="flex justify-between border-t pt-4">
          <Button variant="ghost" onClick={() => setStep("idle")} disabled={step === "applying"}>
            Discard
          </Button>
          <Button
            type="button"
            onClick={() => handlePushToMain()}
            disabled={step === "applying"}
            className="bg-green-600 hover:bg-green-700 text-white gap-2"
          >
            {step === "applying" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />{" "}
                {isZipSource ? "Updating Workspace Archive..." : "Pushing to GitHub..."}
              </>
            ) : (
              <>
                <GitCommit className="h-4 w-4" />
                {isZipSource
                  ? "Yes, Save Patch & Prepare Redeploy"
                  : strategy === "direct_push"
                    ? "Yes, Push Verified Patch to main"
                    : "Create Pull Request"}
              </>
            )}
          </Button>
        </CardFooter>
      </Card>
    );
  }

  // 7. SUCCESS -> SHOW PUSH LOGS + MERGE/PULL GUIDE OR ZIP DOWNLOAD + MANUAL REDEPLOY BUTTON
  if (step === "success") {
    const branchName = pushResultInfo?.branch || "main";
    return (
      <Card className="border-green-500/40 bg-green-500/5">
        <CardHeader>
          <CardTitle className="text-green-600 dark:text-green-400 flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5" />
            {isZipSource
              ? "Patched Workspace Archive Ready — Redeploy Now"
              : strategy === "direct_push" || prMerged
                ? `Pushed to ${branchName} Branch — Ready to Redeploy`
                : "Pull Request Created — Ready to Merge & Redeploy"}
          </CardTitle>
          <CardDescription>
            {isZipSource
              ? "Your verified fix is saved into your project archive cleanly."
              : `Commit ${pushResultInfo?.commitSha?.slice(0, 7)} verified in sandbox and synced cleanly to GitHub.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {pushResultInfo?.pushLogs && pushResultInfo.pushLogs.length > 0 && (
            <div className="bg-black p-4 rounded-lg border border-zinc-800 font-mono text-xs space-y-1.5">
              {pushResultInfo.pushLogs.map((line, i) => (
                <div
                  key={i}
                  className={
                    line.startsWith("✅")
                      ? "text-green-400 font-semibold"
                      : line.startsWith("👉")
                        ? "text-amber-300"
                        : "text-zinc-300"
                  }
                >
                  {line}
                </div>
              ))}
            </div>
          )}

          {!isZipSource && (
            <div className="rounded-lg border border-border bg-background/80 p-3 text-xs space-y-1">
              <p className="font-semibold text-foreground">Local Repo Sync Guide (Pull Latest Changes):</p>
              <code className="block font-mono bg-muted px-2.5 py-1.5 rounded text-foreground">
                git pull origin {branchName}
              </code>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            {isZipSource && (
              <Button asChild variant="outline" className="gap-2">
                <a href={`/api/projects/${projectId}/download-zip`}>
                  <Download className="h-4 w-4" />
                  Download Patched .ZIP
                </a>
              </Button>
            )}

            {!isZipSource && strategy === "pull_request" && pushResultInfo?.prNumber && !prMerged && (
              <Button
                type="button"
                onClick={handleAutoMergePr}
                disabled={mergingPr}
                className="bg-indigo-600 hover:bg-indigo-700 text-white gap-2"
              >
                {mergingPr ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Merging PR #{pushResultInfo.prNumber}...
                  </>
                ) : (
                  <>Auto-Merge PR #{pushResultInfo.prNumber} into {branchName}</>
                )}
              </Button>
            )}

            {!isZipSource && pushResultInfo?.prUrl && (
              <Button asChild variant="outline">
                <a href={pushResultInfo.prUrl} target="_blank" rel="noopener noreferrer">
                  Open Pull Request #{pushResultInfo.prNumber} on GitHub
                </a>
              </Button>
            )}

            <Button
              type="button"
              onClick={handleManualRedeploy}
              disabled={redeployingAfterPush}
              className="bg-green-600 hover:bg-green-700 text-white gap-2"
            >
              {redeployingAfterPush ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Starting Redeploy...
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" /> Redeploy Project Now
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return null;
}
