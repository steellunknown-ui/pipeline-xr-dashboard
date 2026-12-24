"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FolderKanban,
  GitBranch,
  Github,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  Terminal,
  TrendingUp,
  XCircle,
  Zap,
} from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { getProjects, getDeployments } from "./actions";
import { supabase } from "@/lib/supabase-browser";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Project, DeploymentWithProject } from "@/lib/types/database";
import { DragDropUploader } from "@/components/deployment/DragDropUploader";
import { RollbackModal } from "@/components/deployment/RollbackModal";

const statusConfig = {
  success: {
    label: "Live",
    dot: "bg-emerald-500",
    pill: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-400",
  },
  failed: {
    label: "Failed",
    dot: "bg-red-500",
    pill: "border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-400",
  },
  building: {
    label: "Building",
    dot: "bg-blue-500 animate-pulse",
    pill: "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-400",
  },
  pending: {
    label: "Queued",
    dot: "bg-amber-500",
    pill: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-400",
  },
  cancelled: {
    label: "Cancelled",
    dot: "bg-zinc-400",
    pill: "border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400",
  },
};

function StatusBadge({ status }: { status: string }) {
  const cfg = statusConfig[status as keyof typeof statusConfig] ?? statusConfig.pending;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium",
        cfg.pill
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", cfg.dot)} />
      {cfg.label}
    </span>
  );
}

