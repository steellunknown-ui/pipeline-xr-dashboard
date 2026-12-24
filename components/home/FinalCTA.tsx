"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, LayoutDashboard } from "lucide-react";
import { supabase } from "@/lib/supabase-browser";
import { AuthRequiredModal } from "@/components/auth/AuthRequiredModal";

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const FinalCTA = () => {
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setIsAuthenticated(!!session);
    });
  }, []);

  const handleDashboardClick = (e: React.MouseEvent) => {
    if (!isAuthenticated) {
      e.preventDefault();
      setShowAuthModal(true);
    }
  };

  return (
    <section className="relative overflow-x-hidden bg-white py-28 dark:bg-zinc-950">
      <motion.div
        initial={{ opacity: 0, y: 40 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: false, amount: 0.2 }}
        transition={{ duration: 0.6, ease: EASE }}
        className="mx-auto max-w-3xl px-6 text-center space-y-6"
      >
        <h2 className="text-3xl font-bold tracking-tight text-black dark:text-white sm:text-4xl md:text-5xl">
          Ship your next build with confidence.
        </h2>

        <p className="mx-auto max-w-xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400 sm:text-base">
          Connect GitHub or drag a project folder to stream live logs, verify patches in an
          isolated sandbox, and recover failed deployments in one place.
        </p>

        <div className="flex flex-col items-center justify-center gap-3 pt-2 sm:flex-row">
          <Link
            href={isAuthenticated ? "/dashboard" : "/signup"}
            className="group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-black px-7 py-3.5 text-sm font-semibold text-white shadow-md shadow-black/15 transition-colors hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200 sm:w-auto"
          >
            {isAuthenticated ? "Go to Dashboard" : "Start Deploying Free"}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>

          <Link
            href="/dashboard"
            onClick={handleDashboardClick}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-6 py-3.5 text-sm font-semibold text-black transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:hover:bg-zinc-900 sm:w-auto"
          >
            <LayoutDashboard className="h-4 w-4" />
            Open Workspace
          </Link>
        </div>
      </motion.div>

      <AuthRequiredModal
        open={showAuthModal}
        onOpenChange={setShowAuthModal}
        redirectTo="/dashboard"
      />
    </section>
  );
};
