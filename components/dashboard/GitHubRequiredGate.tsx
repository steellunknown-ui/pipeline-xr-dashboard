"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  GitBranch,
  Github,
  Loader2,
  Lock,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface GitHubRequiredGateProps {
  userEmail?: string | null;
}

export function GitHubRequiredGate({ userEmail }: GitHubRequiredGateProps) {
  const [connecting, setConnecting] = useState(false);

  async function handleConnectGitHub() {
    setConnecting(true);
    try {
      const res = await fetch("/api/github/link", { method: "POST" });
      const data = await res.json();

      if (data.error_code === "ALREADY_LINKED") {
        window.location.reload();
        return;
      }

      if (!res.ok || !data.success || !data.url) {
        toast.error(data.error || "Could not start GitHub connection.");
        setConnecting(false);
        return;
      }

      window.location.href = data.url;
    } catch {
      toast.error("Network error while connecting GitHub.");
      setConnecting(false);
    }
  }

  const benefits = [
    {
      icon: GitBranch,
      title: "Access all your repositories",
      desc: "View every repo sorted by latest update and import with one click.",
    },
    {
      icon: Sparkles,
      title: "AI Auto-Fix & diff previews",
      desc: "Diagnose failed builds, verify fixes in a sandbox, and push safely.",
    },
    {
      icon: Lock,
      title: "Encrypted & linked to your account",
      desc: "Your existing account stays active — GitHub is linked securely for repos only.",
    },
  ];

  return (
    <div className="flex min-h-[78vh] items-center justify-center px-4 py-10">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: "easeOut" }}
        className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-950 text-white shadow-sm dark:bg-white dark:text-zinc-950">
            <Github className="h-6 w-6" />
          </div>
          <span className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 text-[11px] font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            <CheckCircle2 className="h-3 w-3 text-emerald-500" />
            Required One-Time Setup
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
            Connect your GitHub account
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
            To unlock your Pipeline XR workspace, link GitHub to{" "}
            <span className="font-medium text-zinc-800 dark:text-zinc-200">
              {userEmail || "your account"}
            </span>
            . Once connected, you&apos;ll see all your projects and repositories just like signing
            in with GitHub.
          </p>
        </div>

        <div className="mb-6 space-y-3">
          {benefits.map((item) => (
            <div
              key={item.title}
              className="flex items-start gap-3 rounded-xl border border-zinc-100 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/50"
            >
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
                <item.icon className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
                  {item.title}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <Button
          type="button"
          onClick={handleConnectGitHub}
          disabled={connecting}
          className="h-11 w-full rounded-xl bg-zinc-950 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
        >
          {connecting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Redirecting to GitHub...
            </>
          ) : (
            <>
              <Github className="mr-2 h-4 w-4" />
              Connect GitHub Account
              <ArrowRight className="ml-2 h-4 w-4" />
            </>
          )}
        </Button>

        <p className="mt-4 text-center text-[11px] text-zinc-400">
          You can revoke access anytime from your GitHub application settings.
        </p>
      </motion.div>
    </div>
  );
}
