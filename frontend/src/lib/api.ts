import { NextResponse } from "next/server";
import { getSessionUser } from "./auth/session";
import type { SessionPayload } from "./auth/token";

/** Shared helpers for API route handlers, so every route answers errors the same way. */

/** `{ error }` JSON response with the given status. */
export function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

/**
 * The signed-in user of this request, or a ready 401 / 403 response to return.
 *
 *   const session = await requireSession(request, { admin: true });
 *   if (session instanceof NextResponse) return session;
 */
export async function requireSession(
  request?: Request,
  options: { admin?: boolean } = {}
): Promise<SessionPayload | NextResponse> {
  const session = await getSessionUser(request);
  if (!session) return jsonError("Unauthorized", 401);
  if (options.admin && session.role !== "ADMIN") return jsonError("Forbidden: Admin only", 403);
  return session;
}

/**
 * Turns an error thrown by a service or an access check into a response:
 * NotFoundError (or any error with statusCode / status 404) → 404, ForbiddenError → 403,
 * anything else → 500 with `fallback`, logged under `label`.
 */
export function errorResponse(
  error: any,
  { notFound, fallback = "Server error", label }: { notFound?: string; fallback?: string; label?: string } = {}
) {
  // Input the sender got wrong (see lib/validation): 400, or 409 for a duplicate
  if (error?.name === "InputError") return jsonError(error.message, error.status || 400);
  const status = error?.statusCode ?? error?.status;
  if (status === 404 || error?.name === "NotFoundError") return jsonError(notFound || error?.message || "Not found", 404);
  if (status === 403 || error?.name === "ForbiddenError") return jsonError(error?.message || "Forbidden", 403);
  if (label) console.error(`[${label}]`, error);
  return jsonError(fallback, 500);
}

/**
 * Message for a failed action. Our own errors are written for people; database errors are not, and show
 * internals, so they are replaced (the original is still logged by the caller).
 */
export function actionErrorMessage(err: any, fallback: string): string {
  if (/^PrismaClient/.test(err?.name || "") || /prisma\.|Transaction API error/.test(err?.message || "")) {
    return "The database could not complete this. Refresh the page to check, then try again.";
  }
  return err?.message || fallback;
}
