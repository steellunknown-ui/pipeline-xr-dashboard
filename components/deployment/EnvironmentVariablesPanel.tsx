"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Plus, Eye, EyeOff, Copy, Pencil, Trash2, Mail, Lock, Upload, FileSpreadsheet, CheckCircle2 } from "lucide-react";
import {
  addEnvVariable,
  getEnvVariables,
  deleteEnvVariable,
  updateEnvVariable,
  bulkAddEnvVariables,
} from "@/app/dashboard/actions/environment";
import { parseEnvText } from "@/lib/env-parser";
import { supabase } from "@/lib/supabase-browser";
import { toast } from "sonner";
import type { EnvironmentVariable } from "@/lib/types/database";

interface EnvironmentVariablesPanelProps {
  projectId: string;
}

export function EnvironmentVariablesPanel({ projectId }: EnvironmentVariablesPanelProps) {
  const [variables, setVariables] = useState<EnvironmentVariable[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"production" | "staging" | "development">("production");
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [otpDialogOpen, setOtpDialogOpen] = useState(false);
  const [otpPurpose, setOtpPurpose] = useState<"reveal" | "edit">("reveal");
  const [revealedValues, setRevealedValues] = useState<Record<string, string>>({});
  const [revealTimers, setRevealTimers] = useState<Record<string, NodeJS.Timeout>>({});
  const [selectedVariable, setSelectedVariable] = useState<EnvironmentVariable | null>(null);
  const [formData, setFormData] = useState({
    key: "",
    value: "",
    environment: "production" as "development" | "staging" | "production",
    project_id: projectId,
  });
  const [otpCode, setOtpCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [userEmail, setUserEmail] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsedBulk = useMemo(() => parseEnvText(pasteText), [pasteText]);

  useEffect(() => {
    fetchVariables();
    fetchUserEmail();
    return () => {
      Object.values(revealTimers).forEach((timer) => clearTimeout(timer));
    };
  }, [projectId]);

  async function fetchUserEmail() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user?.email) {
      setUserEmail(user.email);
    }
  }

  async function fetchVariables() {
    setLoading(true);
    const result = await getEnvVariables(projectId);
    if (result.success) {
      setVariables(result.data || []);
    } else {
      toast.error(result.error || "Failed to fetch variables");
    }
    setLoading(false);
  }

  async function handleAdd() {
    if (!formData.key || !formData.value) {
      toast.error("Please fill all fields");
      return;
    }
    setSubmitting(true);
    const result = await addEnvVariable({ ...formData, project_id: projectId });
    if (result.success) {
      toast.success("Variable added & encrypted");
      setAddModalOpen(false);
      setFormData({ key: "", value: "", environment: activeTab, project_id: projectId });
      fetchVariables();
    } else {
      toast.error(result.error || "Failed to add variable");
    }
    setSubmitting(false);
  }

  async function handleBulkPasteSave() {
    if (parsedBulk.length === 0) {
      toast.error("No valid KEY=VALUE or CSV variables detected.");
      return;
    }
    setSubmitting(true);
    const result = await bulkAddEnvVariables(
      parsedBulk.map((item) => ({
        key: item.key,
        value: item.value,
        environment: activeTab,
        project_id: projectId,
      }))
    );
    setSubmitting(false);
    if (result.success) {
      toast.success(`Encrypted & saved ${parsedBulk.length} variable(s) to ${activeTab}`);
      setPasteModalOpen(false);
      setPasteText("");
      fetchVariables();
    } else {
      toast.error(result.error || "Failed to import variables");
    }
  }

  async function handleEdit() {
    if (!selectedVariable || !formData.key || !formData.value) {
      toast.error("Please fill all fields");
      return;
    }
    setSubmitting(true);
    const result = await updateEnvVariable(selectedVariable.id, {
      key: formData.key,
      value: formData.value,
    });
    if (result.success) {
      toast.success("Variable updated & encrypted");
      setEditModalOpen(false);
      setSelectedVariable(null);
      fetchVariables();
    } else {
      toast.error(result.error || "Failed to update variable");
    }
    setSubmitting(false);
  }

  async function handleDelete() {
    if (!selectedVariable) return;
    setSubmitting(true);
    const result = await deleteEnvVariable(selectedVariable.id);
    if (result.success) {
      toast.success("Variable deleted");
      setDeleteDialogOpen(false);
      setSelectedVariable(null);
      fetchVariables();
    } else {
      toast.error(result.error || "Failed to delete variable");
    }
    setSubmitting(false);
  }

  async function handleRequestOTP(variable: EnvironmentVariable, purpose: "reveal" | "edit") {
    if (!userEmail) {
      toast.error("User email not found");
      return;
    }

    // If variable is already revealed for this session, allow editing immediately
    if (purpose === "edit" && revealedValues[variable.id]) {
      setSelectedVariable(variable);
      setFormData({
        key: variable.key,
        value: variable.value,
        environment: variable.environment,
        project_id: projectId,
      });
      setEditModalOpen(true);
      return;
    }

    setSelectedVariable(variable);
    setOtpPurpose(purpose);
    setOtpCode("");
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/send-password-otp", {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error || "Failed to send verification OTP");
        return;
      }
      toast.success(`6-digit OTP sent to ${userEmail}`);
      setOtpDialogOpen(true);
    } catch {
      toast.error("Failed to send verification OTP");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyOTP() {
    if (!selectedVariable || !otpCode || !userEmail) {
      toast.error("Please enter the 6-digit OTP");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/verify-password-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ otp: otpCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error || "Invalid or expired OTP");
        return;
      }

      const targetVar = selectedVariable;
      setRevealedValues((prev) => ({ ...prev, [targetVar.id]: targetVar.value }));
      setOtpDialogOpen(false);
      setOtpCode("");

      const timer = setTimeout(() => {
        setRevealedValues((prev) => {
          const updated = { ...prev };
          delete updated[targetVar.id];
          return updated;
        });
      }, 60000);
      setRevealTimers((prev) => ({ ...prev, [targetVar.id]: timer }));

      if (otpPurpose === "edit") {
        setFormData({
          key: targetVar.key,
          value: targetVar.value,
          environment: targetVar.environment,
          project_id: projectId,
        });
        setEditModalOpen(true);
        toast.success("OTP verified — you can now edit this secret");
      } else {
        setSelectedVariable(null);
        toast.success("Value revealed for 60 seconds");
      }
    } catch {
      toast.error("OTP verification failed");
    } finally {
      setSubmitting(false);
    }
  }

  function copyToClipboard(text: string, type: string) {
    navigator.clipboard.writeText(text);
    toast.success(`${type} copied to clipboard`);
  }

  async function handleFileUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setSubmitting(true);
    try {
      const text = await file.text();
      const parsed = parseEnvText(text, file.name);

      if (parsed.length > 0) {
        const result = await bulkAddEnvVariables(
          parsed.map((item) => ({
            key: item.key,
            value: item.value,
            environment: activeTab,
            project_id: projectId,
          }))
        );
        if (result.success) {
          toast.success(`Imported & encrypted ${parsed.length} variable(s) from ${file.name}`);
          fetchVariables();
        } else {
          toast.error(result.error || "Failed to import variables");
        }
      } else {
        toast.info("No valid KEY=VALUE or CSV variables found in file.");
      }
    } catch {
      toast.error("Error reading file.");
    } finally {
      setSubmitting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function openDeleteDialog(variable: EnvironmentVariable) {
    setSelectedVariable(variable);
    setDeleteDialogOpen(true);
  }

  const filteredVariables = variables.filter((v) => v.environment === activeTab);

  return (
    <Card className="w-full">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Lock className="w-5 h-5" /> Environment Variables
          </CardTitle>
          <CardDescription>
            Values are AES-256 encrypted at rest. Email OTP verification is required to view or edit saved secrets.
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="file"
            accept=".env,.txt,.csv,text/plain,text/csv"
            className="hidden"
            ref={fileInputRef}
            onChange={handleFileUpload}
          />
          <Button variant="outline" disabled={submitting} onClick={() => setPasteModalOpen(true)}>
            <FileSpreadsheet className="mr-2 h-4 w-4" />
            Paste .env
          </Button>
          <Button variant="outline" disabled={submitting} onClick={() => fileInputRef.current?.click()}>
            <Upload className="mr-2 h-4 w-4" />
            Upload .env / CSV / TXT
          </Button>
          <Button
            disabled={submitting}
            onClick={() => {
              setFormData({ key: "", value: "", environment: activeTab, project_id: projectId });
              setAddModalOpen(true);
            }}
          >
            <Plus className="mr-2 h-4 w-4" />
            Add Variable
          </Button>
        </div>
      </CardHeader>

      <CardContent>
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)} className="w-full">
          <TabsList className="grid w-full max-w-md grid-cols-3 mb-6">
            <TabsTrigger value="production">Production</TabsTrigger>
            <TabsTrigger value="staging">Staging</TabsTrigger>
            <TabsTrigger value="development">Development</TabsTrigger>
          </TabsList>

          {(["production", "staging", "development"] as const).map((env) => (
            <TabsContent key={env} value={env} className="space-y-4">
              {loading ? (
                <div className="space-y-2">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-16 w-full" />
                  ))}
                </div>
              ) : filteredVariables.length === 0 ? (
                <div className="p-8 text-center border rounded-lg border-dashed">
                  <p className="text-muted-foreground mb-4">No variables in {env} environment</p>
                  <div className="flex flex-wrap justify-center gap-3">
                    <Button variant="outline" onClick={() => setPasteModalOpen(true)}>
                      <FileSpreadsheet className="mr-2 h-4 w-4" />
                      Paste .env Block
                    </Button>
                    <Button variant="outline" onClick={() => fileInputRef.current?.click()}>
                      <Upload className="mr-2 h-4 w-4" />
                      Upload .env / CSV / TXT
                    </Button>
                    <Button
                      onClick={() => {
                        setFormData({ key: "", value: "", environment: env, project_id: projectId });
                        setAddModalOpen(true);
                      }}
                    >
                      <Plus className="mr-2 h-4 w-4" />
                      Add Variable
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredVariables.map((variable) => (
                    <div
                      key={variable.id}
                      className="flex items-center justify-between gap-4 p-4 border border-border rounded-lg hover:border-foreground/30 transition-colors bg-card dark:bg-zinc-950/50"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-mono font-semibold text-sm text-foreground">{variable.key}</p>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-foreground"
                            onClick={() => copyToClipboard(variable.key, "Key")}
                          >
                            <Copy className="h-3 w-3" />
                          </Button>
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <p className="font-mono text-sm text-muted-foreground truncate">
                            {revealedValues[variable.id] || "••••••••••••••••••••"}
                          </p>
                          {revealedValues[variable.id] && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-muted-foreground hover:text-foreground"
                              onClick={() => copyToClipboard(variable.value, "Value")}
                            >
                              <Copy className="h-3 w-3" />
                            </Button>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-foreground"
                          title={revealedValues[variable.id] ? "Hide value" : "Verify Email OTP to view"}
                          onClick={() => {
                            if (revealedValues[variable.id]) {
                              const newRevealed = { ...revealedValues };
                              delete newRevealed[variable.id];
                              setRevealedValues(newRevealed);
                            } else {
                              handleRequestOTP(variable, "reveal");
                            }
                          }}
                        >
                          {revealedValues[variable.id] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-foreground"
                          title="Verify Email OTP to edit"
                          onClick={() => handleRequestOTP(variable, "edit")}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-red-500"
                          onClick={() => openDeleteDialog(variable)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
          ))}
        </Tabs>
      </CardContent>

      {/* Paste .env Bulk Modal */}
      <Dialog open={pasteModalOpen} onOpenChange={setPasteModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Paste .env or CSV Content</DialogTitle>
            <DialogDescription>
              Paste your entire <code>.env</code> block or CSV rows below — Pipeline XR will automatically split and encrypt every key for <strong>{activeTab}</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Textarea
              rows={8}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={"SERVICE_CONNECTION_URI=...\nNEXT_PUBLIC_APP_URL=https://...\nJWT_SECRET=\"my-secret\""}
              className="font-mono text-xs"
            />
            {parsedBulk.length > 0 && (
              <div className="p-2.5 rounded-md bg-muted/60 border space-y-1">
                <p className="text-xs font-medium text-green-600 dark:text-green-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Detected {parsedBulk.length} variable(s):
                </p>
                <p className="text-xs font-mono text-muted-foreground break-all">
                  {parsedBulk.map((v) => v.key).join(", ")}
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPasteModalOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button onClick={handleBulkPasteSave} disabled={submitting || parsedBulk.length === 0}>
              {submitting ? "Saving..." : `Save ${parsedBulk.length} Variable(s)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Variable Modal */}
      <Dialog open={addModalOpen} onOpenChange={setAddModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Environment Variable</DialogTitle>
            <DialogDescription>Create a new encrypted variable for {formData.environment}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="add-key">Key</Label>
              <Input
                id="add-key"
                placeholder="API_KEY"
                className="font-mono"
                value={formData.key}
                onChange={(e) => setFormData({ ...formData, key: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="add-value">Value</Label>
              <Input
                id="add-value"
                type="password"
                placeholder="Enter value"
                className="font-mono"
                value={formData.value}
                onChange={(e) => setFormData({ ...formData, value: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="add-env">Environment</Label>
              <Select
                value={formData.environment}
                onValueChange={(value: "development" | "staging" | "production") =>
                  setFormData({ ...formData, environment: value })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="production">Production</SelectItem>
                  <SelectItem value="staging">Staging</SelectItem>
                  <SelectItem value="development">Development</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddModalOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button onClick={handleAdd} disabled={submitting}>
              {submitting ? "Adding..." : "Add Variable"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Variable Modal (OTP-gated) */}
      <Dialog open={editModalOpen} onOpenChange={setEditModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Environment Variable</DialogTitle>
            <DialogDescription>Update the variable key and value</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-key">Key</Label>
              <Input
                id="edit-key"
                placeholder="API_KEY"
                className="font-mono"
                value={formData.key}
                onChange={(e) => setFormData({ ...formData, key: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-value">Value</Label>
              <Input
                id="edit-value"
                type="text"
                placeholder="Enter value"
                className="font-mono"
                value={formData.value}
                onChange={(e) => setFormData({ ...formData, value: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditModalOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button onClick={handleEdit} disabled={submitting}>
              {submitting ? "Updating..." : "Update Variable"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the environment variable{" "}
              <span className="font-mono font-semibold">{selectedVariable?.key}</span>. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={submitting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={submitting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {submitting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Email OTP Verification Dialog */}
      <Dialog open={otpDialogOpen} onOpenChange={setOtpDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Mail className="h-5 w-5" />
              Email OTP Verification Required
            </DialogTitle>
            <DialogDescription>
              We sent a 6-digit verification code to <span className="font-semibold">{userEmail}</span>. Enter it below to{" "}
              {otpPurpose === "edit" ? "edit" : "reveal"}{" "}
              <span className="font-mono font-semibold">{selectedVariable?.key}</span>.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="otp">Verification Code</Label>
              <Input
                id="otp"
                placeholder="000000"
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                className="text-center text-2xl tracking-widest font-mono"
                autoFocus
              />
              <p className="text-xs text-muted-foreground text-center">
                Code expires in 10 minutes
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setOtpDialogOpen(false);
                setOtpCode("");
              }}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button onClick={handleVerifyOTP} disabled={submitting || otpCode.length < 6}>
              {submitting ? "Verifying..." : otpPurpose === "edit" ? "Verify & Edit" : "Verify & Reveal"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
