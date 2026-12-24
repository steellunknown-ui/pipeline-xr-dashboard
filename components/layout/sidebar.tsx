"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Activity,
  FolderKanban,
  Github,
  LayoutDashboard,
  LogOut,
  Menu,
  Rocket,
  Settings,
  Terminal,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase-browser";
import { toast } from "sonner";

interface SidebarProps {
  githubUsername?: string | null;
}

const primaryNav = [
  { name: "Overview", href: "/dashboard", icon: LayoutDashboard, exact: true },
  { name: "Projects", href: "/dashboard/projects", icon: FolderKanban },
  { name: "Deployments", href: "/dashboard/deployments", icon: Rocket },
  { name: "Activity", href: "/dashboard/activity", icon: Activity },
  { name: "AI Copilot", href: "/dashboard/ai", icon: Terminal },
];

const secondaryNav = [
  { name: "GitHub Repos", href: "/dashboard/projects/github", icon: Github },
  { name: "Settings", href: "/dashboard/settings", icon: Settings },
];

function isRouteActive(pathname: string, href: string, exact?: boolean) {
  if (exact) return pathname === href;
  if (href === "/dashboard/projects" && pathname.startsWith("/dashboard/projects/github")) {
    return false;
  }
  return pathname === href || pathname.startsWith(href + "/");
}

export function Sidebar({ githubUsername }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSignOut = async () => {
    await fetch("/api/auth/session-stamp", { method: "DELETE" }).catch(() => {});
    await supabase.auth.signOut();
    toast.success("Signed out");
    router.push("/");
  };

  const renderContent = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex h-14 items-center justify-between border-b border-zinc-200 px-4 dark:border-zinc-800">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex items-center gap-2.5"
        >
          <div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <Image
              src="/images/xr-logo.png"
              alt="Pipeline XR"
              width={26}
              height={26}
              className="object-contain dark:invert"
            />
          </div>
          <div className="leading-none">
            <span className="block text-[14px] font-bold tracking-tight text-zinc-950 dark:text-white">
              Pipeline XR
            </span>
            <span className="mt-0.5 block text-[10px] font-medium text-zinc-400">
              Control Center
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 lg:hidden dark:hover:bg-zinc-800"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div>
          <p className="mb-1.5 px-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
            Workspace
          </p>
          <nav className="space-y-0.5">
            {primaryNav.map((item) => {
              const active = isRouteActive(pathname, item.href, item.exact);
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors",
                    active
                      ? "bg-zinc-950 text-white shadow-xs dark:bg-white dark:text-zinc-950"
                      : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-white"
                  )}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.name}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div>
          <p className="mb-1.5 px-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
            Configuration
          </p>
          <nav className="space-y-0.5">
            {secondaryNav.map((item) => {
              const active = isRouteActive(pathname, item.href);
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors",
                    active
                      ? "bg-zinc-950 text-white shadow-xs dark:bg-white dark:text-zinc-950"
                      : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-white"
                  )}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.name}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Footer: Connected GitHub + Sign Out */}
      <div className="border-t border-zinc-200 p-3 space-y-2 dark:border-zinc-800">
        {githubUsername && (
          <Link
            href="/dashboard/projects/github"
            onClick={onNavigate}
            className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-xs transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800"
          >
            <Github className="h-3.5 w-3.5 shrink-0 text-zinc-700 dark:text-zinc-300" />
            <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">
              @{githubUsername}
            </span>
            <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
          </Link>
        )}
        <button
          type="button"
          onClick={handleSignOut}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-zinc-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-zinc-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile trigger */}
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        className="fixed left-3 top-3 z-40 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 shadow-xs lg:hidden dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
        aria-label="Open menu"
      >
        <Menu className="h-4 w-4" />
      </button>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Mobile drawer */}
      <aside
        className={cn(
          "fixed left-0 top-0 z-50 h-screen w-[250px] border-r border-zinc-200 bg-white transition-transform duration-200 lg:hidden dark:border-zinc-800 dark:bg-zinc-950",
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {renderContent(() => setMobileOpen(false))}
      </aside>

      {/* Desktop persistent sidebar */}
      <aside className="fixed left-0 top-0 z-30 hidden h-screen w-[236px] border-r border-zinc-200 bg-white lg:block dark:border-zinc-800 dark:bg-zinc-950">
        {renderContent()}
      </aside>
    </>
  );
}
