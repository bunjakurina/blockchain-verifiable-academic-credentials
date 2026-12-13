// Staff endpoints: sign-in, diploma cases and their workflow, PDF download, audit trail, demo data.
import type { FastifyInstance } from "fastify";
import { audit, verifyAuditChain, type AuditRow } from "../audit";
import {
  SESSION_COOKIE,
  checkLoginRate,
  clearLoginFailures,
  createSession,
  recordLoginFailure,
  requireRole,
  requireUser,
  sessionCookieOptions,
  verifyPassword,
  type Role,
  type SessionUser,
} from "../auth";
import type { ChainService } from "../chain";
import { config } from "../config";
import { pool } from "../db";
import { DEMO_GRADUATIONS, randomGraduation } from "../demoData";
import { HttpError } from "../errors";
import { ACTIONS, actorName, diplomaDetail, diplomaPdf, listDiplomas, performAction, type Action } from "../issuance";
import { intakeGraduation } from "../sems";

export function staffRoutes(app: FastifyInstance, chain: ChainService) {
  app.post("/api/auth/login", async (req, reply) => {
    checkLoginRate(req.ip);
    const { email, password } = (req.body ?? {}) as { email?: unknown; password?: unknown };
    const { rows } = await pool.query<{ id: number; email: string; full_name: string; role: Role; password_hash: string }>(
      "SELECT id, email, full_name, role, password_hash FROM users WHERE email = $1",
      [String(email ?? "").trim().toLowerCase()],
    );
    const u = rows[0];
    if (!u || !verifyPassword(String(password ?? ""), u.password_hash)) {
      recordLoginFailure(req.ip);
      throw new HttpError(401, "Email ose fjalëkalim i gabuar");
    }
    clearLoginFailures(req.ip);
    const user: SessionUser = { id: u.id, email: u.email, fullName: u.full_name, role: u.role };
    reply.setCookie(SESSION_COOKIE, createSession(user), sessionCookieOptions);
    await audit(actorName(user), "auth.login", null);
    return { user };
  });

  app.post("/api/auth/logout", async (_req, reply) => {
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  });

  app.get("/api/auth/me", async (req) => ({ user: req.user }));

  app.get("/api/diplomas", async (req) => {
    requireUser(req);
    const { status } = req.query as { status?: string };
    return { diplomas: await listDiplomas(status || undefined) };
  });

  app.get("/api/diplomas/:id", async (req) => {
    const { id } = req.params as { id: string };
    return diplomaDetail(id, requireUser(req));
  });

  app.post("/api/diplomas/:id/:action", async (req) => {
    const user = requireUser(req);
    const { id, action } = req.params as { id: string; action: string };
    if (!ACTIONS.includes(action as Action)) throw new HttpError(404, "Veprim i panjohur");
    await performAction(id, user, action as Action, (req.body ?? {}) as { reason?: string; replacedBy?: string }, chain);
    return diplomaDetail(id, user);
  });

  app.get("/api/diplomas/:id/pdf", async (req, reply) => {
    const user = requireUser(req);
    const { id } = req.params as { id: string };
    const { pdf, filename } = await diplomaPdf(id);
    await audit(actorName(user), "diploma.pdf_downloaded", id);
    return reply.type("application/pdf").header("content-disposition", `attachment; filename="${filename}"`).send(pdf);
  });

  app.get("/api/audit", async (req) => {
    requireRole(req, "admin", "rector");
    const { rows } = await pool.query<AuditRow>("SELECT * FROM audit_log ORDER BY id DESC LIMIT 200");
    return { entries: rows, integrity: await verifyAuditChain() };
  });

  app.post("/api/demo/sems-seed", async (req) => {
    const user = requireUser(req);
    if (!config.demoMode) throw new HttpError(404, "Modaliteti demo është i çaktivizuar");
    const { mode } = (req.body ?? {}) as { mode?: string };
    const batch = mode === "random" ? [randomGraduation()] : DEMO_GRADUATIONS;
    const results = [];
    for (const g of batch) results.push({ semsRef: g.semsRef, name: `${g.student.givenName} ${g.student.familyName}`, ...(await intakeGraduation(g, `SEMS (demo, nga ${user.email})`)) });
    return { results };
  });
}
