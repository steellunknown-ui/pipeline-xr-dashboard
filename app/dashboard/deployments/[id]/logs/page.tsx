"use client";

import { useState, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, Terminal, Rocket, Brain, RefreshCw, CheckCircle2, ChevronRight, Copy, TerminalSquare, AlertCircle, Loader2, XCircle, Clock, Zap, FileCode2, ShieldAlert, Plus } from "lucide-react";
import { supabase } from "@/lib/supabase-browser";
import { runDeploymentPipeline } from "@/app/dashboard/actions/deployment-pipeline";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { 
  Dialog, DialogContent, DialogDescription, DialogFooter, 
  DialogHeader, DialogTitle, DialogTrigger 
} from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { addEnvVariable } from "@/app/dashboard/actions/environment";
import type { DeploymentLog } from "@/lib/types/database";
import { cn } from "@/lib/utils";
import { GradientBar } from "@/components/ui/gradient-bar";
import { DeploymentTimeline } from "@/components/deployment/DeploymentTimeline";
import { DeploymentComparison } from "@/components/deployment/DeploymentComparison";
import { RollbackButton } from "@/components/deployment/RollbackButton";
import PreDeployWarning from "@/components/deployment/PreDeployWarning";
import DeploymentExplanationPanel from "@/components/deployment/DeploymentExplanationPanel";
import { DeploymentAuditTimeline } from "@/components/deployment/DeploymentAuditTimeline";
import { DeploymentReplayTimeline } from "@/components/deployment/DeploymentReplayTimeline";
import { AIFixAssistant } from "@/components/deployment/AIFixAssistant";
import { AIFixOnboardingModal, AI_FIX_GUIDE_STORAGE_KEY } from "@/components/deployment/AIFixOnboardingModal";
import { formatLogsForCopy, isErrorLogLine } from "@/lib/log-copy";

