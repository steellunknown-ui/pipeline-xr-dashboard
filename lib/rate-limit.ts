export interface RateLimitRule {
  id: string;
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
}

interface Bucket {
  timestamps: number[];
  resetAt: number;
}

const MAX_BUCKETS = 10_000;
const globalBuckets = new Map<string, Bucket>();
let lastPruneAt = Date.now();

function pruneExpiredBuckets(now: number) {
  if (now - lastPruneAt < 60_000 && globalBuckets.size < MAX_BUCKETS) return;
  lastPruneAt = now;

  for (const [key, bucket] of globalBuckets.entries()) {
    if (bucket.resetAt <= now || bucket.timestamps.length === 0) {
      globalBuckets.delete(key);
    }
  }

  // Hard cap to prevent unbounded memory usage under flood attacks
  if (globalBuckets.size > MAX_BUCKETS) {
    const excess = globalBuckets.size - MAX_BUCKETS;
    const keys = globalBuckets.keys();
    for (let i = 0; i < excess; i++) {
      const next = keys.next();
      if (next.done) break;
      globalBuckets.delete(next.value);
    }
  }
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

function getBypassUserIds(): Set<string> {
  const raw = process.env.RATE_LIMIT_BYPASS_USER_IDS || "";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

/**
 * Returns true only when the given Supabase user ID is explicitly listed
 * in the server-only RATE_LIMIT_BYPASS_USER_IDS environment variable.
 */
export function isRateLimitBypassed(identifier: string): boolean {
  if (!identifier) return false;
  const ids = getBypassUserIds();
  return ids.size > 0 && ids.has(identifier.trim());
}

/**
 * Sliding-window rate limiter safe for serverless free-tier MVPs and local dev.
 * Uses bounded in-memory buckets with automatic expiry pruning.
 */
export function checkRateLimit(identifier: string, rule: RateLimitRule): RateLimitResult {
  if (isRateLimitBypassed(identifier)) {
    return {
      allowed: true,
      limit: Number.MAX_SAFE_INTEGER,
      remaining: Number.MAX_SAFE_INTEGER,
      resetAt: Date.now() + rule.windowMs,
      retryAfterSeconds: 0,
    };
  }

  const now = Date.now();
  pruneExpiredBuckets(now);

  const key = `${rule.id}:${identifier || "unknown"}`;
  const cutoff = now - rule.windowMs;

  const existing = globalBuckets.get(key);
  const recent = existing ? existing.timestamps.filter((ts) => ts > cutoff) : [];

  if (recent.length >= rule.limit) {
    const oldestInWindow = recent[0] ?? now;
    const resetAt = oldestInWindow + rule.windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
    globalBuckets.set(key, { timestamps: recent, resetAt });
    return {
      allowed: false,
      limit: rule.limit,
      remaining: 0,
      resetAt,
      retryAfterSeconds,
    };
  }

  recent.push(now);
  const resetAt = recent[0] + rule.windowMs;
  globalBuckets.set(key, { timestamps: recent, resetAt });

  return {
    allowed: true,
    limit: rule.limit,
    remaining: Math.max(0, rule.limit - recent.length),
    resetAt,
    retryAfterSeconds: 0,
  };
}

export function rateLimitResponse(
  result: RateLimitResult,
  message = "Too many requests. Please wait a moment and try again."
): Response {
  return Response.json(
    {
      success: false,
      error: message,
      rateLimited: true,
      retryAfterSeconds: result.retryAfterSeconds,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(result.retryAfterSeconds),
        "X-RateLimit-Limit": String(result.limit),
        "X-RateLimit-Remaining": "0",
        "X-RateLimit-Reset": String(Math.ceil(result.resetAt / 1000)),
      },
    }
  );
}

export const RATE_LIMIT_RULES = {
  homepageChat: { id: "home-chat", limit: 12, windowMs: 60_000 },
  dashboardChat: { id: "dash-chat", limit: 20, windowMs: 60_000 },
  otpPerEmail: { id: "otp-email", limit: 3, windowMs: 10 * 60_000 },
  otpPerIp: { id: "otp-ip", limit: 8, windowMs: 10 * 60_000 },
  otpPerUser: { id: "otp-user", limit: 3, windowMs: 10 * 60_000 },
  aiFixAnalyze: { id: "ai-fix-analyze", limit: 6, windowMs: 60_000 },
  aiFixVerify: { id: "ai-fix-verify", limit: 4, windowMs: 60_000 },
  customDomain: { id: "custom-domain", limit: 10, windowMs: 60_000 },
} as const;
