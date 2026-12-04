import { NextRequest, NextResponse } from 'next/server';
import { requireSession } from "@/lib/api";
import { testSmtpConnection } from '@/services/emailService';

export async function POST(req: NextRequest) {
  try {
    const user = await requireSession(req, { admin: true });
    if (user instanceof NextResponse) return user;

    const body = await req.json().catch(() => ({}));
    const { host, port, user: smtpUser, pass } = body || {};

    const result = await testSmtpConnection({ host, port, user: smtpUser, pass }, user.accountId);
    if (result.success) {
      return NextResponse.json({ success: true, message: result.message });
    } else {
      return NextResponse.json(
        {
          success: false,
          error: result.error,
          guidance: result.guidance,
        },
        { status: 400 }
      );
    }
  } catch (error) {
    console.error('Error testing SMTP connection:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error while testing SMTP connection.' },
      { status: 500 }
    );
  }
}
