"use client";

import { motion } from "framer-motion";
import {
  Activity,
  BookOpen,
  Bot,
  Lock,
  ShieldCheck,
  Terminal,
} from "lucide-react";

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const FEATURES = [
  {
    icon: ShieldCheck,
    title: "Live Security Advisory Upgrades",
    description:
      "Automatically detects vulnerable framework releases and resolves verified published versions from live advisories—syncing lockfiles cleanly with zero guesswork.",
    accent: "text-emerald-600 bg-emerald-50 border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-900/60 dark:text-emerald-400",
    span: "md:col-span-2",
  },
  {
    icon: Terminal,
    title: "Multi-Language Cloud Sandbox",
    description:
      "Deploy and verify JS/TS, Python (FastAPI, Flask, Django), Go, Ruby, Rust, and static sites in an isolated sandbox that auto-cleans after every check.",
    accent: "text-blue-600 bg-blue-50 border-blue-200 dark:bg-blue-950/40 dark:border-blue-900/60 dark:text-blue-400",
    span: "md:col-span-1",
  },
  {
    icon: BookOpen,
    title: "A-to-Z Failure Explainer",
    description:
      "Translates cryptic build logs into plain English with step-by-step cause traces, exact error lines, and a beginner jargon glossary.",
    accent: "text-indigo-600 bg-indigo-50 border-indigo-200 dark:bg-indigo-950/40 dark:border-indigo-900/60 dark:text-indigo-400",
    span: "md:col-span-1",
  },
  {
    icon: Bot,
    title: "Bring Your Own AI Key (BYOK)",
    description:
      "Use our built-in AI engine or connect your own OpenAI, Anthropic, Gemini, or other key with live connection testing and encrypted server storage.",
    accent: "text-amber-600 bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:border-amber-900/60 dark:text-amber-400",
    span: "md:col-span-2",
  },
  {
    icon: Lock,
    title: "AES-256-GCM Secret Vault",
    description:
      "Paste .env blocks or CSV exports—keys auto-split, encrypt at rest, sync securely, and stay locked behind Email OTP verification.",
    accent: "text-slate-700 bg-slate-100 border-slate-200 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200",
    span: "md:col-span-1",
  },
  {
    icon: Activity,
    title: "5-Stage Live Timeline & SSE Logs",
    description:
      "Track Queued → Unpack/Fetch → Install → Build → Live with real timestamps, copyable error lines, and instant post-deploy health checks.",
    accent: "text-blue-600 bg-blue-50 border-blue-200 dark:bg-blue-950/40 dark:border-blue-900/60 dark:text-blue-400",
    span: "md:col-span-2",
  },
];

export const FeaturesGrid = () => {
  return (
    <section id="features" className="relative overflow-x-hidden bg-white py-24 dark:bg-zinc-950">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.55, ease: EASE }}
          className="mx-auto max-w-2xl space-y-3 text-center"
        >
          <h2 className="text-3xl font-bold tracking-tight text-black dark:text-white sm:text-4xl">
            Built for real deployments
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 sm:text-base">
            Every feature exists to eliminate manual debugging while keeping your code and secrets protected.
          </p>
        </motion.div>

        <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-3">
          {FEATURES.map((feat, idx) => {
            const Icon = feat.icon;
            // Alternate directional entry: left cards from left, middle from bottom, right cards from right
            const entryInitial =
              idx === 0 || idx === 2 || idx === 4
                ? { opacity: 0, x: -50 }
                : idx === 1 || idx === 3 || idx === 5
                ? { opacity: 0, x: 50 }
                : { opacity: 0, y: 44 };
            // If a card is a single center slot or override bottom slide on middle pairs
            const animInitial =
              idx === 2 || idx === 5 ? { opacity: 0, y: 44 } : entryInitial;
            return (
              <motion.div
                key={feat.title}
                initial={animInitial}
                whileInView={{ opacity: 1, x: 0, y: 0 }}
                whileHover={{ y: -6, scale: 1.018 }}
                viewport={{ once: false, amount: 0.18 }}
                transition={{ duration: 0.52, delay: (idx % 2) * 0.06, ease: EASE }}
                className={`group cursor-default rounded-2xl border border-slate-200 bg-slate-50/60 p-6 transition-shadow duration-300 hover:border-blue-300/80 hover:bg-white hover:shadow-xl dark:border-zinc-800 dark:bg-zinc-900/50 dark:hover:border-blue-700/60 dark:hover:bg-zinc-900 dark:hover:shadow-black/50 ${feat.span}`}
              >
                <div
                  className={`mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl border ${feat.accent}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-black dark:text-white">
                  {feat.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {feat.description}
                </p>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
