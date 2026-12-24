"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { User } from "@supabase/supabase-js";
import { Toaster } from "sonner";
import { supabase } from "@/lib/supabase-browser";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { FloatingDevOpsBot } from "@/components/ai/FloatingDevOpsBot";
import { OnboardingFlow } from "@/components/onboarding/OnboardingFlow";
import { GitHubRequiredGate } from "@/components/dashboard/GitHubRequiredGate";
import { useOnboarding } from "@/hooks/useOnboarding";

function extractGitHubInfo(user: User | null): { connected: boolean; username: string | null } {
  if (!user) return { connected: false, username: null };
  const ghIdentity = user.identities?.find((id) => id.provider === "github");
  if (!ghIdentity) return { connected: false, username: null };
  const username =
    (ghIdentity.identity_data?.user_name as string | undefined) ||
    (ghIdentity.identity_data?.login as string | undefined) ||
    null;
  return { connected: true, username };
}

function DashboardShell({
  initialUser,
  children,
}: {
  initialUser: User;
  children: React.ReactNode;
}) {
  const [user, setUser] = useState<User | null>(initialUser);
  const { isOnboardingComplete, loading: onboardingLoading, completeOnboarding } = useOnboarding();

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  const github = extractGitHubInfo(user);
  const showOnboarding =
    github.connected && !onboardingLoading && isOnboardingComplete === false;

  return (
    <div className="flex min-h-screen bg-zinc-50 dark:bg-zinc-950">
      <Toaster richColors position="top-right" />
      {github.connected && <FloatingDevOpsBot />}

      {/* Onboarding slides (only after GitHub is connected) */}
      <OnboardingFlow open={showOnboarding} onComplete={completeOnboarding} />

      <Sidebar githubUsername={github.username} />

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col lg:ml-[236px]">
        <Topbar user={user} githubUsername={github.username} />
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1320px] px-4 py-6 sm:px-6">
            {github.connected ? (
              children
            ) : (
              <GitHubRequiredGate userEmail={user?.email} />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [sessionUser, setSessionUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    async function verifySession() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        window.location.href = "/login";
        return;
      }

      try {
        const res = await fetch("/api/auth/session-stamp", { cache: "no-store" });
        if (!res.ok) {
          await supabase.auth.signOut();
          window.location.href = "/login?expired=1";
          return;
        }
      } catch {
        // Non-fatal network glitch; allow dashboard render
      }

      if (active) {
        setSessionUser(user);
        setReady(true);
      }
    }

    verifySession();
    return () => {
      active = false;
    };
  }, []);

  if (!ready || !sessionUser) {
    return (
      <div className="flex h-screen items-center justify-center bg-zinc-50 dark:bg-zinc-950">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs animate-pulse dark:border-zinc-800 dark:bg-zinc-900">
            <Image
              src="/images/xr-logo.png"
              alt="Pipeline XR"
              width={36}
              height={36}
              className="object-contain dark:invert"
            />
          </div>
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Loading workspace…
          </p>
        </div>
      </div>
    );
  }

  return <DashboardShell initialUser={sessionUser}>{children}</DashboardShell>;
}
