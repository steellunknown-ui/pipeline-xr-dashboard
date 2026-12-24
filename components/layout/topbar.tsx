"use client";

import { usePathname, useRouter } from "next/navigation";
import Image from "next/image";
import { User } from "@supabase/supabase-js";
import { ChevronRight, Github, LogOut, Settings } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase-browser";
import { getUserAvatar, getUserDisplayName } from "@/lib/auth-utils";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { CommandMenu } from "@/components/ui/command-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface TopbarProps {
  user?: User | null;
  githubUsername?: string | null;
}

const routeLabels: Record<string, string> = {
  "/dashboard": "Overview",
  "/dashboard/projects": "Projects",
  "/dashboard/projects/github": "GitHub Repos",
  "/dashboard/deployments": "Deployments",
  "/dashboard/environment": "Environment",
  "/dashboard/activity": "Activity",
  "/dashboard/settings": "Settings",
  "/dashboard/ai": "AI Copilot",
  "/dashboard/logs": "Logs",
};

function Breadcrumb() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);
  const crumbs: { label: string; href: string }[] = [];

  let accumulated = "";
  for (const seg of segments) {
    accumulated += `/${seg}`;
    const label = routeLabels[accumulated];
    if (label) {
      crumbs.push({ label, href: accumulated });
    } else if (seg !== "dashboard") {
      const formatted =
        seg.length > 20
          ? `${seg.slice(0, 8)}…`
          : seg.charAt(0).toUpperCase() + seg.slice(1);
      crumbs.push({ label: formatted, href: accumulated });
    }
  }

  if (crumbs.length === 0) {
    return (
      <span className="text-[13.5px] font-semibold text-zinc-950 dark:text-white">
        Overview
      </span>
    );
  }

  return (
    <div className="flex items-center gap-1.5 min-w-0">
      {crumbs.map((crumb, i) => (
        <div key={crumb.href} className="flex items-center gap-1.5 min-w-0">
          {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-300 dark:text-zinc-600" />}
          <span
            className={
              i === crumbs.length - 1
                ? "truncate text-[13.5px] font-semibold text-zinc-950 dark:text-white"
                : "truncate text-[13px] text-zinc-500 dark:text-zinc-400"
            }
          >
            {crumb.label}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Topbar({ user, githubUsername }: TopbarProps) {
  const router = useRouter();
  const displayName = getUserDisplayName(user || null);
  const avatarUrl = getUserAvatar(user || null);

  const handleSignOut = async () => {
    await fetch("/api/auth/session-stamp", { method: "DELETE" }).catch(() => {});
    await supabase.auth.signOut();
    toast.success("Signed out successfully");
    router.push("/");
  };

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between border-b border-zinc-200 bg-white/90 px-4 pl-14 backdrop-blur-md lg:px-6 lg:pl-6 dark:border-zinc-800 dark:bg-zinc-950/90">
      <Breadcrumb />

      <div className="flex items-center gap-2">
        {githubUsername && (
          <span className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11.5px] font-medium text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
            <Github className="h-3 w-3" />
            @{githubUsername}
          </span>
        )}
        <CommandMenu />
        <ThemeToggle />

        <DropdownMenu>
          <DropdownMenuTrigger className="flex items-center gap-2 rounded-lg p-1 pr-2 outline-none transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800">
            {avatarUrl ? (
              <Image
                src={avatarUrl}
                alt={displayName}
                width={28}
                height={28}
                className="h-7 w-7 rounded-full border border-zinc-200 dark:border-zinc-700"
              />
            ) : (
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-950 text-xs font-semibold text-white dark:bg-white dark:text-zinc-950">
                {displayName.charAt(0).toUpperCase()}
              </div>
            )}
            <span className="hidden max-w-[110px] truncate text-[13px] font-medium text-zinc-800 sm:block dark:text-zinc-200">
              {displayName}
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <div className="px-2.5 py-2">
              <p className="truncate text-xs font-semibold text-zinc-950 dark:text-white">
                {displayName}
              </p>
              <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                {user?.email}
              </p>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => router.push("/dashboard/settings")}>
              <Settings className="mr-2 h-4 w-4" />
              Settings
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={handleSignOut}
              className="text-red-600 focus:bg-red-50 focus:text-red-600 dark:text-red-400 dark:focus:bg-red-950/40"
            >
              <LogOut className="mr-2 h-4 w-4" />
              Sign Out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
