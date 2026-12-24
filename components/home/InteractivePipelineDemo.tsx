"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  CheckCircle2,
  FileCode2,
  FolderArchive,
  ShieldAlert,
  Wrench,
} from "lucide-react";

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

type DemoTab = "code_fix" | "security_cve" | "drag_drop";

interface DemoSpec {
  id: DemoTab;
  label: string;
  icon: typeof Wrench;
  title: string;
  description: string;
  steps: string[];
  leftTitle: string;
  leftTone: "red" | "amber" | "slate";
  leftLines: string[];
  rightTitle: string;
  rightLines: string[];
  resultNote: string;
}

const DEMOS: DemoSpec[] = [
  {
    id: "code_fix",
    label: "Code Bug Fix",
    icon: FileCode2,
    title: "Detects duplicate code, TypeScript, or syntax crashes automatically",
    description:
      "After you grant explicit read permission, Pipeline XR opens only the broken file, renders a clean Before/After diff, tests npm run build inside an isolated sandbox, and asks before pushing.",
    steps: [
      "Streams real build logs via Server-Sent Events",
      "Pinpoints exact broken file & shows Before/After diff",
      "Verifies patch in isolated sandbox (main untouched)",
      "Pushes cleanly or opens a PR after you approve",
    ],
    leftTitle: "BEFORE  •  src/app/api/chat/route.ts",
    leftTone: "red",
    leftLines: [
      "export async function POST(req: Request) {",
      "  // ...existing handler",
      "}",
      "",
      "// Duplicate declaration crashed Turbopack",
      "export async function POST(req: Request) {",
      "  return NextResponse.json({ ok: true });",
      "}",
    ],
    rightTitle: "AFTER  •  Verified in Sandbox ✓",
    rightLines: [
      "export async function POST(req: Request) {",
      "  const body = await req.json();",
      "  if (!body?.message) {",
      "    return NextResponse.json({ error: 'Required' }, { status: 400 });",
      "  }",
      "  return NextResponse.json({ reply: 'OK' });",
      "}",
      "// ✓ Compiled cleanly • 0 TypeScript errors",
    ],
    resultNote: "Zero force-pushes — remote conflicts are resolved cleanly before updating your branch.",
  },
  {
    id: "security_cve",
    label: "Security CVE Upgrade",
    icon: ShieldAlert,
    title: "Upgrades vulnerable frameworks without LLM version guessing",
    description:
      "When a build fails with a SecurityFatalError, Pipeline XR queries the live npm Security Advisory database, resolves an actually published safe release, checks companion packages, and syncs package-lock.json.",
    steps: [
      "Pre-deploy warning flags vulnerable versions before upload",
      "Checks live registry advisories (no hallucinated tags)",
      "Clears stale lockfile cache & retries automatically on ETARGET",
      "Saves updated package.json & regenerated lockfile together",
    ],
    leftTitle: "BEFORE  •  package.json (Advisory Flagged)",
    leftTone: "amber",
    leftLines: [
      "{",
      '  "name": "studio-site",',
      '  "dependencies": {',
      '    "next": "16.4.2",        // ⚠ SecurityFatalError',
      '    "react": "19.0.0"',
      "  },",
      '  "devDependencies": {',
      '    "eslint-config-next": "16.4.2"',
      "  }",
      "}",
    ],
    rightTitle: "AFTER  •  Verified Safe Upgrade ✓",
    rightLines: [
      "{",
      '  "name": "studio-site",',
      '  "dependencies": {',
      '    "next": "16.5.3",        // ✓ Patched release',
      '    "react": "19.0.0"',
      "  },",
      '  "devDependencies": {',
      '    "eslint-config-next": "16.5.3"',
      "  }",
      "}",
    ],
    resultNote: "If the upgrade causes a breaking change, the AI retry loop fixes your code in Attempt #2.",
  },
  {
    id: "drag_drop",
    label: "Drag & Drop Folder",
    icon: FolderArchive,
    title: "Drop a full Vite + React or Next.js folder — node_modules skipped",
    description:
      "No GitHub repo required. Our browser-side packer skips heavy dependency and cache directories before reading them, detects your stack automatically, and supports AI Auto-Fix directly on your saved archive.",
    steps: [
      "Skips node_modules, .git, .next, dist & build caches instantly",
      "Auto-detects Next.js, Vite + React, Astro, SvelteKit, or Static",
      "Optional inline .env paste (auto-split & encrypted at rest)",
      "AI patches the saved archive + lets you download patched .ZIP",
    ],
    leftTitle: "LOCAL FOLDER  •  Skipped Automatically",
    leftTone: "slate",
    leftLines: [
      "my-vite-app/",
      "├── node_modules/     [SKIPPED • 42,100 files]",
      "├── .git/             [SKIPPED]",
      "├── dist/             [SKIPPED]",
      "├── package.json      [INCLUDED • stack: Vite + React]",
      "├── index.html        [INCLUDED]",
      "└── src/App.tsx       [INCLUDED]",
    ],
    rightTitle: "PACKED & DEPLOYED  •  Zero Config ✓",
    rightLines: [
      "Archive size:       118 KB (compressed in browser)",
      "Detected stack:     Vite + React",
      "Env vault sync:     2 encrypted keys synced",
      "AI Auto-Fix mode:   Archive patching enabled",
      "Download option:    my-vite-app-patched.zip",
      "Status:             Ready to build & launch",
    ],
    resultNote: "Works smoothly even on large projects without crashing your browser tab.",
  },
];

