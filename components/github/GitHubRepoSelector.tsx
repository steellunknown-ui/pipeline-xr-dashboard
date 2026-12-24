"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Loader2,
  GitBranch,
  Github,
  AlertCircle,
  TriangleAlert,
  Rocket,
  Search,
  Upload,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { createProjectFromGitHub } from "@/app/dashboard/actions/projects";
import { triggerVercelDeploy } from "@/app/dashboard/actions/deployments";
import { bulkAddEnvVariables } from "@/app/dashboard/actions/environment";
import { parseEnvText } from "@/lib/env-parser";
import { supabase } from "@/lib/supabase-browser";
import { toast } from "sonner";
import { GitHubProviderModal } from "@/components/modals/GitHubProviderModal";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

interface Repository {
  id: number;
  name: string;
  full_name: string;
  description?: string | null;
  html_url: string;
  default_branch: string;
  updated_at: string;
  language: string | null;
  private: boolean;
}

function formatRelativeDate(dateStr: string): string {
  const diffMs = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

export function GitHubRepoSelector() {
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [githubHandle, setGithubHandle] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState<number | null>(null);
  const [projectName, setProjectName] = useState("");
  const [selectedBranch, setSelectedBranch] = useState("main");
  const [selectedRepo, setSelectedRepo] = useState<Repository | null>(null);
  const [existingProjects, setExistingProjects] = useState<string[]>([]);
  const [conflictRepo, setConflictRepo] = useState<Repository | null>(null);
  const [hasGitHubAuth, setHasGitHubAuth] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [showProviderModal, setShowProviderModal] = useState(false);
  const router = useRouter();

  // Pre-flight .env wizard state
  const [newProject, setNewProject] = useState<{ id: string; auto_deploy_branch?: string } | null>(null);
  const [showEnvPrompt, setShowEnvPrompt] = useState(false);
  const [showEnvEditor, setShowEnvEditor] = useState(false);
  const [envInput, setEnvInput] = useState("");
  const [deploying, setDeploying] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsedEnvs = useMemo(() => parseEnvText(envInput), [envInput]);

  useEffect(() => {
    checkGitHubAuth();
  }, []);

  const checkGitHubAuth = async () => {
    try {
      setCheckingAuth(true);
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setHasGitHubAuth(false);
        setLoading(false);
        return;
      }

      const ghIdentity = user.identities?.find((identity) => identity.provider === "github");
      const handle =
        ghIdentity?.identity_data?.user_name ||
        ghIdentity?.identity_data?.preferred_username ||
        user.user_metadata?.user_name ||
        "";
      if (handle) setGithubHandle(handle);

      // Always try fetching repositories; /api/github/repos reads session OR encrypted user_profiles token
      setHasGitHubAuth(Boolean(ghIdentity));
      if (ghIdentity) {
        await fetchRepositories();
      } else {
        setLoading(false);
      }
    } catch (error) {
      console.error("Failed to check GitHub auth:", error);
      setHasGitHubAuth(false);
      setLoading(false);
    } finally {
      setCheckingAuth(false);
    }
  };

  const connectGitHub = async () => {
    try {
      document.cookie = "github_return_url=/dashboard/projects/github; path=/; max-age=300; SameSite=Lax";
      const response = await fetch("/api/github/oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const result = await response.json();

      if (!result.success) {
        if (result.error_code === "PROVIDER_MISMATCH") {
          setShowProviderModal(true);
          return;
        }
        toast.error(result.error || "Failed to connect GitHub");
        return;
      }

      if (result.url) {
        window.location.href = result.url;
      }
    } catch {
      toast.error("Failed to initiate GitHub connection");
    }
  };

  const fetchRepositories = async () => {
    try {
      const response = await fetch("/api/github/repos");
      const data = await response.json();

      if (!response.ok) {
        if (data.error_code === "PROVIDER_MISMATCH") {
          setShowProviderModal(true);
          setLoading(false);
          return;
        }
        if (response.status === 401) {
          setHasGitHubAuth(false);
        }
        toast.error(data.error || "Failed to load repositories");
        setLoading(false);
        return;
      }

      const list: Repository[] = Array.isArray(data) ? data : data.repositories || [];
      // Sort explicitly by most recently updated date-wise
      list.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
      setRepositories(list);

      const { data: projects } = await supabase
        .from("projects")
        .select("github_repo_url")
        .not("github_repo_url", "is", null);

      setExistingProjects((projects || []).map((p) => p.github_repo_url));
    } catch {
      toast.error("Failed to load repositories");
    } finally {
      setLoading(false);
    }
  };

  const filteredRepos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return repositories;
    return repositories.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.full_name.toLowerCase().includes(q) ||
        (r.language || "").toLowerCase().includes(q)
    );
  }, [repositories, searchQuery]);

  const createProject = async (repo: Repository) => {
    if (!projectName.trim()) {
      toast.error("Please enter a project name");
      return;
    }

    const ownerLogin = repo.full_name.split("/")[0];
    setCreating(repo.id);
    try {
      const result = await createProjectFromGitHub({
        name: projectName.trim(),
        full_name: repo.full_name,
        owner: { login: ownerLogin },
        default_branch: selectedBranch.trim() || repo.default_branch,
      });

      if (result.success && result.data) {
        toast.success(`Project "${projectName}" imported!`);
        setExistingProjects((prev) =>
          prev.includes(`https://github.com/${repo.full_name}`)
            ? prev
            : [...prev, `https://github.com/${repo.full_name}`]
        );
        setNewProject(result.data);
        setShowEnvPrompt(true);
        setShowEnvEditor(false);
        setEnvInput("");
      } else if (result.isDuplicate) {
        toast.error(`Project already exists for ${repo.full_name}`);
      } else {
        toast.error(result.error || "Failed to create project");
      }
    } catch {
      toast.error("Failed to create project");
    } finally {
      setCreating(null);
    }
  };

  const handleEnvFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      const parsed = parseEnvText(content, file.name);
      if (parsed.length === 0) {
        toast.error("No valid KEY=VALUE or CSV pairs found.");
      } else {
        const block = parsed.map((p) => `${p.key}=${p.value}`).join("\n");
        setEnvInput((prev) => (prev.trim() ? `${prev.trim()}\n${block}` : block));
        toast.success(`Parsed ${parsed.length} variable(s) from ${file.name}`);
      }
    } catch {
      toast.error("Failed to read file");
    } finally {
      e.target.value = "";
    }
  };

  const handleSaveEnvsAndDeploy = async () => {
    if (!newProject) return;
    if (parsedEnvs.length === 0) {
      toast.error("Paste or upload at least one environment variable, or go back and skip.");
      return;
    }

    setDeploying(true);
    try {
      const saveRes = await bulkAddEnvVariables(
        parsedEnvs.map((item) => ({
          key: item.key,
          value: item.value,
          environment: "production",
          project_id: newProject.id,
        }))
      );
      if (!saveRes.success) {
        toast.error(saveRes.error || "Failed to save environment variables");
        setDeploying(false);
        return;
      }
      toast.success(`Encrypted & saved ${parsedEnvs.length} environment variable(s)!`);
      await handleDeployNow(false);
    } catch {
      toast.error("Failed to save environment variables");
      setDeploying(false);
    }
  };

  const handleDeployNow = async (skipEnvCheck = true) => {
    if (!newProject) return;
    setDeploying(true);
    try {
      const result = await triggerVercelDeploy({
        projectId: newProject.id,
        environment: "production",
        branch: newProject.auto_deploy_branch || selectedBranch || selectedRepo?.default_branch || "main",
        skipEnvCheck,
      });

      if (result.success && result.data) {
        toast.success("Deployment started! Redirecting to live logs...");
        router.push(`/dashboard/deployments/${result.data.id}/logs`);
      } else {
        toast.error(result.error || result.message || "Failed to start deployment");
        setDeploying(false);
      }
    } catch {
      toast.error("Failed to start deployment");
      setDeploying(false);
    }
  };

  if (checkingAuth || loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (!hasGitHubAuth) {
    return (
      <div className="space-y-6">
        <GitHubProviderModal open={showProviderModal} onOpenChange={setShowProviderModal} />
        <div>
          <h2 className="text-2xl font-bold">Import from GitHub</h2>
          <p className="text-muted-foreground">Connect your GitHub account to import repositories</p>
        </div>

        <Card>
          <CardContent className="p-8">
            <div className="flex flex-col items-center text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center">
                <AlertCircle className="h-8 w-8 text-muted-foreground" />
              </div>
              <div>
                <h3 className="text-lg font-semibold mb-2">GitHub Connection Required</h3>
                <p className="text-muted-foreground max-w-md">
                  Sign in or connect GitHub to load your repositories (public &amp; private).
                </p>
              </div>
              <Button onClick={connectGitHub} size="lg" className="mt-4">
                <Github className="h-5 w-5 mr-2" />
                Connect GitHub OAuth
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const closeWizard = () => {
    if (deploying || creating !== null) return;
    setSelectedRepo(null);
    setShowEnvPrompt(false);
    setShowEnvEditor(false);
    setNewProject(null);
    setEnvInput("");
  };

  return (
    <div className="space-y-6">
      <GitHubProviderModal open={showProviderModal} onOpenChange={setShowProviderModal} />

      {/* Unified Import -> Env Setup -> Deploy Wizard Modal (single portal eliminates Radix focus/dismiss races) */}
      <Dialog
        open={!!selectedRepo || showEnvPrompt}
        onOpenChange={(o) => {
          if (!o) {
            closeWizard();
          }
        }}
      >
        {!showEnvPrompt ? (
          <DialogContent className="max-w-md bg-background text-foreground border-border">
            <DialogHeader>
              <DialogTitle className="text-xl text-foreground">Create Project</DialogTitle>
              <DialogDescription className="text-muted-foreground">
                Configure your project for {selectedRepo?.full_name}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="projectName">Project Name</Label>
                <Input
                  id="projectName"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="Enter project name"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="branchName">Branch to Deploy</Label>
                <Input
                  id="branchName"
                  className="font-mono"
                  value={selectedBranch}
                  onChange={(e) => setSelectedBranch(e.target.value)}
                  placeholder="main"
                />
              </div>
            </div>
            <DialogFooter className="flex gap-2 sm:justify-between">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={closeWizard}
              >
                Cancel
              </Button>
              <Button
                type="button"
                className="flex-1"
                onClick={() => selectedRepo && createProject(selectedRepo)}
                disabled={creating === selectedRepo?.id || !projectName.trim()}
              >
                {creating === selectedRepo?.id ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Creating...
                  </>
                ) : (
                  "Continue"
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : (
          <DialogContent className="max-w-lg bg-background text-foreground border-border">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-xl text-foreground">
                <div className="w-9 h-9 rounded-full bg-muted border border-border flex items-center justify-center">
                  <Rocket className="w-5 h-5 text-foreground" />
                </div>
                {showEnvEditor ? "Configure Environment Variables" : "Ready to Deploy"}
              </DialogTitle>
              <DialogDescription className="pt-2 text-sm text-muted-foreground">
                {showEnvEditor
                  ? "Paste your .env block or upload a .env / .txt / .csv file. Keys are automatically split, encrypted, and synced to your build environment."
                  : "Does this project require Environment Variables (.env) like API keys or Database URLs?"}
              </DialogDescription>
            </DialogHeader>

            {showEnvEditor ? (
              <div className="space-y-3 py-2">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-muted-foreground">Supports .env, .txt, and .csv</span>
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".env,.txt,.csv,text/plain,text/csv"
                      onChange={handleEnvFileUpload}
                      className="hidden"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-7 text-xs"
                    >
                      <Upload className="w-3.5 h-3.5 mr-1.5" />
                      Upload .env / CSV / TXT
                    </Button>
                  </div>
                </div>
                <Textarea
                  rows={6}
                  value={envInput}
                  onChange={(e) => setEnvInput(e.target.value)}
                  placeholder={"SERVICE_CONNECTION_URI=...\nNEXT_PUBLIC_SITE_URL=https://..."}
                  className="font-mono text-xs"
                />
                {parsedEnvs.length > 0 && (
                  <div className="p-2.5 rounded bg-muted border border-border text-xs">
                    <p className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1.5 mb-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Auto-split {parsedEnvs.length} variable(s):
                    </p>
                    <p className="font-mono text-muted-foreground break-all">
                      {parsedEnvs.map((e) => e.key).join(", ")}
                    </p>
                  </div>
                )}
                <DialogFooter className="flex flex-col sm:flex-row gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={deploying}
                    onClick={() => setShowEnvEditor(false)}
                  >
                    Back
                  </Button>
                  <Button
                    type="button"
                    disabled={deploying || parsedEnvs.length === 0}
                    onClick={handleSaveEnvsAndDeploy}
                  >
                    {deploying ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving &amp; Deploying...
                      </>
                    ) : (
                      `Save ${parsedEnvs.length} Key(s) & Deploy`
                    )}
                  </Button>
                </DialogFooter>
              </div>
            ) : (
              <DialogFooter className="flex flex-col sm:flex-row gap-2 mt-4 sm:space-x-0">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full sm:w-1/2"
                  disabled={deploying}
                  onClick={() => setShowEnvEditor(true)}
                >
                  Yes, Paste / Upload .env
                </Button>
                <Button
                  type="button"
                  className="w-full sm:w-1/2"
                  onClick={() => handleDeployNow(true)}
                  disabled={deploying}
                >
                  {deploying ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Deploying...
                    </>
                  ) : (
                    "No, Deploy Now"
                  )}
                </Button>
              </DialogFooter>
            )}
          </DialogContent>
        )}
      </Dialog>

      {/* Already Deployed Conflict Modal */}
      <Dialog open={!!conflictRepo} onOpenChange={(o) => !o && setConflictRepo(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-full bg-yellow-100 dark:bg-yellow-950 flex items-center justify-center">
                <TriangleAlert className="w-4 h-4 text-yellow-600 dark:text-yellow-400" />
              </div>
              Repository Already Imported
            </DialogTitle>
            <DialogDescription className="pt-2 text-base">
              <strong className="text-foreground">{conflictRepo?.full_name}</strong> is already connected to a project in Pipeline XR.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="default" onClick={() => setConflictRepo(null)}>
              Understood
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Header + GitHub identity + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold">Select GitHub Repository</h2>
            {githubHandle && (
              <Badge variant="secondary" className="gap-1">
                <Github className="w-3 h-3" /> @{githubHandle}
              </Badge>
            )}
          </div>
          <p className="text-muted-foreground text-sm mt-1">
            Sorted by most recently updated · Supports public &amp; private repositories
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search repositories..."
            className="pl-9"
          />
        </div>
      </div>

      <div className="grid gap-3">
        {filteredRepos.map((repo) => {
          const repoUrl = `https://github.com/${repo.full_name}`;
          const alreadyExists = existingProjects.includes(repoUrl);
          return (
            <Card key={repo.id} className="hover:shadow-md transition-shadow">
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <h3 className="font-semibold truncate">{repo.name}</h3>
                      {repo.private && <Badge variant="secondary">Private</Badge>}
                      {repo.language && <Badge variant="outline">{repo.language}</Badge>}
                    </div>
                    <p className="text-sm text-muted-foreground truncate mb-2">{repo.full_name}</p>
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      <div className="flex items-center gap-1">
                        <GitBranch className="h-3 w-3" />
                        {repo.default_branch}
                      </div>
                      <div className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        Updated {formatRelativeDate(repo.updated_at)} ({new Date(repo.updated_at).toLocaleDateString()})
                      </div>
                    </div>
                  </div>
                  <Button
                    onClick={() => {
                      if (alreadyExists) {
                        setConflictRepo(repo);
                      } else {
                        setSelectedRepo(repo);
                        setProjectName(repo.name);
                        setSelectedBranch(repo.default_branch || "main");
                      }
                    }}
                    disabled={creating !== null}
                    variant={alreadyExists ? "secondary" : "default"}
                  >
                    {alreadyExists ? "Already Imported" : "Select"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {filteredRepos.length === 0 && (
        <Card>
          <CardContent className="p-8 text-center">
            <p className="text-muted-foreground">
              {searchQuery ? `No repositories matching "${searchQuery}"` : "No repositories found"}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
