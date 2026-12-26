"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  ChevronRight,
  Cpu,
  FileArchive,
  FolderKanban,
  Github,
  Globe,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Moon,
  Rocket,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  Sliders,
  Sun,
  Terminal,
  Trash2,
  User,
  Webhook,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase-browser";
import { getProjects } from "@/app/dashboard/actions";
import type { Project } from "@/lib/types/database";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";

type MenuView = "root" | "project-settings-pick-project" | "project-settings-pick-section";

const PROJECT_SETTING_SECTIONS = [
  {
    id: "general",
    label: "General & Auto-Deploy",
    description: "Project name, connected repo, and branch settings",
    icon: Sliders,
    path: (id: string) => `/dashboard/projects/${id}/settings`,
  },
  {
    id: "domains",
    label: "Custom Domains & DNS",
    description: "Connect your own domain, copy DNS records & verify SSL",
    icon: Globe,
    path: (id: string) => `/dashboard/projects/${id}/settings#custom-domains`,
  },
  {
    id: "env",
    label: "Environment Variables (.env)",
    description: "Encrypted secrets, CSV import & Email OTP protection",
    icon: KeyRound,
    path: (id: string) => `/dashboard/projects/${id}/environment`,
  },
  {
    id: "webhooks",
    label: "GitHub Webhooks & CI/CD",
    description: "Auto-redeploy trigger URL and webhook secret",
    icon: Webhook,
    path: (id: string) => `/dashboard/projects/${id}/settings#webhooks`,
  },
  {
    id: "danger",
    label: "Maintenance & Danger Zone",
    description: "Backfill production URLs or permanently delete project",
    icon: Trash2,
    path: (id: string) => `/dashboard/projects/${id}/settings#danger-zone`,
  },
] as const;

