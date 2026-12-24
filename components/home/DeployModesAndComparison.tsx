"use client";

import { motion } from "framer-motion";
import {
  Check,
  FolderArchive,
  Github,
  Minus,
  X,
} from "lucide-react";

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const STACKS = ["Next.js", "Vite + React", "Astro", "SvelteKit", "Nuxt", "Static HTML / CSS / JS"];

const COMPARISON_ROWS = [
  {
    feature: "Deploy without hosting tokens",
    pxr: "Yes — sign in & deploy immediately",
    others: "Account + token setup required",
    otherType: "partial" as const,
  },
  {
    feature: "Drag & Drop full-stack folders",
    pxr: "Yes — skips node_modules & detects stack",
    others: "Mostly static HTML/CSS/JS only",
    otherType: "partial" as const,
  },
  {
    feature: "When a build fails",
    pxr: "AI reads logs, diffs fix & tests in sandbox",
    others: "Read logs & fix locally yourself",
    otherType: "no" as const,
  },
  {
    feature: "Security CVE framework upgrades",
    pxr: "Live advisory lookup + lockfile sync",
    others: "Manual package.json editing",
    otherType: "no" as const,
  },
  {
    feature: "AI Fix on uploaded .ZIP archives",
    pxr: "Patches archive + downloadable fixed .ZIP",
    others: "Requires connected Git repo",
    otherType: "no" as const,
  },
  {
    feature: "Beginner plain-English explanation",
    pxr: "A-to-Z trace + jargon glossary included",
    others: "Raw compiler output only",
    otherType: "no" as const,
  },
];

export const DeployModes = () => {
  return (
    <section className="relative overflow-x-hidden bg-slate-50/70 py-24 dark:bg-zinc-900/30">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.55, ease: EASE }}
          className="mx-auto max-w-2xl space-y-3 text-center"
        >
          <h2 className="text-3xl font-bold tracking-tight text-black dark:text-white sm:text-4xl">
            Two effortless ways to ship
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 sm:text-base">
            Pick automated Git CI/CD or drop a project folder straight from your laptop.
          </p>
        </motion.div>

        <div className="mt-12 grid gap-5 md:grid-cols-2">
          <motion.div
            initial={{ opacity: 0, x: -56 }}
            whileInView={{ opacity: 1, x: 0 }}
            whileHover={{ y: -6, scale: 1.015 }}
            viewport={{ once: false, amount: 0.2 }}
            transition={{ duration: 0.55, ease: EASE }}
            className="cursor-default rounded-2xl border border-slate-200 bg-white p-7 shadow-sm transition-shadow duration-300 hover:shadow-xl dark:border-zinc-800 dark:bg-zinc-950 dark:hover:shadow-black/50"
          >
            <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900">
              <Github className="h-5 w-5" />
            </div>
            <h3 className="text-xl font-bold text-black dark:text-white">
              GitHub CI/CD Auto-Deploy
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              Import any public or private repository, pick your branch, and let webhooks redeploy automatically on every push.
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-zinc-700 dark:text-zinc-300">
              {[
                "Auto-redeploy on push via secure webhooks",
                "Direct push or Pull Request AI fixes (no force-push)",
                "Encrypted .env / CSV key import & Email OTP edit lock",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 56 }}
            whileInView={{ opacity: 1, x: 0 }}
            whileHover={{ y: -6, scale: 1.015 }}
            viewport={{ once: false, amount: 0.2 }}
            transition={{ duration: 0.55, ease: EASE }}
            className="cursor-default rounded-2xl border border-blue-200/80 bg-gradient-to-br from-blue-50/60 via-white to-white p-7 shadow-sm transition-shadow duration-300 hover:shadow-xl dark:border-blue-900/50 dark:from-blue-950/20 dark:via-zinc-950 dark:to-zinc-950 dark:hover:shadow-black/50"
          >
            <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white">
              <FolderArchive className="h-5 w-5" />
            </div>
            <h3 className="text-xl font-bold text-black dark:text-white">
              Smart Folder &amp; .ZIP Drop
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              Drag a full project folder or archive right onto your dashboard — heavy dependency folders are filtered before upload.
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-zinc-700 dark:text-zinc-300">
              {[
                "Skips node_modules, .git & build caches automatically",
                "Pre-deploy security advisory check with 1-click upgrade",
                "Full AI Auto-Fix inside archive + Download Patched .ZIP",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </motion.div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
          <span className="mr-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Auto-detected stacks:
          </span>
          {STACKS.map((stack) => (
            <span
              key={stack}
              className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
            >
              {stack}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
};

export const ComparisonSection = () => {
  return (
    <section className="relative overflow-x-hidden bg-slate-50/70 py-24 dark:bg-zinc-900/30">
      <div className="mx-auto max-w-5xl px-5 sm:px-8">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.55, ease: EASE }}
          className="mx-auto max-w-2xl space-y-3 text-center"
        >
          <h2 className="text-3xl font-bold tracking-tight text-black dark:text-white sm:text-4xl">
            Why developers choose Pipeline XR
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 sm:text-base">
            Hosting is solved. Recovering broken builds without leaving your browser isn&apos;t.
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: false, amount: 0.12 }}
          transition={{ duration: 0.45, ease: EASE }}
          className="mt-10 overflow-x-auto overflow-y-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-shadow duration-300 hover:shadow-lg dark:border-zinc-800 dark:bg-zinc-950"
        >
          <table className="w-full min-w-[600px] border-collapse text-left text-sm overflow-hidden">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900">
                <th className="px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                  Capability
                </th>
                <th className="px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                  Pipeline XR
                </th>
                <th className="px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-500">
                  Traditional Hosts
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
              {COMPARISON_ROWS.map((row, idx) => (
                <motion.tr
                  key={row.feature}
                  initial={{ opacity: 0, x: idx % 2 === 0 ? -48 : 48 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: false, amount: 0.15 }}
                  transition={{ duration: 0.48, delay: idx * 0.05, ease: EASE }}
                  className="transition-colors hover:bg-slate-50/90 dark:hover:bg-zinc-900/60"
                >
                  <td className="px-5 py-4 font-medium text-black dark:text-white">
                    {row.feature}
                  </td>
                  <td className="px-5 py-4">
                    <span className="inline-flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-400">
                      <Check className="h-4 w-4 shrink-0" />
                      {row.pxr}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-zinc-500 dark:text-zinc-400">
                    <span className="inline-flex items-center gap-2">
                      {row.otherType === "partial" ? (
                        <Minus className="h-4 w-4 shrink-0 text-amber-500" />
                      ) : (
                        <X className="h-4 w-4 shrink-0 text-slate-400" />
                      )}
                      {row.others}
                    </span>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </motion.div>
      </div>
    </section>
  );
};
