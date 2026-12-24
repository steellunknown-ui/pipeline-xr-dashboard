"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  Calendar,
  Clock,
  FileArchive,
  FolderKanban,
  GitBranch,
  Github,
  KeyRound,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  Settings,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { Project } from "@/lib/types/database";
import { createProject, getProjects, deleteProject } from "../actions";
import { triggerVercelDeploy, createDeployment } from "../actions/deployments";
import { GitHubProviderModal } from "@/components/modals/GitHubProviderModal";
import { getGitHubConnectionState } from "@/lib/github-provider-guard";
import { GitHubNotConnected } from "@/components/deployment/EmptyStates";
import { DragDropUploader } from "@/components/deployment/DragDropUploader";

type SourceFilter = "all" | "github" | "zip";

function formatDate(iso?: string) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export default function ProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [zipModalOpen, setZipModalOpen] = useState(false);
  const [formData, setFormData] = useState({ name: "", github_repo_url: "" });
  const [submitting, setSubmitting] = useState(false);
  const [deployingProjects, setDeployingProjects] = useState<Set<string>>(new Set());
  const [showProviderModal, setShowProviderModal] = useState(false);
  const [isGitHubConnected, setIsGitHubConnected] = useState(false);
  const [checkingGitHub, setCheckingGitHub] = useState(true);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [projectToSchedule, setProjectToSchedule] = useState<Project | null>(null);
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleTime, setScheduleTime] = useState("");
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");

  useEffect(() => {
    fetchProjects();
    checkGitHubConnection();
  }, []);

  const checkGitHubConnection = async () => {
    setCheckingGitHub(true);
    const state = await getGitHubConnectionState();
    setIsGitHubConnected(state.isConnected);
    setCheckingGitHub(false);
  };

  async function fetchProjects() {
    setLoading(true);
    try {
      const result = await getProjects();
      if (result.success) {
        setProjects(result.data || []);
      } else {
        toast.error(result.error || "Failed to fetch projects");
      }
    } catch {
      toast.error("Failed to load projects — try refreshing.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCreate() {
    if (!formData.name || !formData.github_repo_url) {
      toast.error("Please fill all fields");
      return;
    }
    setSubmitting(true);
    const result = await createProject(formData);
    if (result.success) {
      toast.success("Project created successfully");
      setOpen(false);
      setFormData({ name: "", github_repo_url: "" });
      fetchProjects();
    } else {
      toast.error(result.error || "Failed to create project");
    }
    setSubmitting(false);
  }

  async function handleDelete(id: string) {
    setDeleting(true);
    const result = await deleteProject(id);
    if (result.success) {
      toast.success("Project deleted");
      setProjectToDelete(null);
      fetchProjects();
    } else {
      toast.error(result.error || "Failed to delete project");
    }
    setDeleting(false);
  }

  async function handleMakeDeployment(project: Project) {
    setDeployingProjects((prev) => new Set([...prev, project.id]));
    try {
      const result =
        project.source_type === "zip" || !project.github_repo_url
          ? await createDeployment({
            projectId: project.id,
            environment: "development",
            branch: "main",
            source: "zip",
          })
          : await triggerVercelDeploy({
            projectId: project.id,
            environment: "development",
            branch: "main",
          });

      if (result.success) {
        toast.success("Deployment created! Streaming live logs...");
        router.push(`/dashboard/deployments/${result.data.id}/logs`);
      } else if (result.error_code === "ENV_REQUIRED") {
        toast.error("Configure environment variables before deploying.", {
          duration: 6000,
          action: {
            label: "Configure Env",
            onClick: () =>
              router.push(`/dashboard/projects/${project.id}/environment`),
          },
        });
      } else {
        toast.error(result.error || "Failed to create deployment");
      }
    } catch {
      toast.error("Failed to create deployment");
    } finally {
      setDeployingProjects((prev) => {
        const next = new Set(prev);
        next.delete(project.id);
        return next;
      });
    }
  }

  async function handleScheduleDeployment() {
    if (!projectToSchedule || !scheduleDate || !scheduleTime) return;
    setDeployingProjects((prev) => new Set([...prev, projectToSchedule.id]));
    setScheduleModalOpen(false);
    try {
      const scheduledFor = new Date(`${scheduleDate}T${scheduleTime}`).toISOString();
      const result =
        projectToSchedule.source_type === "zip" || !projectToSchedule.github_repo_url
          ? await createDeployment({
            projectId: projectToSchedule.id,
            environment: "development",
            branch: "main",
            source: "zip",
            scheduledFor,
          })
          : await triggerVercelDeploy({
            projectId: projectToSchedule.id,
            environment: "development",
            branch: "main",
            scheduledFor,
          });
      if (result.success) {
        toast.success(`Deployment scheduled for ${new Date(scheduledFor).toLocaleString()}`);
      } else {
        toast.error(result.error || "Failed to schedule deployment");
      }
    } catch {
      toast.error("Failed to schedule deployment");
    } finally {
      setDeployingProjects((prev) => {
        const next = new Set(prev);
        next.delete(projectToSchedule.id);
        return next;
      });
      setProjectToSchedule(null);
    }
  }

  function handleGitHubImport() {
    if (!isGitHubConnected) {
      setShowProviderModal(true);
      return;
    }
    router.push("/dashboard/projects/github");
  }

  const githubCount = projects.filter(
    (p) => p.source_type !== "zip" && Boolean(p.github_repo_url)
  ).length;
  const zipCount = projects.length - githubCount;

  const filteredProjects = projects.filter((p) => {
    const isZip = p.source_type === "zip" || !p.github_repo_url;
    if (sourceFilter === "github" && isZip) return false;
    if (sourceFilter === "zip" && !isZip) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      (p.github_repo_url || "").toLowerCase().includes(q) ||
      ((p as any).framework || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <GitHubProviderModal open={showProviderModal} onOpenChange={setShowProviderModal} />

      {/* Delete Confirmation */}
      <Dialog open={!!projectToDelete} onOpenChange={(o) => !o && setProjectToDelete(null)}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-100 dark:bg-red-950/60">
                <Trash2 className="h-4 w-4 text-red-600 dark:text-red-400" />
              </div>
              Delete Project
            </DialogTitle>
            <DialogDescription className="pt-1">
              Permanently delete{" "}
              <span className="font-semibold text-foreground">{projectToDelete?.name}</span>{" "}
              and all its deployments? This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setProjectToDelete(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => projectToDelete && handleDelete(projectToDelete.id)}
              disabled={deleting}
            >
              {deleting ? "Deleting..." : "Delete Project"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Schedule Modal */}
      <Dialog open={scheduleModalOpen} onOpenChange={setScheduleModalOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Clock className="h-4 w-4" />
              Schedule Deployment
            </DialogTitle>
            <DialogDescription>
              Pick when to deploy{" "}
              <span className="font-medium text-foreground">{projectToSchedule?.name}</span>.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>Date</Label>
              <Input type="date" value={scheduleDate} onChange={(e) => setScheduleDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Time</Label>
              <Input type="time" value={scheduleTime} onChange={(e) => setScheduleTime(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setScheduleModalOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleScheduleDeployment}
              disabled={!scheduleDate || !scheduleTime}
              className="bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
            >
              Schedule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-950 sm:text-2xl dark:text-white">
            Projects
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">
            {projects.length} {projects.length === 1 ? "project" : "projects"} in your workspace
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={fetchProjects} className="h-9 px-2.5" title="Refresh">
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
          {!isGitHubConnected && !checkingGitHub ? (
            <GitHubNotConnected onConnect={() => setShowProviderModal(true)} />
          ) : (
            <Button
              size="sm"
              variant="outline"
              onClick={handleGitHubImport}
              disabled={!isGitHubConnected || checkingGitHub}
              className="h-9"
            >
              <Github className="mr-1.5 h-3.5 w-3.5" />
              Import Repo
            </Button>
          )}
          <Dialog open={zipModalOpen} onOpenChange={setZipModalOpen}>
            <DialogTrigger asChild>
              <Button size="sm" variant="outline" className="h-9 border-dashed">
                <FileArchive className="mr-1.5 h-3.5 w-3.5" />
                Drop Folder / .ZIP
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl rounded-2xl">
              <DialogHeader>
                <DialogTitle>Instant Drag &amp; Drop Deploy</DialogTitle>
                <DialogDescription>
                  Drop a JS/TS, Python, Go, Ruby, Rust, or Static folder / .ZIP. Heavy caches like
                  node_modules, .venv, and target/ are skipped automatically.
                </DialogDescription>
              </DialogHeader>
              <DragDropUploader onDeployed={() => setZipModalOpen(false)} />
            </DialogContent>
          </Dialog>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button
                size="sm"
                className="h-9 bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                New Project
              </Button>
            </DialogTrigger>
            <DialogContent className="rounded-2xl">
              <DialogHeader>
                <DialogTitle>Create New Project</DialogTitle>
                <DialogDescription>
                  Connect a repository URL directly to your workspace.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-3">
                <div className="space-y-1.5">
                  <Label htmlFor="name">Project Name</Label>
                  <Input
                    id="name"
                    placeholder="my-app"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="github_repo_url">Repository URL</Label>
                  <Input
                    id="github_repo_url"
                    placeholder="https://github.com/username/repo"
                    value={formData.github_repo_url}
                    onChange={(e) =>
                      setFormData({ ...formData, github_repo_url: e.target.value })
                    }
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)} disabled={submitting}>
                  Cancel
                </Button>
                <Button
                  onClick={handleCreate}
                  disabled={submitting}
                  className="bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                >
                  {submitting ? "Creating..." : "Create Project"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      {projects.length > 0 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative max-w-sm flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects, repos, or frameworks…"
              className="h-9 bg-white pl-9 dark:bg-zinc-900"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {([
              { id: "all", label: "All", count: projects.length },
              { id: "github", label: "GitHub", count: githubCount },
              { id: "zip", label: "Archive / .ZIP", count: zipCount },
            ] as const).map((tab) => {
              const active = sourceFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSourceFilter(tab.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                    active
                      ? "border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-zinc-950"
                      : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  )}
                >
                  {tab.label}
                  <span className="tabular-nums opacity-75">{tab.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Grid */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-44 rounded-xl" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-300 bg-white py-16 text-center dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-800">
            <FolderKanban className="h-6 w-6 text-zinc-400" />
          </div>
          <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
            No projects yet
          </h3>
          <p className="mt-1 max-w-sm text-sm text-zinc-500 dark:text-zinc-400">
            Import a repository from GitHub or drag and drop a project folder to launch your first
            app.
          </p>
          <div className="mt-5 flex gap-2">
            <Button variant="outline" onClick={handleGitHubImport}>
              <Github className="mr-1.5 h-4 w-4" />
              Import from GitHub
            </Button>
            <Button
              onClick={() => setZipModalOpen(true)}
              className="bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
            >
              <FileArchive className="mr-1.5 h-4 w-4" />
              Drop Folder / .ZIP
            </Button>
          </div>
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 bg-white py-12 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
          No projects match your current search or filter.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredProjects.map((project, idx) => {
            const isZip = project.source_type === "zip" || !project.github_repo_url;
            const framework = (project as any).framework as string | undefined;
            return (
              <motion.div
                key={project.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.03, duration: 0.2 }}
                className="group flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5 transition-all hover:border-zinc-300 hover:shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div
                      onClick={() => router.push(`/dashboard/projects/${project.id}`)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-3"
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-sm font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white">
                        {project.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-zinc-950 group-hover:underline dark:text-white">
                          {project.name}
                        </h3>
                        <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-zinc-500 dark:text-zinc-400">
                          {isZip ? (
                            <>
                              <FileArchive className="h-3 w-3 shrink-0" />
                              Uploaded archive
                            </>
                          ) : (
                            <>
                              <GitBranch className="h-3 w-3 shrink-0" />
                              <span className="truncate">
                                {(project as any).github_repo_full_name || project.github_repo_url}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          router.push(`/dashboard/projects/${project.id}/settings`)
                        }
                        className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-white"
                        title="Project Settings"
                      >
                        <Settings className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setProjectToDelete(project)}
                        className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        title="Delete Project"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[10.5px] font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                      {isZip ? "Archive" : "GitHub"}
                    </span>
                    {framework && (
                      <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[10.5px] font-medium capitalize text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                        {framework}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-zinc-100 pt-3.5 dark:border-zinc-800">
                  <span className="inline-flex items-center gap-1.5 text-[11px] tabular-nums text-zinc-400">
                    <Calendar className="h-3 w-3" />
                    {formatDate(project.created_at)}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() =>
                        router.push(`/dashboard/projects/${project.id}/environment`)
                      }
                    >
                      <KeyRound className="mr-1 h-3 w-3" />
                      Env
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          size="sm"
                          className="h-7 bg-zinc-950 px-2.5 text-xs text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                          disabled={
                            deployingProjects.has(project.id) ||
                            (project as any).envState?.status === "REQUIRED_MISSING"
                          }
                        >
                          <Rocket className="mr-1 h-3 w-3" />
                          {deployingProjects.has(project.id) ? "Deploying…" : "Deploy"}
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleMakeDeployment(project)}>
                          <Rocket className="mr-2 h-4 w-4" /> Deploy Now
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => {
                            setProjectToSchedule(project);
                            setScheduleModalOpen(true);
                          }}
                        >
                          <Clock className="mr-2 h-4 w-4" /> Schedule…
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
