"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  Lock,
  Play,
  Rocket,
  ShieldCheck,
  Terminal,
  Wrench,
  XCircle,
} from "lucide-react";
import { supabase } from "@/lib/supabase-browser";

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface StagePreview {
  id: number;
  label: string;
  badge: string;
  tone: "red" | "amber" | "blue" | "emerald";
  title: string;
  subtitle: string;
  lines: Array<{ text: string; tone?: "muted" | "error" | "add" | "del" | "ok" | "info" }>;
}

const STAGES: StagePreview[] = [
  {
    id: 0,
    label: "1. Failed",
    badge: "Build Failed",
    tone: "red",
    title: "src/app/page.tsx",
    subtitle: "Detected compiler error from live SSE log stream",
    lines: [
      { text: "> npm run build", tone: "muted" },
      { text: "Collecting page data & running type checks...", tone: "muted" },
      { text: "src/app/page.tsx(99,9): error TS2322:", tone: "error" },
      { text: "Type 'string | 0' is not assignable to type 'number'.", tone: "error" },
      { text: "Build exited with code 1 — main branch untouched.", tone: "info" },
    ],
  },
  {
    id: 1,
    label: "2. AI Diff",
    badge: "Patch Ready",
    tone: "amber",
    title: "Self-Healing Diff Review",
    subtitle: "Confidence 96% • Waiting for your approval",
    lines: [
      { text: "@@ src/app/page.tsx:99 @@", tone: "info" },
      { text: "- const total: number = rawValue || 0;", tone: "del" },
      { text: "+ const total: number = Number(rawValue) || 0;", tone: "add" },
      { text: "Reason: Ensures numeric value matches type contract.", tone: "muted" },
      { text: "Next: Run isolated sandbox verification before saving.", tone: "info" },
    ],
  },
  {
    id: 2,
    label: "3. Sandbox",
    badge: "Build Passed",
    tone: "blue",
    title: "Isolated Sandbox Verification",
    subtitle: "Verified cleanly — production code untouched",
    lines: [
      { text: "[1/3] Applying patch inside isolated sandbox...", tone: "info" },
      { text: "[2/3] Running npm run build (production mode)...", tone: "muted" },
      { text: "✓ Compiled successfully in 4.1s", tone: "ok" },
      { text: "✓ Finished TypeScript type check with 0 errors", tone: "ok" },
      { text: "Ready to push to branch or update saved archive.", tone: "ok" },
    ],
  },
  {
    id: 3,
    label: "4. Live",
    badge: "Deployed",
    tone: "emerald",
    title: "my-nextjs-app.pipeline-xr.app",
    subtitle: "Smoke check HTTP 200 • All systems healthy",
    lines: [
      { text: "✓ Verified patch pushed safely (no force-push)", tone: "ok" },
      { text: "✓ Environment variables synced & encrypted", tone: "ok" },
      { text: "✓ Production bundle deployed in 23s", tone: "ok" },
      { text: "✓ HTTP Smoke Check: 200 OK (latency 48ms)", tone: "ok" },
      { text: "Live preview & 5-stage timeline ready.", tone: "info" },
    ],
  },
];

const TONE_BADGE: Record<StagePreview["tone"], string> = {
  red: "border-red-500/30 bg-red-500/15 text-red-300",
  amber: "border-amber-500/30 bg-amber-500/15 text-amber-300",
  blue: "border-blue-500/30 bg-blue-500/15 text-blue-300",
  emerald: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
};

