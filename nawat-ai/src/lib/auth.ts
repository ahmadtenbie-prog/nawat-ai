export const SESSION_COOKIE_NAME = "ai_studio_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

export type UserRole = "owner" | "assistant";

function getSigningSecret(): string {
  const envPass = process.env.ACCESS_PASSWORD || "admin123";
  const envSalt = process.env.AUTH_SECRET || "personal-ai-studio-hmac-v1";
  return `${envPass}::${envSalt}`;
}

function cleanEnvSecret(raw: string | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getConfiguredPassword(): { password: string; isDefaultFallback: boolean } {
  const configured = cleanEnvSecret(process.env.ACCESS_PASSWORD);
  if (configured.length > 0) {
    return { password: configured, isDefaultFallback: false };
  }
  return { password: "admin123", isDefaultFallback: true };
}

export function getAssistantPassword(): string | null {
  const p = cleanEnvSecret(process.env.ASSISTANT_PASSWORD);
  return p.length > 0 ? p : null;
}

function toHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

async function hmacSha256Hex(message: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return toHex(sig);
}

export async function createSessionToken(
  customSecret?: string,
  role: UserRole = "owner"
): Promise<string> {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = `${role}.${exp}`;
  const sig = await hmacSha256Hex(payload, customSecret ?? getSigningSecret());
  return `${payload}.${sig}`;
}

export async function getSessionRole(
  token: string | undefined | null,
  customSecret?: string
): Promise<UserRole | null> {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [role, expStr, providedSig] = parts;
  if (role !== "owner" && role !== "assistant") return null;

  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return null;

  const payload = `${role}.${expStr}`;
  const expectedSig = await hmacSha256Hex(payload, customSecret ?? getSigningSecret());
  const ok = timingSafeEqualStrings(providedSig, expectedSig);
  return ok ? role : null;
}

export async function verifySessionToken(
  token: string | undefined | null,
  customSecret?: string
): Promise<boolean> {
  return (await getSessionRole(token, customSecret)) !== null;
}

// Simple Edge/Serverless-safe in-memory brute-force rate limiter
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 5 * 60 * 1000;

export function checkLoginRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const record = loginAttempts.get(ip);
  if (!record || now > record.resetAt) {
    return { allowed: true, retryAfterSec: 0 };
  }
  if (record.count >= MAX_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((record.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordFailedLogin(ip: string): void {
  const now = Date.now();
  const record = loginAttempts.get(ip);
  if (!record || now > record.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    record.count += 1;
  }
}

export function clearFailedLogins(ip: string): void {
  loginAttempts.delete(ip);
}
