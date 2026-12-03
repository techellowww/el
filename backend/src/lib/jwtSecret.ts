import crypto from 'crypto';

/**
 * JWT signing secret shared with the Next.js app (same rules as frontend/src/lib/auth/token.ts getJwtSecret()):
 *  1. JWT_SECRET when set.
 *  2. Otherwise HMAC-SHA256 of the database connection string (a private setting already), so both apps agree
 *     when they use the same database URL. There is deliberately no hardcoded fallback value.
 * Returns null when neither is available.
 */
export function resolveJwtSecret(): string | null {
  const secret = process.env.JWT_SECRET?.trim();
  if (secret) return secret;
  const url =
    process.env.POSTGRES_PRISMA_URL ||
    process.env.VERCEL_POSTGRES_PRISMA_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL;
  if (url && url.trim()) {
    return crypto.createHmac('sha256', url.trim()).update('clienthub-session-signing-v1').digest('hex');
  }
  return null;
}

export function requireJwtSecret(): string {
  const secret = resolveJwtSecret();
  if (!secret) throw new Error('JWT_SECRET is not configured');
  return secret;
}
