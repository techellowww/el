import { NextResponse } from 'next/server';
import { requireSession } from "@/lib/api";
import { signSocketToken, SOCKET_TOKEN_TTL_SECONDS } from '@/lib/auth/token';

export const dynamic = 'force-dynamic';

// GET /api/chat/socket-token -> short-lived token that only the Socket.IO chat server accepts.
// It cannot be used as an API session (verifySession rejects purpose-scoped tokens).
export async function GET(request: Request) {
  const session = await requireSession(request);
  if (session instanceof NextResponse) return session;
  const token = signSocketToken(session.userId, session.accountId);
  return NextResponse.json(
    { token, expiresIn: SOCKET_TOKEN_TTL_SECONDS },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
