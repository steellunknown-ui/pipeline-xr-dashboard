"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2, FileCode2, ShieldCheck, Sparkles, Terminal } from "lucide-react";

type CategoryId = "all" | "js" | "python" | "systems" | "static";

interface StackItem {
  id: string;
  name: string;
  category: Exclude<CategoryId, "all">;
  manifest: string;
  skipped: string;
  runtime: string;
  accent: string;
  logo: React.ReactNode;
}

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

function BrandLogo({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-white shadow-xs transition-transform duration-200 group-hover:scale-110 dark:border-zinc-700/80 dark:bg-zinc-900">
      {children}
    </div>
  );
}

const STACK_ITEMS: StackItem[] = [
  {
    id: "nextjs",
    name: "Next.js",
    category: "js",
    manifest: "package.json",
    skipped: "node_modules, .next, .turbo",
    runtime: "SSR / SSG / Edge Functions",
    accent: "hover:border-zinc-400 dark:hover:border-zinc-500",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <circle cx="12" cy="12" r="10.5" className="fill-zinc-950 dark:fill-white" />
        <path
          d="M8.5 16.5V7.5l8.3 10.6"
          fill="none"
          className="stroke-white dark:stroke-zinc-950"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="15.5"
          y1="7.5"
          x2="15.5"
          y2="13.2"
          className="stroke-white dark:stroke-zinc-950"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    id: "react",
    name: "Vite + React",
    category: "js",
    manifest: "package.json",
    skipped: "node_modules, dist, .cache",
    runtime: "Fast SPA Bundle + CDN",
    accent: "hover:border-sky-400/70",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <circle cx="12" cy="12" r="2.1" fill="#06B6D4" />
        <ellipse cx="12" cy="12" rx="9.5" ry="3.8" fill="none" stroke="#06B6D4" strokeWidth="1.35" />
        <ellipse cx="12" cy="12" rx="9.5" ry="3.8" fill="none" stroke="#06B6D4" strokeWidth="1.35" transform="rotate(60 12 12)" />
        <ellipse cx="12" cy="12" rx="9.5" ry="3.8" fill="none" stroke="#06B6D4" strokeWidth="1.35" transform="rotate(120 12 12)" />
      </svg>
    ),
  },
  {
    id: "typescript",
    name: "TypeScript",
    category: "js",
    manifest: "tsconfig.json",
    skipped: "node_modules, dist, *.tsbuildinfo",
    runtime: "Auto Type-Checked Builds",
    accent: "hover:border-blue-500/70",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <rect x="2" y="2" width="20" height="20" rx="3.5" fill="#3178C6" />
        <text x="12" y="16.2" textAnchor="middle" fill="#FFFFFF" fontSize="9.8" fontWeight="800" fontFamily="system-ui, sans-serif">
          TS
        </text>
      </svg>
    ),
  },
  {
    id: "vue",
    name: "Vite + Vue",
    category: "js",
    manifest: "package.json",
    skipped: "node_modules, dist",
    runtime: "Optimized SPA Bundle",
    accent: "hover:border-emerald-500/70",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <path d="M2 4h4l6 10.5L18 4h4L12 21 2 4z" fill="#41B883" />
        <path d="M6 4h3.6L12 8.2 14.4 4H18L12 14.5 6 4z" fill="#35495E" />
      </svg>
    ),
  },
  {
    id: "svelte",
    name: "SvelteKit",
    category: "js",
    manifest: "package.json",
    skipped: "node_modules, .svelte-kit",
    runtime: "SSR + Adapter Auto-Config",
    accent: "hover:border-orange-500/70",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <path
          d="M17.5 4.2c-2.2-1.9-5.6-1.4-7.6.8L6.2 9.1c-1.7 1.9-1.7 4.7-.1 6.6-.4 1-.4 2.1.1 3.1 1.4 2.4 4.5 3.3 7 1.9l4.3-2.5c2.2-1.3 3.2-4 2.3-6.4.4-1.1.4-2.3-.1-3.4-.5-1.1-1.3-2.2-2.2-4.2z"
          fill="#FF3E00"
        />
        <path
          d="M10.4 17.7c-1.1.3-2.3-.1-2.9-1.1-.4-.7-.4-1.5-.1-2.2l.4-.9.8.6c1 .7 2.2 1.1 3.4 1.1l.3 0-.2.3c-.2.3-.1.7.2.9.3.2.7.1.9-.2l1.8-2.3c.3-.4.2-1-.2-1.3l-2.8-2.2c-1.1-.9-1.3-2.5-.5-3.6l1.7-2.2c.8-1 2.2-1.3 3.3-.6.7.4 1.1 1.1 1.2 1.9l.1.8-.7-.5c-.9-.6-2-.9-3.1-.9h-.3l.2-.3c.2-.3.1-.7-.2-.9"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    id: "nuxt",
    name: "Nuxt",
    category: "js",
    manifest: "package.json",
    skipped: "node_modules, .nuxt, .output",
    runtime: "Full-Stack Vue SSR",
    accent: "hover:border-emerald-400/70",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <path d="M2.5 18.5L9 7.2l6.5 11.3H2.5z" fill="#00DC82" />
        <path d="M10.8 18.5l4.9-8.5 5.8 8.5H10.8z" fill="#00A86B" opacity="0.88" />
        <path d="M10.8 18.5l2.5-4.3 2.2 4.3h-4.7z" fill="#FFFFFF" />
      </svg>
    ),
  },
  {
    id: "astro",
    name: "Astro",
    category: "js",
    manifest: "package.json",
    skipped: "node_modules, .astro, dist",
    runtime: "Static + Hybrid Islands",
    accent: "hover:border-orange-500/70",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <path d="M12 2.5L6.5 17.5h3.2L12 10.7l2.3 6.8h3.2L12 2.5z" className="fill-zinc-900 dark:fill-white" />
        <path d="M9.6 17.5c.4 2.1 1.6 3.5 3.1 4-.5-1.1-.4-2.3.2-3.4l-3.3-.6z" fill="#FF5D01" />
      </svg>
    ),
  },
  {
    id: "remix",
    name: "Remix",
    category: "js",
    manifest: "package.json",
    skipped: "node_modules, build",
    runtime: "Web Standards Full-Stack",
    accent: "hover:border-zinc-500/70",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <rect x="2.5" y="2.5" width="19" height="19" rx="4.5" className="fill-zinc-950 dark:fill-white" />
        <text x="12" y="16.4" textAnchor="middle" className="fill-white dark:fill-zinc-950" fontSize="12" fontWeight="900" fontFamily="system-ui, sans-serif">
          R
        </text>
      </svg>
    ),
  },
  {
    id: "express",
    name: "Express",
    category: "js",
    manifest: "package.json",
    skipped: "node_modules, .env.local",
    runtime: "Node.js Serverless API",
    accent: "hover:border-zinc-400",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <rect x="2" y="4" width="20" height="16" rx="4" className="fill-zinc-100 stroke-zinc-300 dark:fill-zinc-800 dark:stroke-zinc-600" strokeWidth="1" />
        <text x="12" y="15.2" textAnchor="middle" className="fill-zinc-900 dark:fill-zinc-100" fontSize="9.5" fontWeight="700" fontFamily="ui-monospace, monospace">
          ex
        </text>
      </svg>
    ),
  },
  {
    id: "hono",
    name: "Hono",
    category: "js",
    manifest: "package.json",
    skipped: "node_modules, dist",
    runtime: "Ultra-Fast Edge API",
    accent: "hover:border-orange-500/70",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <path
          d="M12.3 2.5c2.2 3.2 5.4 5.9 5.4 10.2a5.7 5.7 0 11-11.4 0c0-2.5 1.1-4.5 2.4-6.1-.1 1.6.5 2.6 1.2 3 .1-2.5 1-5 2.4-7.1z"
          fill="#E36002"
        />
        <path
          d="M12 12.2c1.2 1.4 2.1 2.7 2.1 4.2a2.1 2.1 0 11-4.2 0c0-1.5.9-2.8 2.1-4.2z"
          fill="#FFB15E"
        />
      </svg>
    ),
  },
  {
    id: "python",
    name: "Python",
    category: "python",
    manifest: "requirements.txt",
    skipped: ".venv, venv, __pycache__, *.pyc",
    runtime: "CPython Serverless Runtime",
    accent: "hover:border-yellow-500/70",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <path d="M11.9 2.5c-4.7 0-4.4 2-4.4 2v2.1h4.5v.7H5.7S2.5 7 2.5 11.7s2.8 4.5 2.8 4.5h1.7v-2.2s-.1-2.8 2.8-2.8h4.4s2.6 0 2.6-2.5V5.1s.4-2.6-4.9-2.6zM9.4 4.3a.8.8 0 110 1.6.8.8 0 010-1.6z" fill="#3776AB" />
        <path d="M12.1 21.5c4.7 0 4.4-2 4.4-2v-2.1H12v-.7h6.3s3.2.3 3.2-4.4-2.8-4.5-2.8-4.5H17V10s.1 2.8-2.8 2.8H9.8s-2.6 0-2.6 2.5v3.6s-.4 2.6 4.9 2.6zm2.5-1.8a.8.8 0 110-1.6.8.8 0 010 1.6z" fill="#FFD43B" />
      </svg>
    ),
  },
  {
    id: "fastapi",
    name: "FastAPI",
    category: "python",
    manifest: "requirements.txt",
    skipped: ".venv, venv, __pycache__, .pytest_cache",
    runtime: "Zero-Config ASGI Runtime",
    accent: "hover:border-teal-500/70",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <circle cx="12" cy="12" r="10.2" fill="#009688" />
        <path d="M13 5.8L7.6 13h4.1l-.7 5.2 5.4-7.2h-4.1l.7-5.2z" fill="#FFFFFF" />
      </svg>
    ),
  },
  {
    id: "flask",
    name: "Flask",
    category: "python",
    manifest: "requirements.txt",
    skipped: ".venv, venv, __pycache__",
    runtime: "Zero-Config WSGI Runtime",
    accent: "hover:border-zinc-500/70",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <path
          d="M9.5 3.5h5M10.3 3.5v4.8L5.4 17a2.5 2.5 0 002.2 3.6h8.8a2.5 2.5 0 002.2-3.6l-4.9-8.7V3.5"
          fill="none"
          className="stroke-zinc-800 dark:stroke-zinc-200"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M7.7 15h8.6l1.7 3a1.2 1.2 0 01-1 1.8H7a1.2 1.2 0 01-1-1.8l1.7-3z" fill="#18181B" opacity="0.22" />
      </svg>
    ),
  },
  {
    id: "django",
    name: "Django",
    category: "python",
    manifest: "manage.py / wsgi.py",
    skipped: ".venv, venv, __pycache__",
    runtime: "Zero-Config WSGI Runtime",
    accent: "hover:border-emerald-700/70",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <rect x="2" y="2" width="20" height="20" rx="4" fill="#092E20" />
        <text x="12" y="16" textAnchor="middle" fill="#FFFFFF" fontSize="10.5" fontWeight="800" fontFamily="system-ui, sans-serif">
          dj
        </text>
      </svg>
    ),
  },
  {
    id: "go",
    name: "Go",
    category: "systems",
    manifest: "go.mod",
    skipped: ".git, bin/",
    runtime: "Compiled HTTP Handlers",
    accent: "hover:border-cyan-500/70",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <rect x="1.5" y="4.5" width="21" height="15" rx="4" fill="#00ADD8" />
        <text x="12" y="15.3" textAnchor="middle" fill="#FFFFFF" fontSize="9.8" fontWeight="900" fontFamily="system-ui, sans-serif" letterSpacing="-0.5">
          GO
        </text>
      </svg>
    ),
  },
  {
    id: "ruby",
    name: "Ruby",
    category: "systems",
    manifest: "Gemfile",
    skipped: ".git, .bundle",
    runtime: "Ruby Serverless HTTP API",
    accent: "hover:border-red-500/70",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <polygon points="7,4 17,4 21,9.5 12,20.5 3,9.5" fill="#CC342D" />
        <polygon points="7,4 17,4 12,9.5" fill="#E35D56" />
        <polygon points="3,9.5 12,9.5 12,20.5" fill="#A91E18" />
      </svg>
    ),
  },
  {
    id: "rust",
    name: "Rust",
    category: "systems",
    manifest: "Cargo.toml",
    skipped: ".git, target/",
    runtime: "Compiled Rust Handlers",
    accent: "hover:border-orange-600/70",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="#CE422B" />
        <circle cx="12" cy="12" r="6" fill="none" stroke="#FFFFFF" strokeWidth="1.4" strokeDasharray="2 1.8" />
        <text x="12" y="15.3" textAnchor="middle" fill="#FFFFFF" fontSize="9" fontWeight="900" fontFamily="ui-monospace, monospace">
          R
        </text>
      </svg>
    ),
  },
  {
    id: "htmlcss",
    name: "HTML / CSS / JS",
    category: "static",
    manifest: "index.html",
    skipped: ".git, .cache, .DS_Store",
    runtime: "Instant Global Edge CDN",
    accent: "hover:border-orange-400/70",
    logo: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <path d="M4 3h16l-1.5 15L12 20.5 5.5 18 4 3z" fill="#E34F26" />
        <path d="M12 4.7h6.2l-1.2 12-5 1.7V4.7z" fill="#EF652A" />
        <path d="M7.5 7.5h9l-.3 2.5H10l.2 2h5.7l-.5 4.2-3.4 1.1-3.4-1.1-.2-2.2h2.2l.1 1 1.3.4 1.3-.4.2-1.8H8.1L7.5 7.5z" fill="#FFFFFF" />
      </svg>
    ),
  },
];

