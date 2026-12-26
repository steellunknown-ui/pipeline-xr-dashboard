"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Activity,
  ChevronRight,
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

function BrandLogo({ active }: { active: boolean }) {
  return (
    <div
      className={cn(
        "flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-zinc-700/80 bg-zinc-950 shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
        active ? "scale-105 rotate-0" : "scale-100 -rotate-3"
      )}
    >
      <img src="/icon.svg" alt="Pipeline XR" className="h-9 w-9 object-contain" />
    </div>
  );
}

export function Sidebar({ githubUsername }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const handleSignOut = async () => {
    await fetch("/api/auth/session-stamp", { method: "DELETE" }).catch(() => {});
    await supabase.auth.signOut();
    toast.success("Signed out");
    router.push("/");
  };

  /**
   * Key to zero-shake animations: every icon lives inside a fixed 44px left column
   * (12px sidebar padding + 44px icon slot + 12px right padding = 68px collapsed).
   * Icons NEVER change alignment or jump horizontally during expand/collapse!
   */
  const renderNavRow = (
    item: { name: string; href: string; icon: React.ElementType; exact?: boolean },
    isOpen: boolean,
    onNavigate?: () => void
  ) => {
    const active = isRouteActive(pathname, item.href, item.exact);
    const Icon = item.icon;
    return (
      <Link
        key={item.name}
        href={item.href}
        onClick={onNavigate}
        title={!isOpen ? item.name : undefined}
        className={cn(
          "group flex h-10 w-full items-center overflow-hidden rounded-xl transition-colors duration-150",
          active
            ? "bg-zinc-950 text-white shadow-xs dark:bg-white dark:text-zinc-950"
            : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-white"
        )}
      >
        <span className="flex h-10 w-[44px] shrink-0 items-center justify-center">
          <Icon className="h-[18px] w-[18px] transition-transform duration-150 group-hover:scale-105" />
        </span>
        <span
          className={cn(
            "flex min-w-0 flex-1 items-center justify-between pr-3 whitespace-nowrap text-[13px] font-medium transition-[opacity,transform] duration-150 ease-out",
            isOpen ? "translate-x-0 opacity-100 delay-75" : "-translate-x-1 opacity-0 pointer-events-none"
          )}
        >
          <span className="truncate">{item.name}</span>
          {active && <ChevronRight className="ml-2 h-3.5 w-3.5 shrink-0 opacity-60" />}
        </span>
      </Link>
    );
  };

  return (
    <>
      {/* Mobile toggle */}
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        className="fixed left-3 top-3 z-40 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 shadow-xs lg:hidden dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
        aria-label="Open menu"
      >
        <Menu className="h-4 w-4" />
      </button>

      {/* Mobile overlay */}
      <div
        onClick={() => setMobileOpen(false)}
        className={cn(
          "fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] transition-opacity duration-200 lg:hidden",
          mobileOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
      />

      {/* Mobile slide-over drawer */}
      <aside
        className={cn(
          "fixed left-0 top-0 z-50 flex h-screen w-[248px] flex-col border-r border-zinc-200 bg-white transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] lg:hidden dark:border-zinc-800 dark:bg-zinc-950",
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-zinc-200 px-3 dark:border-zinc-800">
          <Link
            href="/dashboard"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5"
          >
            <span className="flex w-[44px] shrink-0 items-center justify-center">
              <BrandLogo active />
            </span>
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
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          <div>
            <p className="mb-1.5 px-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
              Workspace
            </p>
            <nav className="space-y-1">
              {primaryNav.map((item) => renderNavRow(item, true, () => setMobileOpen(false)))}
            </nav>
          </div>
          <div>
            <p className="mb-1.5 px-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
              Configuration
            </p>
            <nav className="space-y-1">
              {secondaryNav.map((item) => renderNavRow(item, true, () => setMobileOpen(false)))}
            </nav>
          </div>
        </div>

        <div className="border-t border-zinc-200 p-3 space-y-2 dark:border-zinc-800">
          {githubUsername && (
            <Link
              href="/dashboard/projects/github"
              onClick={() => setMobileOpen(false)}
              className="flex h-9 items-center overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 text-xs dark:border-zinc-800 dark:bg-zinc-900"
            >
              <span className="flex w-[44px] shrink-0 items-center justify-center">
                <Github className="h-4 w-4" />
              </span>
              <span className="flex flex-1 items-center justify-between pr-3">
                <span className="truncate font-medium">@{githubUsername}</span>
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
              </span>
            </Link>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            className="flex h-10 w-full items-center overflow-hidden rounded-xl text-[13px] font-medium text-zinc-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-zinc-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
          >
            <span className="flex w-[44px] shrink-0 items-center justify-center">
              <LogOut className="h-[18px] w-[18px]" />
            </span>
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Desktop silky-smooth collapsible rail (pure CSS width + locked 44px icon slot) */}
      <aside
        onMouseEnter={() => setExpanded(true)}
        onMouseLeave={() => setExpanded(false)}
        className={cn(
          "fixed left-0 top-0 z-30 hidden h-screen flex-col overflow-hidden border-r border-zinc-200 bg-white will-change-[width] transition-[width,box-shadow] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] lg:flex dark:border-zinc-800 dark:bg-zinc-950",
          expanded
            ? "w-[236px] shadow-xl shadow-black/5 dark:shadow-black/40"
            : "w-[68px] shadow-none"
        )}
      >
        {/* Fixed-anchor Animated Brand Header */}
        <div className="flex h-14 shrink-0 items-center border-b border-zinc-200 px-3 dark:border-zinc-800">
          <Link href="/dashboard" className="flex w-full items-center overflow-hidden">
            <span className="flex w-[44px] shrink-0 items-center justify-center">
              <BrandLogo active={expanded} />
            </span>
            <div
              className={cn(
                "pl-2 leading-none whitespace-nowrap transition-[opacity,transform] duration-150 ease-out",
                expanded ? "translate-x-0 opacity-100 delay-75" : "-translate-x-1 opacity-0 pointer-events-none"
              )}
            >
              <span className="block text-[14px] font-bold tracking-tight text-zinc-950 dark:text-white">
                Pipeline XR
              </span>
              <span className="mt-0.5 block text-[10px] font-medium text-zinc-400">
                Control Center
              </span>
            </div>
          </Link>
        </div>

        {/* Navigation (locked px-3 so icons never budge!) */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 space-y-5">
          <div>
            <div className="relative mb-1.5 flex h-4 items-center overflow-hidden px-2">
              <span
                className={cn(
                  "text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400 whitespace-nowrap transition-opacity duration-150",
                  expanded ? "opacity-100 delay-75" : "opacity-0"
                )}
              >
                Workspace
              </span>
              <span
                className={cn(
                  "absolute left-1/2 h-px w-5 -translate-x-1/2 bg-zinc-200 transition-opacity duration-150 dark:bg-zinc-800",
                  expanded ? "opacity-0" : "opacity-100"
                )}
              />
            </div>
            <nav className="space-y-1">
              {primaryNav.map((item) => renderNavRow(item, expanded))}
            </nav>
          </div>

          <div>
            <div className="relative mb-1.5 flex h-4 items-center overflow-hidden px-2">
              <span
                className={cn(
                  "text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400 whitespace-nowrap transition-opacity duration-150",
                  expanded ? "opacity-100 delay-75" : "opacity-0"
                )}
              >
                Configuration
              </span>
              <span
                className={cn(
                  "absolute left-1/2 h-px w-5 -translate-x-1/2 bg-zinc-200 transition-opacity duration-150 dark:bg-zinc-800",
                  expanded ? "opacity-0" : "opacity-100"
                )}
              />
            </div>
            <nav className="space-y-1">
              {secondaryNav.map((item) => renderNavRow(item, expanded))}
            </nav>
          </div>
        </div>

        {/* Footer (locked px-3 so GitHub & Sign Out never shift!) */}
        <div className="shrink-0 border-t border-zinc-200 p-3 space-y-1.5 dark:border-zinc-800">
          {githubUsername && (
            <Link
              href="/dashboard/projects/github"
              title={!expanded ? `@${githubUsername}` : undefined}
              className="flex h-9 w-full items-center overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 text-xs transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800"
            >
              <span className="relative flex h-9 w-[42px] shrink-0 items-center justify-center">
                <Github className="h-4 w-4 text-zinc-700 dark:text-zinc-300" />
                <span
                  className={cn(
                    "absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500 transition-opacity duration-150",
                    expanded ? "opacity-0" : "opacity-100"
                  )}
                />
              </span>
              <span
                className={cn(
                  "flex min-w-0 flex-1 items-center justify-between pr-2.5 whitespace-nowrap transition-[opacity,transform] duration-150 ease-out",
                  expanded ? "translate-x-0 opacity-100 delay-75" : "-translate-x-1 opacity-0 pointer-events-none"
                )}
              >
                <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                  @{githubUsername}
                </span>
                <span className="ml-2 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
              </span>
            </Link>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            title={!expanded ? "Sign Out" : undefined}
            className="flex h-10 w-full items-center overflow-hidden rounded-xl text-[13px] font-medium text-zinc-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-zinc-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
          >
            <span className="flex h-10 w-[44px] shrink-0 items-center justify-center">
              <LogOut className="h-[18px] w-[18px]" />
            </span>
            <span
              className={cn(
                "whitespace-nowrap transition-[opacity,transform] duration-150 ease-out",
                expanded ? "translate-x-0 opacity-100 delay-75" : "-translate-x-1 opacity-0 pointer-events-none"
              )}
            >
              Sign Out
            </span>
          </button>
        </div>
      </aside>
    </>
  );
}