export default function DeploymentLogsPage() {
  const params = useParams();
  const router = useRouter();
  const deploymentId = params.id as string;
  const [logs, setLogs] = useState<DeploymentLog[]>([]);
  const [deployment, setDeployment] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [redeploying, setRedeploying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showPreflightCheck, setShowPreflightCheck] = useState(false);
  const [needsEnv, setNeedsEnv] = useState<"no" | "yes" | null>(null);
  const [envKey, setEnvKey] = useState("");
  const [envValue, setEnvValue] = useState("");
  const [addingEnv, setAddingEnv] = useState(false);
  const [showExplanation, setShowExplanation] = useState(false);
  const [showFailedPopup, setShowFailedPopup] = useState(false);
  const [showAIFixOnboarding, setShowAIFixOnboarding] = useState(false);
  const [showBuildJumpBtn, setShowBuildJumpBtn] = useState(false);

  const buildTerminalRef = useRef<HTMLDivElement>(null);
  const buildPinnedRef = useRef(true);

  useEffect(() => {
    fetchData();

    // 1. Supabase channel for deployment status updates
    const statusChannel = supabase
      .channel(`deployment_status:${deploymentId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'deployments',
          filter: `id=eq.${deploymentId}`,
        },
        (payload) => {
          setDeployment((prev: any) => prev ? { ...prev, ...payload.new } : payload.new);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(statusChannel);
    };
  }, [deploymentId]);

  useEffect(() => {
    if (!deployment) return;
    if (deployment.status !== "pending" && deployment.status !== "building") return;

    // 2. Active status & log sync polling (guarantees failed/success detection even without external webhooks)
    let cancelled = false;
    const pollStatus = async () => {
      try {
        const res = await fetch("/api/deploy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deploymentId }),
        });
        if (!res.ok || cancelled) return;
        const sync = await res.json();
        if (sync.status && sync.status !== deployment.status) {
          fetchData();
        } else if (!deployment.vercel_deployment_id) {
          // Check if DeploymentEngine has stored vercel_deployment_id yet
          const { data: latest } = await supabase
            .from("deployments")
            .select("vercel_deployment_id, status, deployment_url")
            .eq("id", deploymentId)
            .single();
          if (latest && (latest.vercel_deployment_id || latest.status !== deployment.status)) {
            setDeployment((prev: any) => (prev ? { ...prev, ...latest } : latest));
          }
        }
      } catch {
        // retry on next tick
      }
    };

    const pollInterval = setInterval(pollStatus, 3000);
    pollStatus();

    // 3. SSE stream for real-time Vercel stdout/stderr logs once vercel_deployment_id exists
    let eventSource: EventSource | null = null;
    if (deployment.vercel_deployment_id) {
      eventSource = new EventSource(`/api/deployments/${deploymentId}/logs-stream`);
      eventSource.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data);
          if (data.type === "log" && data.text) {
            setLogs((prev) => [
              ...prev,
              {
                id: `${Date.now()}-${Math.random()}`,
                deployment_id: deploymentId,
                user_id: deployment.user_id,
                log_text: data.text,
                message: data.text,
                level: data.level || "info",
                created_at: new Date(data.timestamp || Date.now()).toISOString(),
              } as DeploymentLog,
            ]);
          } else if (data.type === "status" && data.state) {
            if (["READY", "ERROR", "CANCELED", "ENDED"].includes(data.state)) {
              eventSource?.close();
              fetchData();
            }
          }
        } catch {
          // ignore parse errors
        }
      };
    }

    return () => {
      cancelled = true;
      clearInterval(pollInterval);
      eventSource?.close();
    };
  }, [deployment?.vercel_deployment_id, deploymentId, deployment?.status]);

  useEffect(() => {
    const el = buildTerminalRef.current;
    if (!el || !buildPinnedRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [logs]);

  const handleBuildTerminalScroll = () => {
    const el = buildTerminalRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    buildPinnedRef.current = nearBottom;
    setShowBuildJumpBtn(!nearBottom);
  };

  const jumpBuildTerminalToBottom = () => {
    const el = buildTerminalRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    buildPinnedRef.current = true;
    setShowBuildJumpBtn(false);
  };

  // Auto-Open AI Explanation Panel on Failure
  useEffect(() => {
    if (deployment?.status === 'failed') {
      setShowExplanation(true);
    }
  }, [deployment?.status]);

  const previousStatus = useRef<string | undefined>(undefined);

  // Track status transitions — show Deployment Failed popup when failed
  useEffect(() => {
    if (!deployment?.status) return;

    const prev = previousStatus.current;
    const curr = deployment.status;

    if (curr === 'failed') {
      const alreadyAcked =
        typeof window !== "undefined" &&
        sessionStorage.getItem(`pxr_ack_fail_${deploymentId}`) === "1";
      if ((prev !== 'failed' && prev !== undefined) || !alreadyAcked) {
        setShowFailedPopup(true);
      }
    }

    if (curr === 'success' && prev !== 'success') {
      toast.success("Deployment successful! Redirecting to your live URL & performance hub...");
      setTimeout(() => router.push(`/dashboard/deployments/${deploymentId}/success`), 1400);
    }

    previousStatus.current = curr;
  }, [deployment?.status, deploymentId, router]);

  async function fetchData() {
    setLoading(true);

    const [logsRes, deploymentRes] = await Promise.all([
      supabase
        .from('deployment_logs')
        .select('*')
        .eq('deployment_id', deploymentId)
        .order('created_at', { ascending: true }),
      supabase
        .from('deployments')
        .select('*, projects(name)')
        .eq('id', deploymentId)
        .single(),
    ]);

    if (logsRes.data) {
      setLogs(prev => {
        const merged = [...logsRes.data];
        const dbIds = new Set(merged.map(l => l.id));
        for (const p of prev) {
          if (!dbIds.has(p.id)) {
            merged.push(p);
          }
        }
        merged.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
        return merged;
      });
    }
    if (deploymentRes.data) {
      setDeployment(deploymentRes.data);
      // Set initial status so we only trigger popup on TRANSITIONS, not on page load
      if (previousStatus.current === undefined) {
        previousStatus.current = deploymentRes.data.status;
      }
    }
    if (logsRes.error || deploymentRes.error) toast.error('Failed to load logs');
    setLoading(false);
  }

  async function handleRunDeployment() {
    setRunning(true);
    setShowConfirm(false);
    setShowPreflightCheck(false);
    toast.info("🚀 Starting deployment...");

    try {
      const result = await runDeploymentPipeline(deploymentId);
      if (result.success) {
        toast.success("🎉 Deployment completed successfully!");
        // Refresh data to show updated status
        setTimeout(() => fetchData(), 1000);
      } else {
        toast.error(result.error || "Deployment failed");
      }
    } catch (error) {
      toast.error("Failed to run deployment");
    } finally {
      setRunning(false);
    }
  }

  const handlePreflightCheck = () => {
    setShowConfirm(false);
    setShowPreflightCheck(true);
  };

  const handleAddEnv = async () => {
    if (!envKey || !envValue || !deployment?.project_id) return toast.error("Key and Value required");
    setAddingEnv(true);
    const res = await addEnvVariable({
      key: envKey,
      value: envValue,
      environment: "production",
      project_id: deployment.project_id
    });
    setAddingEnv(false);
    if (res.success) {
      toast.success(`Added ${envKey}`);
      setEnvKey("");
      setEnvValue("");
    } else {
      toast.error(res.error || "Failed to add variable");
    }
  };

  async function handleRedeploy() {
    if (!deployment) return;
    setRedeploying(true);
    try {
      const response = await fetch(`/api/deployments/${deploymentId}/redeploy`, {
        method: "POST",
      });
      const data = await response.json();
      if (data.success && data.newDeploymentId) {
        toast.success("New deployment created");
        router.push(`/dashboard/deployments/${data.newDeploymentId}/logs`);
      } else {
        toast.error(data.error || "Failed to create new deployment");
      }
    } catch (err) {
      toast.error("Failed to re-deploy");
    } finally {
      setRedeploying(false);
    }
  }

  async function handleCancelBuild() {
    setCancelling(true);
    try {
      const res = await fetch(`/api/deployments/${deploymentId}/cancel`, { method: "POST" });
      const data = await res.json();
      if (data.success) {
        toast.info("Build cancelled.");
        fetchData();
      } else {
        toast.error(data.error || "Failed to cancel build");
      }
    } catch {
      toast.error("Failed to cancel build");
    } finally {
      setCancelling(false);
    }
  }



  const getLevelColor = (level: string) => {
    switch (level) {
      case "success": return "text-green-400";
      case "error": return "text-red-400";
      case "warning": return "text-yellow-400";
      default: return "text-zinc-300";
    }
  };

  const formatLogMessage = (message: string) => {
    // Escape HTML entities first to prevent XSS from untrusted build logs
    const escaped = message
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

    const formatted = escaped
      .replace(/(ERROR|Failed|ERR!|error:)/gi, '<span class="text-red-400 font-semibold">$1</span>')
      .replace(/(WARN|Warning|warn:)/gi, '<span class="text-yellow-400 font-semibold">$1</span>')
      .replace(/(success|Done|compiled successfully)/gi, '<span class="text-green-400 font-semibold">$1</span>')
      .replace(/(npm|yarn|pnpm|npx) (run|install|build|dev)/gi, '<span class="text-blue-400">$1 $2</span>')
      .replace(/(\[.*?\])/g, '<span class="text-zinc-500">$1</span>');
      
    return <span dangerouslySetInnerHTML={{ __html: formatted }} />;
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "success": return <Badge className="bg-green-500">Success</Badge>;
      case "failed": return <Badge variant="destructive">Failed</Badge>;
      case "building": return <Badge className="bg-blue-500">Building</Badge>;
      case "pending": return <Badge variant="outline">Pending</Badge>;
      default: return <Badge variant="secondary">{status}</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      <GradientBar />
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => router.push("/dashboard/deployments")}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex-1">
          <h1 className="text-3xl font-bold">Deployment Logs</h1>
          {deployment && (
            <div className="mt-1 space-y-1">
              <p className="text-muted-foreground">
                {deployment.projects?.name} • {deployment.branch} • {deployment.environment}
              </p>
              {deployment.deployment_url && (
                <a href={deployment.deployment_url} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-500 hover:underline flex items-center gap-1">
                  {deployment.deployment_url}
                </a>
              )}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          {(deployment?.status === 'building' || deployment?.status === 'pending') && (
            <Button
              variant="destructive"
              size="sm"
              onClick={handleCancelBuild}
              disabled={cancelling}
            >
              <XCircle className="h-4 w-4 mr-2" />
              {cancelling ? 'Cancelling...' : 'Cancel Build'}
            </Button>
          )}
          {deployment?.status === 'success' && (
            <Button
              size="sm"
              className="bg-green-600 hover:bg-green-700 text-white"
              onClick={() => router.push(`/dashboard/deployments/${deploymentId}/success`)}
            >
              <CheckCircle2 className="h-4 w-4 mr-2" />
              Live URL &amp; Performance
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowExplanation(true)}
          >
            <Brain className="h-4 w-4 mr-2" />
            Explain this deployment
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleRedeploy}
            disabled={redeploying || deployment?.status === 'building' || deployment?.status === 'pending'}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${redeploying ? 'animate-spin' : ''}`} />
            {redeploying ? 'Creating...' : 'Re-deploy'}
          </Button>



          <Dialog open={showConfirm} onOpenChange={setShowConfirm}>
            <DialogTrigger asChild>
              <Button
                disabled={running || deployment?.status === 'building'}
                size="sm"
              >
                <Rocket className="h-4 w-4 mr-2" />
                {running ? 'Running...' : 'Run Deployment'}
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md bg-zinc-50 dark:bg-zinc-950 border dark:border-zinc-800">
              <DialogHeader>
                <DialogTitle>Deployment Pre-flight Check</DialogTitle>
                <DialogDescription>
                  Before we launch this project, we need to verify its configuration.
                </DialogDescription>
              </DialogHeader>
              
              <div className="space-y-6 py-4">
                <div className="space-y-4">
                  <Label className="text-base font-semibold">Does this project require Environment Variables?</Label>
                  <RadioGroup 
                    value={needsEnv || ""} 
                    onValueChange={(val) => setNeedsEnv(val as "yes" | "no")}
                    className="flex gap-4"
                  >
                    <div className="flex items-center space-x-2 border dark:border-zinc-800 p-3 rounded-lg flex-1 cursor-pointer" onClick={() => setNeedsEnv("no")}>
                      <RadioGroupItem value="no" id="r1" />
                      <Label htmlFor="r1" className="cursor-pointer">No, deploy immediately</Label>
                    </div>
                    <div className="flex items-center space-x-2 border dark:border-zinc-800 p-3 rounded-lg flex-1 cursor-pointer" onClick={() => setNeedsEnv("yes")}>
                      <RadioGroupItem value="yes" id="r2" />
                      <Label htmlFor="r2" className="cursor-pointer">Yes, add variables</Label>
                    </div>
                  </RadioGroup>
                </div>

                {needsEnv === "yes" && (
                  <div className="space-y-3 p-4 bg-zinc-100 dark:bg-zinc-900 rounded-lg border dark:border-zinc-800 animate-in fade-in slide-in-from-top-4">
                    <h4 className="text-sm font-medium">Add Production Variables</h4>
                    <div className="flex gap-2">
                      <Input 
                        placeholder="KEY (e.g. DATABASE_URL)" 
                        value={envKey} 
                        onChange={(e) => setEnvKey(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''))}
                        className="dark:bg-zinc-950"
                      />
                      <Input 
                        placeholder="Value" 
                        value={envValue} 
                        onChange={(e) => setEnvValue(e.target.value)}
                        type="password"
                        className="dark:bg-zinc-950"
                      />
                    </div>
                    <Button 
                      type="button" 
                      variant="secondary" 
                      className="w-full gap-2" 
                      onClick={handleAddEnv}
                      disabled={addingEnv || !envKey || !envValue}
                    >
                      {addingEnv ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Add Variable
                    </Button>
                  </div>
                )}
              </div>

              <DialogFooter className="sm:justify-between flex-row items-center border-t dark:border-zinc-800 pt-4">
                <p className="text-xs text-muted-foreground max-w-[200px]">
                  AI ENV Guard will automatically scan your build logs if this fails.
                </p>
                <Button 
                  onClick={handlePreflightCheck} 
                  disabled={running || !needsEnv}
                  className="gap-2 bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  {running ? (
                    <><Loader2 className="w-4 h-4 animate-spin" /> Starting Build...</>
                  ) : (
                    <><Rocket className="w-4 h-4" /> Start Deployment</>
                  )}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          {deployment && getStatusBadge(deployment.status)}
        </div>
      </div>

      {/* Pre-Deploy Risk Check */}
      {showPreflightCheck && deployment && (
        <PreDeployWarning
          projectId={deployment.project_id}
          source={deployment.source || "github"}
          commitSha={deployment.commit_sha}
          onContinue={handleRunDeployment}
          onCancel={() => setShowPreflightCheck(false)}
          isVisible={showPreflightCheck}
        />
      )}

      {/* 2. DeploymentTimeline */}
      <DeploymentTimeline deploymentId={deploymentId} status={deployment?.status} />

      {/* 2.3. Rollback Button (for failed deployments) */}
      {deployment && (
        <RollbackButton
          deploymentId={deploymentId}
          deploymentStatus={deployment.status}
        />
      )}

      {/* 2.5. Deployment Comparison */}
      <DeploymentComparison deploymentId={deploymentId} />

      {/* Deployment Replay */}
      <DeploymentReplayTimeline deploymentId={deploymentId} />

      {/* Audit History */}
      <DeploymentAuditTimeline deploymentId={deploymentId} />

      {/* AI Fix Assistant */}
      {deployment && deployment.status === 'failed' && (
        <AIFixAssistant
          deploymentId={deploymentId}
          projectId={deployment.project_id}
          projectSource={deployment.source}
          aiFixStatus={deployment.ai_fix_status}
          terminalLogs={logs.map((l) => l.message).join("\n")}
          onOpenGuide={() => setShowAIFixOnboarding(true)}
          onFixApplied={() => fetchData()}
        />
      )}

      {/* 3. Logs */}
      {(() => {
        const logEntries = logs.map((l) => ({ text: l.message, level: l.level }));
        const errorLineCount = logEntries.filter((e) => isErrorLogLine(e)).length;
        const copyTerminalLogs = (errorsOnly: boolean) => {
          const { formatted, count } = formatLogsForCopy(logEntries, errorsOnly);
          if (!count) {
            toast.info(errorsOnly ? "No error lines found in logs" : "No logs to copy yet");
            return;
          }
          navigator.clipboard.writeText(formatted);
          toast.success(`Copied ${count} ${errorsOnly ? "error " : ""}line(s) with line numbers`);
        };
        return (
      <Card className="overflow-hidden border-zinc-800 bg-black/90 shadow-2xl backdrop-blur-xl relative group">
        <div className="absolute inset-0 bg-gradient-to-b from-white/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
        
        {/* Terminal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-zinc-900/80 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <div className="flex gap-1.5 mr-4">
              <div className="w-3 h-3 rounded-full bg-red-500/80 border border-red-500/20" />
              <div className="w-3 h-3 rounded-full bg-yellow-500/80 border border-yellow-500/20" />
              <div className="w-3 h-3 rounded-full bg-green-500/80 border border-green-500/20" />
            </div>
            <Terminal className="h-4 w-4 text-zinc-400" />
            <span className="text-xs font-medium text-zinc-400 tracking-wider uppercase">Build Terminal</span>
            <span className="text-[11px] text-zinc-500 ml-2">
              {logs.length} lines · <span className={errorLineCount > 0 ? "text-red-400" : ""}>{errorLineCount} errors</span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {showBuildJumpBtn && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={jumpBuildTerminalToBottom}
                className="h-6 text-[11px] px-2"
              >
                Jump to latest
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={logs.length === 0}
              onClick={() => copyTerminalLogs(false)}
              className="h-6 text-[11px] px-2 border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700 gap-1"
            >
              <Copy className="w-3 h-3" /> Copy All ({logs.length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={errorLineCount === 0}
              onClick={() => copyTerminalLogs(true)}
              className="h-6 text-[11px] px-2 border-red-900/60 bg-red-950/40 text-red-300 hover:bg-red-900/50 gap-1"
            >
              <Copy className="w-3 h-3" /> Copy Errors ({errorLineCount})
            </Button>
            <Badge variant="outline" className="bg-zinc-800 border-zinc-700 text-zinc-300 text-[10px]">
              bash
            </Badge>
          </div>
        </div>

        {/* Terminal Body */}
        <div
          ref={buildTerminalRef}
          onScroll={handleBuildTerminalScroll}
          className="p-4 font-mono text-sm max-h-[600px] overflow-y-auto custom-scrollbar bg-black/40"
        >
          {loading && logs.length === 0 ? (
            <div className="space-y-2 animate-pulse">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-4 w-full bg-zinc-800/50 rounded flex gap-4">
                  <div className="w-16 h-full bg-zinc-800 rounded" />
                  <div className="flex-1 h-full bg-zinc-800 rounded opacity-50" />
                </div>
              ))}
            </div>
          ) : logs.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 text-zinc-600">
              <Terminal className="h-8 w-8 mb-2 opacity-50" />
              <p>Waiting for build output...</p>
            </div>
          ) : (
            <div className="space-y-1">
              {logs.map((log, idx) => (
                <div key={log.id} className="flex gap-3 hover:bg-white/5 px-2 py-0.5 -mx-2 rounded transition-colors group/line">
                  <span className="text-zinc-600 text-[11px] mt-0.5 select-none w-10 flex-shrink-0 text-right">
                    {idx + 1}
                  </span>
                  <span className="text-zinc-600 text-[11px] mt-0.5 select-none w-16 flex-shrink-0">
                    {new Date(log.created_at).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                  <div className={cn("flex-1 break-all", getLevelColor(log.level))}>
                    {formatLogMessage(log.message)}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="h-4" />
        </div>
      </Card>
        );
      })()}

      {/* 4. Failure / Success panels (deployment info) */}
      {deployment && (
        <Card className="p-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <p className="text-muted-foreground">Status</p>
              <p className="font-medium capitalize">{deployment.status}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Environment</p>
              <p className="font-medium capitalize">{deployment.environment}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Branch</p>
              <p className="font-medium font-mono">{deployment.branch}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Created</p>
              <p className="font-medium">{new Date(deployment.created_at).toLocaleString()}</p>
            </div>
          </div>
        </Card>
      )}

      {/* Explanation Panel */}
      <DeploymentExplanationPanel
        deploymentId={deploymentId}
        isOpen={showExplanation}
        onClose={() => setShowExplanation(false)}
      />

      {/* Popup #1: Deployment Failed with Real Reason */}
      <AlertDialog open={showFailedPopup} onOpenChange={setShowFailedPopup}>
        <AlertDialogContent className="bg-background text-foreground border border-border max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-red-600 dark:text-red-500">
              <AlertCircle className="h-5 w-5" />
              Deployment Failed
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  Your deployment failed during the build step. Here is the exact error reported from the build logs:
                </p>
                <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-md text-red-600 dark:text-red-400 font-mono text-xs max-h-48 overflow-y-auto whitespace-pre-wrap break-words">
                  {deployment?.error_message ||
                    deployment?.error ||
                    logs
                      .filter((l) => l.level === "error")
                      .slice(-5)
                      .map((l) => l.message)
                      .join("\n") ||
                    "Build exited with an error. Inspect the build terminal below or open the AI Agent to diagnose."}
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction
              onClick={() => {
                setShowFailedPopup(false);
                if (typeof window !== "undefined") {
                  sessionStorage.setItem(`pxr_ack_fail_${deploymentId}`, "1");
                  const skipGuide = localStorage.getItem(AI_FIX_GUIDE_STORAGE_KEY) === "true";
                  if (!skipGuide) {
                    setShowAIFixOnboarding(true);
                  } else {
                    document
                      .getElementById("ai-fix-agent-card")
                      ?.scrollIntoView({ behavior: "smooth", block: "center" });
                  }
                }
              }}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              I Understand
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Popup #2: Fix with AI Agent Onboarding Guide */}
      <AIFixOnboardingModal
        open={showAIFixOnboarding}
        onOpenChange={setShowAIFixOnboarding}
        onStartFixing={() => {
          document
            .getElementById("ai-fix-agent-card")
            ?.scrollIntoView({ behavior: "smooth", block: "center" });
        }}
      />

    </div>
  );
}
