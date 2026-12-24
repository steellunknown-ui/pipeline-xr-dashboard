"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  ArrowUp,
  BookOpen,
  Check,
  Compass,
  Copy,
  HelpCircle,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { AIMessageRenderer } from "./AIMessageRenderer";
import { stripMarkdownForCopy } from "@/lib/ai-message-parser";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
}

interface HomeAssistantWindowProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function createWelcomeMessage(): Message {
  return {
    id: `home-welcome-${Date.now()}`,
    role: "assistant",
    content:
      "Hi — I'm **PipelineBot**, your guide to Pipeline XR.\n\nI strictly answer **Pipeline XR platform**, **coding**, and **technical logic** questions — like zero-token deploys, drag-and-drop full-stack folders, debugging, or CI/CD workflows.",
    timestamp: new Date(),
  };
}

function MessageCopyButton({ content }: { content: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    const cleanText = stripMarkdownForCopy(content);
    try {
      await navigator.clipboard.writeText(cleanText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("Could not copy message");
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-colors",
        copied
          ? "text-emerald-600 dark:text-emerald-400"
          : "text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
      )}
      aria-label="Copy response"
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

export function HomeAssistantWindow({ open, onOpenChange }: HomeAssistantWindowProps) {
  const [messages, setMessages] = useState<Message[]>(() => [createWelcomeMessage()]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 110)}px`;
  }, [input]);

  const quickActions = [
    { label: "How does deployment work?", icon: Sparkles },
    { label: "What makes Pipeline XR different?", icon: BookOpen },
    { label: "Explain CI/CD basics", icon: HelpCircle },
  ];

  function handleResetChat() {
    if (loading) return;
    setMessages([createWelcomeMessage()]);
    setInput("");
  }

  async function sendMessage(overrideText?: string) {
    const currentInput = (overrideText ?? input).trim();
    if (!currentInput || loading) return;

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: "user",
      content: currentInput,
      timestamp: new Date(),
    };

    const history = messages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMessage]);
    if (!overrideText) setInput("");
    setLoading(true);

    try {
      const response = await fetch("/api/assistant/homepage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: currentInput, history }),
      });

      const data = await response.json();

      setMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          role: "assistant",
          content:
            data.message ||
            "I can explain how Pipeline XR works, what makes it different, and how deployments behave step by step.",
          timestamp: new Date(),
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-fb-${Date.now()}`,
          role: "assistant",
          content:
            "I can explain how Pipeline XR works, what makes it different, and how deployments behave step by step. What would you like to know?",
          timestamp: new Date(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-[490px] h-[640px] max-h-[88vh] p-0 gap-0 overflow-hidden flex flex-col rounded-2xl border border-zinc-200 bg-zinc-50 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950"
      >
        <DialogTitle className="sr-only">PipelineBot Assistant</DialogTitle>

        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-3">
            <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-950 text-white shadow-sm dark:bg-white dark:text-zinc-950">
              <Compass className="h-4 w-4" />
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500 dark:border-zinc-900" />
            </div>
            <div>
              <h3 className="text-[14px] font-semibold tracking-tight text-zinc-950 dark:text-white leading-tight">
                PipelineBot
              </h3>
              <p className="text-[11.5px] text-zinc-500 dark:text-zinc-400">
                Product Guide &amp; Learning Assistant
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleResetChat}
              disabled={loading || messages.length <= 1}
              title="Clear conversation"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
              aria-label="Clear conversation"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              title="Close"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
              aria-label="Close assistant"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          <AnimatePresence initial={false}>
            {messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                className={cn(
                  "flex gap-2.5",
                  msg.role === "user" ? "justify-end" : "justify-start items-start"
                )}
              >
                {msg.role === "assistant" && (
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-white shadow-sm dark:bg-zinc-100 dark:text-zinc-950">
                    <Compass className="h-3.5 w-3.5" />
                  </div>
                )}

                {msg.role === "user" ? (
                  <div className="flex max-w-[82%] flex-col items-end gap-1">
                    <div className="rounded-2xl rounded-br-sm bg-zinc-950 px-3.5 py-2.5 text-[13px] leading-relaxed text-white shadow-sm dark:bg-white dark:text-zinc-950">
                      <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    </div>
                    <span className="px-1 text-[10px] text-zinc-400">
                      {msg.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                ) : (
                  <div className="min-w-0 max-w-[88%] flex-1">
                    <div className="rounded-2xl rounded-tl-sm border border-zinc-200/90 bg-white px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:border-zinc-800 dark:bg-zinc-900">
                      <AIMessageRenderer content={msg.content} />
                      <div className="mt-2.5 flex items-center justify-between border-t border-zinc-100 pt-2 dark:border-zinc-800/80">
                        <span className="text-[10px] text-zinc-400">
                          {msg.timestamp.toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        <MessageCopyButton content={msg.content} />
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>
            ))}
          </AnimatePresence>

          {loading && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-start gap-2.5"
            >
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-white shadow-sm dark:bg-zinc-100 dark:text-zinc-950">
                <Compass className="h-3.5 w-3.5" />
              </div>
              <div className="inline-flex items-center gap-2.5 rounded-2xl rounded-tl-sm border border-zinc-200/90 bg-white px-4 py-3 text-[12.5px] text-zinc-500 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-zinc-400 animate-bounce [animation-delay:-0.3s]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-zinc-400 animate-bounce [animation-delay:-0.15s]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-zinc-400 animate-bounce" />
                </span>
                <span>Thinking...</span>
              </div>
            </motion.div>
          )}
          <div ref={scrollEndRef} />
        </div>

        {/* Footer: Quick actions + Composer */}
        <div className="border-t border-zinc-200 bg-white px-4 py-3 space-y-2.5 dark:border-zinc-800 dark:bg-zinc-900">
          {messages.length <= 2 && (
            <div className="flex flex-wrap gap-1.5">
              {quickActions.map((action) => (
                <button
                  key={action.label}
                  type="button"
                  onClick={() => sendMessage(action.label)}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11.5px] font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-950 disabled:opacity-50 dark:border-zinc-700/80 dark:bg-zinc-800/60 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
                >
                  <action.icon className="h-3 w-3 text-zinc-500 dark:text-zinc-400" />
                  {action.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-end gap-2 rounded-2xl border border-zinc-200 bg-zinc-50 p-1.5 transition-all focus-within:border-zinc-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-zinc-950/5 dark:border-zinc-700/80 dark:bg-zinc-950 dark:focus-within:border-zinc-500 dark:focus-within:bg-zinc-950">
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder="Ask anything about Pipeline XR or CI/CD..."
              disabled={loading}
              className="max-h-[110px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[13px] leading-snug text-zinc-900 placeholder:text-zinc-400 focus:outline-none disabled:opacity-60 dark:text-zinc-100"
            />
            <button
              type="button"
              onClick={() => sendMessage()}
              disabled={loading || !input.trim()}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-zinc-950 text-white transition-all hover:bg-zinc-800 disabled:bg-zinc-200 disabled:text-zinc-400 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500"
              aria-label="Send message"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </div>
          <p className="text-center text-[10.5px] text-zinc-400">
            Platform, coding &amp; logic only · Sign up free for live workspace help
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
