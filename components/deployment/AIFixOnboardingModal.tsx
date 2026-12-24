"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  GitPullRequest,
  Lock,
  Play,
  Rocket,
  Sparkles,
  Terminal,
} from "lucide-react";

export const AI_FIX_GUIDE_STORAGE_KEY = "pxr_skip_ai_fix_guide";

interface AIFixOnboardingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onStartFixing?: () => void;
}

const SLIDES = [
  {
    id: 0,
    icon: Lock,
    badge: "Step 1 · Permission & Diagnosis",
    title: "AI Reads Failure Logs & Asks Repo Consent",
    description:
      "First, grant read permission so the Pipeline XR AI Agent can inspect your live build logs and read only the broken file from your repository.",
    preview: (
      <div className="rounded-xl border border-border bg-muted/50 dark:bg-zinc-950 p-4 font-mono text-xs space-y-2">
        <div className="text-emerald-600 dark:text-emerald-400">🔐 GitHub repository read permission verified</div>
        <div className="text-muted-foreground">🔍 Scanning TypeScript &amp; Next.js build logs...</div>
        <div className="text-amber-600 dark:text-amber-400">📂 Pinpointed: src/app/page.tsx:77</div>
      </div>
    ),
  },
  {
    id: 1,
    icon: Terminal,
    badge: "Step 2 · Isolated Sandbox",
    title: "Tests `npm run build` Safely in a Sandbox",
    description:
      "Before touching your `main` branch, the AI copies your repo into an isolated build sandbox, applies the fix locally, and runs real `npm run build`. If more errors appear, AI fixes them one by one.",
    preview: (
      <div className="rounded-xl border border-border bg-muted/50 dark:bg-zinc-950 p-4 font-mono text-xs space-y-1.5">
        <div className="text-muted-foreground">🧪 Preparing isolated Sandbox (main untouched)...</div>
        <div className="text-blue-600 dark:text-blue-400">⚙️ Running `npm run build` in sandbox...</div>
        <div className="text-emerald-600 dark:text-emerald-400 font-semibold">✅ Sandbox `npm run build` PASSED cleanly!</div>
      </div>
    ),
  },
  {
    id: 2,
    icon: GitPullRequest,
    badge: "Step 3 · Review, Merge & Pull",
    title: "Review Before/After Diff & Push or Merge PR",
    description:
      "Inspect the exact Before vs After diff. Choose Direct Push to `main` (auto-reconciling fast-forward changes) or Open & Auto-Merge a Pull Request, plus copyable `git pull` sync commands.",
    preview: (
      <div className="rounded-xl border border-border bg-muted/50 dark:bg-zinc-950 p-4 font-mono text-xs space-y-1.5">
        <div className="text-red-500">- {"{ role: \"assistant\", content, modelUsed }"}</div>
        <div className="text-emerald-600 dark:text-emerald-400">+ interface ChatMessage {"{ modelUsed?: string }"}</div>
        <div className="text-muted-foreground pt-1">🔀 Merge PR or Push directly → `git pull origin main`</div>
      </div>
    ),
  },
  {
    id: 3,
    icon: Rocket,
    badge: "Step 4 · Push Logs & Redeploy",
    title: "Confirm Push Logs & Click Redeploy",
    description:
      "Watch live push confirmation (`We are pushing your code` → `Pushed to main branch`), then click the Redeploy button to stream your passing production build.",
    preview: (
      <div className="rounded-xl border border-border bg-muted/50 dark:bg-zinc-950 p-4 font-mono text-xs space-y-1.5">
        <div className="text-muted-foreground">🚀 We are pushing your code to `main`...</div>
        <div className="text-emerald-600 dark:text-emerald-400">✅ Code pushed to `main` cleanly!</div>
        <div className="inline-flex items-center gap-1.5 mt-1 rounded-md bg-emerald-600 px-2.5 py-1 text-white">
          <Play className="w-3 h-3" /> Redeploy Project
        </div>
      </div>
    ),
  },
];

export function AIFixOnboardingModal({
  open,
  onOpenChange,
  onStartFixing,
}: AIFixOnboardingModalProps) {
  const [slideIndex, setSlideIndex] = useState(0);
  const [dontShowAgain, setDontShowAgain] = useState(false);

  useEffect(() => {
    if (open && typeof window !== "undefined") {
      setSlideIndex(0);
      setDontShowAgain(localStorage.getItem(AI_FIX_GUIDE_STORAGE_KEY) === "true");
    }
  }, [open]);

  const handleToggleSkip = (checked: boolean) => {
    setDontShowAgain(checked);
    if (typeof window !== "undefined") {
      localStorage.setItem(AI_FIX_GUIDE_STORAGE_KEY, checked ? "true" : "false");
    }
  };

  const slide = SLIDES[slideIndex];
  const Icon = slide.icon;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl bg-background text-foreground border-border">
        <DialogHeader>
          <div className="flex items-center justify-between pr-6">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              Fix with AI Agent · {slide.badge}
            </span>
            <span className="text-xs text-muted-foreground">
              {slideIndex + 1} / {SLIDES.length}
            </span>
          </div>
          <DialogTitle className="flex items-center gap-2.5 pt-2 text-xl">
            <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center flex-shrink-0">
              <Icon className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            </div>
            {slide.title}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground pt-1">
            {slide.description}
          </DialogDescription>
        </DialogHeader>

        <div className="py-2">
          <AnimatePresence mode="wait">
            <motion.div
              key={slide.id}
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.2 }}
            >
              {slide.preview}
            </motion.div>
          </AnimatePresence>

          {/* Progress Dots */}
          <div className="flex items-center justify-center gap-2 mt-4">
            {SLIDES.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSlideIndex(idx)}
                aria-label={`Go to slide ${idx + 1}`}
                className={`h-2 rounded-full transition-all ${
                  idx === slideIndex ? "w-6 bg-primary" : "w-2 bg-muted-foreground/30"
                }`}
              />
            ))}
          </div>
        </div>

        {/* One-time / Always show preference checkbox */}
        <div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 p-3">
          <Checkbox
            id="skip-ai-fix-guide"
            checked={dontShowAgain}
            onCheckedChange={(c) => handleToggleSkip(!!c)}
            className="mt-0.5"
          />
          <Label htmlFor="skip-ai-fix-guide" className="text-xs text-muted-foreground cursor-pointer leading-relaxed">
            Don&apos;t show this Fix with AI Agent guide automatically next time (uncheck to always show on failed deployments).
          </Label>
        </div>

        <DialogFooter className="flex flex-row items-center justify-between sm:justify-between gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
            disabled={slideIndex === 0}
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" />
            Back
          </Button>

          {slideIndex < SLIDES.length - 1 ? (
            <Button type="button" onClick={() => setSlideIndex((i) => i + 1)}>
              Next
              <ArrowRight className="w-4 h-4 ml-1.5" />
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => {
                onOpenChange(false);
                onStartFixing?.();
              }}
              className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              Start Fixing with AI Agent
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
