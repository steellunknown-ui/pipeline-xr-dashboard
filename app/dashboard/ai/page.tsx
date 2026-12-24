"use client";

import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Send, Bot, User, Paperclip, FileText, X, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";

interface ChatMessage {
  id: string;
  role: "assistant" | "user";
  content: string;
  attachments?: string[];
}

const ACCEPTED_FILE_TYPES = ".csv,.pdf,.docx,.doc,.txt,.md,.log,.json,.env,.yaml,.yml";

export default function AIPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Hello! I'm XR DevOps AI. I have live awareness of your Pipeline XR projects, deployments, and failure logs. You can also attach CSV, PDF, DOCX, TXT, JSON, or .env files for deep analysis and step-by-step guidance.",
    },
  ]);
  const [input, setInput] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files || []);
    if (!selected.length) return;
    setFiles((prev) => [...prev, ...selected].slice(0, 4));
    e.target.value = "";
  }

  async function handleSend() {
    if ((!input.trim() && files.length === 0) || loading) return;

    const text = input.trim();
    const attached = [...files];

    setMessages((prev) => [
      ...prev,
      {
        id: `${Date.now()}-u`,
        role: "user",
        content: text || `Analyze uploaded document(s): ${attached.map((f) => f.name).join(", ")}`,
        attachments: attached.map((f) => f.name),
      },
    ]);
    setInput("");
    setFiles([]);
    setLoading(true);

    try {
      const history = messages.slice(-10).map((m) => ({ role: m.role, content: m.content }));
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
        { id: `${Date.now()}-a`, role: "assistant", content: data.message },
      ]);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "Request failed";
      toast.error(errMsg);
      setMessages((prev) => [
        ...prev,
        { id: `${Date.now()}-e`, role: "assistant", content: `⚠️ ${errMsg}` },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)]">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            XR DevOps AI Copilot <Sparkles className="h-5 w-5 text-primary" />
          </h1>
          <p className="text-muted-foreground mt-1">
            Workspace-aware deployment assistant · Supports CSV, PDF, DOCX, TXT, JSON &amp; .env uploads
          </p>
        </div>
      </div>

      <Card className="flex-1 flex flex-col overflow-hidden">
        <ScrollArea className="flex-1 p-4">
          <div className="space-y-4">
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex gap-3 ${message.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {message.role === "assistant" && (
                  <div className="h-8 w-8 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
                    <Bot className="h-4 w-4 text-primary-foreground" />
                  </div>
                )}
                <div
                  className={`rounded-lg px-4 py-2.5 max-w-[80%] ${
                    message.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted"
                  }`}
                >
                  {message.attachments && message.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {message.attachments.map((name, i) => (
                        <span
                          key={i}
                          className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-black/15 dark:bg-white/15"
                        >
                          <FileText className="h-3 w-3" /> {name}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="text-sm whitespace-pre-wrap">{message.content}</p>
                </div>
                {message.role === "user" && (
                  <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                    <User className="h-4 w-4" />
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className="flex gap-3 justify-start">
                <div className="h-8 w-8 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
                  <Loader2 className="h-4 w-4 text-primary-foreground animate-spin" />
                </div>
                <div className="rounded-lg px-4 py-2.5 bg-muted text-sm">
                  Analyzing deployments &amp; attached files...
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        </ScrollArea>

        <div className="border-t p-4 space-y-2">
          {files.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {files.map((f, idx) => (
                <div
                  key={`${f.name}-${idx}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-muted text-xs border"
                >
                  <FileText className="h-3.5 w-3.5 text-primary" />
                  <span className="max-w-[180px] truncate">{f.name}</span>
                  <button
                    type="button"
                    onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ACCEPTED_FILE_TYPES}
              onChange={handleFileSelect}
              className="hidden"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={loading}
              onClick={() => fileInputRef.current?.click()}
              title="Attach CSV, PDF, DOCX, TXT, MD, JSON, or .env"
            >
              <Paperclip className="h-4 w-4" />
            </Button>
            <Input
              placeholder="Ask about your deployments, paste an error, or attach CSV / PDF / DOCX..."
              value={input}
              disabled={loading}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
            />
            <Button
              size="icon"
              onClick={handleSend}
              disabled={loading || (!input.trim() && files.length === 0)}
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
