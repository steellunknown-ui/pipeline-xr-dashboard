"use client";

import { Suspense } from "react";
import { AuthPortal } from "@/components/auth/AuthPortal";

export default function SignupPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-muted-foreground dark:bg-zinc-950">
          Loading...
        </div>
      }
    >
      <AuthPortal initialMode="signup" />
    </Suspense>
  );
}
