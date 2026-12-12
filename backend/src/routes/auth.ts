// Staff sign-in routes. Owner: Rinor.

import type { FastifyInstance } from "fastify";
import {
  checkLoginRate,
  clearLoginFailures,
  createSessionToken,
  recordLoginFailure,
  requireUser,
  SESSION_COOKIE,
  sessionCookieOptions,
  verifyPassword,
  type Role,
  type SessionUser,
} from "../auth.ts";
import type { Config } from "../config.ts";
import type { Pool } from "../db.ts";
import { HttpError } from "../errors.ts";
import { DEMO_STAFF, seedDemoStaff, type QueryFn } from "../seed.ts";

export interface AuthRouteDeps {
  config: Config;
  /** A pg pool, or (in tests) anything with the same query method. */
  pool: Pick<Pool, "query">;
}

interface UserRow {
  id: number;
  email: string;
  full_name: string;
  role: Role;
  faculty_code: string | null;
  password_hash: string;
}

export async function authRoutes(app: FastifyInstance, { config, pool }: AuthRouteDeps) {
  const query = ((sql: string, params?: unknown[]) => pool.query(sql, params)) as QueryFn;
  const secret = config.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is empty. Run `npm run setup`.");

  if (config.demoMode) {
    const changed = await seedDemoStaff(query, config.env.DEMO_PASSWORD);
    if (changed.length) app.log.info(`demo staff ready: ${changed.join(", ")}`);
  }

  app.post("/api/auth/login", async (request, reply) => {
    checkLoginRate(request.ip);
    const { email, password } = (request.body ?? {}) as { email?: unknown; password?: unknown };
    const { rows } = await query<UserRow>(
      "SELECT id, email, full_name, role, faculty_code, password_hash FROM users WHERE email = $1",
      [String(email ?? "").trim().toLowerCase()],
    );
    const row = rows[0];
    if (!row || !verifyPassword(String(password ?? ""), row.password_hash)) {
      recordLoginFailure(request.ip);
      throw new HttpError(401, "Email ose fjalëkalim i gabuar");
    }
    clearLoginFailures(request.ip);

    const user: SessionUser = {
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      role: row.role,
      facultyCode: row.faculty_code,
    };
    reply.setCookie(SESSION_COOKIE, createSessionToken(user, secret), sessionCookieOptions(config.publicUrl));
    return { user };
  });

  app.post("/api/auth/logout", async (_request, reply) => {
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  });

  app.get("/api/auth/me", { preHandler: requireUser(secret) }, async (request) => ({ user: request.user }));

  // In demo mode the login page lists the demo accounts (never the password).
  app.get("/api/auth/demo-accounts", async () =>
    config.demoMode
      ? { accounts: DEMO_STAFF.map(({ email, fullName, role }) => ({ email, fullName, role })) }
      : { accounts: [] },
  );
}
