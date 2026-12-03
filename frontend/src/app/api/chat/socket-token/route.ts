import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth/session';
import { signSocketToken, SOCKET_TOKEN_TTL_SECONDS } from '@/lib/auth/token';

export const dynamic = 'force-dynamic';

// GET /api/chat/socket-token -> short-lived token that only the Socket.IO chat server accepts.
// It cannot be used as an API session (verifySession rejects purpose-scoped tokens).
export async function GET(request: Request) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const token = signSocketToken(session.userId, session.accountId);
  return NextResponse.json(
    { token, expiresIn: SOCKET_TOKEN_TTL_SECONDS },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
