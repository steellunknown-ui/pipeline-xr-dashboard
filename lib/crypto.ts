import crypto from "crypto";

const ENC_PREFIX = "enc:v1:";

function getKeyMaterial(): Buffer {
  const raw =
    process.env.ENCRYPTION_KEY ||
    process.env.PIPELINE_ENCRYPTION_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!raw) {
    throw new Error("Missing ENCRYPTION_KEY (or SUPABASE_SERVICE_ROLE_KEY) for secret encryption");
  }

  return crypto.createHash("sha256").update(`pipeline-xr:aes-256-gcm:${raw}`).digest();
}

/**
 * Encrypts a sensitive string using AES-256-GCM.
 * Safe to call repeatedly: already-encrypted values are returned as-is.
 */
export function encryptSecret(plaintext: string): string {
  if (!plaintext) return plaintext;
  if (plaintext.startsWith(ENC_PREFIX)) return plaintext;

  const key = getKeyMaterial();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${ENC_PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

/**
 * Decrypts a secret produced by encryptSecret().
 * Gracefully returns legacy plaintext values untouched so existing rows keep working.
 */
export function decryptSecret(stored: string): string {
  if (!stored || !stored.startsWith(ENC_PREFIX)) {
    return stored;
  }

  const parts = stored.slice(ENC_PREFIX.length).split(":");
  if (parts.length !== 3) {
    throw new Error("Malformed encrypted secret payload");
  }

  const [ivB64, tagB64, dataB64] = parts;
  const key = getKeyMaterial();
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const encrypted = Buffer.from(dataB64, "base64");

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

/**
 * Creates a short-lived HMAC-signed token (e.g. after OTP verification).
 */
export function signScopedToken(payload: Record<string, unknown>, ttlSeconds = 600): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", getKeyMaterial()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

/**
 * Verifies an HMAC-signed token created by signScopedToken().
 */
export function verifyScopedToken<T extends Record<string, unknown>>(token: string): T | null {
  if (!token || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;

  const expected = crypto.createHmac("sha256", getKeyMaterial()).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T & { exp?: number };
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}
