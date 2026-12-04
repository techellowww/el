import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth/requestAuth';

export const dynamic = 'force-dynamic';

// The session JWT stays in the httpOnly cookie and is never returned to JavaScript.
// The chat client obtains a short-lived, socket-only token from /api/chat/socket-token instead.
export async function GET(request: Request) {
  const user = await getAuthUser(request);
  if (!user) {
    return NextResponse.json(
      { error: 'Unauthorized: Authentication required' },
      { status: 401 }
    );
  }
  return NextResponse.json({ user });
}
