// Staff sign-in tests. No database and no network: a fake query function stands in for pg.
import assert from "node:assert/strict";
import { test } from "node:test";
import cookie from "@fastify/cookie";
import Fastify from "fastify";
import {
  createSessionToken,
  hashPassword,
  readSessionToken,
  requireUser,
  SESSION_COOKIE,
  type SessionUser,
  verifyPassword,
} from "../src/auth.ts";
import { errorHandler } from "../src/errors.ts";
import { DEMO_STAFF, seedDemoStaff, type QueryFn } from "../src/seed.ts";

const SECRET = "test-secret-not-a-real-key";
const dean: SessionUser = { id: 2, email: "dekani@uni-demo.test", fullName: "Besnik Dekani", role: "dean", facultyCode: "FIEK" };

async function appWithRectorRoute() {
  const app = Fastify({ logger: false });
  app.setErrorHandler(errorHandler);
  await app.register(cookie);
  app.get("/rector-only", { preHandler: requireUser(SECRET, ["rector"]) }, async (request) => ({ user: request.user }));
  return app;
}

test("1. a correct password verifies and a wrong one fails", () => {
  const stored = hashPassword("fjalekalim-demo");
  assert.match(stored, /^scrypt\$/);
  assert.equal(verifyPassword("fjalekalim-demo", stored), true);
  assert.equal(verifyPassword("fjalekalim-tjeter", stored), false);
  assert.equal(verifyPassword("fjalekalim-demo", "not-a-hash"), false);
});

test("2. a tampered cookie is rejected", () => {
  const token = createSessionToken(dean, SECRET);
  assert.deepEqual(readSessionToken(token, SECRET), dean);

  const [payload, signature] = token.split(".");
  const asRector = Buffer.from(
    JSON.stringify({ ...JSON.parse(Buffer.from(payload, "base64url").toString()), role: "rector" }),
  ).toString("base64url");
  assert.equal(readSessionToken(`${asRector}.${signature}`, SECRET), null, "changed payload");
  assert.equal(readSessionToken(token, "another-secret"), null, "wrong secret");
  const expiredAt = Date.now() + 9 * 3600 * 1000;
  assert.equal(readSessionToken(token, SECRET, expiredAt), null, "expired");
});

test('3. requireUser(["rector"]) refuses a dean with 403', async () => {
  const app = await appWithRectorRoute();
  const res = await app.inject({
    method: "GET",
    url: "/rector-only",
    cookies: { [SESSION_COOKIE]: createSessionToken(dean, SECRET) },
  });
  assert.equal(res.statusCode, 403);
  assert.ok(res.json().error);

  const rector: SessionUser = { ...dean, id: 3, role: "rector", facultyCode: null };
  const ok = await app.inject({
    method: "GET",
    url: "/rector-only",
    cookies: { [SESSION_COOKIE]: createSessionToken(rector, SECRET) },
  });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.json().user.role, "rector");
});

test("4. requireUser refuses a missing cookie with 401", async () => {
  const app = await appWithRectorRoute();
  const res = await app.inject({ method: "GET", url: "/rector-only" });
  assert.equal(res.statusCode, 401);
});

test("demo seed creates the four accounts once and never stores the password in clear", async () => {
  const rows = new Map<string, { id: number; password_hash: string }>();
  const params: unknown[][] = [];
  const query = (async (sql: string, p: unknown[] = []) => {
    params.push(p);
    if (sql.startsWith("SELECT")) {
      const row = rows.get(String(p[0]));
      return { rows: row ? [row] : [] };
    }
    if (sql.startsWith("INSERT")) rows.set(String(p[0]), { id: rows.size + 1, password_hash: String(p[4]) });
    return { rows: [] };
  }) as QueryFn;

  assert.deepEqual(await seedDemoStaff(query, "demo-pass"), DEMO_STAFF.map((u) => u.email));
  assert.deepEqual(await seedDemoStaff(query, "demo-pass"), []);
  assert.ok(params.every((p) => !p.includes("demo-pass")));
});
