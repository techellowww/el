/**
 * Input rules shared by the API routes, so every form refuses the same things with the same messages.
 * Each check returns the cleaned value or throws an InputError, which the routes answer with a 400.
 */

export class InputError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "InputError";
    this.status = status;
  }
}

/** The request body as JSON; a broken body is the sender's mistake (400), not a server error. */
export async function readJson<T = any>(request: Request): Promise<T> {
  try {
    const body = await request.json();
    if (body === null || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return body as T;
  } catch {
    throw new InputError("The request is not valid. Refresh the page and try again.");
  }
}

/** Trimmed text. Required text cannot be empty or spaces only; every text has a maximum length. */
export function cleanText(value: unknown, label: string, { max = 200, required = false } = {}): string | null {
  if (value === undefined || value === null || value === "") {
    if (required) throw new InputError(`${label} is required.`);
    return null;
  }
  if (typeof value !== "string") throw new InputError(`${label} must be text.`);
  const text = value.trim();
  if (!text) {
    if (required) throw new InputError(`${label} is required.`);
    return null;
  }
  if (text.length > max) throw new InputError(`${label} can be at most ${max} characters.`);
  return text;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Trimmed, lower-case email address. */
export function cleanEmail(value: unknown, label = "Email", { required = true } = {}): string | null {
  const text = cleanText(value, label, { max: 254, required });
  if (text === null) return null;
  const email = text.toLowerCase();
  if (!EMAIL_RE.test(email)) throw new InputError(`${label} is not a valid email address.`);
  return email;
}

/** Phone number: digits with an optional +, spaces, dots, dashes and brackets; 7 to 15 digits. */
export function cleanPhone(value: unknown, label = "Phone"): string | null {
  const text = cleanText(value, label, { max: 30 });
  if (text === null) return null;
  const digits = text.replace(/\D/g, "").length;
  if (!/^\+?[0-9 ().-]+$/.test(text) || digits < 7 || digits > 15) {
    throw new InputError(`${label} is not a valid phone number.`);
  }
  return text;
}

/** A web address that opens a page (http or https only, so never javascript: or data:). */
export function cleanWebUrl(value: unknown, label: string): string | null {
  const text = cleanText(value, label, { max: 2000 });
  if (text === null) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new InputError(`${label} is not a valid web address.`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new InputError(`${label} must start with http:// or https://.`);
  }
  return withScheme;
}

/** A number in a range; empty means none. */
export function cleanNumber(value: unknown, label: string, { min = 0, max = 1_000_000 } = {}): number | null {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw new InputError(`${label} must be between ${min} and ${max.toLocaleString("en-US")}.`);
  return n;
}

export const PROJECT_STAGES = ["DISCOVERY", "IN_PROGRESS", "AWAITING_REVIEW", "LIVE"] as const;

export function cleanStage(value: unknown, label = "Stage"): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !(PROJECT_STAGES as readonly string[]).includes(value)) {
    throw new InputError(`${label} must be one of: Discovery, In Progress, Awaiting Review, Live.`);
  }
  return value;
}

const COMMON_PASSWORDS = new Set(["password1", "password123", "qwerty123", "12345678a", "abc12345", "admin123", "welcome1", "letmein1", "iloveyou1"]);

/** Password rule for every place a password is set: 8 to 128 characters, with letters and digits, not a common one. */
export function passwordProblem(value: unknown): string | null {
  if (typeof value !== "string" || value.length < 8) return "The password must be at least 8 characters long.";
  if (value.length > 128) return "The password can be at most 128 characters long.";
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return "The password must contain both letters and numbers.";
  if (COMMON_PASSWORDS.has(value.toLowerCase())) return "This password is too common. Choose another one.";
  return null;
}

export function cleanPassword(value: unknown): string {
  const problem = passwordProblem(value);
  if (problem) throw new InputError(problem);
  return value as string;
}

/** Status and message for an error caught in a route: InputError keeps its own, anything else is a server error. */
export function errorStatus(err: any, fallbackMessage: string): { status: number; error: string } {
  if (err instanceof InputError || err?.name === "InputError") return { status: err.status || 400, error: err.message };
  return { status: 500, error: fallbackMessage };
}
