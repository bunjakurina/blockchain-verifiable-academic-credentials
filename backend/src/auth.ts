// Staff sign-in for the demo: scrypt password hashes and an HMAC-signed session cookie.
// Production: SSO of the university (SAML/OIDC) with MFA for the dean and rector approvals.
import crypto from "node:crypto";
import type { FastifyRequest } from "fastify";
import { config } from "./config";
import { HttpError } from "./errors";

export type Role = "referent" | "dean" | "rector" | "admin";

export interface SessionUser {
  id: number;
  email: string;
  fullName: string;
  role: Role;
}

declare module "fastify" {
  interface FastifyRequest {
    user: SessionUser | null;
  }
}

export const SESSION_COOKIE = "kadis_session";
const SESSION_TTL = 8 * 3600;

export const sessionCookieOptions = {
  path: "/",
  httpOnly: true,
  sameSite: "strict" as const,
  secure: config.publicUrl.startsWith("https://"),
  maxAge: SESSION_TTL,
};

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 32);
  return `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const actual = crypto.scryptSync(password, Buffer.from(salt, "base64url"), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

const mac = (payload: string) => crypto.createHmac("sha256", config.sessionSecret).update(payload).digest("base64url");

export function createSession(user: SessionUser): string {
  const payload = Buffer.from(JSON.stringify({ ...user, exp: Math.floor(Date.now() / 1000) + SESSION_TTL })).toString("base64url");
  return `${payload}.${mac(payload)}`;
}

export function readSession(token: string | undefined): SessionUser | null {
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = mac(payload);
  if (signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof data.exp !== "number" || data.exp < Date.now() / 1000) return null;
    return { id: data.id, email: data.email, fullName: data.fullName, role: data.role };
  } catch {
    return null;
  }
}

export function requireUser(req: FastifyRequest): SessionUser {
  if (!req.user) throw new HttpError(401, "Duhet të hyni në sistem");
  return req.user;
}

export function requireRole(req: FastifyRequest, ...roles: Role[]): SessionUser {
  const user = requireUser(req);
  if (!roles.includes(user.role)) throw new HttpError(403, "Nuk keni të drejtë për këtë veprim");
  return user;
}

/** Slows down password guessing: at most 10 failed attempts per IP in 10 minutes. */
const failures = new Map<string, { count: number; until: number }>();

export function checkLoginRate(ip: string) {
  const f = failures.get(ip);
  if (f && f.until > Date.now() && f.count >= 10) throw new HttpError(429, "Shumë tentime të dështuara. Provoni pas disa minutash.");
}

export function recordLoginFailure(ip: string) {
  const f = failures.get(ip);
  if (!f || f.until < Date.now()) failures.set(ip, { count: 1, until: Date.now() + 10 * 60_000 });
  else f.count++;
}

export function clearLoginFailures(ip: string) {
  failures.delete(ip);
}
