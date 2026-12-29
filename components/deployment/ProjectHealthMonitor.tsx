"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import {
  Activity,
  Zap,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  Check,
  X,
} from "lucide-react";
import { pingWebsite, getPageSpeedScore, getSecurityAudit } from "@/app/dashboard/actions/health";
import type { SecurityAuditResult } from "@/lib/security-headers-audit";
import { Skeleton } from "@/components/ui/skeleton";

interface ProjectHealthMonitorProps {
  url: string;
}

function ScoreTile({
  label,
  score,
  isLoading,
}: {
  label: string;
  score: number | null;
  isLoading: boolean;
}) {
  const tone =
    score === null
      ? "text-muted-foreground"
      : score >= 90
      ? "text-emerald-600 dark:text-emerald-400"
      : score >= 70
      ? "text-amber-600 dark:text-amber-400"
      : "text-red-500";
  const barTone =
    score === null
      ? "bg-muted"
      : score >= 90
      ? "bg-emerald-500"
      : score >= 70
      ? "bg-amber-500"
      : "bg-red-500";

  return (
    <div className="rounded-lg border border-border/70 bg-muted/25 px-2.5 py-2">
      <div className="flex items-center justify-between gap-1 mb-1">
        <span className="text-[11px] font-medium text-muted-foreground truncate">
          {label}
        </span>
        {isLoading ? (
          <Skeleton className="h-4 w-7" />
        ) : (
          <span className={`text-sm font-bold tabular-nums leading-none ${tone}`}>
            {score !== null ? score : "—"}
          </span>
        )}
      </div>
      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
        {isLoading ? (
          <div className="h-full w-full bg-indigo-500/40 animate-pulse" />
        ) : (
          <div
            className={`h-full transition-all duration-700 ${barTone}`}
            style={{ width: `${score ?? 0}%` }}
          />
        )}
      </div>
    </div>
  );
}