const CATEGORIES: Array<{ id: CategoryId; label: string }> = [
  { id: "all", label: "All Runtimes" },
  { id: "js", label: "JS / TS" },
  { id: "python", label: "Python" },
  { id: "systems", label: "Systems & Backend" },
  { id: "static", label: "Static Web" },
];

export function MultiLanguageShowcase() {
  const [activeCategory, setActiveCategory] = useState<CategoryId>("all");
  const [selectedId, setSelectedId] = useState<string>("fastapi");

  const filtered =
    activeCategory === "all"
      ? STACK_ITEMS
      : STACK_ITEMS.filter((item) => item.category === activeCategory);

  const selected =
    STACK_ITEMS.find((item) => item.id === selectedId) || STACK_ITEMS[0];

  const rowOne = [...STACK_ITEMS.slice(0, 9), ...STACK_ITEMS.slice(0, 9)];
  const rowTwo = [...STACK_ITEMS.slice(9), ...STACK_ITEMS.slice(9)];

  return (
    <motion.div
      initial={{ opacity: 0, y: 26 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: false, amount: 0.12 }}
      transition={{ duration: 0.55, ease: EASE }}
      className="mt-12 overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-950"
    >
      {/* Top Header */}
      <div className="flex flex-col gap-4 border-b border-slate-100 px-6 pt-6 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-zinc-800/80">
        <div>
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-400">
            <Sparkles className="h-3 w-3" />
            18+ Frameworks &amp; Runtimes
          </div>
          <h3 className="text-xl font-bold tracking-tight text-black sm:text-2xl dark:text-white">
            Multi-Language &amp; Framework Support
          </h3>
          <p className="mt-1 max-w-2xl text-xs text-zinc-500 sm:text-sm dark:text-zinc-400">
            Drop a folder or connect GitHub — Pipeline XR auto-detects your stack from{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px] font-mono text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
              package.json
            </code>
            ,{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px] font-mono text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
              requirements.txt
            </code>
            ,{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px] font-mono text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
              go.mod
            </code>
            ,{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px] font-mono text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
              Gemfile
            </code>{" "}
            or{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px] font-mono text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
              Cargo.toml
            </code>
            .
          </p>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`relative rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "text-white dark:text-zinc-950"
                    : "border border-slate-200 bg-slate-50 text-zinc-600 hover:bg-slate-100 hover:text-black dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="pxr-lang-tab"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-zinc-950 dark:bg-white"
                  />
                )}
                <span className="relative z-10">{cat.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dual Infinite Logo Marquee (visible on All tab for instant motion!) */}
      {activeCategory === "all" && (
        <div className="relative overflow-hidden border-b border-slate-100 bg-slate-50/60 py-5 dark:border-zinc-800/80 dark:bg-zinc-900/30">
          <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-white to-transparent dark:from-zinc-950" />
          <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-white to-transparent dark:from-zinc-950" />

          <div className="space-y-3">
            {/* Row 1 -> Left */}
            <div className="pxr-marquee-track flex w-max gap-3">
              {rowOne.map((item, idx) => (
                <button
                  key={`r1-${item.id}-${idx}`}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`group flex shrink-0 items-center gap-2.5 rounded-2xl border bg-white px-3.5 py-2 text-left shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md dark:bg-zinc-950 ${
                    selectedId === item.id
                      ? "border-zinc-900 ring-1 ring-zinc-900/10 dark:border-white"
                      : `border-slate-200/90 dark:border-zinc-800 ${item.accent}`
                  }`}
                >
                  <BrandLogo>{item.logo}</BrandLogo>
                  <div className="pr-1">
                    <p className="whitespace-nowrap text-[13px] font-semibold text-zinc-900 dark:text-white">
                      {item.name}
                    </p>
                    <p className="whitespace-nowrap font-mono text-[10px] text-zinc-400">
                      {item.manifest}
                    </p>
                  </div>
                </button>
              ))}
            </div>

            {/* Row 2 -> Right */}
            <div className="pxr-marquee-track-reverse flex w-max gap-3">
              {rowTwo.map((item, idx) => (
                <button
                  key={`r2-${item.id}-${idx}`}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`group flex shrink-0 items-center gap-2.5 rounded-2xl border bg-white px-3.5 py-2 text-left shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md dark:bg-zinc-950 ${
                    selectedId === item.id
                      ? "border-zinc-900 ring-1 ring-zinc-900/10 dark:border-white"
                      : `border-slate-200/90 dark:border-zinc-800 ${item.accent}`
                  }`}
                >
                  <BrandLogo>{item.logo}</BrandLogo>
                  <div className="pr-1">
                    <p className="whitespace-nowrap text-[13px] font-semibold text-zinc-900 dark:text-white">
                      {item.name}
                    </p>
                    <p className="whitespace-nowrap font-mono text-[10px] text-zinc-400">
                      {item.manifest}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Interactive Logo Cards Grid when a specific category is picked */}
      <AnimatePresence mode="wait">
        {activeCategory !== "all" && (
          <motion.div
            key={activeCategory}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: EASE }}
            className="grid gap-3 border-b border-slate-100 bg-slate-50/50 p-6 sm:grid-cols-2 lg:grid-cols-3 dark:border-zinc-800/80 dark:bg-zinc-900/20"
          >
            {filtered.map((item, idx) => (
              <motion.button
                key={item.id}
                type="button"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.04, duration: 0.25, ease: EASE }}
                whileHover={{ y: -3 }}
                onClick={() => setSelectedId(item.id)}
                className={`group flex items-center gap-3 rounded-2xl border bg-white p-3.5 text-left transition-all hover:shadow-md dark:bg-zinc-950 ${
                  selectedId === item.id
                    ? "border-zinc-900 ring-1 ring-zinc-900/10 dark:border-white"
                    : `border-slate-200 dark:border-zinc-800 ${item.accent}`
                }`}
              >
                <BrandLogo>{item.logo}</BrandLogo>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-zinc-950 dark:text-white">
                    {item.name}
                  </p>
                  <p className="truncate text-[11.5px] text-zinc-500 dark:text-zinc-400">
                    {item.runtime}
                  </p>
                </div>
              </motion.button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live Auto-Detection Preview Strip */}
      <div className="bg-zinc-950 px-6 py-4 text-zinc-100">
        <AnimatePresence mode="wait">
          <motion.div
            key={selected.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-900 border border-zinc-800">
                <Terminal className="h-4 w-4 text-emerald-400" />
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  Live Auto-Detection Preview · Click any logo above
                </p>
                <p className="font-mono text-xs text-zinc-100 sm:text-[13px]">
                  <span className="text-emerald-400">detected:</span>{" "}
                  <span className="font-semibold text-white">{selected.name}</span>{" "}
                  <span className="text-zinc-500">→</span> {selected.runtime}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-zinc-300">
                <FileCode2 className="h-3 w-3 text-sky-400" />
                {selected.manifest}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-zinc-300">
                <ShieldCheck className="h-3 w-3 text-amber-400" />
                Skips: {selected.skipped}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-900/60 bg-emerald-950/60 px-2.5 py-1 text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                Ready
              </span>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      <style jsx>{`
        @keyframes pxrMarqueeLeft {
          0% {
            transform: translateX(0);
          }
          100% {
            transform: translateX(-50%);
          }
        }
        @keyframes pxrMarqueeRight {
          0% {
            transform: translateX(-50%);
          }
          100% {
            transform: translateX(0);
          }
        }
        .pxr-marquee-track {
          animation: pxrMarqueeLeft 32s linear infinite;
        }
        .pxr-marquee-track-reverse {
          animation: pxrMarqueeRight 36s linear infinite;
        }
        .pxr-marquee-track:hover,
        .pxr-marquee-track-reverse:hover {
          animation-play-state: paused;
        }
      `}</style>
    </motion.div>
  );
}
