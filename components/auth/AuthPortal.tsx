"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Github,
  Loader2,
  Lock,
  Rocket,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { supabase } from "@/lib/supabase-browser";

type AuthMode = "login" | "signup";

interface AuthPortalProps {
  initialMode: AuthMode;
}

const SLIDE_EASE: [number, number, number, number] = [0.65, 0, 0.35, 1];

function GoogleGlyph() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function AuthPortal({ initialMode }: AuthPortalProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get("redirectTo") || "/dashboard";
  const isExpired = searchParams.get("expired") === "1";

  const [mode, setMode] = useState<AuthMode>(initialMode);

  // Shared UI states
  const [error, setError] = useState("");
  const [oauthLoading, setOauthLoading] = useState<"github" | "google" | null>(null);

  // Login states
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);

  // Signup states
  const [username, setUsername] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showSignupPw, setShowSignupPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [signupLoading, setSignupLoading] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  function switchMode(next: AuthMode) {
    if (next === mode) return;
    setError("");
    setMode(next);
    if (typeof window !== "undefined") {
      const targetPath = next === "signup" ? "/signup" : "/login";
      const currentQuery = next === "login" && searchParams.toString() ? `?${searchParams.toString()}` : "";
      window.history.replaceState(null, "", `${targetPath}${currentQuery}`);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginLoading(true);
    setError("");

    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email: loginEmail,
      password: loginPassword,
    });

    if (signInErr) {
      setError(signInErr.message);
      setLoginLoading(false);
      return;
    }

    await fetch("/api/auth/session-stamp", { method: "POST" }).catch(() => {});
    router.push(redirectTo);
  }

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    setSignupLoading(true);
    setError("");

    if (signupPassword !== confirmPassword) {
      setError("Passwords do not match.");
      setSignupLoading(false);
      return;
    }

    const { error: signUpErr } = await supabase.auth.signUp({
      email: signupEmail,
      password: signupPassword,
      options: {
        data: { username },
      },
    });

    if (signUpErr) {
      setError(signUpErr.message);
      setSignupLoading(false);
      return;
    }

    await fetch("/api/auth/session-stamp", { method: "POST" }).catch(() => {});
    router.push("/dashboard");
  }

  async function handleOAuth(provider: "github" | "google") {
    setError("");
    setOauthLoading(provider);
    const target = mode === "signup" ? "/dashboard" : redirectTo;
    document.cookie = `pxr_auth_redirect=${encodeURIComponent(target)}; path=/; max-age=300; SameSite=Lax`;

    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        ...(provider === "github" ? { scopes: "repo read:user" } : {}),
      },
    });

    if (oauthErr) {
      setError(oauthErr.message);
      setOauthLoading(null);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

  const oauthButtons = (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      <button
        type="button"
        onClick={() => handleOAuth("github")}
        disabled={oauthLoading !== null}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-background px-3 py-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-60"
      >
        {oauthLoading === "github" ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Github className="h-4 w-4" />
        )}
        GitHub
      </button>
      <button
        type="button"
        onClick={() => handleOAuth("google")}
        disabled={oauthLoading !== null}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-background px-3 py-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-60"
      >
        {oauthLoading === "google" ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <GoogleGlyph />
        )}
        Google
      </button>
    </div>
  );

  const loginFormContent = (
    <div className="w-full max-w-sm mx-auto">
      <div className="mb-6">
        <h2 className="text-2xl font-bold tracking-tight text-foreground">Welcome back</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Sign in to manage deployments &amp; live builds.
        </p>
      </div>

      {isExpired && !error && (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          Your 10-hour session has expired. Please sign in again.
        </div>
      )}

      {error && mode === "login" && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {oauthButtons}

      <div className="my-5 flex items-center gap-3">
        <div className="h-px flex-1 bg-border" />
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          or with email
        </span>
        <div className="h-px flex-1 bg-border" />
      </div>

      <form onSubmit={handleLogin} className="space-y-3.5">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-foreground" htmlFor="login-email">
            Email address
          </label>
          <input
            id="login-email"
            type="email"
            value={loginEmail}
            onChange={(e) => setLoginEmail(e.target.value)}
            required
            placeholder="you@example.com"
            className={inputClass}
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-medium text-foreground" htmlFor="login-password">
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-primary hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <input
              id="login-password"
              type={showLoginPw ? "text" : "password"}
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              required
              placeholder="Enter your password"
              className={`${inputClass} pr-10`}
            />
            <button
              type="button"
              onClick={() => setShowLoginPw((v) => !v)}
              aria-label={showLoginPw ? "Hide password" : "Show password"}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              {showLoginPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loginLoading}
          className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-60"
        >
          {loginLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Signing in...
            </>
          ) : (
            <>
              Sign In
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <p className="mt-5 text-center text-xs text-muted-foreground">
        New to Pipeline XR?{" "}
        <button
          type="button"
          onClick={() => switchMode("signup")}
          className="font-semibold text-primary hover:underline"
        >
          Create an account
        </button>
      </p>
    </div>
  );

  const signupFormContent = (
    <div className="w-full max-w-sm mx-auto">
      <div className="mb-5">
        <h2 className="text-2xl font-bold tracking-tight text-foreground">Create your account</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Deploy repos or drop folders in under a minute.
        </p>
      </div>

      {error && mode === "signup" && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {oauthButtons}

      <div className="my-4 flex items-center gap-3">
        <div className="h-px flex-1 bg-border" />
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          or register with email
        </span>
        <div className="h-px flex-1 bg-border" />
      </div>

      <form onSubmit={handleSignup} className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground" htmlFor="signup-username">
            Username
          </label>
          <input
            id="signup-username"
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            placeholder="Choose a username"
            className={inputClass}
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-foreground" htmlFor="signup-email">
            Email address
          </label>
          <input
            id="signup-email"
            type="email"
            value={signupEmail}
            onChange={(e) => setSignupEmail(e.target.value)}
            required
            placeholder="you@example.com"
            className={inputClass}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground" htmlFor="signup-password">
              Password
            </label>
            <div className="relative">
              <input
                id="signup-password"
                type={showSignupPw ? "text" : "password"}
                value={signupPassword}
                onChange={(e) => setSignupPassword(e.target.value)}
                required
                minLength={6}
                placeholder="Min 6 chars"
                className={`${inputClass} pr-9`}
              />
              <button
                type="button"
                onClick={() => setShowSignupPw((v) => !v)}
                aria-label={showSignupPw ? "Hide password" : "Show password"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showSignupPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-foreground" htmlFor="signup-confirm">
              Confirm
            </label>
            <div className="relative">
              <input
                id="signup-confirm"
                type={showConfirmPw ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={6}
                placeholder="Repeat"
                className={`${inputClass} pr-9`}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPw((v) => !v)}
                aria-label={showConfirmPw ? "Hide confirm password" : "Show confirm password"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showConfirmPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={signupLoading}
          className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-60"
        >
          {signupLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Creating account...
            </>
          ) : (
            <>
              Create Account
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <p className="mt-5 text-center text-xs text-muted-foreground">
        Already have an account?{" "}
        <button
          type="button"
          onClick={() => switchMode("login")}
          className="font-semibold text-primary hover:underline"
        >
          Sign In
        </button>
      </p>
    </div>
  );

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-x-hidden bg-slate-50 dark:bg-zinc-950 px-4 py-8 text-foreground antialiased">
      {/* Subtle Grid & Ambient Glow */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,#0f172a0a_1px,transparent_1px),linear-gradient(to_bottom,#0f172a0a_1px,transparent_1px)] dark:bg-[linear-gradient(to_right,#ffffff0a_1px,transparent_1px),linear-gradient(to_bottom,#ffffff0a_1px,transparent_1px)] bg-[size:28px_28px]" />
      <div className="pointer-events-none absolute -top-24 left-1/2 h-80 w-[680px] -translate-x-1/2 rounded-full bg-blue-500/10 blur-3xl" />

      {/* Back to Home Link */}
      <Link
        href="/"
        className="absolute left-5 top-5 z-20 inline-flex items-center gap-1.5 rounded-full border border-border bg-card/80 px-3 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur-md transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Home
      </Link>

      {/* Main Split-Screen Card (Desktop Sliding Dual Panel) */}
      <div className="relative z-10 w-full max-w-5xl overflow-hidden rounded-3xl border border-border/80 bg-card shadow-2xl shadow-slate-900/10 dark:shadow-black/50">
        {/* DESKTOP SPLIT CONTAINER */}
        <div className="relative hidden md:grid md:grid-cols-2 min-h-[620px]">
          {/* LEFT HALF: SIGN UP FORM */}
          <motion.div
            animate={{
              opacity: mode === "signup" ? 1 : 0,
              x: mode === "signup" ? 0 : -24,
            }}
            transition={{ duration: 0.45, ease: SLIDE_EASE }}
            className={`flex items-center justify-center p-10 ${
              mode === "signup" ? "pointer-events-auto" : "pointer-events-none select-none"
            }`}
          >
            {signupFormContent}
          </motion.div>

          {/* RIGHT HALF: LOGIN FORM */}
          <motion.div
            animate={{
              opacity: mode === "login" ? 1 : 0,
              x: mode === "login" ? 0 : 24,
            }}
            transition={{ duration: 0.45, ease: SLIDE_EASE }}
            className={`flex items-center justify-center p-10 ${
              mode === "login" ? "pointer-events-auto" : "pointer-events-none select-none"
            }`}
          >
            {loginFormContent}
          </motion.div>

          {/* SLIDING INFO SHOWCASE OVERLAY */}
          <motion.div
            initial={false}
            animate={{ x: mode === "login" ? "0%" : "100%" }}
            transition={{ duration: 0.62, ease: SLIDE_EASE }}
            className="absolute inset-y-0 left-0 z-20 flex w-1/2 flex-col justify-between overflow-hidden bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 p-10 text-white"
          >
            {/* Subtle decorative accents */}
            <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-blue-500/20 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-indigo-500/20 blur-3xl" />
            <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,#ffffff08_1px,transparent_1px),linear-gradient(to_bottom,#ffffff08_1px,transparent_1px)] bg-[size:26px_26px]" />

            {/* Top Brand Row */}
            <div className="relative flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 p-1.5 backdrop-blur-md ring-1 ring-white/15">
                <Image
                  src="/images/xr-logo.png"
                  alt="Pipeline XR"
                  width={26}
                  height={26}
                  className="h-full w-full object-contain"
                />
              </div>
              <div>
                <p className="text-sm font-bold tracking-tight text-white">Pipeline XR</p>
                <p className="text-[10px] font-medium uppercase tracking-widest text-blue-200/80">
                  Deploy • Analyze • Recover
                </p>
              </div>
            </div>

            {/* Middle Dynamic Copy (Cross-slides between Login & Signup info) */}
            <div className="relative my-6">
              <AnimatePresence mode="wait">
                {mode === "login" ? (
                  <motion.div
                    key="info-login"
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -14 }}
                    transition={{ duration: 0.3 }}
                    className="space-y-6"
                  >
                    <div className="space-y-2.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/30 bg-blue-500/15 px-3 py-1 text-[11px] font-medium text-blue-200">
                        <Sparkles className="h-3 w-3" />
                        Autonomous Deployment Platform
                      </span>
                      <h1 className="text-3xl font-bold leading-tight tracking-tight text-white">
                        Deploy smarter.
                        <br />
                        Auto-fix failed builds.
                      </h1>
                      <p className="text-sm leading-relaxed text-slate-300">
                        Ship GitHub repositories or drop project folders in seconds. When builds break,
                        Pipeline XR diagnoses errors, verifies patches in a sandbox, and keeps you in control.
                      </p>
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3 backdrop-blur-sm">
                        <UploadCloud className="mt-0.5 h-4 w-4 shrink-0 text-blue-300" />
                        <div>
                          <p className="text-xs font-semibold text-white">GitHub CI/CD &amp; Smart Drag-Drop</p>
                          <p className="text-[11px] text-slate-300/90">
                            Auto-skips heavy folders &amp; detects your framework automatically.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3 backdrop-blur-sm">
                        <Rocket className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                        <div>
                          <p className="text-xs font-semibold text-white">AI Fix Agent &amp; Isolated Sandbox</p>
                          <p className="text-[11px] text-slate-300/90">
                            Inspects real logs, tests builds safely, and explains failures in plain English.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3 backdrop-blur-sm">
                        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                        <div>
                          <p className="text-xs font-semibold text-white">AES-256-GCM Secret Vault &amp; BYOK</p>
                          <p className="text-[11px] text-slate-300/90">
                            Encrypted environment keys, OTP secret unlock &amp; custom AI engine support.
                          </p>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="info-signup"
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -14 }}
                    transition={{ duration: 0.3 }}
                    className="space-y-6"
                  >
                    <div className="space-y-2.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-[11px] font-medium text-emerald-200">
                        <ShieldCheck className="h-3 w-3" />
                        Zero Hosting Tokens Required
                      </span>
                      <h1 className="text-3xl font-bold leading-tight tracking-tight text-white">
                        Launch your first app
                        <br />
                        in 3 simple steps.
                      </h1>
                      <p className="text-sm leading-relaxed text-slate-300">
                        Create your workspace once and let Pipeline XR handle builds, live log streaming,
                        security upgrades, and recovery automatically.
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      {[
                        "Connect GitHub or drag & drop your project folder",
                        "Paste .env / CSV keys (auto-split & encrypted securely)",
                        "Stream live logs, auto-heal failures & go live fast",
                      ].map((stepText, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3.5 py-3 text-xs text-slate-100 backdrop-blur-sm"
                        >
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-500/30 text-[11px] font-bold text-blue-200 ring-1 ring-blue-400/40">
                            {idx + 1}
                          </span>
                          <span>{stepText}</span>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 text-xs text-emerald-300">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>No force-pushes • Main branch stays protected until you approve</span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Bottom Switch CTA */}
            <div className="relative flex items-center justify-between gap-4 border-t border-white/10 pt-5">
              <p className="text-xs text-slate-300">
                {mode === "login" ? "Don't have an account yet?" : "Already part of Pipeline XR?"}
              </p>
              <button
                type="button"
                onClick={() => switchMode(mode === "login" ? "signup" : "login")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/20"
              >
                {mode === "login" ? (
                  <>
                    Sign Up
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Sign In
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </div>

        {/* MOBILE / TABLET SINGLE-COLUMN LAYOUT WITH SLIDING PILL TOGGLE */}
        <div className="md:hidden">
          <div className="bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 px-6 py-6 text-white">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 p-1">
                <Image
                  src="/images/xr-logo.png"
                  alt="Pipeline XR"
                  width={22}
                  height={22}
                  className="h-full w-full object-contain"
                />
              </div>
              <span className="text-base font-bold">Pipeline XR</span>
            </div>
            <p className="mt-2 text-xs text-blue-100/85">
              Deploy smarter, stream live build logs &amp; auto-heal failed builds.
            </p>

            {/* Animated Pill Toggle */}
            <div className="relative mt-4 grid grid-cols-2 rounded-xl bg-white/10 p-1">
              {(["login", "signup"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => switchMode(tab)}
                  className={`relative z-10 rounded-lg py-2 text-xs font-semibold transition-colors ${
                    mode === tab ? "text-slate-900" : "text-white/80"
                  }`}
                >
                  {mode === tab && (
                    <motion.span
                      layoutId="auth-mobile-pill"
                      transition={{ duration: 0.3, ease: SLIDE_EASE }}
                      className="absolute inset-0 -z-10 rounded-lg bg-white shadow-sm"
                    />
                  )}
                  {tab === "login" ? "Sign In" : "Sign Up"}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-hidden px-6 py-7">
            <AnimatePresence mode="wait">
              <motion.div
                key={`mobile-${mode}`}
                initial={{ opacity: 0, x: mode === "signup" ? 28 : -28 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: mode === "signup" ? -28 : 28 }}
                transition={{ duration: 0.28, ease: SLIDE_EASE }}
              >
                {mode === "login" ? loginFormContent : signupFormContent}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
