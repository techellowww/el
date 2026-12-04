import { prisma } from "@/lib/prisma";

/**
 * Per-account settings resolution.
 *
 * Historically the office schedule, screenshot settings and email/SMTP settings were single global rows
 * (ids "default-schedule", "default-screenshot-setting", "default-email-setting" with accountId = null),
 * which let every tenant read and overwrite every other tenant's configuration.
 *
 * Each account now owns its own row (matched on the existing `accountId` column):
 *  - the oldest account (the original installation) adopts the legacy global row, so existing data is kept;
 *  - any other account gets its own row with id "<legacy-id>:<accountId>" created from defaults.
 */

type SettingKind = "schedule" | "screenshot" | "email";

const LEGACY_IDS: Record<SettingKind, string> = {
  schedule: "default-schedule",
  screenshot: "default-screenshot-setting",
  email: "default-email-setting",
};

function delegateFor(kind: SettingKind): any {
  if (kind === "schedule") return (prisma as any).officeSchedule;
  if (kind === "screenshot") return (prisma as any).screenshotSetting;
  return (prisma as any).emailScheduleSetting;
}

let primaryAccountIdCache: { id: string | null; at: number } | null = null;

async function getPrimaryAccountId(): Promise<string | null> {
  if (primaryAccountIdCache && Date.now() - primaryAccountIdCache.at < 60000) {
    return primaryAccountIdCache.id;
  }
  const first = await prisma.account.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } });
  primaryAccountIdCache = { id: first?.id || null, at: Date.now() };
  return primaryAccountIdCache.id;
}

/** Id of the row an account should use (whether or not it exists yet). */
export function settingRowIdFor(kind: SettingKind, accountId: string, adoptsLegacy: boolean): string {
  return adoptsLegacy ? LEGACY_IDS[kind] : `${LEGACY_IDS[kind]}:${accountId}`;
}

/**
 * Returns the settings row owned by `accountId`, or null when the account has none yet.
 * The legacy global row is claimed by the primary account the first time it is read.
 */
export async function findAccountSetting(kind: SettingKind, accountId: string): Promise<any | null> {
  const delegate = delegateFor(kind);
  const own = await delegate.findFirst({ where: { accountId } });
  if (own) return own;

  const primaryId = await getPrimaryAccountId();
  if (primaryId === accountId) {
    const legacy = await delegate.findFirst({ where: { id: LEGACY_IDS[kind], accountId: null } });
    if (legacy) {
      return delegate.update({ where: { id: legacy.id }, data: { accountId } });
    }
  }
  return null;
}

/**
 * Create-or-update the account's own settings row.
 */
export async function upsertAccountSetting(kind: SettingKind, accountId: string, data: Record<string, unknown>): Promise<any> {
  const delegate = delegateFor(kind);
  const existing = await findAccountSetting(kind, accountId);
  if (existing) {
    return delegate.update({ where: { id: existing.id }, data });
  }
  const primaryId = await getPrimaryAccountId();
  // A legacy row that is still unclaimed must never be reused by a non-primary account
  const legacyTaken = await delegate.findUnique({ where: { id: LEGACY_IDS[kind] } });
  const adoptsLegacy = primaryId === accountId && !legacyTaken;
  return delegate.create({
    data: { ...data, id: settingRowIdFor(kind, accountId, adoptsLegacy), accountId },
  });
}

/** Lists every account id (used by background jobs that must run per tenant). */
export async function listAccountIds(): Promise<string[]> {
  const accounts = await prisma.account.findMany({ select: { id: true } });
  return accounts.map((a: { id: string }) => a.id);
}

/** Never send stored SMTP passwords back to a browser. */
export function maskEmailSetting<T extends Record<string, any> | null>(setting: T): T {
  if (!setting) return setting;
  const { smtpPass, ...rest } = setting as any;
  return { ...rest, smtpPass: "", hasSmtpPass: Boolean(smtpPass) } as T;
}
