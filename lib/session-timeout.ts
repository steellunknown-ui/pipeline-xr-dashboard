export const SESSION_COOKIE_NAME = "pxr_session_exp";
export const SESSION_TTL_SECONDS = 10 * 60 * 60; // 10 hours (within requested 8-12h range)

function getSigningSecret(secretOverride?: string): string {
  return (
    secretOverride ||
    process.env.SESSION_SECRET ||
    process.env.ENCRYPTION_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "pxr-dev-fallback-session-key"
  );
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signPayload(payload: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuffer = await globalThis.crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return bytesToBase64Url(new Uint8Array(sigBuffer));
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function createSessionExpiryToken(
  userId: string,
  ttlSeconds = SESSION_TTL_SECONDS,
  secretOverride?: string
): Promise<string> {
  const expiresAt = Date.now() + ttlSeconds * 1000;
  const payload = `${userId}.${expiresAt}`;
  const sig = await signPayload(payload, getSigningSecret(secretOverride));
  return `${payload}.${sig}`;
}

export async function verifySessionExpiryToken(
  token: string | undefined | null,
  expectedUserId?: string,
  secretOverride?: string
): Promise<{ valid: boolean; expired?: boolean; userId?: string; expiresAt?: number }> {
  if (!token || typeof token !== "string") {
    return { valid: false, expired: false };
  }

  const lastDot = token.lastIndexOf(".");
  if (lastDot <= 0) return { valid: false };
  const secondLastDot = token.lastIndexOf(".", lastDot - 1);
  if (secondLastDot <= 0) return { valid: false };

  const userId = token.slice(0, secondLastDot);
  const expiresAtStr = token.slice(secondLastDot + 1, lastDot);
  const providedSig = token.slice(lastDot + 1);

  if (!userId || !expiresAtStr || !providedSig) {
    return { valid: false };
  }

  const expiresAt = Number(expiresAtStr);
  if (!Number.isFinite(expiresAt) || expiresAt <= 0) {
    return { valid: false };
  }

  const expectedSig = await signPayload(`${userId}.${expiresAtStr}`, getSigningSecret(secretOverride));
  if (!constantTimeEquals(providedSig, expectedSig)) {
    return { valid: false };
  }

  if (expectedUserId && userId !== expectedUserId) {
    return { valid: false };
  }

  if (Date.now() > expiresAt) {
    return { valid: false, expired: true, userId, expiresAt };
  }

  return { valid: true, expired: false, userId, expiresAt };
}

export function getSessionCookieOptions(maxAge = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge,
    secure: process.env.NODE_ENV === "production",
  };
}
