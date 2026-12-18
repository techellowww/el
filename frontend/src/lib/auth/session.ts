import { cookies } from "next/headers";
import { passwordFingerprint, verifySession, SessionPayload } from "./token";
import { prisma } from "../prisma";

export const SESSION_COOKIE_NAME = "ch_session";

// Short-lived cache per session so every API call does not hit the database; deactivation, role and password
// changes and signing out apply within 15s on other server instances (at once on this one).
const SESSION_CACHE_TTL_MS = 15000;
const sessionUserCache = new Map<string, { userId: string; payload: SessionPayload | null; at: number }>();

export function invalidateSessionCache(userId?: string) {
  if (!userId) return sessionUserCache.clear();
  for (const [token, entry] of sessionUserCache) if (entry.userId === userId) sessionUserCache.delete(token);
}

/** Session ids that were signed out are recorded in the audit log (action LOGOUT, entity SESSION). */
export const SIGNED_OUT_ACTION = "LOGOUT";
export const SESSION_ENTITY = "SESSION";

/**
 * Account, role and active status always come from the database, never from the token alone,
 * so a deactivated user or a role change takes effect without waiting for the token to expire.
 */
async function resolveAgainstDatabase(token: string): Promise<SessionPayload | null> {
  const verified = verifySession(token);
  if (!verified?.userId) return null;

  const cached = sessionUserCache.get(token);
  if (cached && Date.now() - cached.at < SESSION_CACHE_TTL_MS) {
    return cached.payload;
  }
  if (sessionUserCache.size > 5000) sessionUserCache.clear();

  const [user, signedOut] = await Promise.all([
    prisma.user.findUnique({
      where: { id: verified.userId },
      select: { id: true, accountId: true, email: true, name: true, role: true, isActive: true, passwordHash: true },
    }),
    verified.jti
      ? prisma.auditLog.findFirst({
          where: { entityType: SESSION_ENTITY, entityId: verified.jti, action: SIGNED_OUT_ACTION },
          select: { id: true },
        })
      : null,
  ]);

  // Signed in with a password that has since changed, or signed out: the session has ended
  const passwordChanged = Boolean(user && verified.pv && verified.pv !== passwordFingerprint(user.passwordHash));

  const payload: SessionPayload | null =
    user && user.isActive && !passwordChanged && !signedOut
      ? {
          userId: user.id,
          accountId: user.accountId,
          email: user.email,
          name: user.name,
          role: user.role as "ADMIN" | "EMPLOYEE",
          jti: verified.jti,
        }
      : null;

  sessionUserCache.set(token, { userId: verified.userId, payload, at: Date.now() });
  return payload;
}

function readTokenFromRequest(request: Request): string | null {
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7);
  }
  const cookieHeader = request.headers.get("cookie");
  if (cookieHeader) {
    const cookiesObj: Record<string, string> = {};
    cookieHeader.split(";").forEach((pair) => {
      const idx = pair.indexOf("=");
      if (idx === -1) return;
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1).trim();
      if (k && v) cookiesObj[k] = decodeURIComponent(v);
    });
    return cookiesObj[SESSION_COOKIE_NAME] || cookiesObj["el_token"] || null;
  }
  return null;
}

/**
 * Server-side helper to read the authenticated session from cookies in Next.js Server Components / Route Handlers
 */
export async function getSessionUser(request?: Request): Promise<SessionPayload | null> {
  let token: string | null = request ? readTokenFromRequest(request) : null;

  if (!token) {
    try {
      const cookieStore = await cookies();
      token = cookieStore.get(SESSION_COOKIE_NAME)?.value || cookieStore.get("el_token")?.value || null;
    } catch {
      token = null;
    }
  }
  if (!token) return null;

  try {
    return await resolveAgainstDatabase(token);
  } catch (err) {
    console.error("[getSessionUser] session validation failed:", err);
    return null;
  }
}
