import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { invalidateServerCache } from "@/services/apiServerCache";
import bcrypt from "bcryptjs";
import { cleanEmail, cleanPassword, cleanText, errorStatus, readJson } from "@/lib/validation";

export const dynamic = "force-dynamic";

function invalidateBrandingCache(accountId: string) {
  invalidateServerCache(`branding:${accountId}`);
}

// GET /api/settings (Admin only)
export async function GET(request?: Request) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  const [account, users, auditLogs, notificationStats] = await Promise.all([
    prisma.account.findUnique({
      where: { id: session.accountId },
    }),
    prisma.user.findMany({
      where: { accountId: session.accountId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        assignedClients: {
          include: {
            client: { select: { id: true, name: true, company: true } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.auditLog.findMany({
      where: { accountId: session.accountId },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
    }),
    prisma.notification.groupBy({
      by: ["status"],
      where: { accountId: session.accountId },
      _count: true,
    }),
  ]);

  const responseData = {
    account,
    users,
    auditLogs,
    notificationStats,
  };

  return NextResponse.json(responseData);
}

// PATCH /api/settings (Branding update)
export async function PATCH(request: Request) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const { name, currency, logoUrl, replyToEmail, emailSettings } = body;

  if (name !== undefined && (typeof name !== "string" || !name.trim() || name.trim().length > 120)) {
    return NextResponse.json({ error: "Agency name is required (up to 120 characters)." }, { status: 400 });
  }
  if (currency !== undefined && (typeof currency !== "string" || !/^[A-Za-z]{3}$/.test(currency.trim()))) {
    return NextResponse.json({ error: "Currency must be a 3-letter code such as USD." }, { status: 400 });
  }
  if (
    replyToEmail !== undefined &&
    replyToEmail !== null &&
    String(replyToEmail).trim() !== "" &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(replyToEmail).trim())
  ) {
    return NextResponse.json({ error: "Reply-to email is not a valid email address." }, { status: 400 });
  }

  let sanitizedLogoUrl = logoUrl;
  if (logoUrl === "" || logoUrl === null) {
    sanitizedLogoUrl = null;
  } else if (typeof logoUrl === "string" && logoUrl.includes("<svg")) {
    sanitizedLogoUrl = logoUrl
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
      .replace(/on\w+="[^"]*"/g, "");
  }

  const updatedAccount = await prisma.account.update({
    where: { id: session.accountId },
    data: {
      name: name !== undefined ? name.trim() : undefined,
      currency: currency !== undefined ? currency.trim().toUpperCase() : undefined,
      logoUrl: sanitizedLogoUrl !== undefined ? sanitizedLogoUrl : undefined,
      replyToEmail: replyToEmail !== undefined ? (replyToEmail?.trim() || null) : undefined,
      emailSettings: emailSettings !== undefined ? (typeof emailSettings === "string" ? emailSettings : JSON.stringify(emailSettings)) : undefined,
    },
  });

  await prisma.auditLog.create({
    data: {
      accountId: session.accountId,
      userId: session.userId,
      action: "UPDATE",
      entityType: "SETTINGS",
      entityId: session.accountId,
      details: JSON.stringify({ name, currency, logoUpdated: logoUrl !== undefined }),
    },
  });

  invalidateBrandingCache(session.accountId);

  return NextResponse.json({ account: updatedAccount });
}

// DELETE /api/settings (Delete agency logo)
export async function DELETE(request: Request) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  const url = new URL(request.url);
  const field = url.searchParams.get("field") || "logo";

  if (field === "logo" || field === "logoUrl") {
    const updatedAccount = await prisma.account.update({
      where: { id: session.accountId },
      data: { logoUrl: null },
    });

    await prisma.auditLog.create({
      data: {
        accountId: session.accountId,
        userId: session.userId,
        action: "DELETE",
        entityType: "SETTINGS",
        entityId: session.accountId,
        details: JSON.stringify({ field: "logoUrl", message: "Agency logo deleted" }),
      },
    });

    invalidateBrandingCache(session.accountId);

    return NextResponse.json({
      success: true,
      message: "Agency logo deleted successfully",
      account: updatedAccount,
    });
  }

  return NextResponse.json({ error: `Unsupported delete field: ${field}` }, { status: 400 });
}

// POST /api/settings (Create employee)
export async function POST(request: Request) {
  const session = await requireSession(request, { admin: true });
  if (session instanceof NextResponse) return session;

  let input: { name: string; email: string; password: string; role?: string };
  try {
    const body = await readJson(request);
    input = {
      name: cleanText(body.name, "Name", { max: 120, required: true })!,
      email: cleanEmail(body.email)!,
      password: cleanPassword(body.password),
      role: body.role,
    };
  } catch (err: any) {
    const { status, error } = errorStatus(err, "Could not create the user.");
    return NextResponse.json({ error }, { status });
  }
  const { name, email, password, role } = input;

  const existing = await prisma.user.findFirst({
    where: { accountId: session.accountId, email: email.toLowerCase().trim() },
  });

  if (existing) {
    return NextResponse.json(
      { error: "A user with this email already exists in your agency." },
      { status: 400 }
    );
  }

  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(password, salt);

  const newUser = await prisma.user.create({
    data: {
      accountId: session.accountId,
      name,
      email: email.toLowerCase().trim(),
      passwordHash,
      role: role === "ADMIN" ? "ADMIN" : "EMPLOYEE",
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      createdAt: true,
    },
  });

  await prisma.auditLog.create({
    data: {
      accountId: session.accountId,
      userId: session.userId,
      action: "CREATE",
      entityType: "USER",
      entityId: newUser.id,
      details: JSON.stringify({ name, email, role: newUser.role }),
    },
  });

  return NextResponse.json({ user: newUser });
}
