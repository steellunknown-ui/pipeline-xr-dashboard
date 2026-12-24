/**
 * Pipeline XR — Multi-Provider AI Client & Custom BYOK Router
 */

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export type CustomAIProvider = "openai" | "groq" | "anthropic" | "gemini" | "openrouter";

export const SUPPORTED_CUSTOM_PROVIDERS: readonly CustomAIProvider[] = [
  "openai",
  "groq",
  "anthropic",
  "gemini",
  "openrouter",
] as const;

export interface CustomAIConfig {
  provider: CustomAIProvider;
  apiKey: string;
  model: string;
  enabled?: boolean;
  verifiedAt?: string;
}

export type AIRole = "system" | "user" | "assistant";
export interface AIMessage {
  role: AIRole;
  content: string;
}

export interface AIRequestOptions {
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  maxRetries?: number;
  model?: string;
  customAiConfig?: CustomAIConfig | null;
}

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string } }>;
}

interface ProviderTarget {
  name: "groq" | "openai" | "gemini" | "openrouter";
  url: string;
  apiKey: string;
  model: string;
}

function sanitizeSecretFromMessage(message: string, secret?: string): string {
  if (!secret || secret.length < 6) return message;
  return message.split(secret).join("[REDACTED]");
}

async function callAnthropic(
  apiKey: string,
  model: string,
  messages: AIMessage[],
  options: AIRequestOptions = {}
): Promise<string> {
  const systemText = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");

  const chatMessages = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: m.content,
    }));

  const body: Record<string, unknown> = {
    model,
    max_tokens: options.maxTokens ?? 2048,
    messages:
      chatMessages.length > 0
        ? chatMessages
        : [{ role: "user", content: systemText || "Hello" }],
  };

  if (typeof options.temperature === "number") {
    body.temperature = options.temperature;
  }
  if (systemText && chatMessages.length > 0) {
    body.system = options.jsonMode
      ? `${systemText}\n\nIMPORTANT: Respond strictly with raw valid JSON only.`
      : systemText;
  } else if (options.jsonMode) {
    body.system = "Respond strictly with raw valid JSON only.";
  }

  const res = await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });

  if (!res.ok) {
    const errText = sanitizeSecretFromMessage(
      await res.text().catch(() => res.statusText),
      apiKey
    );
    if (res.status === 429) throw new Error("RATE_LIMIT:anthropic");
    throw new Error(`anthropic request failed (${res.status}): ${errText.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const text = data.content?.find((c) => c.type === "text" && c.text)?.text;
  if (!text) throw new Error("Empty response from anthropic");
  return text;
}

async function callGemini(
  apiKey: string,
  model: string,
  messages: AIMessage[],
  options: AIRequestOptions = {}
): Promise<string> {
  const systemText = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");

  const contents = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

  const body: Record<string, unknown> = {
    contents: contents.length > 0 ? contents : [{ role: "user", parts: [{ text: systemText || "Hello" }] }],
    generationConfig: {
      temperature: options.temperature ?? 0.2,
      maxOutputTokens: options.maxTokens ?? 2048,
      ...(options.jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };

  if (systemText && contents.length > 0) {
    body.systemInstruction = { parts: [{ text: systemText }] };
  }

  const res = await fetch(`${GEMINI_BASE}/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    if (res.status === 429) throw new Error("RATE_LIMIT:gemini");
    throw new Error(`gemini request failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Empty response from gemini");
  return text;
}

async function callOpenAICompatible(
  target: ProviderTarget,
  messages: AIMessage[],
  options: AIRequestOptions = {}
): Promise<string> {
  if (target.name === "gemini") {
    return callGemini(target.apiKey, options.model || target.model, messages, options);
  }

  const {
    temperature = 0.2,
    maxTokens = 2048,
    jsonMode = false,
    maxRetries = 2,
  } = options;

  const resolvedModel = options.model || target.model;
  const isReasoningModel = resolvedModel.includes("gpt-oss");
  const body: Record<string, unknown> = {
    model: resolvedModel,
    messages,
    temperature,
    max_tokens: isReasoningModel ? Math.max(maxTokens, 4096) : maxTokens,
  };

  if (isReasoningModel) {
    body.reasoning_effort = "low";
  }

  if (jsonMode) {
    body.response_format = { type: "json_object" };
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${target.apiKey}`,
  };
  if (target.name === "openrouter") {
    headers["HTTP-Referer"] = process.env.NEXT_PUBLIC_APP_URL || "https://pipeline-xr.app";
    headers["X-Title"] = "Pipeline XR";
  }

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const res = await fetch(target.url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });

    if (res.ok) {
      const data = (await res.json()) as ChatCompletionResponse;
      const content = data.choices?.[0]?.message?.content;
      if (!content) throw new Error(`Empty response from ${target.name}`);
      return content;
    }

    if (res.status === 400 && "max_tokens" in body) {
      const errBody = await res.text().catch(() => "");
      if (/max_completion_tokens/i.test(errBody)) {
        const retryBody: Record<string, unknown> = {
          ...body,
          max_completion_tokens: body.max_tokens,
        };
        delete retryBody.max_tokens;
        if (/temperature/i.test(errBody)) delete retryBody.temperature;
        const retryRes = await fetch(target.url, {
          method: "POST",
          headers,
          body: JSON.stringify(retryBody),
          signal: AbortSignal.timeout(30000),
        });
        if (retryRes.ok) {
          const retryData = (await retryRes.json()) as ChatCompletionResponse;
          const retryContent = retryData.choices?.[0]?.message?.content;
          if (!retryContent) throw new Error(`Empty response from ${target.name}`);
          return retryContent;
        }
      }
      throw new Error(
        `${target.name} request failed (400): ${sanitizeSecretFromMessage(errBody, target.apiKey).slice(0, 300)}`
      );
    }

    if (res.status === 429 && attempt < maxRetries) {
      const errText = await res.text().catch(() => "");
      if (/insufficient_quota|no credits remaining/i.test(errText)) {
        throw new Error(
          `${target.name} quota exhausted (429): ${sanitizeSecretFromMessage(errText, target.apiKey).slice(0, 300)}`
        );
      }
      const delay = Math.pow(2, attempt - 1) * 800;
      await new Promise((r) => setTimeout(r, delay));
      continue;
    }

    const errText = sanitizeSecretFromMessage(
      await res.text().catch(() => res.statusText),
      target.apiKey
    );
    if (res.status === 429) {
      throw new Error(`RATE_LIMIT:${target.name}`);
    }
    throw new Error(`${target.name} request failed (${res.status}): ${errText.slice(0, 300)}`);
  }

  throw new Error(`${target.name} failed after retries`);
}

