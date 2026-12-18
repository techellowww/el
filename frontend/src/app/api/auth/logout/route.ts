import { NextResponse } from 'next/server';
import { clearAuthCookie } from '@/lib/auth/requestAuth';
import { getSessionUser, invalidateSessionCache, SESSION_ENTITY, SIGNED_OUT_ACTION } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';

export async function POST(request: Request) {
  // End this session on the server too, so a copied cookie stops working
  const session = await getSessionUser(request).catch(() => null);
  if (session?.jti) {
    await prisma.auditLog
      .create({
        data: { accountId: session.accountId, userId: session.userId, action: SIGNED_OUT_ACTION, entityType: SESSION_ENTITY, entityId: session.jti },
      })
      .catch((err: any) => console.error('[logout] could not record the signed-out session:', err?.message));
    invalidateSessionCache(session.userId);
  }
  const response = NextResponse.json({
    success: true,
    message: 'Logged out successfully',
  });
  clearAuthCookie(response);
  return response;
}