export function ProjectHealthMonitor({ url }: ProjectHealthMonitorProps) {
  const [responseTime, setResponseTime] = useState<number | null>(null);
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const [isProtected, setIsProtected] = useState<boolean>(false);
  const [uptime, setUptime] = useState<number>(100);

  const [performanceScore, setPerformanceScore] = useState<number | null>(null);
  const [seoScore, setSeoScore] = useState<number | null>(null);
  const [accessibilityScore, setAccessibilityScore] = useState<number | null>(null);
  const [auditSource, setAuditSource] = useState<"lighthouse" | "live-audit" | null>(null);
  const [isLoadingScore, setIsLoadingScore] = useState(true);
  const [auditError, setAuditError] = useState<string | null>(null);

  const [securityAudit, setSecurityAudit] = useState<SecurityAuditResult | null>(null);
  const [isLoadingSecurity, setIsLoadingSecurity] = useState(true);
  const [showSecurityDetails, setShowSecurityDetails] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function checkPing() {
      const result = await pingWebsite(url);
      if (!isMounted) return;

      if (result.success) {
        if (result.status === 401) {
          setIsProtected(true);
          setIsOnline(false);
          setResponseTime(result.responseTime!);
          setUptime((prev) => Math.min(100, prev + 0.1));
        } else {
          setIsProtected(false);
          setIsOnline(result.ok);
          setResponseTime(result.responseTime!);
          setUptime((prev) => (result.ok ? Math.min(100, prev + 0.1) : Math.max(0, prev - 1.5)));
        }
      } else {
        setIsProtected(false);
        setIsOnline(false);
        setUptime((prev) => Math.max(0, prev - 1.5));
      }
    }

    checkPing();
    const interval = setInterval(checkPing, 30000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [url]);

  useEffect(() => {
    let isMounted = true;

    async function fetchAudits() {
      setIsLoadingScore(true);
      setIsLoadingSecurity(true);

      const [scoreRes, secRes] = await Promise.all([
        getPageSpeedScore(url),
        getSecurityAudit(url),
      ]);
      if (!isMounted) return;

      if (scoreRes.success) {
        setPerformanceScore(scoreRes.score);
        setSeoScore(scoreRes.seoScore ?? null);
        setAccessibilityScore(scoreRes.accessibilityScore ?? null);
        setAuditSource(scoreRes.source);
        setAuditError(null);
      } else {
        setPerformanceScore(null);
        setSeoScore(null);
        setAccessibilityScore(null);
        setAuditSource(null);
        setAuditError("Audit temporarily unavailable");
      }
      setIsLoadingScore(false);

      if (secRes.success) {
        setSecurityAudit(secRes.audit);
      } else {
        setSecurityAudit(null);
      }
      setIsLoadingSecurity(false);
    }

    fetchAudits();
    return () => {
      isMounted = false;
    };
  }, [url]);

  const secTone = !securityAudit
    ? "text-muted-foreground"
    : securityAudit.grade === "A+" || securityAudit.grade === "A"
    ? "text-emerald-600 dark:text-emerald-400"
    : securityAudit.grade === "B" || securityAudit.grade === "C"
    ? "text-amber-600 dark:text-amber-400"
    : "text-red-500";
  const secBarTone = !securityAudit
    ? "bg-muted"
    : securityAudit.grade === "A+" || securityAudit.grade === "A"
    ? "bg-emerald-500"
    : securityAudit.grade === "B" || securityAudit.grade === "C"
    ? "bg-amber-500"
    : "bg-red-500";

  return (
    <Card className="border-border bg-card text-card-foreground dark:border-zinc-800 dark:bg-black dark:text-white overflow-hidden">
      <CardContent className="p-3.5 space-y-3">
        {/* Compact Header Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Activity className="w-4 h-4 text-indigo-500 dark:text-indigo-400 shrink-0" />
            <h3 className="text-sm font-semibold tracking-tight truncate">
              Health &amp; Security
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {responseTime !== null && (
              <span
                className={`inline-flex items-center gap-0.5 text-xs font-bold tabular-nums ${
                  responseTime < 300
                    ? "text-emerald-600 dark:text-emerald-400"
                    : responseTime < 1000
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-red-500"
                }`}
              >
                <Zap className="w-3 h-3" />
                {responseTime}ms
              </span>
            )}
            {isOnline === null && !isProtected ? (
              <Skeleton className="h-5 w-14 rounded-full" />
            ) : isProtected ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 px-2 py-0.5 text-[11px] font-semibold">
                <ShieldCheck className="w-3 h-3" /> Protected
              </span>
            ) : isOnline ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold">
                <CheckCircle2 className="w-3 h-3" /> Online
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-500/10 text-red-500 border border-red-500/20 px-2 py-0.5 text-[11px] font-semibold">
                <AlertTriangle className="w-3 h-3" /> Offline
              </span>
            )}
          </div>
        </div>

        {/* Thin Full-Width Uptime Bar */}
        <div className="space-y-1">
          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
            <div
              className={`h-full transition-all duration-700 ${
                isProtected ? "bg-amber-500" : isOnline ? "bg-emerald-500" : "bg-red-500"
              }`}
              style={{ width: `${uptime}%` }}
            />
          </div>
          {isProtected && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400">
              Deployment protection is ON in project settings.
            </p>
          )}
        </div>

        {/* Compact Edge-to-Edge 4-Column Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <ScoreTile label="Perf" score={performanceScore} isLoading={isLoadingScore} />
          <ScoreTile label="Access" score={accessibilityScore} isLoading={isLoadingScore} />
          <ScoreTile label="SEO" score={seoScore} isLoading={isLoadingScore} />
          <button
            type="button"
            onClick={() => securityAudit && setShowSecurityDetails((v) => !v)}
            className="text-left rounded-lg border border-border/70 bg-muted/25 px-2.5 py-2 hover:bg-muted/50 transition-colors cursor-pointer"
            title="Toggle security headers breakdown"
          >
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className="text-[11px] font-medium text-muted-foreground inline-flex items-center gap-0.5 truncate">
                Security
                {securityAudit &&
                  (showSecurityDetails ? (
                    <ChevronUp className="w-3 h-3 shrink-0" />
                  ) : (
                    <ChevronDown className="w-3 h-3 shrink-0" />
                  ))}
              </span>
              {isLoadingSecurity ? (
                <Skeleton className="h-4 w-6" />
              ) : (
                <span className={`text-sm font-bold leading-none ${secTone}`}>
                  {securityAudit ? securityAudit.grade : "—"}
                </span>
              )}
            </div>
            <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
              {isLoadingSecurity ? (
                <div className="h-full w-full bg-indigo-500/40 animate-pulse" />
              ) : (
                <div
                  className={`h-full transition-all duration-700 ${secBarTone}`}
                  style={{ width: `${securityAudit?.score ?? 0}%` }}
                />
              )}
            </div>
          </button>
        </div>

        {/* Suspicious Payload Alert (only shown if genuinely detected) */}
        {securityAudit && securityAudit.suspiciousSignals.length > 0 && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-500 flex items-start gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{securityAudit.suspiciousSignals.join(" · ")}</span>
          </div>
        )}

        {/* Expandable Real Security Headers Checklist */}
        {showSecurityDetails && securityAudit && (
          <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
            {securityAudit.checks.map((chk) => (
              <div
                key={chk.key}
                className="flex items-center justify-between gap-2 min-w-0"
                title={chk.detail}
              >
                <span className="truncate text-foreground/90 font-medium">{chk.label}</span>
                {chk.passed ? (
                  <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 shrink-0">
                    <Check className="w-3 h-3" /> OK
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400 shrink-0">
                    <X className="w-3 h-3" /> Missing
                  </span>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Minimal Footer */}
        <div className="flex items-center justify-between pt-2 border-t border-border/60 text-[11px] text-muted-foreground">
          <span className="truncate">
            {isLoadingScore
              ? "Running live audit…"
              : auditError
              ? auditError
              : auditSource === "lighthouse"
              ? "Lighthouse + header scan"
              : "Live HTTP & header audit"}
            {securityAudit ? ` · ${securityAudit.passedCount}/${securityAudit.totalCount} headers` : ""}
          </span>
          <span className="inline-flex items-center gap-1 shrink-0 ml-2">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Live
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
