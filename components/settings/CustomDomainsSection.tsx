"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

interface DnsRecord {
  type: string;
  name: string;
  value: string;
  reason?: string;
}

interface CustomDomain {
  name: string;
  verified: boolean;
  apexName?: string;
  dnsRecords: DnsRecord[];
  createdAt?: number;
}

export function CustomDomainsSection({ projectId }: { projectId: string }) {
  const [domains, setDomains] = useState<CustomDomain[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [domainInput, setDomainInput] = useState("");
  const [busyDomain, setBusyDomain] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function loadDomains() {
    try {
      setLoading(true);
      const res = await fetch(`/api/projects/${projectId}/domains`);
      const data = await res.json();
      if (res.ok && data.success) {
        setDomains(data.domains || []);
      }
    } catch {
      // Quietly handle initial load failure
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDomains();
  }, [projectId]);

  async function handleAddDomain(e: React.FormEvent) {
    e.preventDefault();
    const value = domainInput.trim();
    if (!value || adding) return;

    setAdding(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/domains`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain: value }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error || "Could not connect domain.");
        return;
      }
      setDomainInput("");
      toast.success(`Added ${data.domain.name}. Update your DNS records below to go live.`);
      await loadDomains();
    } catch {
      toast.error("Network error while connecting domain.");
    } finally {
      setAdding(false);
    }
  }

  async function handleVerify(domain: string) {
    setBusyDomain(domain);
    try {
      const res = await fetch(`/api/projects/${projectId}/domains`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain, action: "verify" }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error || "DNS verification failed.");
        return;
      }
      if (data.domain?.verified) {
        toast.success(`${domain} is verified and live!`);
      } else {
        toast.info("DNS is still propagating. Double-check the records and retry shortly.");
      }
      await loadDomains();
    } catch {
      toast.error("Network error while verifying DNS.");
    } finally {
      setBusyDomain(null);
    }
  }

  async function handleRemove(domain: string) {
    setBusyDomain(domain);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/domains?domain=${encodeURIComponent(domain)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error || "Could not remove domain.");
        return;
      }
      toast.success(`Removed ${domain}`);
      setDomains((prev) => prev.filter((d) => d.name !== domain));
    } catch {
      toast.error("Network error while removing domain.");
    } finally {
      setBusyDomain(null);
    }
  }

  async function handleCopy(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      toast.error("Could not copy value.");
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-950 text-white dark:bg-white dark:text-zinc-950">
            <Globe className="h-4 w-4" />
          </div>
          <div>
            <CardTitle className="text-base">Custom Domains</CardTitle>
            <CardDescription>
              Connect a domain you own (e.g. <code className="text-xs">app.yourdomain.com</code>).
              SSL activates automatically once DNS verifies.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={handleAddDomain} className="flex flex-col sm:flex-row gap-2">
          <Input
            value={domainInput}
            onChange={(e) => setDomainInput(e.target.value)}
            placeholder="yourdomain.com or app.yourdomain.com"
            disabled={adding}
            className="flex-1"
          />
          <Button
            type="submit"
            disabled={adding || !domainInput.trim()}
            className="bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            {adding ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Connecting...
              </>
            ) : (
              "Connect Domain"
            )}
          </Button>
        </form>

        {loading ? (
          <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Checking attached domains...
          </div>
        ) : domains.length === 0 ? (
          <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            No custom domains connected yet. Add any domain you purchased from your registrar to
            serve this project on your own brand URL.
          </div>
        ) : (
          <div className="space-y-3">
            {domains.map((domain) => {
              const isBusy = busyDomain === domain.name;
              return (
                <div
                  key={domain.name}
                  className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 space-y-3 dark:border-zinc-800 dark:bg-zinc-900/60"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <a
                        href={`https://${domain.name}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-semibold text-sm text-zinc-950 hover:underline dark:text-white truncate"
                      >
                        {domain.name}
                        <ExternalLink className="h-3.5 w-3.5 text-zinc-400" />
                      </a>
                      {domain.verified ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" />
                          Verified &amp; Live
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                          <Clock className="h-3 w-3" />
                          Pending DNS
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleVerify(domain.name)}
                      >
                        <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isBusy ? "animate-spin" : ""}`} />
                        Verify DNS
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleRemove(domain.name)}
                        className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40"
                        aria-label={`Remove ${domain.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  {!domain.verified && domain.dnsRecords.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs text-muted-foreground">
                        Add these DNS record(s) at your domain registrar, then click{" "}
                        <span className="font-medium text-foreground">Verify DNS</span>:
                      </p>
                      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
                        <table className="w-full text-xs text-left">
                          <thead className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900">
                            <tr>
                              <th className="px-3 py-2 font-semibold">Type</th>
                              <th className="px-3 py-2 font-semibold">Name</th>
                              <th className="px-3 py-2 font-semibold">Value</th>
                              <th className="px-3 py-2 w-16" />
                            </tr>
                          </thead>
                          <tbody>
                            {domain.dnsRecords.map((rec, idx) => {
                              const recKey = `${domain.name}-${idx}`;
                              const copied = copiedKey === recKey;
                              return (
                                <tr
                                  key={recKey}
                                  className="border-b border-zinc-100 last:border-b-0 dark:border-zinc-800/80"
                                >
                                  <td className="px-3 py-2 font-mono font-semibold">{rec.type}</td>
                                  <td className="px-3 py-2 font-mono">{rec.name}</td>
                                  <td className="px-3 py-2 font-mono break-all">{rec.value}</td>
                                  <td className="px-3 py-2 text-right">
                                    <button
                                      type="button"
                                      onClick={() => handleCopy(rec.value, recKey)}
                                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                                    >
                                      {copied ? (
                                        <>
                                          <Check className="h-3 w-3 text-emerald-500" />
                                          Copied
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="h-3 w-3" />
                                          Copy
                                        </>
                                      )}
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