function timeAgo(date: string) {
  const diff = Date.now() - new Date(date).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function formatExactDateTime(date?: string) {
  if (!date) return "Unknown time";
  return new Date(date).toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

type DeployFilter = "all" | "passed" | "failed" | "active";

function WelcomeState({
  userName,
  onImport,
  onCreate,
  onDemo,
  demoLoading,
}: {
  userName: string;
  onImport: () => void;
  onCreate: () => void;
  onDemo: () => void;
  demoLoading: boolean;
}) {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-zinc-200 bg-white p-8 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Workspace Ready
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-zinc-950 sm:text-3xl dark:text-white">
            Welcome, {userName}. Ship your first project.
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
            Import any GitHub repository or drag and drop a full-stack folder directly below.
            Environment keys stay encrypted, builds stream live, and failed deployments can be
            auto-diagnosed safely.
          </p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <Button
              onClick={onImport}
              className="bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              <Github className="mr-2 h-4 w-4" />
              Import GitHub Repo
            </Button>
            <Button variant="outline" onClick={onCreate}>
              <Plus className="mr-2 h-4 w-4" />
              New Project
            </Button>
            <Button variant="outline" onClick={onDemo} disabled={demoLoading}>
              <Zap className="mr-2 h-4 w-4" />
              {demoLoading ? "Creating demo…" : "Try 60s Failed Build Demo"}
            </Button>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
              Instant Drag &amp; Drop Deploy
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Drop any Next.js, Vite + React, or static folder / .ZIP — node_modules is skipped
              automatically.
            </p>
          </div>
          <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 text-[11px] font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            Zero Config
          </span>
        </div>
        <DragDropUploader />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [deployments, setDeployments] = useState<DeploymentWithProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [userName, setUserName] = useState("there");
  const [demoLoading, setDemoLoading] = useState(false);
  const [deployFilter, setDeployFilter] = useState<DeployFilter>("all");
  const [rollbackTarget, setRollbackTarget] = useState<{
    id: string;
    mode: "self" | "previous";
  } | null>(null);

  const handleStartDemo = async () => {
    setDemoLoading(true);
    try {
      const res = await fetch("/api/demo/create", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error || "Failed to launch demo");
        return;
      }
      toast.success("Demo failed deployment ready! Opening AI diagnosis...");
      router.push(`/dashboard/deployments/${data.deploymentId}/logs`);
    } catch {
      toast.error("Failed to launch demo");
    } finally {
      setDemoLoading(false);
    }
  };

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        const name =
          user.user_metadata?.full_name?.split(" ")[0] ||
          user.user_metadata?.name?.split(" ")[0] ||
          user.email?.split("@")[0] ||
          "there";
        setUserName(name);
      }
    });
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [projectsRes, deploymentsRes] = await Promise.all([
        getProjects(),
        getDeployments(),
      ]);
      if (projectsRes.success) setProjects(projectsRes.data || []);
      if (deploymentsRes.success) setDeployments(deploymentsRes.data || []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      if (/unexpected response/i.test(msg)) {
        const retried = sessionStorage.getItem("pxr_action_reload");
        if (!retried) {
          sessionStorage.setItem("pxr_action_reload", "1");
          window.location.reload();
          return;
        }
        sessionStorage.removeItem("pxr_action_reload");
      }
      toast.error("Failed to load dashboard — please refresh the page.");
    } finally {
      setLoading(false);
    }
  };

  const totalProjects = projects.length;
  const totalDeploys = deployments.length;
  const successDeploys = deployments.filter((d) => d.status === "success").length;
  const failedDeploys = deployments.filter((d) => d.status === "failed").length;
  const activeDeploys = deployments.filter(
    (d) => d.status === "building" || d.status === "pending"
  ).length;
  const successRate = totalDeploys > 0 ? Math.round((successDeploys / totalDeploys) * 100) : 0;

  // Map project -> latest deployment id so older green versions offer "Restore"
  const latestDeployByProject = new Map<string, string>();
  for (const d of deployments) {
    if (d.project_id && !latestDeployByProject.has(d.project_id)) {
      latestDeployByProject.set(d.project_id, d.id);
    }
  }
  const hasSuccessByProject = new Set(
    deployments.filter((d) => d.status === "success").map((d) => d.project_id)
  );

  const filteredDeploys = deployments.filter((d) => {
    if (deployFilter === "passed") return d.status === "success";
    if (deployFilter === "failed") return d.status === "failed";
    if (deployFilter === "active") return d.status === "building" || d.status === "pending";
    return true;
  });
  const recentDeploys = filteredDeploys.slice(0, 8);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-12 w-72 rounded-xl" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-12">
          <Skeleton className="h-80 rounded-xl lg:col-span-7" />
          <Skeleton className="h-80 rounded-xl lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (totalProjects === 0) {
    return (
      <WelcomeState
        userName={userName}
        onImport={() => router.push("/dashboard/projects/github")}
        onCreate={() => router.push("/dashboard/projects")}
        onDemo={handleStartDemo}
        demoLoading={demoLoading}
      />
    );
  }

  const greeting =
    new Date().getHours() < 12
      ? "Good morning"
      : new Date().getHours() < 17
      ? "Good afternoon"
      : "Good evening";

  const stats = [
    {
      label: "Projects",
      value: totalProjects,
      sub: activeDeploys > 0 ? `${activeDeploys} deploying` : "All idle",
      icon: FolderKanban,
      href: "/dashboard/projects",
    },
    {
      label: "Deployments",
      value: totalDeploys,
      sub: `${successDeploys} live`,
      icon: Rocket,
      href: "/dashboard/deployments",
    },
    {
      label: "Success Rate",
      value: `${successRate}%`,
      sub: totalDeploys > 0 ? `${failedDeploys} failed` : "No deploys yet",
      icon: TrendingUp,
      href: "/dashboard/deployments",
    },
    {
      label: "Active Now",
      value: activeDeploys,
      sub: activeDeploys > 0 ? "Building" : "Queue clear",
      icon: Activity,
      href: "/dashboard/deployments",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-950 sm:text-2xl dark:text-white">
            {greeting}, {userName}
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">
            Monitor deployments, ship updates, and recover failed builds from one place.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => loadData()}
            title="Refresh"
            className="h-9 px-2.5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => router.push("/dashboard/projects/github")}
            className="h-9"
          >
            <Github className="mr-1.5 h-3.5 w-3.5" />
            Import Repo
          </Button>
          <Button
            size="sm"
            onClick={() => router.push("/dashboard/projects")}
            className="h-9 bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            New Project
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {stats.map((stat, i) => {
          const Icon = stat.icon;
          return (
            <motion.button
              key={stat.label}
              type="button"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04, duration: 0.2 }}
              onClick={() => router.push(stat.href)}
              className="group rounded-xl border border-zinc-200 bg-white p-4 text-left transition-all hover:border-zinc-300 hover:shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {stat.label}
                </span>
                <Icon className="h-4 w-4 text-zinc-400 transition-colors group-hover:text-zinc-900 dark:group-hover:text-white" />
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-bold tabular-nums tracking-tight text-zinc-950 dark:text-white">
                  {stat.value}
                </span>
                <span className="text-[11px] text-zinc-400">{stat.sub}</span>
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* Main 12-col Content Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Deploy Dropzone + Recent Deployments */}
        <div className="space-y-6 lg:col-span-7">
          {/* Instant Drag & Drop */}
          <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Instant Drag &amp; Drop Deploy
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Drop a Next.js, Vite + React, or static folder / .ZIP — node_modules is skipped.
                </p>
              </div>
              <span className="shrink-0 rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[10.5px] font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                Zero Config
              </span>
            </div>
            <DragDropUploader />
          </section>

          {/* Recent Deployments */}
          <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex flex-col gap-3 border-b border-zinc-100 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800">
              <div className="flex items-center gap-3">
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Recent Deployments
                </h2>
                <button
                  type="button"
                  onClick={() => router.push("/dashboard/deployments")}
                  className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
                >
                  View all
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1">
                {([
                  { id: "all", label: "All", count: totalDeploys },
                  { id: "passed", label: "Passed", count: successDeploys },
                  { id: "failed", label: "Failed", count: failedDeploys },
                  { id: "active", label: "Active", count: activeDeploys },
                ] as const).map((tab) => {
                  const active = deployFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setDeployFilter(tab.id)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                        active
                          ? tab.id === "passed"
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : tab.id === "failed"
                            ? "border-red-600 bg-red-600 text-white"
                            : "border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-zinc-950"
                          : "border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800"
                      )}
                    >
                      <span>{tab.label}</span>
                      <span className="tabular-nums opacity-75">{tab.count}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {recentDeploys.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Rocket className="mb-2 h-6 w-6 text-zinc-300 dark:text-zinc-600" />
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  {deployFilter === "all"
                    ? "No deployments yet"
                    : `No ${deployFilter} deployments`}
                </p>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {deployFilter === "all"
                    ? "Open a project or drop a folder above to launch your first build."
                    : "Switch tabs above to inspect other deployment statuses."}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                {recentDeploys.map((deploy) => {
                  const isOlderSuccess =
                    deploy.status === "success" &&
                    latestDeployByProject.get(deploy.project_id) !== deploy.id;
                  const canRollbackFailed =
                    deploy.status === "failed" &&
                    hasSuccessByProject.has(deploy.project_id);
                  return (
                    <div
                      key={deploy.id}
                      onClick={() => router.push(`/dashboard/deployments/${deploy.id}/logs`)}
                      className="group flex cursor-pointer items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
                            {(deploy as any).projects?.name ?? "Unnamed Project"}
                          </p>
                          <StatusBadge status={deploy.status} />
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                          <span className="inline-flex items-center gap-1 font-mono">
                            <GitBranch className="h-3 w-3" />
                            {deploy.branch || "main"}
                          </span>
                          <span>·</span>
                          <span className="tabular-nums">
                            {formatExactDateTime(deploy.created_at)}
                          </span>
                          <span className="text-zinc-400">({timeAgo(deploy.created_at)})</span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {(canRollbackFailed || isOlderSuccess) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRollbackTarget({
                                id: deploy.id,
                                mode: canRollbackFailed ? "previous" : "self",
                              });
                            }}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-700 transition-colors hover:border-zinc-400 hover:bg-zinc-100 hover:text-zinc-950 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                            title={
                              canRollbackFailed
                                ? "Roll back to last working version"
                                : "Restore this older working version"
                            }
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span className="hidden sm:inline">Rollback</span>
                          </button>
                        )}
                        {deploy.status === "success" && deploy.alias_url && (
                          <a
                            href={deploy.alias_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 dark:hover:bg-zinc-700 dark:hover:text-white"
                            title="Open live site"
                          >
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </a>
                        )}
                        <ArrowRight className="h-3.5 w-3.5 text-zinc-300 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-600 dark:text-zinc-600 dark:group-hover:text-zinc-300" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Projects List + Quick Actions */}
        <div className="space-y-6 lg:col-span-5">
          {/* Projects */}
          <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3.5 dark:border-zinc-800">
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                Your Projects
              </h2>
              <button
                type="button"
                onClick={() => router.push("/dashboard/projects")}
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
              >
                View all
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {projects.slice(0, 6).map((project) => {
                const lastDeploy = deployments.find((d) => d.project_id === project.id);
                return (
                  <div
                    key={project.id}
                    onClick={() => router.push(`/dashboard/projects/${project.id}`)}
                    className="group flex cursor-pointer items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-xs font-bold text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                        {project.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
                          {project.name}
                        </p>
                        <p className="truncate text-[11.5px] text-zinc-500 dark:text-zinc-400">
                          {(project as any).github_repo_full_name || "Uploaded archive"}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {lastDeploy ? (
                        <StatusBadge status={lastDeploy.status} />
                      ) : (
                        <span className="text-[11px] text-zinc-400">Draft</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Quick Actions */}
          <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="mb-3 text-sm font-semibold text-zinc-950 dark:text-white">
              Quick Actions
            </h2>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => router.push("/dashboard/projects/github")}
                className="flex w-full items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 text-left text-[13px] font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950/50 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <Github className="h-4 w-4 text-zinc-500" />
                <span>Browse &amp; import GitHub repositories</span>
                <ArrowRight className="ml-auto h-3.5 w-3.5 text-zinc-400" />
              </button>
              <button
                type="button"
                onClick={() => router.push("/dashboard/ai")}
                className="flex w-full items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 text-left text-[13px] font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950/50 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <Terminal className="h-4 w-4 text-zinc-500" />
                <span>Open XR DevOps AI Copilot</span>
                <ArrowRight className="ml-auto h-3.5 w-3.5 text-zinc-400" />
              </button>
              <button
                type="button"
                onClick={handleStartDemo}
                disabled={demoLoading}
                className="flex w-full items-center gap-3 rounded-lg border border-dashed border-zinc-300 bg-transparent px-3.5 py-2.5 text-left text-[13px] font-medium text-zinc-700 transition-colors hover:border-zinc-400 hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800/60"
              >
                <Zap className="h-4 w-4 text-zinc-500" />
                <span>
                  {demoLoading
                    ? "Creating demo sandbox…"
                    : "Try 60s demo: auto-fix a failed build"}
                </span>
                <ArrowRight className="ml-auto h-3.5 w-3.5 text-zinc-400" />
              </button>
            </div>
          </section>
        </div>
      </div>
      <RollbackModal
        open={Boolean(rollbackTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setRollbackTarget(null);
        }}
        deploymentId={rollbackTarget?.id || null}
        mode={rollbackTarget?.mode || "previous"}
      />
    </div>
  );
}