export function CommandMenu() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [view, setView] = React.useState<MenuView>("root");
  const [projects, setProjects] = React.useState<Project[]>([]);
  const [projectsLoaded, setProjectsLoaded] = React.useState(false);
  const [selectedProject, setSelectedProject] = React.useState<Project | null>(null);
  const [searchValue, setSearchValue] = React.useState("");

  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  // Reset nested picker whenever dialog opens/closes & lazily load real projects
  React.useEffect(() => {
    if (!open) {
      setView("root");
      setSelectedProject(null);
      setSearchValue("");
      return;
    }
    if (!projectsLoaded) {
      getProjects()
        .then((res) => {
          if (res.success) setProjects(res.data || []);
        })
        .catch(() => { })
        .finally(() => setProjectsLoaded(true));
    }
  }, [open, projectsLoaded]);

  const runCommand = React.useCallback((command: () => void) => {
    setOpen(false);
    command();
  }, []);

  const handleToggleTheme = () => {
    const isDark = document.documentElement.classList.contains("dark");
    const next = isDark ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      localStorage.setItem("theme", next);
    } catch { }
    toast.success(`Switched to ${next} mode`);
  };

  const handleSignOut = async () => {
    await fetch("/api/auth/session-stamp", { method: "DELETE" }).catch(() => { });
    await supabase.auth.signOut();
    toast.success("Signed out");
    router.push("/");
  };

  const openProjectSettingsFlow = () => {
    setSearchValue("");
    if (projects.length === 1) {
      setSelectedProject(projects[0]);
      setView("project-settings-pick-section");
    } else {
      setView("project-settings-pick-project");
    }
  };

  return (
    <>
      <Button
        variant="outline"
        className="relative h-9 w-full justify-start rounded-lg border-zinc-200 bg-zinc-50/80 text-sm font-normal text-zinc-500 shadow-none hover:bg-zinc-100 sm:pr-12 md:w-44 lg:w-64 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800"
        onClick={() => setOpen(true)}
      >
        <Search className="mr-2 h-4 w-4 shrink-0" />
        <span className="truncate">Search pages &amp; actions…</span>
        <kbd className="pointer-events-none absolute right-[0.35rem] top-[0.45rem] hidden h-5 select-none items-center gap-0.5 rounded border border-zinc-200 bg-white px-1.5 font-mono text-[10px] font-medium text-zinc-500 sm:flex dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400">
          <span className="text-[11px]">⌘</span>K
        </kbd>
      </Button>

      <CommandDialog open={open} onOpenChange={setOpen}>
        {view !== "root" && (
          <div className="flex items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
            <button
              type="button"
              onClick={() => {
                setSearchValue("");
                if (view === "project-settings-pick-section" && projects.length > 1) {
                  setView("project-settings-pick-project");
                } else {
                  setSelectedProject(null);
                  setView("root");
                }
              }}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
            <ChevronRight className="h-3 w-3 text-zinc-400" />
            <span className="font-semibold text-zinc-950 dark:text-white truncate">
              {view === "project-settings-pick-project"
                ? "Project Settings — Choose a Project"
                : `${selectedProject?.name || "Project"} — Choose Setting`}
            </span>
          </div>
        )}

        <CommandInput
          value={searchValue}
          onValueChange={setSearchValue}
          placeholder={
            view === "root"
              ? "Search pages, projects, domains, settings, actions…"
              : view === "project-settings-pick-project"
                ? "Select a project to configure…"
                : "Which project setting do you want to open?"
          }
        />

        <CommandList className="max-h-[420px]">
          <CommandEmpty>No matching pages, projects, or actions.</CommandEmpty>

          {view === "root" && (
            <>
              {/* Pages & Navigation */}
              <CommandGroup heading="Workspace Pages">
                <CommandItem
                  value="overview dashboard home kpi drag drop"
                  onSelect={() => runCommand(() => router.push("/dashboard"))}
                >
                  <LayoutDashboard className="mr-2.5 h-4 w-4 text-zinc-500" />
                  <div className="flex flex-col">
                    <span>Overview</span>
                    <span className="text-[11px] text-muted-foreground">
                      KPIs, drag &amp; drop deploy &amp; recent builds
                    </span>
                  </div>
                </CommandItem>

                <CommandItem
                  value="projects apps repositories list"
                  onSelect={() => runCommand(() => router.push("/dashboard/projects"))}
                >
                  <FolderKanban className="mr-2.5 h-4 w-4 text-zinc-500" />
                  <div className="flex flex-col">
                    <span>Projects</span>
                    <span className="text-[11px] text-muted-foreground">
                      Manage GitHub repos &amp; uploaded archives
                    </span>
                  </div>
                </CommandItem>

                <CommandItem
                  value="deployments builds passed failed rollback history"
                  onSelect={() => runCommand(() => router.push("/dashboard/deployments"))}
                >
                  <Rocket className="mr-2.5 h-4 w-4 text-zinc-500" />
                  <div className="flex flex-col">
                    <span>Deployments</span>
                    <span className="text-[11px] text-muted-foreground">
                      Filter passed/failed builds &amp; roll back safely
                    </span>
                  </div>
                </CommandItem>

                <CommandItem
                  value="activity audit log events history"
                  onSelect={() => runCommand(() => router.push("/dashboard/activity"))}
                >
                  <Activity className="mr-2.5 h-4 w-4 text-zinc-500" />
                  <div className="flex flex-col">
                    <span>Activity</span>
                    <span className="text-[11px] text-muted-foreground">
                      Full workspace audit trail &amp; timestamps
                    </span>
                  </div>
                </CommandItem>

                <CommandItem
                  value="ai copilot chatbot assistant csv pdf docs error fix"
                  onSelect={() => runCommand(() => router.push("/dashboard/ai"))}
                >
                  <Terminal className="mr-2.5 h-4 w-4 text-zinc-500" />
                  <div className="flex flex-col">
                    <span>XR DevOps AI Copilot</span>
                    <span className="text-[11px] text-muted-foreground">
                      Analyze logs, code, CSV, PDF &amp; .env files
                    </span>
                  </div>
                </CommandItem>

                <CommandItem
                  value="logs build stream errors terminal"
                  onSelect={() => runCommand(() => router.push("/dashboard/logs"))}
                >
                  <ScrollText className="mr-2.5 h-4 w-4 text-zinc-500" />
                  <span>Build Logs</span>
                </CommandItem>

                <CommandItem
                  value="github repositories import connect branch"
                  onSelect={() => runCommand(() => router.push("/dashboard/projects/github"))}
                >
                  <Github className="mr-2.5 h-4 w-4 text-zinc-500" />
                  <span>GitHub Repositories</span>
                </CommandItem>
              </CommandGroup>

              <CommandSeparator />

              {/* Settings — zero ambiguity between Account vs Project Settings */}
              <CommandGroup heading="Settings">
                <CommandItem
                  value="settings account user profile name email password security delete"
                  onSelect={() => runCommand(() => router.push("/dashboard/settings"))}
                >
                  <User className="mr-2.5 h-4 w-4 text-zinc-500" />
                  <div className="flex flex-col">
                    <span>Account Settings</span>
                    <span className="text-[11px] text-muted-foreground">
                      Profile, connected accounts, security &amp; theme
                    </span>
                  </div>
                  <CommandShortcut>⌘S</CommandShortcut>
                </CommandItem>

                <CommandItem
                  value="project settings configure domains dns env environment webhooks branch danger"
                  onSelect={openProjectSettingsFlow}
                >
                  <Settings className="mr-2.5 h-4 w-4 text-zinc-500" />
                  <div className="flex flex-col">
                    <span>Project Settings…</span>
                    <span className="text-[11px] text-muted-foreground">
                      Choose a project, then pick Domains, Env, Webhooks or General
                    </span>
                  </div>
                  <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
                </CommandItem>

                <CommandItem
                  value="byok custom ai api key openai anthropic gemini groq openrouter engine"
                  onSelect={() => runCommand(() => router.push("/dashboard/settings#ai-engine"))}
                >
                  <Cpu className="mr-2.5 h-4 w-4 text-zinc-500" />
                  <div className="flex flex-col">
                    <span>Custom AI Engine (BYOK)</span>
                    <span className="text-[11px] text-muted-foreground">
                      Connect your own encrypted AI API key &amp; model
                    </span>
                  </div>
                </CommandItem>
              </CommandGroup>

              <CommandSeparator />

              {/* Quick Actions */}
              <CommandGroup heading="Quick Actions">
                <CommandItem
                  value="import repo deploy github new"
                  onSelect={() => runCommand(() => router.push("/dashboard/projects/github"))}
                >
                  <Github className="mr-2.5 h-4 w-4 text-zinc-500" />
                  <span>Import Repository from GitHub</span>
                </CommandItem>

                <CommandItem
                  value="upload zip folder drag drop deploy python next react go rust"
                  onSelect={() => runCommand(() => router.push("/dashboard/projects"))}
                >
                  <FileArchive className="mr-2.5 h-4 w-4 text-zinc-500" />
                  <span>Deploy Project Folder / .ZIP</span>
                </CommandItem>

                <CommandItem
                  value="validate repo check repository compatibility"
                  onSelect={() => runCommand(() => router.push("/dashboard/validate-repo"))}
                >
                  <ShieldCheck className="mr-2.5 h-4 w-4 text-zinc-500" />
                  <span>Validate Repository</span>
                </CommandItem>

                <CommandItem
                  value="theme dark light appearance mode toggle"
                  onSelect={() => runCommand(handleToggleTheme)}
                >
                  <Sun className="mr-2.5 h-4 w-4 text-zinc-500 dark:hidden" />
                  <Moon className="mr-2.5 hidden h-4 w-4 text-zinc-500 dark:block" />
                  <span>Toggle Light / Dark Theme</span>
                </CommandItem>

                <CommandItem
                  value="sign out logout exit account"
                  onSelect={() => runCommand(handleSignOut)}
                >
                  <LogOut className="mr-2.5 h-4 w-4 text-red-500" />
                  <span className="text-red-600 dark:text-red-400">Sign Out</span>
                </CommandItem>
              </CommandGroup>

              {/* Live User Projects */}
              {projects.length > 0 && (
                <>
                  <CommandSeparator />
                  <CommandGroup heading="Your Projects">
                    {projects.slice(0, 8).map((project) => (
                      <CommandItem
                        key={project.id}
                        value={`project ${project.name} ${project.github_repo_full_name || "zip"}`}
                        onSelect={() =>
                          runCommand(() => router.push(`/dashboard/projects/${project.id}`))
                        }
                      >
                        <FolderKanban className="mr-2.5 h-4 w-4 text-zinc-400" />
                        <span className="truncate">{project.name}</span>
                        <span className="ml-auto rounded border border-zinc-200 px-1.5 py-0.5 text-[10px] text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
                          {project.source_type === "zip" ? ".ZIP" : "GitHub"}
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </>
              )}
            </>
          )}

          {/* Nested Step 1: Choose which project's settings to open */}
          {view === "project-settings-pick-project" && (
            <CommandGroup heading="Select a Project">
              {projects.length === 0 ? (
                <CommandItem
                  onSelect={() => runCommand(() => router.push("/dashboard/projects"))}
                >
                  <FolderKanban className="mr-2.5 h-4 w-4 text-zinc-400" />
                  <span>No projects yet — create or import one first</span>
                </CommandItem>
              ) : (
                projects.map((project) => (
                  <CommandItem
                    key={project.id}
                    value={`${project.name} ${project.github_repo_full_name || "archive"}`}
                    onSelect={() => {
                      setSelectedProject(project);
                      setSearchValue("");
                      setView("project-settings-pick-section");
                    }}
                  >
                    <FolderKanban className="mr-2.5 h-4 w-4 text-zinc-500" />
                    <div className="flex flex-col min-w-0">
                      <span className="truncate">{project.name}</span>
                      <span className="truncate text-[11px] text-muted-foreground">
                        {project.github_repo_full_name || "Uploaded Archive (.ZIP)"}
                      </span>
                    </div>
                    <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
                  </CommandItem>
                ))
              )}
            </CommandGroup>
          )}

          {/* Nested Step 2: Choose WHICH type of project setting */}
          {view === "project-settings-pick-section" && selectedProject && (
            <CommandGroup heading={`Settings for ${selectedProject.name}`}>
              {PROJECT_SETTING_SECTIONS.map((sec) => {
                const Icon = sec.icon;
                return (
                  <CommandItem
                    key={sec.id}
                    value={`${sec.label} ${sec.description}`}
                    onSelect={() =>
                      runCommand(() => router.push(sec.path(selectedProject.id)))
                    }
                  >
                    <Icon className="mr-2.5 h-4 w-4 text-zinc-500" />
                    <div className="flex flex-col">
                      <span>{sec.label}</span>
                      <span className="text-[11px] text-muted-foreground">
                        {sec.description}
                      </span>
                    </div>
                    <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
                  </CommandItem>
                );
              })}
            </CommandGroup>
          )}
        </CommandList>
      </CommandDialog>
    </>
  );
}