export const InteractivePipelineDemo = () => {
  const [activeTab, setActiveTab] = useState<DemoTab>("code_fix");
  const current = DEMOS.find((d) => d.id === activeTab) || DEMOS[0];

  return (
    <section
      id="interactive-demo"
      className="relative overflow-x-hidden bg-white py-24 dark:bg-zinc-950"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.55, ease: EASE }}
          className="mx-auto max-w-2xl space-y-3 text-center"
        >
          <h2 className="text-3xl font-bold tracking-tight text-black dark:text-white sm:text-4xl">
            Watch how Pipeline XR recovers real failures
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 sm:text-base">
            Switch between three real scenarios to see every safeguard between a broken build and a live URL.
          </p>
        </motion.div>

        <div className="mt-10 flex justify-center">
          <div className="inline-flex flex-wrap justify-center gap-1 rounded-2xl border border-slate-200 bg-slate-100/80 p-1.5 dark:border-zinc-800 dark:bg-zinc-900">
            {DEMOS.map((tab) => {
              const Icon = tab.icon;
              const isActive = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                    isActive
                      ? "text-black dark:text-white"
                      : "text-slate-600 hover:text-black dark:text-zinc-400 dark:hover:text-white"
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="interactive-demo-pill"
                      transition={{ duration: 0.32, ease: EASE }}
                      className="absolute inset-0 rounded-xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-zinc-800 dark:ring-zinc-700"
                    />
                  )}
                  <Icon className="relative z-10 h-4 w-4" />
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-8 overflow-hidden rounded-3xl border border-slate-200 bg-slate-50/70 p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/50 sm:p-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.32, ease: EASE }}
              className="space-y-6"
            >
              <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
                <div className="space-y-3 lg:col-span-6">
                  <h3 className="text-xl font-bold text-black dark:text-white sm:text-2xl">
                    {current.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {current.description}
                  </p>
                </div>

                <div className="grid gap-2 sm:grid-cols-2 lg:col-span-6">
                  {current.steps.map((s, idx) => (
                    <motion.div
                      key={idx}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      whileHover={{ y: -4, scale: 1.02 }}
                      transition={{ duration: 0.3, delay: idx * 0.05, ease: EASE }}
                      className="flex cursor-default items-start gap-2.5 rounded-xl border border-slate-200/80 bg-white p-3 text-xs font-medium text-slate-800 shadow-sm transition-shadow hover:shadow-md dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                    >
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>{s}</span>
                    </motion.div>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <motion.div
                  initial={{ opacity: 0, x: -32 }}
                  animate={{ opacity: 1, x: 0 }}
                  whileHover={{ y: -5, scale: 1.01 }}
                  transition={{ duration: 0.4, ease: EASE }}
                  className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 shadow-sm transition-shadow hover:shadow-xl"
                >
                  <div
                    className={`border-b px-4 py-2.5 font-mono text-[11px] font-semibold ${
                      current.leftTone === "red"
                        ? "border-red-900/50 bg-red-950/40 text-red-300"
                        : current.leftTone === "amber"
                        ? "border-amber-900/50 bg-amber-950/40 text-amber-300"
                        : "border-slate-800 bg-slate-900 text-slate-300"
                    }`}
                  >
                    {current.leftTitle}
                  </div>
                  <pre className="overflow-x-auto p-4 font-mono text-[11.5px] leading-relaxed text-slate-300">
                    {current.leftLines.join("\n")}
                  </pre>
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, x: 32 }}
                  animate={{ opacity: 1, x: 0 }}
                  whileHover={{ y: -5, scale: 1.01 }}
                  transition={{ duration: 0.4, ease: EASE }}
                  className="overflow-hidden rounded-2xl border border-emerald-900/50 bg-slate-950 shadow-sm transition-shadow hover:shadow-xl"
                >
                  <div className="border-b border-emerald-900/50 bg-emerald-950/40 px-4 py-2.5 font-mono text-[11px] font-semibold text-emerald-300">
                    {current.rightTitle}
                  </div>
                  <pre className="overflow-x-auto p-4 font-mono text-[11.5px] leading-relaxed text-emerald-200/95">
                    {current.rightLines.join("\n")}
                  </pre>
                </motion.div>
              </div>

              <p className="flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-400">
                <Wrench className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                {current.resultNote}
              </p>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
};
