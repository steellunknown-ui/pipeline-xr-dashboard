import { createClient } from "@supabase/supabase-js";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import type { CustomAIConfig, CustomAIProvider } from "@/lib/ai-client";

const BUCKET_NAME = "deployments";

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Server storage credentials not configured.");
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function ensurePrivateBucket(supabase: ReturnType<typeof getAdminSupabase>) {
  const { data: buckets } = await supabase.storage.listBuckets();
  if (!buckets?.some((b) => b.name === BUCKET_NAME)) {
    await supabase.storage.createBucket(BUCKET_NAME, {
      public: false,
      fileSizeLimit: 52428800,
    });
  }
}

function getConfigPath(userId: string) {
  return `ai-configs/${userId}.enc`;
}

export interface StoredUserAIConfig extends CustomAIConfig {
  updatedAt: string;
}

export interface PublicUserAIConfig {
  configured: boolean;
  enabled: boolean;
  provider?: CustomAIProvider;
  model?: string;
  maskedKey?: string;
  verifiedAt?: string;
  updatedAt?: string;
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 4)}••••••••${trimmed.slice(-4)}`;
}

export async function getUserCustomAIConfig(userId: string): Promise<StoredUserAIConfig | null> {
  try {
    const supabase = getAdminSupabase();
    const { data, error } = await supabase.storage.from(BUCKET_NAME).download(getConfigPath(userId));
    if (error || !data) return null;

    const ciphertext = (await data.text()).trim();
    if (!ciphertext) return null;

    const rawJson = decryptSecret(ciphertext);
    const parsed = JSON.parse(rawJson) as StoredUserAIConfig;
    if (!parsed?.provider || !parsed?.apiKey || !parsed?.model) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getActiveUserCustomAIConfig(userId: string): Promise<CustomAIConfig | null> {
  const stored = await getUserCustomAIConfig(userId);
  if (!stored || stored.enabled === false) return null;
  return stored;
}

export async function getPublicUserAIConfig(userId: string): Promise<PublicUserAIConfig> {
  const stored = await getUserCustomAIConfig(userId);
  if (!stored) {
    return { configured: false, enabled: false };
  }
  return {
    configured: true,
    enabled: stored.enabled !== false,
    provider: stored.provider,
    model: stored.model,
    maskedKey: maskApiKey(stored.apiKey),
    verifiedAt: stored.verifiedAt,
    updatedAt: stored.updatedAt,
  };
}

export async function saveUserCustomAIConfig(
  userId: string,
  config: CustomAIConfig
): Promise<PublicUserAIConfig> {
  const supabase = getAdminSupabase();
  await ensurePrivateBucket(supabase);

  const payload: StoredUserAIConfig = {
    provider: config.provider,
    apiKey: config.apiKey,
    model: config.model,
    enabled: config.enabled !== false,
    verifiedAt: config.verifiedAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const encrypted = encryptSecret(JSON.stringify(payload));
  const { error } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(getConfigPath(userId), Buffer.from(encrypted, "utf8"), {
      contentType: "text/plain",
      upsert: true,
    });

  if (error) {
    throw new Error(`Failed to store encrypted AI configuration: ${error.message}`);
  }

  return {
    configured: true,
    enabled: payload.enabled !== false,
    provider: payload.provider,
    model: payload.model,
    maskedKey: maskApiKey(payload.apiKey),
    verifiedAt: payload.verifiedAt,
    updatedAt: payload.updatedAt,
  };
}

export async function deleteUserCustomAIConfig(userId: string): Promise<void> {
  const supabase = getAdminSupabase();
  await supabase.storage.from(BUCKET_NAME).remove([getConfigPath(userId)]);
}
