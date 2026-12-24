"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { User } from "@supabase/supabase-js";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  FolderKanban,
  Github,
  KeyRound,
  Loader2,
  Mail,
  Moon,
  Rocket,
  Save,
  ShieldCheck,
  Sun,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase-browser";
import { getUserAvatar, getUserDisplayName } from "@/lib/auth-utils";
import { getProjects, getDeployments } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { AISettingsSection } from "@/components/settings/AISettingsSection";

function formatExactDate(iso?: string) {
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

export default function SettingsPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    projects: 0,
    deployments: 0,
    successRate: 0,
  });

  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [sendingReset, setSendingReset] = useState(false);

  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    const isDark = document.documentElement.classList.contains("dark");
    setTheme(isDark ? "dark" : "light");

    async function loadRealData() {
      setLoading(true);
      try {
        const [{ data: userData }, projectsRes, deploymentsRes] = await Promise.all([
          supabase.auth.getUser(),
          getProjects(),
          getDeployments(),
        ]);

        if (userData?.user) {
          setUser(userData.user);
          setNameInput(getUserDisplayName(userData.user));
        }

        const projectCount = projectsRes.success ? (projectsRes.data || []).length : 0;
        const deployList = deploymentsRes.success ? deploymentsRes.data || [] : [];
        const successCount = deployList.filter((d) => d.status === "success").length;
        const rate =
          deployList.length > 0
            ? Math.round((successCount / deployList.length) * 100)
            : 0;

        setStats({
          projects: projectCount,
          deployments: deployList.length,
          successRate: rate,
        });
      } catch {
        toast.error("Failed to load account settings.");
      } finally {
        setLoading(false);
      }
    }

    loadRealData();
  }, []);

  function applyTheme(next: "light" | "dark") {
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      localStorage.setItem("theme", next);
    } catch {
      // Ignore storage errors
    }
    toast.success(`Switched to ${next} mode`);
  }

  async function handleSaveName() {
    const trimmed = nameInput.trim();
    if (!trimmed) {
      toast.error("Display name cannot be empty.");
      return;
    }
    setSavingName(true);
    try {
      const { data, error } = await supabase.auth.updateUser({
        data: { full_name: trimmed, name: trimmed },
      });
      if (error) throw error;
      if (data?.user) setUser(data.user);
      setEditingName(false);
      toast.success("Profile updated");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update profile");
    } finally {
      setSavingName(false);
    }
  }

  async function handleCopyUserId() {
    if (!user?.id) return;
    try {
      await navigator.clipboard.writeText(user.id);
      setCopiedId(true);
      toast.success("User ID copied");
      setTimeout(() => setCopiedId(false), 1600);
    } catch {
      toast.error("Could not copy User ID");
    }
  }

  async function handleSendPasswordReset() {
    if (!user?.email) return;
    setSendingReset(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      toast.success(`Password reset link sent to ${user.email}`);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Could not send password reset email."
      );
    } finally {
      setSendingReset(false);
    }
  }

  async function handleDeleteAccount() {
    if (deleteConfirmText.trim().toUpperCase() !== "DELETE") return;
    setIsDeleting(true);
    try {
      const res = await fetch("/api/auth/delete-account", { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to delete account.");
      }
      await fetch("/api/auth/session-stamp", { method: "DELETE" }).catch(() => {});
      await supabase.auth.signOut();
      toast.success("Account permanently deleted.");
      setShowDeleteDialog(false);
      router.push("/login");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Account deletion failed.");
      setIsDeleting(false);
    }
  }

  const displayName = getUserDisplayName(user);
  const avatarUrl = getUserAvatar(user);
  const identities = user?.identities || [];
  const githubIdentity = identities.find((i) => i.provider === "github");
  const googleIdentity = identities.find((i) => i.provider === "google");
  const emailIdentity = identities.find((i) => i.provider === "email");
  const githubUsername =
    (githubIdentity?.identity_data?.user_name as string | undefined) ||
    (githubIdentity?.identity_data?.login as string | undefined) ||
    null;

  if (loading) {
    return (
      <div className="max-w-4xl space-y-6">
        <Skeleton className="h-10 w-52 rounded-lg" />
        <Skeleton className="h-36 rounded-2xl" />
        <div className="grid grid-cols-3 gap-4">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
        </div>
        <Skeleton className="h-44 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold tracking-tight text-zinc-950 sm:text-2xl dark:text-white">
          Settings
        </h1>
        <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">
          Manage your real account profile, connected providers, security, appearance, and AI
          engine.
        </p>
      </div>

      {/* Real Workspace Stats Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { label: "Workspace Projects", value: stats.projects, icon: FolderKanban },
          { label: "Total Deployments", value: stats.deployments, icon: Rocket },
          { label: "Deployment Success Rate", value: `${stats.successRate}%`, icon: TrendingUp },
        ].map((item) => (
          <div
            key={item.label}
            className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div>
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {item.label}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums tracking-tight text-zinc-950 dark:text-white">
                {item.value}
              </p>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
              <item.icon className="h-4 w-4" />
            </div>
          </div>
        ))}
      </div>

      {/* Profile Card */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
              Account Profile
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Synced live from your authenticated account
            </p>
          </div>
          {!editingName && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setNameInput(displayName);
                setEditingName(true);
              }}
            >
              <Edit3 className="mr-1.5 h-3.5 w-3.5" />
              Edit Name
            </Button>
          )}
        </div>

        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          {avatarUrl ? (
            <Image
              src={avatarUrl}
              alt={displayName}
              width={64}
              height={64}
              className="h-16 w-16 rounded-full border border-zinc-200 object-cover dark:border-zinc-700"
            />
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-xl font-bold text-white dark:bg-white dark:text-zinc-950">
              {displayName.charAt(0).toUpperCase()}
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-2">
            {editingName ? (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="max-w-xs h-9"
                  disabled={savingName}
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={savingName}
                  onClick={handleSaveName}
                  className="h-9 bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                >
                  {savingName ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Save
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setEditingName(false)}
                  disabled={savingName}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <h3 className="text-lg font-bold text-zinc-950 dark:text-white truncate">
                {displayName}
              </h3>
            )}

            <p className="flex items-center gap-1.5 text-sm text-zinc-500 dark:text-zinc-400">
              <Mail className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{user?.email || "No email linked"}</span>
            </p>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                Joined {formatExactDate(user?.created_at)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" />
                Last sign-in {formatExactDate(user?.last_sign_in_at)}
              </span>
            </div>
          </div>
        </div>

        {/* Copyable Real Account ID */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-950/60">
          <div className="min-w-0">
            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
              Account User ID
            </p>
            <p className="truncate font-mono text-xs text-zinc-800 dark:text-zinc-200">
              {user?.id}
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={handleCopyUserId}>
            {copiedId ? (
              <>
                <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-500" />
                Copied
              </>
            ) : (
              <>
                <Copy className="mr-1.5 h-3.5 w-3.5" />
                Copy ID
              </>
            )}
          </Button>
        </div>
      </section>

      {/* Connected Accounts */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
          Connected Accounts
        </h2>
        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
          Authentication providers currently linked to your workspace
        </p>

        <div className="mt-4 divide-y divide-zinc-100 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {/* GitHub */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-950 text-white dark:bg-white dark:text-zinc-950">
                <Github className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-zinc-950 dark:text-white">GitHub</p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {githubUsername
                    ? `Connected as @${githubUsername}`
                    : "Required for repository imports & auto-deploy"}
                </p>
              </div>
            </div>
            {githubIdentity ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Connected
              </span>
            ) : (
              <span className="rounded-full bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                Not linked
              </span>
            )}
          </div>

          {/* Google */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-sm font-bold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white">
                G
              </div>
              <div>
                <p className="text-sm font-semibold text-zinc-950 dark:text-white">Google</p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {googleIdentity
                    ? "Linked for single sign-on"
                    : "Not used for this account"}
                </p>
              </div>
            </div>
            <span
              className={cn(
                "rounded-full px-2.5 py-1 text-[11px] font-semibold",
                googleIdentity
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
              )}
            >
              {googleIdentity ? "Connected" : "Not linked"}
            </span>
          </div>

          {/* Email */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                <Mail className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Email &amp; Password
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {emailIdentity
                    ? user?.email
                    : "Signed in via OAuth provider"}
                </p>
              </div>
            </div>
            {emailIdentity ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={sendingReset}
                onClick={handleSendPasswordReset}
              >
                {sendingReset ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <KeyRound className="mr-1.5 h-3.5 w-3.5" />
                )}
                Reset Password
              </Button>
            ) : (
              <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-semibold text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                OAuth managed
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Appearance & Security */}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
            Appearance
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            Choose how Pipeline XR looks on this device
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => applyTheme("light")}
              className={cn(
                "flex flex-col items-center gap-2 rounded-xl border p-4 text-sm font-medium transition-all",
                theme === "light"
                  ? "border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-zinc-950"
                  : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
              )}
            >
              <Sun className="h-5 w-5" />
              Light
            </button>
            <button
              type="button"
              onClick={() => applyTheme("dark")}
              className={cn(
                "flex flex-col items-center gap-2 rounded-xl border p-4 text-sm font-medium transition-all",
                theme === "dark"
                  ? "border-zinc-950 bg-zinc-950 text-white dark:border-white dark:bg-white dark:text-zinc-950"
                  : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
              )}
            >
              <Moon className="h-5 w-5" />
              Dark
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
              Security &amp; Session
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            Active protections enforced across your workspace
          </p>
          <ul className="mt-4 space-y-2.5 text-xs text-zinc-600 dark:text-zinc-300">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
              Signed HTTP-only session expires every 10 hours
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
              Environment keys encrypted with AES-256-GCM
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
              Viewing or editing secrets requires Email OTP
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
              Row-level isolation restricts all data to your account
            </li>
          </ul>
        </section>
      </div>

      {/* Custom AI Engine (BYOK) */}
      <AISettingsSection />

      {/* Danger Zone (Real Account Deletion) */}
      <section className="rounded-2xl border border-red-200 bg-white p-6 dark:border-red-900/60 dark:bg-zinc-900">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-red-600 dark:text-red-400">
              Danger Zone
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Permanently delete your Pipeline XR account, projects, deployments, and encrypted
              secrets. This cannot be undone.
            </p>
          </div>
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              setDeleteConfirmText("");
              setShowDeleteDialog(true);
            }}
            className="shrink-0"
          >
            <Trash2 className="mr-1.5 h-4 w-4" />
            Delete Account
          </Button>
        </div>
      </section>

      {/* Confirm Permanent Delete Modal */}
      {showDeleteDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
                  Permanently Delete Account
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  This removes {user?.email || "your account"} immediately.
                </p>
              </div>
            </div>
            <p className="mb-3 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Type <span className="font-mono font-bold text-zinc-950 dark:text-white">DELETE</span>{" "}
              below to confirm permanent deletion of your account and workspace data.
            </p>
            <Input
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="Type DELETE to confirm"
              disabled={isDeleting}
              className="mb-5"
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowDeleteDialog(false)}
                disabled={isDeleting}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={handleDeleteAccount}
                disabled={isDeleting || deleteConfirmText.trim().toUpperCase() !== "DELETE"}
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    Deleting…
                  </>
                ) : (
                  "Delete Permanently"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