async function callWithFallback(
  targets: ProviderTarget[],
  messages: AIMessage[],
  options: AIRequestOptions = {}
): Promise<string> {
  if (targets.length === 0) {
    throw new Error("No AI provider API keys configured. Set GROQ_API_KEY in .env.local.");
  }

  let lastError: unknown;
  for (const target of targets) {
    try {
      return await callOpenAICompatible(target, messages, options);
    } catch (err) {
      lastError = err;
      console.warn(
        `[AI Client] ${target.name} (${target.model}) failed, trying fallback:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  if (lastError instanceof Error && lastError.message.startsWith("RATE_LIMIT")) {
    throw new Error("RATE_LIMIT");
  }
  throw lastError instanceof Error ? lastError : new Error("All AI providers failed");
}

function buildChatTargets(): ProviderTarget[] {
  const targets: ProviderTarget[] = [];
  if (process.env.GROQ_API_KEY) {
    targets.push(
      {
        name: "groq",
        url: GROQ_URL,
        apiKey: process.env.GROQ_API_KEY,
        model: process.env.GROQ_CHAT_MODEL || "qwen/qwen3.8-27b",
      },
      {
        name: "groq",
        url: GROQ_URL,
        apiKey: process.env.GROQ_API_KEY,
        model: "openai/gpt-oss-20b",
      }
    );
  }
  if (process.env.GOOGLE_API_KEY) {
    targets.push({
      name: "gemini",
      url: GEMINI_BASE,
      apiKey: process.env.GOOGLE_API_KEY,
      model: "gemini-flash-latest",
    });
  }
  if (process.env.OPENAI_API_KEY) {
    targets.push({
      name: "openai",
      url: OPENAI_URL,
      apiKey: process.env.OPENAI_API_KEY,
      model: process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini",
    });
  }
  return targets;
}

function buildCodingTargets(): ProviderTarget[] {
  const targets: ProviderTarget[] = [];
  if (process.env.GROQ_API_KEY) {
    targets.push(
      {
        name: "groq",
        url: GROQ_URL,
        apiKey: process.env.GROQ_API_KEY,
        model: process.env.GROQ_CODING_MODEL || "openai/gpt-oss-120b",
      },
      {
        name: "groq",
        url: GROQ_URL,
        apiKey: process.env.GROQ_API_KEY,
        model: "qwen/qwen3.8-27b",
      },
      {
        name: "groq",
        url: GROQ_URL,
        apiKey: process.env.GROQ_API_KEY,
        model: "openai/gpt-oss-20b",
      }
    );
  }
  if (process.env.GOOGLE_API_KEY) {
    targets.push({
      name: "gemini",
      url: GEMINI_BASE,
      apiKey: process.env.GOOGLE_API_KEY,
      model: "gemini-flash-latest",
    });
  }
  if (process.env.OPENAI_API_KEY) {
    targets.push({
      name: "openai",
      url: OPENAI_URL,
      apiKey: process.env.OPENAI_API_KEY,
      model: process.env.OPENAI_CODING_MODEL || "gpt-4o",
    });
  }
  return targets;
}

export function validateCustomAIConfig(input: {
  provider?: unknown;
  apiKey?: unknown;
  model?: unknown;
}): { valid: true; provider: CustomAIProvider; apiKey: string; model: string } | { valid: false; error: string } {
  const provider = String(input.provider || "").trim().toLowerCase() as CustomAIProvider;
  if (!SUPPORTED_CUSTOM_PROVIDERS.includes(provider)) {
    return {
      valid: false,
      error: `Unsupported AI provider. Choose one of: ${SUPPORTED_CUSTOM_PROVIDERS.join(", ")}.`,
    };
  }

  const model = String(input.model || "").trim();
  if (!model || model.length > 120 || !/^[a-zA-Z0-9._:/-]+$/.test(model)) {
    return {
      valid: false,
      error: "Please enter a valid model identifier (e.g. gpt-4o, claude-3-7-sonnet-latest, gemini-2.5-flash).",
    };
  }

  const apiKey = String(input.apiKey || "").trim();
  if (!apiKey || apiKey.length < 8 || /\s/.test(apiKey)) {
    return {
      valid: false,
      error: "Please enter a valid API key.",
    };
  }

  return { valid: true, provider, apiKey, model };
}

export async function callCustomAIProvider(
  config: CustomAIConfig,
  messages: AIMessage[],
  options: AIRequestOptions = {}
): Promise<string> {
  const model = options.model || config.model;
  if (config.provider === "anthropic") {
    return callAnthropic(config.apiKey, model, messages, options);
  }
  if (config.provider === "gemini") {
    return callGemini(config.apiKey, model, messages, options);
  }

  const url =
    config.provider === "openai"
      ? OPENAI_URL
      : config.provider === "groq"
      ? GROQ_URL
      : OPENROUTER_URL;

  return callOpenAICompatible(
    {
      name: config.provider,
      url,
      apiKey: config.apiKey,
      model,
    },
    messages,
    options
  );
}

export async function testCustomAIConnection(config: CustomAIConfig): Promise<{
  ok: boolean;
  latencyMs: number;
  preview: string;
}> {
  const started = Date.now();
  const reply = await callCustomAIProvider(
    config,
    [
      {
        role: "user",
        content: "Connection check. Reply briefly with OK.",
      },
    ],
    {
      temperature: 0,
      maxTokens: 20,
      maxRetries: 1,
    }
  );
  return {
    ok: true,
    latencyMs: Date.now() - started,
    preview: reply.trim().slice(0, 40),
  };
}

function hasActiveCustomAI(options?: AIRequestOptions): options is AIRequestOptions & { customAiConfig: CustomAIConfig } {
  const cfg = options?.customAiConfig;
  return Boolean(cfg && cfg.enabled !== false && cfg.apiKey && cfg.model && cfg.provider);
}

// ─── Chat Client ─────────────────────────────────────────────────────────────
export async function chatAI(
  messages: AIMessage[],
  options?: AIRequestOptions
): Promise<string> {
  if (hasActiveCustomAI(options)) {
    return callCustomAIProvider(options.customAiConfig, messages, options);
  }
  return callWithFallback(buildChatTargets(), messages, options);
}

// ─── Analyze Client ──────────────────────────────────────────────────────────
export async function analyzeAI(
  messages: AIMessage[],
  options?: AIRequestOptions
): Promise<string> {
  if (hasActiveCustomAI(options)) {
    return callCustomAIProvider(options.customAiConfig, messages, {
      maxTokens: 4096,
      ...options,
    });
  }
  return callWithFallback(buildCodingTargets(), messages, {
    maxTokens: 4096,
    ...options,
  });
}

// ─── Fix / Coding Client ─────────────────────────────────────────────────────
export async function fixAI(
  messages: AIMessage[],
  options?: AIRequestOptions
): Promise<string> {
  if (hasActiveCustomAI(options)) {
    return callCustomAIProvider(options.customAiConfig, messages, {
      maxTokens: 4096,
      ...options,
    });
  }
  return callWithFallback(buildCodingTargets(), messages, {
    maxTokens: 4096,
    ...options,
  });
}

export function getConfiguredAIProviders() {
  return {
    groq: Boolean(process.env.GROQ_API_KEY),
    gemini: Boolean(process.env.GOOGLE_API_KEY),
    openai: Boolean(process.env.OPENAI_API_KEY),
  };
}
