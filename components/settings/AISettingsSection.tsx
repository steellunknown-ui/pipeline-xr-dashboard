"use client";

import { useEffect, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  PlugZap,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

type CustomProviderId = "openai" | "anthropic" | "gemini" | "groq" | "openrouter";

interface ProviderOption {
  id: CustomProviderId;
  label: string;
  modelPlaceholder: string;
  keyPlaceholder: string;
}

const PROVIDERS: ProviderOption[] = [
  {
    id: "openai",
    label: "OpenAI",
    modelPlaceholder: "e.g. gpt-4o",
    keyPlaceholder: "sk-proj-...",
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    modelPlaceholder: "e.g. claude-3-7-sonnet-latest",
    keyPlaceholder: "sk-ant-...",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    modelPlaceholder: "e.g. gemini-2.5-flash",
    keyPlaceholder: "AIza...",
  },
  {
    id: "groq",
    label: "Groq",
    modelPlaceholder: "e.g. llama-3.3-70b-versatile",
    keyPlaceholder: "gsk_...",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    modelPlaceholder: "e.g. anthropic/claude-3.7-sonnet",
    keyPlaceholder: "sk-or-v1-...",
  },
];

interface SavedConfigState {
  configured: boolean;
  enabled: boolean;
  provider?: CustomProviderId;
  model?: string;
  maskedKey?: string;
  verifiedAt?: string;
}

export function AISettingsSection() {
  const [loading, setLoading] = useState(true);
  const [savedConfig, setSavedConfig] = useState<SavedConfigState>({
    configured: false,
    enabled: false,
  });

  const [provider, setProvider] = useState<CustomProviderId>("openai");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);

  const activeProviderMeta = PROVIDERS.find((p) => p.id === provider) || PROVIDERS[0];

  useEffect(() => {
    let mounted = true;
    fetch("/api/settings/ai-provider")
      .then((res) => res.json())
      .then((data) => {
        if (!mounted || !data?.success || !data.config) return;
        const cfg = data.config as SavedConfigState;
        setSavedConfig(cfg);
        if (cfg.provider) setProvider(cfg.provider);
        if (cfg.model) setModel(cfg.model);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  async function handleTestConnection() {
    if (!model.trim() || !apiKey.trim()) {
      toast.error("Enter both your model name and API key to test the connection.");
      return;
    }

    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/settings/ai-provider/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          model: model.trim(),
          apiKey: apiKey.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setTestResult({
          ok: false,
          message: data.error || "Connection test failed.",
        });
        toast.error(data.error || "Connection test failed.");
        return;
      }

      setTestResult({
        ok: true,
        message: `Connected & verified (${data.latencyMs}ms)`,
        latencyMs: data.latencyMs,
      });
      toast.success(`Connection verified in ${data.latencyMs}ms!`);
    } catch {
      setTestResult({ ok: false, message: "Network error while testing connection." });
      toast.error("Network error while testing connection.");
    } finally {
      setTesting(false);
    }
  }

  async function handleSaveAndActivate() {
    if (!model.trim() || !apiKey.trim()) {
      toast.error("Enter your model name and API key first.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/settings/ai-provider", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          model: model.trim(),
          apiKey: apiKey.trim(),
          enabled: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setTestResult({
          ok: false,
          message: data.error || "Verification failed; key was not saved.",
        });
        toast.error(data.error || "Failed to save custom AI engine.");
        return;
      }

      setSavedConfig(data.config);
      setApiKey("");
      setTestResult({
        ok: true,
        message: `Active custom AI engine verified (${data.latencyMs}ms)`,
        latencyMs: data.latencyMs,
      });
      toast.success("Custom AI engine verified, encrypted, and activated!");
    } catch {
      toast.error("Failed to save custom AI configuration.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleEnabled() {
    if (!savedConfig.configured) return;
    setToggling(true);
    try {
      const nextEnabled = !savedConfig.enabled;
      const res = await fetch("/api/settings/ai-provider", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle", enabled: nextEnabled }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSavedConfig(data.config);
        toast.success(
          nextEnabled
            ? "Custom AI engine enabled for your builds and chat."
            : "Switched back to built-in Pipeline XR AI Engine."
        );
      } else {
        toast.error(data.error || "Could not update toggle.");
      }
    } catch {
      toast.error("Network error toggling AI engine.");
    } finally {
      setToggling(false);
    }
  }

  async function handleRemoveCustomConfig() {
    setToggling(true);
    try {
      const res = await fetch("/api/settings/ai-provider", { method: "DELETE" });
      const data = await res.json();
      if (res.ok && data.success) {
        setSavedConfig({ configured: false, enabled: false });
        setModel("");
        setApiKey("");
        setTestResult(null);
        toast.success("Reverted to built-in Pipeline XR AI Engine.");
      }
    } catch {
      toast.error("Failed to remove custom AI key.");
    } finally {
      setToggling(false);
    }
  }

  return (
    <div id="ai-engine" className="scroll-mt-20 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs dark:border-zinc-800 dark:bg-zinc-900 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-primary" />
            <h2 className="text-xl font-semibold text-foreground">
              Custom AI Engine (Bring Your Own Key)
            </h2>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            By default, Pipeline XR analyzes failed deployments and generates fixes with our built-in AI Engine. Optionally connect your own API key and model below.
          </p>
        </div>

        <Badge
          variant={savedConfig.configured && savedConfig.enabled ? "default" : "secondary"}
          className="px-2.5 py-1 text-xs"
        >
          {loading
            ? "Checking..."
            : savedConfig.configured && savedConfig.enabled
            ? "Custom AI Active"
            : "Built-in Pipeline XR AI"}
        </Badge>
      </div>

      {savedConfig.configured && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 font-medium text-foreground">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>
                Saved Provider: <span className="uppercase">{savedConfig.provider}</span> • Model:{" "}
                <span className="font-mono text-xs">{savedConfig.model}</span>
              </span>
            </div>
            <p className="text-xs text-muted-foreground font-mono">
              Key: {savedConfig.maskedKey} • Encrypted at rest
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleToggleEnabled}
              disabled={toggling}
            >
              {savedConfig.enabled ? "Pause Custom Key" : "Use Custom Key"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-destructive hover:text-destructive"
              onClick={handleRemoveCustomConfig}
              disabled={toggling}
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
              Reset
            </Button>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-foreground" htmlFor="byok-provider">
            AI Provider
          </label>
          <select
            id="byok-provider"
            value={provider}
            onChange={(e) => {
              setProvider(e.target.value as CustomProviderId);
              setTestResult(null);
            }}
            className="w-full h-10 rounded-md border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-foreground" htmlFor="byok-model">
            Model Name
          </label>
          <input
            id="byok-model"
            type="text"
            value={model}
            onChange={(e) => {
              setModel(e.target.value);
              setTestResult(null);
            }}
            placeholder={activeProviderMeta.modelPlaceholder}
            className="w-full h-10 rounded-md border border-border bg-background px-3 text-sm text-foreground font-mono focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-medium text-foreground" htmlFor="byok-key">
          API Key
        </label>
        <div className="relative flex items-center">
          <KeyRound className="h-4 w-4 text-muted-foreground absolute left-3 pointer-events-none" />
          <input
            id="byok-key"
            type={showKey ? "text" : "password"}
            value={apiKey}
            onChange={(e) => {
              setApiKey(e.target.value);
              setTestResult(null);
            }}
            autoComplete="off"
            spellCheck={false}
            placeholder={
              savedConfig.configured
                ? `Enter new key to replace ${savedConfig.maskedKey}`
                : activeProviderMeta.keyPlaceholder
            }
            className="w-full h-10 rounded-md border border-border bg-background pl-9 pr-10 text-sm text-foreground font-mono focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <button
            type="button"
            onClick={() => setShowKey((s) => !s)}
            aria-label={showKey ? "Hide API key" : "Show API key"}
            className="absolute right-2.5 text-muted-foreground hover:text-foreground p-1"
          >
            {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Encrypted with AES-256-GCM on the server. Never exposed in logs or browser storage.
        </p>
      </div>

      {testResult && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
            testResult.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {testResult.ok ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          ) : (
            <XCircle className="h-4 w-4 text-red-600 shrink-0" />
          )}
          <span>{testResult.message}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button
          type="button"
          variant="outline"
          onClick={handleTestConnection}
          disabled={testing || saving}
        >
          {testing ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <PlugZap className="h-4 w-4 mr-2" />
          )}
          Test Connection
        </Button>

        <Button
          type="button"
          onClick={handleSaveAndActivate}
          disabled={saving || testing}
        >
          {saving ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <ShieldCheck className="h-4 w-4 mr-2" />
          )}
          Save & Activate
        </Button>
      </div>
    </div>
  );
}
