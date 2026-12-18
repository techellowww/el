import crypto from "crypto";
import jwt from "jsonwebtoken";

/**
 * Resolve the JWT signing secret.
 *  1. JWT_SECRET, when it is set (recommended; required when a separate chat server uses a different database URL).
 *  2. Otherwise a secret derived from the database connection string with HMAC-SHA256. That string is already a
 *     private deployment setting, and anyone who has it controls the database anyway, so this reveals nothing new.
 *     Changing the database password changes this secret and signs everyone out once.
 * There is intentionally no hardcoded fallback: a known default secret would let anyone forge admin sessions.
 */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (secret) return secret;
  const databaseUrl = resolveDatabaseUrl();
  if (databaseUrl) {
    return crypto.createHmac("sha256", databaseUrl).update("clienthub-session-signing-v1").digest("hex");
  }
  throw new Error("JWT_SECRET is not configured. Set it in the environment (it must match the chat server's JWT_SECRET).");
}

/** Same order as the Prisma client setup in lib/db.ts. */
function resolveDatabaseUrl(): string | null {
  const url =
    process.env.POSTGRES_PRISMA_URL ||
    process.env.VERCEL_POSTGRES_PRISMA_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL;
  return url && url.trim() ? url.trim() : null;
}

/**
 * Fingerprint of a password hash, stored in each session. Changing the password changes it, so every session
 * that was signed in with the old password stops working.
 */
export function passwordFingerprint(passwordHash: string): string {
  return crypto.createHash("sha256").update("session-pw:" + passwordHash).digest("hex").slice(0, 16);
}

/** Claims that tie a new session to the current password and give it its own id (so signing out can end it). */
export function sessionClaims(passwordHash: string) {
  return { pv: passwordFingerprint(passwordHash), jti: generateSecureToken(12) };
}

export interface SessionPayload {
  userId: string;
  accountId: string;
  email: string;
  name: string;
  role: "ADMIN" | "EMPLOYEE";
  /** Password fingerprint and session id (sessions made before these existed have neither) */
  pv?: string;
  jti?: string;
}

/** Session lifetime matches the session cookie lifetime (7 days). */
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

/** Short-lived token handed to the browser only for the Socket.IO handshake. */
export const SOCKET_TOKEN_TTL_SECONDS = 5 * 60;

/**
 * Deterministically hash client portal tokens or proposal/invoice tokens with SHA-256
 */
export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

/**
 * Generate a cryptographically secure random url-safe token
 */
export function generateSecureToken(byteLength: number = 32): string {
  return crypto.randomBytes(byteLength).toString("hex");
}

/**
 * Sign JWT session cookie
 */
export function signSession(payload: SessionPayload): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: SESSION_TTL_SECONDS });
}

/**
 * Sign a short-lived, socket-only token. It cannot be used as an API session.
 */
export function signSocketToken(userId: string, accountId: string): string {
  return jwt.sign({ userId, accountId, purpose: "socket" }, getJwtSecret(), { expiresIn: SOCKET_TOKEN_TTL_SECONDS });
}

/**
 * Verify JWT session cookie. Purpose-scoped tokens (e.g. socket tokens) are rejected.
 */
export function verifySession(token: string): SessionPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as any;
    if (!decoded || (!decoded.userId && !decoded.id)) return null;
    if (decoded.purpose) return null;
    return {
      userId: decoded.userId || decoded.id,
      accountId: decoded.accountId,
      email: decoded.email,
      name: decoded.name,
      role: decoded.role,
      pv: typeof decoded.pv === "string" ? decoded.pv : undefined,
      jti: typeof decoded.jti === "string" ? decoded.jti : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Shared secret used for server-to-server calls (cron trigger, chat broadcast).
 * Uses INTERNAL_API_SECRET when set, otherwise an HMAC derived from JWT_SECRET (which both servers already share).
 */
export function getInternalApiSecret(): string {
  const explicit = process.env.INTERNAL_API_SECRET || process.env.CRON_SECRET;
  if (explicit && explicit.trim()) return explicit.trim();
  return crypto.createHmac("sha256", getJwtSecret()).update("el-internal-api-v1").digest("hex");
}

/** Constant-time check of an internal-call secret. */
export function isValidInternalSecret(candidate: string | null | undefined): boolean {
  if (!candidate) return false;
  const expected = Buffer.from(getInternalApiSecret());
  const given = Buffer.from(candidate);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

/** Reads the internal secret from `x-internal-secret` or `Authorization: Bearer` (Vercel Cron) headers. */
export function isInternalRequest(request: Request): boolean {
  const header = request.headers.get("x-internal-secret");
  if (isValidInternalSecret(header)) return true;
  const auth = request.headers.get("authorization");
  if (auth && auth.startsWith("Bearer ")) {
    return isValidInternalSecret(auth.slice(7).trim());
  }
  return false;
}
