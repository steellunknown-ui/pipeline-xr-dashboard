"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowUp,
  Check,
  Copy,
  FileText,
  FolderCheck,
  Paperclip,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { AIMessageRenderer } from "@/components/ai/AIMessageRenderer";
import { stripMarkdownForCopy } from "@/lib/ai-message-parser";

interface ChatMessage {
  id: string;
  role: "assistant" | "user";
  content: string;
  attachments?: string[];
  isError?: boolean;
  timestamp: Date;
}

const ACCEPTED_FILE_TYPES =
  ".csv,.pdf,.docx,.doc,.txt,.md,.log,.json,.env,.yaml,.yml";

function createWelcomeMessage(): ChatMessage {
  return {
    id: `welcome-${Date.now()}`,
    role: "assistant",
    content:
      "Hello — I'm **XR DevOps AI**, your workspace-aware engineering copilot.\n\nI can inspect your live projects and failed build logs, review **CSV, PDF, DOCX, TXT, JSON, or `.env` files**, and answer coding or deployment questions with clean copy-ready commands.",
    timestamp: new Date(),
  };
}

function MessageCopyButton({ content }: { content: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(stripMarkdownForCopy(content));
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("Could not copy response");
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors",
        copied
          ? "text-emerald-600 dark:text-emerald-400"
          : "text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
      )}
    >
      {copied ? (
        <>
          <Check className="h-3 w-3" />
          Copied
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" />
          Copy
        </>
      )}
    </button>
  );
}

const QUICK_PROMPTS = [
  { label: "Why did my last deployment fail?", icon: Wrench },
  { label: "Check my active projects & latest status", icon: FolderCheck },
  { label: "How do I deploy a Python FastAPI app?", icon: Sparkles },
];

