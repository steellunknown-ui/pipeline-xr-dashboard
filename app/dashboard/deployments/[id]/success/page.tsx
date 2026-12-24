"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase-browser";
import { runSmokeCheck } from "@/app/dashboard/actions/health";
import { ProjectHealthMonitor } from "@/components/deployment/ProjectHealthMonitor";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { GradientBar } from "@/components/ui/gradient-bar";
import {
  CheckCircle2,
  ExternalLink,
  Copy,
  ArrowLeft,
  GitBranch,
  Globe,
  ShieldCheck,
  Terminal,
  RefreshCw,
  FolderKanban,
  Activity,
} from "lucide-react";
import { toast } from "sonner";

interface SmokeCheckResult {
  success: boolean;
  https: boolean;
  status: number;
  ok: boolean;
  latencyMs: number | null;
  pageTitle?: string | null;
  contentType?: string;
  error?: string;
}

export default function DeploymentSuccessPage() {
  const params = useParams();
  const router = useRouter();
  const deploymentId = params.id as string;

  const [loading, setLoading] = useState(true);
  const [deployment, setDeployment] = useState<any>(null);
  const [successIntel, setSuccessIntel] = useState<any>(null);
  const [smoke, setSmoke] = useState<SmokeCheckResult | null>(null);
  const [runningSmoke, setRunningSmoke] = useState(false);

  useEffect(() => {
    loadSuccessData();
  }, [deploymentId]);

  async function loadSuccessData() {
    setLoading(true);
    try {
      const { data: dep, error } = await supabase
        .from("deployments")
        .select("*, projects(id, name, github_repo_url, production_alias_url)")
        .eq("id", deploymentId)
        .single();

      if (error || !dep) {
        toast.error("Deployment not found");
        router.push("/dashboard/deployments");
        return;
      }

      setDeployment(dep);

      const liveUrl =
        dep.alias_url || dep.deployment_url || dep.projects?.production_alias_url || null;

      if (liveUrl) {
        setRunningSmoke(true);
        runSmokeCheck(liveUrl)
          .then((res) => setSmoke(res))
          .finally(() => setRunningSmoke(false));
      }

      const intelRes = await fetch(`/api/deployments/${deploymentId}/success`);
      if (intelRes.ok) {
        const intel = await intelRes.json();
        if (intel.success) setSuccessIntel(intel);
      }
    } finally {
      setLoading(false);
    }
  }

  const liveUrl: string | null =
    deployment?.alias_url ||
    deployment?.deployment_url ||
    deployment?.projects?.production_alias_url ||
    null;

  const previewImage: string | null =
    deployment?.preview_image_url ||
    (liveUrl
      ? `https://api.microlink.io/?url=${encodeURIComponent(
        liveUrl
      )}&screenshot=true&meta=false&embed=screenshot.url`
      : null);

  function copyUrl() {
    if (!liveUrl) return;
    navigator.clipboard.writeText(liveUrl);
    toast.success("Live URL copied to clipboard");
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full rounded-xl" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Skeleton className="h-96 lg:col-span-2 rounded-xl" />
          <Skeleton className="h-96 rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <GradientBar />

      {/* Top Success Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.push(`/dashboard/deployments/${deploymentId}/logs`)}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <CheckCircle2 className="h-6 w-6 text-green-500" />
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                {deployment?.projects?.name || "Project"} is Live!
              </h1>
              <Badge className="bg-green-500/15 text-green-500 border-green-500/30">
                Production Ready
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground mt-1 flex items-center gap-3 flex-wrap">
              <span className="inline-flex items-center gap-1">
                <GitBranch className="h-3.5 w-3.5" /> {deployment?.branch || "main"}
              </span>
              {deployment?.commit_sha && (
                <span className="font-mono text-xs">{deployment.commit_sha.slice(0, 7)}</span>
              )}
              <span>• {deployment?.environment || "production"}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href={`/dashboard/deployments/${deploymentId}/logs`}>
            <Button variant="outline" size="sm" className="gap-1.5">
              <Terminal className="h-4 w-4" /> Build Logs
            </Button>
          </Link>
          {deployment?.project_id && (
            <Link href={`/dashboard/projects/${deployment.project_id}`}>
              <Button variant="outline" size="sm" className="gap-1.5">
                <FolderKanban className="h-4 w-4" /> Project Overview
              </Button>
            </Link>
          )}
          {liveUrl && (
            <Button asChild size="sm" className="gap-1.5 bg-green-600 hover:bg-green-700 text-white">
              <a href={liveUrl} target="_blank" rel="noopener noreferrer">
                Visit Live Site <ExternalLink className="h-4 w-4" />
              </a>
            </Button>
          )}
        </div>
      </div>

      {/* Main Grid: Screenshot Preview + Performance Monitor */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Live URL + Homepage Screenshot + Smoke Check */}
        <div className="lg:col-span-2 space-y-6">
          <Card className="overflow-hidden border-border bg-card text-card-foreground dark:border-zinc-800 dark:bg-black dark:text-white">
            <CardHeader className="border-b border-border bg-muted/40 dark:border-zinc-800 dark:bg-zinc-950 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-card-foreground dark:text-white flex items-center gap-2">
                  <Globe className="h-4 w-4 text-green-500 dark:text-green-400" />
                  Homepage Preview
                </CardTitle>
                <CardDescription>
                  Live screenshot captured from your deployed URL
                </CardDescription>
              </div>
              {liveUrl && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={copyUrl}
                  className="gap-1.5"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy URL
                </Button>
              )}
            </CardHeader>
            <CardContent className="p-0">
              <div className="w-full aspect-[16/9] bg-muted dark:bg-zinc-900 flex items-center justify-center relative">
                {previewImage ? (
                  <img
                    src={previewImage}
                    alt={`${deployment?.projects?.name || "App"} Homepage Screenshot`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">Live URL is still propagating...</p>
                )}
              </div>
              <div className="p-4 bg-muted/40 dark:bg-zinc-950 border-t border-border dark:border-zinc-800 flex items-center justify-between gap-4">
                {liveUrl ? (
                  <a
                    href={liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-sm text-blue-600 dark:text-blue-400 hover:underline truncate flex items-center gap-1.5"
                  >
                    <ExternalLink className="h-3.5 w-3.5 flex-shrink-0" />
                    {liveUrl}
                  </a>
                ) : (
                  <span className="text-sm text-muted-foreground italic">Waiting for live URL...</span>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Post-Deploy HTTP Smoke Check */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-green-500" />
                  Post-Deploy Route Smoke Check
                </CardTitle>
                <CardDescription>
                  Automated verification that your live homepage responds cleanly over HTTPS
                </CardDescription>
              </div>
              {liveUrl && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={runningSmoke}
                  onClick={() => {
                    setRunningSmoke(true);
                    runSmokeCheck(liveUrl)
                      .then(setSmoke)
                      .finally(() => setRunningSmoke(false));
                  }}
                >
                  <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${runningSmoke ? "animate-spin" : ""}`} />
                  Re-check
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {runningSmoke && !smoke ? (
                <p className="text-sm text-muted-foreground">Running HTTP health &amp; TLS check...</p>
              ) : smoke ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                  <div className="p-3 rounded-lg border bg-muted/30">
                    <p className="text-xs text-muted-foreground">HTTP Status</p>
                    <p className={`text-lg font-bold ${smoke.ok ? "text-green-500" : "text-red-500"}`}>
                      {smoke.status || "ERR"}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg border bg-muted/30">
                    <p className="text-xs text-muted-foreground">Response Time</p>
                    <p className="text-lg font-bold">
                      {smoke.latencyMs !== null ? `${smoke.latencyMs}ms` : "N/A"}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg border bg-muted/30">
                    <p className="text-xs text-muted-foreground">HTTPS / TLS</p>
                    <p className="text-lg font-bold text-green-500">
                      {smoke.https ? "Active" : "HTTP"}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg border bg-muted/30">
                    <p className="text-xs text-muted-foreground">Detected Title</p>
                    <p className="text-sm font-semibold truncate">
                      {smoke.pageTitle || "Rendered OK"}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No live URL available yet to smoke-test.</p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Real-Time Health & Lighthouse Performance */}
        <div className="space-y-6">
          {liveUrl ? (
            <ProjectHealthMonitor url={liveUrl} />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Activity className="h-5 w-5" /> Performance Monitor
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                Performance &amp; Lighthouse metrics will load automatically once the deployment URL is assigned.
              </CardContent>
            </Card>
          )}

          {successIntel?.summary && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Deployment Intelligence</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm text-muted-foreground">
                <p className="text-foreground font-medium">
                  {successIntel.summary.headline || "Deployment completed cleanly."}
                </p>
                {successIntel.analysis?.buildDurationSeconds && (
                  <p>Build Duration: {successIntel.analysis.buildDurationSeconds}s</p>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
