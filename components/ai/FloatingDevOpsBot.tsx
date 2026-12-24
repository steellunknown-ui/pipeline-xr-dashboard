"use client";

import { useState } from "react";
import { Terminal } from "lucide-react";
import { DevOpsAssistantWindow } from "./DevOpsAssistantWindow";

export function FloatingDevOpsBot() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end gap-1.5">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open XR DevOps AI"
          className="group relative flex h-14 items-center gap-2.5 rounded-full border border-zinc-800 bg-zinc-950 pl-4 pr-5 text-white shadow-xl transition-transform duration-200 hover:-translate-y-0.5 hover:bg-zinc-900 active:scale-95 dark:border-zinc-200 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-100"
        >
          <span className="relative flex h-7 w-7 items-center justify-center rounded-full bg-white/10 dark:bg-zinc-950/10">
            <Terminal className="h-4 w-4" />
            <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-zinc-950 bg-emerald-400 dark:border-white" />
          </span>
          <span className="text-[13px] font-semibold tracking-tight">XR AI</span>
        </button>
      </div>

      <DevOpsAssistantWindow open={open} onOpenChange={setOpen} />
    </>
  );
}
