"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  FileArchive,
  Github,
  Loader2,
  XCircle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface TimelineStage {
  key: string;
  name: string;
  status: "completed" | "active" | "failed" | "pending";
  detail?: string;
  timestamp?: string | null;
  durationSeconds?: number | null;
}

interface TimelineData {
  success: boolean;
  deploymentId?: string;
  status?: string;
  source?: string;
  framework?: string | null;
  branch?: string | null;
  elapsedSeconds?: number | null;
  totalLogLines?: number;
  errorLogLines?: number;
  stages?: TimelineStage[];
  error?: string;
}

interface DeploymentTimelineProps {
  deploymentId: string;
  status?: string;
}

function formatDuration(seconds?: number | null): string {
  if (seconds === null || seconds === undefined) return "";
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${s}s`;
}

function formatTime(iso?: string | null): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "";
  }
}

export function DeploymentTimeline({ deploymentId, status }: DeploymentTimelineProps) {
  const [timeline, setTimeline] = useState<TimelineData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch(`/api/deployments/${deploymentId}/timeline`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (active) setTimeline(data);
      } catch {
        if (active) setTimeline({ success: false, error: "Failed to load timeline" });
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [deploymentId, status]);

  if (loading) {
    return (
      <Card>
        <CardHeader className="py-4">
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-4 w-4 text-primary" />
            Deployment Timeline
          </CardTitle>
        </CardHeader>
        <CardContent className="pb-5">
          <div className="flex items-center justify-center py-6 text-muted-foreground text-sm gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading timeline stages...
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!timeline?.success || !timeline.stages?.length) {
    return null;
  }

  return (
    <Card>
      <CardHeader className="py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-4 w-4 text-primary" />
            Deployment Timeline
          </CardTitle>

          <div className="flex flex-wrap items-center gap-2">
            {timeline.source && (
              <Badge variant="outline" className="gap-1 text-xs font-normal">
                {timeline.source === "zip" ? (
                  <>
                    <FileArchive className="h-3 w-3" /> Drag &amp; Drop
                  </>
                ) : (
                  <>
                    <Github className="h-3 w-3" /> GitHub
                  </>
                )}
              </Badge>
            )}
            {timeline.framework && (
              <Badge variant="outline" className="text-[11px] uppercase">
                {timeline.framework}
              </Badge>
            )}
            {timeline.branch && (
              <Badge variant="secondary" className="font-mono text-[11px]">
                {timeline.branch}
              </Badge>
            )}
            {timeline.elapsedSeconds !== null && timeline.elapsedSeconds !== undefined && (
              <Badge variant="secondary" className="text-xs">
                Total: {formatDuration(timeline.elapsedSeconds)}
              </Badge>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="pb-5">
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
          {timeline.stages.map((stage) => {
            const isDone = stage.status === "completed";
            const isFail = stage.status === "failed";
            const isActive = stage.status === "active";

            return (
              <div
                key={stage.key}
                className={`rounded-xl border p-3 space-y-1.5 transition-colors ${
                  isFail
                    ? "border-red-300 bg-red-50/70 dark:border-red-900/60 dark:bg-red-950/20"
                    : isDone
                    ? "border-emerald-200 bg-emerald-50/40 dark:border-emerald-900/50 dark:bg-emerald-950/15"
                    : isActive
                    ? "border-blue-300 bg-blue-50/60 dark:border-blue-900/60 dark:bg-blue-950/20"
                    : "border-border bg-muted/20"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {isDone && <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />}
                    {isFail && <XCircle className="h-4 w-4 text-red-600 shrink-0" />}
                    {isActive && <Loader2 className="h-4 w-4 text-blue-600 animate-spin shrink-0" />}
                    {stage.status === "pending" && (
                      <div className="h-3.5 w-3.5 rounded-full border-2 border-muted-foreground/40 shrink-0" />
                    )}
                    <span className="text-xs font-semibold text-foreground truncate">
                      {stage.name}
                    </span>
                  </div>
                  {stage.durationSeconds !== null && stage.durationSeconds !== undefined && (
                    <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                      {formatDuration(stage.durationSeconds)}
                    </span>
                  )}
                </div>

                {stage.detail && (
                  <p className="text-[11px] text-muted-foreground leading-snug line-clamp-2">
                    {stage.detail}
                  </p>
                )}

                {stage.timestamp && (
                  <p className="text-[10px] font-mono text-muted-foreground/80">
                    {formatTime(stage.timestamp)}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