export const Hero = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [activeStage, setActiveStage] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      setIsAuthenticated(!!user);
    });
  }, []);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      setActiveStage((prev) => (prev + 1) % STAGES.length);
    }, 3400);
    return () => clearInterval(timer);
  }, [paused]);

  const stage = STAGES[activeStage];

  return (
    <section
      id="hero-section"
      className="relative flex min-h-[92vh] w-full items-center overflow-hidden bg-gradient-to-b from-slate-50 via-white to-white pt-28 pb-16 text-zinc-950 dark:from-zinc-950 dark:via-zinc-950 dark:to-zinc-950 dark:text-white"
    >
      {/* Subtle Grid + Soft Ambient Lighting */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,#0f172a08_1px,transparent_1px),linear-gradient(to_bottom,#0f172a08_1px,transparent_1px)] dark:bg-[linear-gradient(to_right,#ffffff08_1px,transparent_1px),linear-gradient(to_bottom,#ffffff08_1px,transparent_1px)] bg-[size:32px_32px]" />
      <div className="pointer-events-none absolute left-1/2 top-0 h-[400px] w-[820px] -translate-x-1/2 rounded-full bg-blue-500/[0.08] blur-3xl dark:bg-blue-500/[0.12]" />

      <div className="relative z-10 mx-auto w-full max-w-7xl px-5 sm:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          {/* LEFT: Crisp Black (Light) / White (Dark) Text */}
          <div className="space-y-6 lg:col-span-6">
            <motion.h1
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.04, ease: EASE }}
              className="text-4xl font-bold leading-[1.08] tracking-tight text-black dark:text-white sm:text-5xl lg:text-[3.5rem]"
            >
              Deploy in seconds.
              <br />
              When builds break, AI fixes them.
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.14, ease: EASE }}
              className="max-w-xl text-base leading-relaxed text-zinc-700 dark:text-zinc-300 sm:text-lg"
            >
              Connect GitHub or drop a project folder with zero hosting tokens. Pipeline XR streams live
              logs, detects code errors &amp; security advisories, verifies fixes in an isolated sandbox,
              and ships only after you approve.
            </motion.p>

            {/* CTAs */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.22, ease: EASE }}
              className="flex flex-wrap items-center gap-3 pt-1"
            >
              <Link
                href={isAuthenticated ? "/dashboard" : "/signup"}
                className="group inline-flex items-center gap-2 rounded-xl bg-black px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-black/15 transition-colors hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200"
              >
                {isAuthenticated ? "Open Dashboard" : "Start Deploying Free"}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>

              <a
                href="#interactive-demo"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-900 shadow-sm transition-colors hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800"
              >
                <Play className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                See How It Works
              </a>
            </motion.div>

            {/* Trust Strip */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.6, delay: 0.34, ease: EASE }}
              className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 text-xs font-medium text-zinc-600 dark:text-zinc-400"
            >
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                No Hosting Tokens Needed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                AES-256-GCM Secret Vault
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Zero Force-Pushes
              </span>
            </motion.div>
          </div>

          {/* RIGHT: Live Animated Self-Healing Card */}
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.65, delay: 0.16, ease: EASE }}
            className="lg:col-span-6"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
          >
            <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 shadow-2xl shadow-slate-900/20">
              <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/80 px-4 py-3">
                <div className="flex items-center gap-2">
                  <div className="flex gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-red-500/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/80" />
                  </div>
                  <span className="ml-2 inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-400">
                    <Terminal className="h-3 w-3" />
                    pipeline-xr / self-healing-loop
                  </span>
                </div>

                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${TONE_BADGE[stage.tone]}`}
                >
                  {stage.tone === "red" && <XCircle className="h-3 w-3" />}
                  {stage.tone === "emerald" && <CheckCircle2 className="h-3 w-3" />}
                  {stage.tone === "blue" && <Rocket className="h-3 w-3" />}
                  {stage.tone === "amber" && <Wrench className="h-3 w-3" />}
                  {stage.badge}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1 border-b border-slate-800 bg-slate-900/40 p-1.5">
                {STAGES.map((st) => {
                  const isActive = st.id === activeStage;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setActiveStage(st.id)}
                      className={`relative rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                        isActive ? "text-white" : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="hero-stage-pill"
                          transition={{ duration: 0.3, ease: EASE }}
                          className="absolute inset-0 rounded-lg bg-white/10 ring-1 ring-white/15"
                        />
                      )}
                      <span className="relative z-10">{st.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="min-h-[268px] p-5">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={stage.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.28, ease: EASE }}
                    className="space-y-4"
                  >
                    <div>
                      <p className="font-mono text-xs font-semibold text-blue-300">{stage.title}</p>
                      <p className="mt-0.5 text-xs text-slate-400">{stage.subtitle}</p>
                    </div>

                    <div className="space-y-1.5 rounded-xl border border-slate-800/90 bg-black/60 p-4 font-mono text-[12px] leading-relaxed">
                      {stage.lines.map((line, i) => (
                        <motion.div
                          key={i}
                          initial={{ opacity: 0, x: -6 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.25, delay: i * 0.05, ease: EASE }}
                          className={
                            line.tone === "error"
                              ? "text-red-400"
                              : line.tone === "add"
                              ? "rounded bg-emerald-500/15 px-1.5 text-emerald-300"
                              : line.tone === "del"
                              ? "rounded bg-red-500/15 px-1.5 text-red-300"
                              : line.tone === "ok"
                              ? "text-emerald-400"
                              : line.tone === "info"
                              ? "text-blue-300"
                              : "text-slate-400"
                          }
                        >
                          {line.text}
                        </motion.div>
                      ))}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

              <div className="h-1 w-full bg-slate-900">
                <motion.div
                  key={`${activeStage}-${paused}`}
                  initial={{ width: "0%" }}
                  animate={{ width: "100%" }}
                  transition={{ duration: paused ? 0 : 3.4, ease: "linear" }}
                  className="h-full bg-gradient-to-r from-blue-500 via-indigo-400 to-emerald-400"
                />
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
};
