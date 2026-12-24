"use client";

import { useState } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RollbackModal } from "./RollbackModal";

interface RollbackButtonProps {
  deploymentId: string;
  deploymentStatus: string;
}

export function RollbackButton({ deploymentId, deploymentStatus }: RollbackButtonProps) {
  const [open, setOpen] = useState(false);

  if (deploymentStatus !== "failed") {
    return null;
  }

  return (
    <>
      <Card className="border-amber-200 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/20">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base text-amber-900 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4" />
            Deployment Failed
          </CardTitle>
          <CardDescription className="text-amber-800/80 dark:text-amber-400/80">
            Instantly roll back to the last verified working version while keeping your history
            intact.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            type="button"
            onClick={() => setOpen(true)}
            className="bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            <RotateCcw className="mr-2 h-4 w-4" />
            Rollback to Last Working Version
          </Button>
        </CardContent>
      </Card>

      <RollbackModal
        open={open}
        onOpenChange={setOpen}
        deploymentId={deploymentId}
        mode="previous"
      />
    </>
  );
}
