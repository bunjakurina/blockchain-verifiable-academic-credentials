// Staff sign-in: scrypt password hashes and an HMAC-signed session cookie. Owner: Rinor.
// Demo only. Production: the university's SSO (SAML/OIDC) with MFA for the dean and the rector.

import crypto from "node:crypto";
import type { FastifyReply, FastifyRequest, preHandlerAsyncHookHandler } from "fastify";
import { HttpError } from "./errors.ts";

export const ROLES = ["referent", "dean", "rector", "admin"] as const;
export type Role = (typeof ROLES)[number];

export interface SessionUser {
  id: number;
  email: string;
  fullName: string;
  role: Role;
  facultyCode: string | null;
}

declare module "fastify" {
  interface FastifyRequest {
    user?: SessionUser;
  }
}

export const SESSION_COOKIE = "session";
export const SESSION_TTL_SECONDS = 8 * 3600;

export function sessionCookieOptions(publicUrl: string) {
  return {
    path: "/",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: publicUrl.startsWith("https://"),
    maxAge: SESSION_TTL_SECONDS,
  };
}

// ---------------------------------------------------------------------------
// Passwords
// ---------------------------------------------------------------------------

const SCRYPT_KEY_LENGTH = 32;

/** Returns "scrypt$<salt>$<hash>", both base64url. */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, SCRYPT_KEY_LENGTH);
  return `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  if (expected.length !== SCRYPT_KEY_LENGTH) return false;
  const actual = crypto.scryptSync(password, Buffer.from(salt, "base64url"), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

// ---------------------------------------------------------------------------
// Session token: base64url(JSON payload) + "." + HMAC-SHA256(payload, secret)
// ---------------------------------------------------------------------------

const sign = (payload: string, secret: string) =>
  crypto.createHmac("sha256", secret).update(payload).digest("base64url");

export function createSessionToken(user: SessionUser, secret: string, now: number = Date.now()): string {
  const exp = Math.floor(now / 1000) + SESSION_TTL_SECONDS;
  const payload = Buffer.from(JSON.stringify({ ...user, exp })).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

/** Returns the user, or null when the token is missing, tampered with or expired. */
export function readSessionToken(token: string | undefined, secret: string, now: number = Date.now()): SessionUser | null {
  if (!token) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof data.exp !== "number" || data.exp <= now / 1000) return null;
    if (!ROLES.includes(data.role)) return null;
    return {
      id: data.id,
      email: data.email,
      fullName: data.fullName,
      role: data.role,
      facultyCode: data.facultyCode ?? null,
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Route guard
// ---------------------------------------------------------------------------

/**
 * preHandler for staff routes. 401 without a valid session, 403 when `roles` is given
 * and the user's role is not in it. On success the user is on `request.user`.
 */
export function requireUser(secret: string, roles?: readonly Role[]): preHandlerAsyncHookHandler {
  return async function (request: FastifyRequest, _reply: FastifyReply) {
    const user = readSessionToken(request.cookies?.[SESSION_COOKIE], secret);
    if (!user) throw new HttpError(401, "Duhet të hyni në sistem");
    if (roles && !roles.includes(user.role)) throw new HttpError(403, "Nuk keni të drejtë për këtë veprim");
    request.user = user;
  };
}

// ---------------------------------------------------------------------------
// Slows down password guessing: at most 10 failed attempts per IP in 10 minutes.
// ---------------------------------------------------------------------------

const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 10 * 60_000;
const failures = new Map<string, { count: number; until: number }>();

export function checkLoginRate(ip: string, now: number = Date.now()) {
  const f = failures.get(ip);
  if (f && f.until > now && f.count >= MAX_FAILURES) {
    throw new HttpError(429, "Shumë tentime të dështuara. Provoni pas disa minutash.");
  }
}

export function recordLoginFailure(ip: string, now: number = Date.now()) {
  const f = failures.get(ip);
  if (!f || f.until <= now) failures.set(ip, { count: 1, until: now + FAILURE_WINDOW_MS });
  else f.count++;
}

export function clearLoginFailures(ip: string) {
  failures.delete(ip);
}
