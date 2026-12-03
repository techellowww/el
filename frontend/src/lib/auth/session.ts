import { cookies } from "next/headers";
import { verifySession, SessionPayload } from "./token";
import { prisma } from "../prisma";

export const SESSION_COOKIE_NAME = "ch_session";

// Short-lived cache so every API call does not hit the users table; deactivation/role changes apply within 15s.
const SESSION_CACHE_TTL_MS = 15000;
const sessionUserCache = new Map<string, { payload: SessionPayload | null; at: number }>();

export function invalidateSessionCache(userId?: string) {
  if (userId) sessionUserCache.delete(userId);
  else sessionUserCache.clear();
}

/**
 * Account, role and active status always come from the database, never from the token alone,
 * so a deactivated user or a role change takes effect without waiting for the token to expire.
 */
async function resolveAgainstDatabase(token: string): Promise<SessionPayload | null> {
  const verified = verifySession(token);
  if (!verified?.userId) return null;

  const cached = sessionUserCache.get(verified.userId);
  if (cached && Date.now() - cached.at < SESSION_CACHE_TTL_MS) {
    return cached.payload;
  }

  const user = await prisma.user.findUnique({
    where: { id: verified.userId },
    select: { id: true, accountId: true, email: true, name: true, role: true, isActive: true },
  });

  const payload: SessionPayload | null =
    user && user.isActive
      ? {
          userId: user.id,
          accountId: user.accountId,
          email: user.email,
          name: user.name,
          role: user.role as "ADMIN" | "EMPLOYEE",
        }
      : null;

  sessionUserCache.set(verified.userId, { payload, at: Date.now() });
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

/**
 * Server-side helper to require an authenticated session or throw / return null
 */
export async function requireAuth(): Promise<SessionPayload> {
  const user = await getSessionUser();
  if (!user) {
    throw new Error("Unauthorized");
  }
  return user;
}