export default function AIPage() {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    createWelcomeMessage(),
  ]);
  const [input, setInput] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
  }, [input]);

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files || []);
    if (!selected.length) return;
    setFiles((prev) => {
      const next = [...prev, ...selected].slice(0, 4);
      if (prev.length + selected.length > 4) {
        toast.info("Maximum 4 files per message.");
      }
      return next;
    });
    e.target.value = "";
  }

  function handleReset() {
    if (loading) return;
    setMessages([createWelcomeMessage()]);
    setFiles([]);
    setInput("");
  }

  async function sendMessage(overrideText?: string) {
    const text = (overrideText ?? input).trim();
    const attached = overrideText ? [] : [...files];
    if ((!text && attached.length === 0) || loading) return;

    const history = messages
      .filter((m) => !m.isError)
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [
      ...prev,
      {
        id: `${Date.now()}-u`,
        role: "user",
        content:
          text ||
          `Analyze uploaded document(s): ${attached.map((f) => f.name).join(", ")}`,
        attachments: attached.map((f) => f.name),
        timestamp: new Date(),
      },
    ]);
    if (!overrideText) setInput("");
    if (!overrideText) setFiles([]);
    setLoading(true);

    try {
      let res: Response;
      if (attached.length > 0) {
        const formData = new FormData();
        formData.append("message", text);
        formData.append("history", JSON.stringify(history));
        attached.forEach((f) => formData.append("files", f));
        res = await fetch("/api/assistant", { method: "POST", body: formData });
      } else {
        res = await fetch("/api/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: text, history }),
        });
      }

      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Failed to respond");

      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-a`,
          role: "assistant",
          content: data.message,
          timestamp: new Date(),
        },
      ]);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "Request failed";
      toast.error(errMsg);
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-e`,
          role: "assistant",
          content: errMsg,
          isError: true,
          timestamp: new Date(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex h-[calc(100vh-6.75rem)] flex-col gap-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-950 text-white shadow-xs dark:bg-white dark:text-zinc-950">
            <Terminal className="h-5 w-5" />
            <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-zinc-50 bg-emerald-500 dark:border-zinc-950" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-zinc-950 dark:text-white">
              XR DevOps AI Copilot
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Live workspace context · CSV, PDF, DOCX, TXT, JSON &amp; .env analysis
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 sm:inline-flex dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            Secrets Protected
          </span>
          <button
            type="button"
            onClick={handleReset}
            disabled={loading || messages.length <= 1}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            New Chat
          </button>
        </div>
      </div>

      {/* Chat Shell */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="mx-auto max-w-4xl space-y-5">
            <AnimatePresence initial={false}>
              {messages.map((message) => (
                <motion.div
                  key={message.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className={cn(
                    "flex gap-3",
                    message.role === "user"
                      ? "justify-end"
                      : "justify-start items-start"
                  )}
                >
                  {message.role === "assistant" && (
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-white dark:bg-white dark:text-zinc-950">
                      <Terminal className="h-4 w-4" />
                    </div>
                  )}

                  {message.role === "user" ? (
                    <div className="flex max-w-[78%] flex-col items-end gap-1">
                      <div className="rounded-2xl rounded-br-sm bg-zinc-950 px-4 py-2.5 text-[13.5px] leading-relaxed text-white shadow-xs dark:bg-white dark:text-zinc-950">
                        {message.attachments && message.attachments.length > 0 && (
                          <div className="mb-2 flex flex-wrap gap-1.5">
                            {message.attachments.map((name, i) => (
                              <span
                                key={i}
                                className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-medium dark:bg-zinc-900/10"
                              >
                                <FileText className="h-3 w-3" />
                                {name}
                              </span>
                            ))}
                          </div>
                        )}
                        <p className="whitespace-pre-wrap break-words">
                          {message.content}
                        </p>
                      </div>
                      <span className="px-1 text-[10.5px] text-zinc-400">
                        {message.timestamp.toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                  ) : (
                    <div className="min-w-0 max-w-[88%] flex-1">
                      <div
                        className={cn(
                          "rounded-2xl rounded-tl-sm border bg-zinc-50/70 px-5 py-3.5 dark:bg-zinc-950/60",
                          message.isError
                            ? "border-red-200 border-l-[3px] border-l-red-500 dark:border-red-900/60"
                            : "border-zinc-200/80 dark:border-zinc-800"
                        )}
                      >
                        <AIMessageRenderer content={message.content} />
                        <div className="mt-3 flex items-center justify-between border-t border-zinc-200/70 pt-2 dark:border-zinc-800/80">
                          <span className="text-[10.5px] text-zinc-400">
                            {message.timestamp.toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                          <MessageCopyButton content={message.content} />
                        </div>
                      </div>
                    </div>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>

            {loading && (
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-white dark:bg-white dark:text-zinc-950">
                  <Terminal className="h-4 w-4" />
                </div>
                <div className="inline-flex items-center gap-2.5 rounded-2xl rounded-tl-sm border border-zinc-200 bg-zinc-50 px-4 py-3 text-[13px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
                  <span className="flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-zinc-400 animate-bounce [animation-delay:-0.3s]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-zinc-400 animate-bounce [animation-delay:-0.15s]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-zinc-400 animate-bounce" />
                  </span>
                  <span>Analyzing workspace &amp; attached files…</span>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        </div>

        {/* Composer Footer */}
        <div className="border-t border-zinc-200 bg-zinc-50/70 px-4 py-3.5 sm:px-6 dark:border-zinc-800 dark:bg-zinc-950/60">
          <div className="mx-auto max-w-4xl space-y-2.5">
            {messages.length <= 2 && (
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    disabled={loading}
                    onClick={() => sendMessage(q.label)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-400 hover:text-zinc-950 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-600 dark:hover:text-white"
                  >
                    <q.icon className="h-3.5 w-3.5 text-zinc-400" />
                    {q.label}
                  </button>
                ))}
              </div>
            )}

            {files.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {files.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                  >
                    <FileText className="h-3.5 w-3.5 text-zinc-500" />
                    <span className="max-w-[180px] truncate">{f.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-end gap-2 rounded-2xl border border-zinc-200 bg-white p-2 shadow-xs transition-all focus-within:border-zinc-400 focus-within:ring-2 focus-within:ring-zinc-950/5 dark:border-zinc-800 dark:bg-zinc-900 dark:focus-within:border-zinc-600">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ACCEPTED_FILE_TYPES}
                onChange={handleFileSelect}
                className="hidden"
              />
              <button
                type="button"
                disabled={loading}
                onClick={() => fileInputRef.current?.click()}
                title="Attach CSV, PDF, DOCX, TXT, MD, JSON, or .env"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-950 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
                aria-label="Attach files"
              >
                <Paperclip className="h-4 w-4" />
              </button>
              <textarea
                ref={textareaRef}
                rows={1}
                placeholder="Ask about deployments, paste an error, or attach CSV / PDF / DOCX..."
                value={input}
                disabled={loading}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                className="max-h-[150px] flex-1 resize-none bg-transparent py-2 text-[13.5px] leading-snug text-zinc-900 placeholder:text-zinc-400 focus:outline-none disabled:opacity-60 dark:text-zinc-100"
              />
              <button
                type="button"
                onClick={() => sendMessage()}
                disabled={loading || (!input.trim() && files.length === 0)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-950 text-white transition-all hover:bg-zinc-800 disabled:bg-zinc-200 disabled:text-zinc-400 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500"
                aria-label="Send message"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            </div>
            <p className="text-center text-[10.5px] text-zinc-400">
              Platform, coding &amp; logic only · Commands copy cleanly without shell prompts
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
