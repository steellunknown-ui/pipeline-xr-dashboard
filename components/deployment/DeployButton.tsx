"use client";

import { useState, useRef, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Rocket, Loader2, Upload, CheckCircle2, FileText } from "lucide-react";
import { triggerVercelDeploy } from "@/app/dashboard/actions/deployments";
import { bulkAddEnvVariables } from "@/app/dashboard/actions/environment";
import { parseEnvText } from "@/lib/env-parser";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";

interface DeployButtonProps {
  projectId: string;
  defaultBranch?: string;
}

export function DeployButton({ projectId, defaultBranch }: DeployButtonProps) {
  const [deploying, setDeploying] = useState(false);
  const [open, setOpen] = useState(false);
  const [needsEnv, setNeedsEnv] = useState<"no" | "yes" | null>(null);
  const [envPaste, setEnvPaste] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const parsedPreview = useMemo(() => parseEnvText(envPaste), [envPaste]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      const parsed = parseEnvText(content, file.name);
      if (parsed.length === 0) {
        toast.error("No valid KEY=VALUE or CSV pairs found in file.");
      } else {
        const formatted = parsed.map((p) => `${p.key}=${p.value}`).join("\n");
        setEnvPaste((prev) => (prev.trim() ? `${prev.trim()}\n${formatted}` : formatted));
        toast.success(`Parsed ${parsed.length} variable(s) from ${file.name}`);
      }
    } catch {
      toast.error("Failed to read file");
    } finally {
      e.target.value = "";
    }
  };

  const handleDeploy = async () => {
    setDeploying(true);
    try {
      if (needsEnv === "yes" && parsedPreview.length > 0) {
        const saveRes = await bulkAddEnvVariables(
          parsedPreview.map((item) => ({
            key: item.key,
            value: item.value,
            environment: "production",
            project_id: projectId,
          }))
        );
        if (!saveRes.success) {
          toast.error(saveRes.error || "Failed to save environment variables");
          setDeploying(false);
          return;
        }
        toast.success(`Encrypted & saved ${parsedPreview.length} environment variable(s)`);
      }

      const result = await triggerVercelDeploy({
        projectId,
        environment: "production",
        branch: defaultBranch,
        skipEnvCheck: needsEnv === "no",
      });

      if (result.success && result.data) {
        toast.success("Deployment started! Streaming live logs...");
        setOpen(false);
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

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="gap-2">
          <Rocket className="w-4 h-4" /> Deploy Now
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-lg bg-background border border-border">
        <DialogHeader>
          <DialogTitle>Deployment Pre-flight Check</DialogTitle>
          <DialogDescription>
            Does this project require Environment Variables (.env) before deploying?
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-3">
          <RadioGroup
            value={needsEnv || ""}
            onValueChange={(v) => setNeedsEnv(v as "no" | "yes")}
            className="grid grid-cols-2 gap-3"
          >
            <Label
              htmlFor="deploy-env-no"
              className={`flex items-center gap-2.5 p-3.5 rounded-lg border cursor-pointer transition ${
                needsEnv === "no" ? "border-primary bg-primary/5" : "border-border"
              }`}
            >
              <RadioGroupItem value="no" id="deploy-env-no" />
              <span className="font-medium text-sm">No, deploy directly</span>
            </Label>
            <Label
              htmlFor="deploy-env-yes"
              className={`flex items-center gap-2.5 p-3.5 rounded-lg border cursor-pointer transition ${
                needsEnv === "yes" ? "border-primary bg-primary/5" : "border-border"
              }`}
            >
              <RadioGroupItem value="yes" id="deploy-env-yes" />
              <span className="font-medium text-sm">Yes, add .env keys</span>
            </Label>
          </RadioGroup>

          {needsEnv === "yes" && (
            <div className="space-y-3 border rounded-lg p-3.5 bg-background">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Paste .env or Upload (.env / .txt / .csv)
                </Label>
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".env,.txt,.csv,text/plain,text/csv"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-7 text-xs gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Upload File
                  </Button>
                </div>
              </div>

              <Textarea
                rows={5}
                value={envPaste}
                onChange={(e) => setEnvPaste(e.target.value)}
                placeholder={"SERVICE_CONNECTION_URI=...\nNEXT_PUBLIC_API_URL=https://...\nSTRIPE_SECRET=sk_live_..."}
                className="font-mono text-xs"
              />

              {parsedPreview.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="inline-flex items-center gap-1 text-xs text-green-600 dark:text-green-400 font-medium mr-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Auto-split {parsedPreview.length} key(s):
                  </span>
                  {parsedPreview.slice(0, 6).map((p) => (
                    <span
                      key={p.key}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-muted font-mono text-[11px]"
                    >
                      <FileText className="w-2.5 h-2.5" />
                      {p.key}
                    </span>
                  ))}
                  {parsedPreview.length > 6 && (
                    <span className="text-xs text-muted-foreground">
                      +{parsedPreview.length - 6} more
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={deploying}>
            Cancel
          </Button>
          <Button
            onClick={handleDeploy}
            disabled={deploying || !needsEnv || (needsEnv === "yes" && parsedPreview.length === 0)}
            className="gap-2"
          >
            {deploying ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Deploying...
              </>
            ) : (
              <>
                <Rocket className="w-4 h-4" />
                {needsEnv === "yes" ? "Save ENVs & Deploy" : "Deploy Now"}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
