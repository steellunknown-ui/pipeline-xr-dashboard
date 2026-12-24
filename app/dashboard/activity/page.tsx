"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  FolderKanban,
  GitCommit,
  KeyRound,
  RefreshCw,
  Rocket,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { ActivityLog } from "@/lib/types/database";
import { getActivityLogs } from "../actions";

type ActivityFilter = "all" | "deployments" | "projects" | "rollbacks" | "security";

function formatExactDateTime(iso?: string) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function getRelative(iso?: string) {
  if (!iso) return "";
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function categorizeEvent(type: string): Exclude<ActivityFilter, "all"> | "other" {
  const lower = (type || "").toLowerCase();
  if (lower.includes("rollback")) return "rollbacks";
  if (lower.includes("deploy")) return "deployments";
  if (lower.includes("env") || lower.includes("otp") || lower.includes("secret") || lower.includes("security")) {
    return "security";
  }
  if (lower.includes("project")) return "projects";
  return "other";
}

function EventIcon({ type }: { type: string }) {
  const cat = categorizeEvent(type);
  const lower = type.toLowerCase();
  if (lower.includes("delete")) {
    return (
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400">
        <Trash2 className="h-4 w-4" />
      </div>
    );
  }
  switch (cat) {
    case "rollbacks":
      return (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-400">
          <RotateCcw className="h-4 w-4" />
        </div>
      );
    case "deployments":
      return (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-400">
          <Rocket className="h-4 w-4" />
        </div>
      );
    case "security":
      return (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-400">
          <KeyRound className="h-4 w-4" />
        </div>
      );
    case "projects":
      return (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
          <FolderKanban className="h-4 w-4" />
        </div>
      );
    default:
      return (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
          <GitCommit className="h-4 w-4" />
        </div>
      );
  }
}

export default function ActivityPage() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [search, setSearch] = useState("");

  async function fetchLogs() {
    setLoading(true);
    try {
      const result = await getActivityLogs(100);
      if (result.success) {
        setLogs(result.data || []);
      } else {
        toast.error(result.error || "Failed to fetch activity logs");
      }
    } catch {
      toast.error("Failed to fetch activity logs — please refresh.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchLogs();
  }, []);

  const counts = {
    all: logs.length,
    deployments: logs.filter((l) => categorizeEvent(l.event) === "deployments").length,
    projects: logs.filter((l) => categorizeEvent(l.event) === "projects").length,
    rollbacks: logs.filter((l) => categorizeEvent(l.event) === "rollbacks").length,
    security: logs.filter((l) => categorizeEvent(l.event) === "security").length,
  };

  const filteredLogs = logs.filter((log) => {
    if (filter !== "all" && categorizeEvent(log.event) !== filter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      log.event.toLowerCase().includes(q) ||
      (log.description || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-950 sm:text-2xl dark:text-white">
            Activity
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">
            Real-time audit trail of deployments, rollbacks, projects, and config updates.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={fetchLogs} className="h-9 w-fit">
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter activity by description or type…"
            className="h-9 bg-white pl-9 dark:bg-zinc-900"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {([
            { id: "all", label: "All" },
            { id: "deployments", label: "Deployments" },
            { id: "projects", label: "Projects" },
            { id: "rollbacks", label: "Rollbacks" },
            { id: "security", label: "Env & Security" },
          ] as const).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-zinc-950"
                    : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                )}
              >
                {tab.label}
                <span className="tabular-nums opacity-75">{counts[tab.id]}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Feed */}
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        {loading ? (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-5 py-4">
                <Skeleton className="h-8 w-8 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3 w-72" />
                </div>
                <Skeleton className="h-3 w-28" />
              </div>
            ))}
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Activity className="mb-2 h-6 w-6 text-zinc-300 dark:text-zinc-600" />
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              {logs.length === 0 ? "No activity recorded yet" : "No matching events"}
            </p>
            <p className="mt-0.5 text-xs text-zinc-400">
              {logs.length === 0
                ? "Actions like deploying, creating projects, or rolling back appear here."
                : "Try clearing your search or choosing another filter."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
            {filteredLogs.map((log, i) => (
              <motion.div
                key={log.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.02, 0.25), duration: 0.18 }}
                className="flex flex-col gap-2 px-5 py-3.5 transition-colors hover:bg-zinc-50 sm:flex-row sm:items-center sm:justify-between dark:hover:bg-zinc-800/40"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <EventIcon type={log.event} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                        {log.event.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] text-zinc-700 dark:text-zinc-300">
                      {log.description || "Workspace event recorded"}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 pl-11 text-left sm:pl-4 sm:text-right">
                  <p className="text-[11.5px] font-medium tabular-nums text-zinc-600 dark:text-zinc-300">
                    {formatExactDateTime(log.created_at)}
                  </p>
                  <p className="text-[10.5px] text-zinc-400">
                    {getRelative(log.created_at)}
                  </p>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
