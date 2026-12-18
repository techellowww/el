import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { prisma } from '../prisma';
import { getJwtSecret, SESSION_TTL_SECONDS, sessionClaims } from './token';
import { getSessionUser, SESSION_COOKIE_NAME } from './session';

export interface AuthUser {
  id: string;
  accountId: string;
  email: string;
  name: string;
  displayName?: string | null;
  title?: string | null;
  phone?: string | null;
  avatarUrl?: string | null;
  timezone?: string | null;
  bio?: string | null;
  department?: string | null;
  employeeId?: string | null;
  role: 'ADMIN' | 'EMPLOYEE';
  /** Admins always true; employees only when an admin gave them calendar access */
  canManageCalendar?: boolean;
  account?: {
    id: string;
    name: string;
    logoUrl?: string | null;
    currency?: string;
  };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/** A session for this user, tied to their current password hash (see sessionClaims). */
export function generateToken(payload: AuthUser, passwordHash: string): string {
  return jwt.sign({ ...payload, ...sessionClaims(passwordHash) }, getJwtSecret(), { expiresIn: SESSION_TTL_SECONDS });
}

/**
 * The signed-in user with their full profile (for /api/auth/me). The session itself is checked by
 * getSessionUser (same token rules, active check and cache as every other API route).
 */
export async function getAuthUser(request: Request): Promise<AuthUser | null> {
  const session = await getSessionUser(request);
  if (!session) return null;
  const userId = session.userId;

  let user: any = null;
  try {
    user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        accountId: true,
        email: true,
        name: true,
        displayName: true,
        title: true,
        phone: true,
        avatarUrl: true,
        timezone: true,
        bio: true,
        department: true,
        employeeId: true,
        role: true,
        isActive: true,
        canManageCalendar: true,
        account: {
          select: {
            id: true,
            name: true,
            logoUrl: true,
            currency: true,
          },
        },
      },
    });
  } catch (err: any) {
    if (err?.message?.includes('displayName') || err?.message?.includes('Unknown field') || err?.code === 'P2009') {
      user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          accountId: true,
          email: true,
          name: true,
          role: true,
          isActive: true,
          account: {
            select: {
              id: true,
              name: true,
              logoUrl: true,
              currency: true,
            },
          },
        },
      });
      if (user) {
        try {
          const rows: any = await prisma.$queryRawUnsafe(
            `SELECT "displayName", "title", "phone", "avatarUrl", "timezone", "bio", "department", "employeeId" FROM clienthub.ch_users WHERE id = $1`,
            userId
          );
          if (rows && rows[0]) {
            Object.assign(user, rows[0]);
          }
        } catch {}
      }
    } else {
      throw err;
    }
  }

  if (!user || !user.isActive) return null;

  const authUser: AuthUser = {
    id: user.id,
    accountId: user.accountId,
    email: user.email,
    name: user.name,
    displayName: user.displayName,
    title: user.title,
    phone: user.phone,
    avatarUrl: user.avatarUrl,
    timezone: user.timezone,
    bio: user.bio,
    department: user.department,
    employeeId: user.employeeId,
    role: user.role as 'ADMIN' | 'EMPLOYEE',
    canManageCalendar: user.role === 'ADMIN' || Boolean(user.canManageCalendar),
    account: user.account
      ? {
          id: user.account.id,
          name: user.account.name,
          logoUrl: user.account.logoUrl,
          currency: user.account.currency,
        }
      : undefined,
  };

  return authUser;
}

function setSessionCookies(response: NextResponse, value: string, maxAge: number): void {
  for (const name of [SESSION_COOKIE_NAME, "el_token"]) {
    response.cookies.set({
      name,
      value,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge,
    });
  }
}

export function setAuthCookie(response: NextResponse, token: string): void {
  setSessionCookies(response, token, SESSION_TTL_SECONDS);
}

export function clearAuthCookie(response: NextResponse): void {
  setSessionCookies(response, "", 0);
}
