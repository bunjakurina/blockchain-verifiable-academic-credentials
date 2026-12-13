// SEMS intake tests. No database and no network: a fake query function stands in for pg,
// and a fake envelope stands in for the master-key encryption.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";
import cookie from "@fastify/cookie";
import Fastify from "fastify";
import { createSessionToken, type Role, SESSION_COOKIE } from "../src/auth.ts";
import { loadConfig, readEnvNames } from "../src/config.ts";
import { DEMO_GRADUATIONS, DEMO_PROGRAMS } from "../src/demoData.ts";
import { errorHandler } from "../src/errors.ts";
import { semsRoutes } from "../src/routes/sems.ts";
import { staffRoutes } from "../src/routes/staff.ts";
import { type Envelope, intakeGraduation, type Query, type SemsGraduation, validateGraduation } from "../src/sems.ts";

const TODAY = "2026-12-12";
const API_KEY = "test-sems-key-not-a-real-key";
const findProgram = async (code: string) => DEMO_PROGRAMS.find((p) => p.code === code);
const graduation = (studentId: string): SemsGraduation => {
  const g = DEMO_GRADUATIONS.find((x) => x.student.studentId === studentId);
  if (!g) throw new Error(`no demo graduation ${studentId}`);
  return structuredClone(g);
};

/** Encrypts for real with a throwaway key, so the test can check that no clear text is stored. */
const testEnvelope: Envelope = {
  newDataKey: () => ({ dek: crypto.randomBytes(32), wrapped: Buffer.from("wrapped-test-dek") }),
  encrypt: (dek, data, additionalData) => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", dek, iv);
    cipher.setAAD(Buffer.from(additionalData));
    const ct = Buffer.concat([cipher.update(typeof data === "string" ? Buffer.from(data) : data), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), ct]);
  },
};

/** Just enough of the diplomas and programs tables for intake. */
function fakeDb() {
  const cases = new Map<string, { id: string; diploma_number: string; status: string; pii: Buffer }>();
  let seq = 0;
  const db: Query = {
    async query<R>(sql: string, params: unknown[] = []) {
      if (sql.trimStart().startsWith("INSERT INTO programs")) return { rows: [] };
      if (sql.startsWith("SELECT * FROM programs")) {
        return { rows: DEMO_PROGRAMS.filter((p) => p.code === params[0]) as R[] };
      }
      if (sql.startsWith("SELECT id, diploma_number FROM diplomas")) {
        const c = cases.get(params[0] as string);
        return { rows: (c ? [{ id: c.id, diploma_number: c.diploma_number }] : []) as R[] };
      }
      if (sql.startsWith("INSERT INTO diplomas")) {
        const [id, semsRef, faculty, year, , , pii] = params as [string, string, string, string, string, Buffer, Buffer];
        if (cases.has(semsRef)) return { rows: [] };
        const diploma_number = `${faculty}-${year}-${String(++seq).padStart(6, "0")}`;
        cases.set(semsRef, { id, diploma_number, status: sql.includes("'received'") ? "received" : "?", pii });
        return { rows: [{ id, diploma_number }] as R[] };
      }
      throw new Error(`unexpected SQL in test: ${sql.slice(0, 40)}`);
    },
  };
  return { db, cases };
}

function testConfig(extra: Record<string, string> = {}) {
  // Every name from .env.example gets a placeholder; the optional ones stay empty.
  const names = readEnvNames();
  const optional = ["PORT", "BESU_IMAGE", "POSTGRES_PASSWORD", "DEMO_MODE", "INSTITUTION_REGISTRY", "CREDENTIAL_REGISTRY", "VERIFICATION_LOG"];
  const env: Record<string, string> = Object.fromEntries(names.map((n) => [n, optional.includes(n) ? "" : "unused-in-test"]));
  return loadConfig({ ...env, CHAIN_ID: "2026", SEMS_API_KEY: API_KEY, ...extra }, names);
}

async function semsApp() {
  const config = testConfig();
  const app = Fastify({ logger: false });
  app.setErrorHandler(errorHandler);
  await app.register(semsRoutes, { config, pool: fakeDb().db, envelope: testEnvelope });
  return app;
}

test("1. a valid case passes and is stored as received, with the personal data encrypted", async () => {
  const valid = await validateGraduation(graduation("A001"), findProgram, TODAY);
  assert.deepEqual(valid.errors, []);
  assert.equal(valid.program?.code, "FIEK-BSC-SK");

  const { db, cases } = fakeDb();
  const created = await intakeGraduation(graduation("A001"), db, testEnvelope, TODAY);
  assert.equal(created.status, "created");
  const stored = cases.get("SEMS-DEMO-A001");
  assert.equal(stored?.status, "received");
  assert.ok(!stored?.pii.toString("latin1").includes("Krasniqi"), "the family name is not stored in clear");

  const again = await intakeGraduation(graduation("A001"), db, testEnvelope, TODAY);
  assert.equal(again.status, "duplicate");
  assert.equal(again.status === "duplicate" && again.id, created.status === "created" && created.id);
});

test("2. a completion date after the accreditation ended fails (A006)", async () => {
  const { errors } = await validateGraduation(graduation("A006"), findProgram, TODAY);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /nuk ishte i akredituar më 2026-07-03/);

  // The same programme, inside its window, is accepted (A005).
  assert.deepEqual((await validateGraduation(graduation("A005"), findProgram, TODAY)).errors, []);
});

test("3. fewer ECTS than the programme requires fails (A007)", async () => {
  const { errors } = await validateGraduation(graduation("A007"), findProgram, TODAY);
  assert.deepEqual(errors, ["ECTS të pamjaftueshme: 170 nga 180 të kërkuara"]);

  const { db, cases } = fakeDb();
  const result = await intakeGraduation(graduation("A007"), db, testEnvelope, TODAY);
  assert.equal(result.status, "rejected");
  assert.equal(cases.size, 0);
});

test("4. a wrong or missing API key is 401", async () => {
  const app = await semsApp();
  const body = graduation("A001");

  const wrong = await app.inject({ method: "POST", url: "/api/sems/graduations", headers: { "x-api-key": "wrong" }, payload: body });
  assert.equal(wrong.statusCode, 401);
  assert.ok(wrong.json().error);

  const missing = await app.inject({ method: "GET", url: "/api/sems/graduations/SEMS-DEMO-A001" });
  assert.equal(missing.statusCode, 401);

  const right = await app.inject({ method: "POST", url: "/api/sems/graduations", headers: { "x-api-key": API_KEY }, payload: body });
  assert.equal(right.statusCode, 201);
  assert.match(right.json().diplomaNumber, /^FIEK-2026-\d{6}$/);
  await app.close();
});

test("5. missing fields and an unknown programme are all reported", async () => {
  const { errors } = await validateGraduation({ semsRef: "X", student: {}, programCode: "NUK-EKZISTON" }, findProgram, TODAY);
  for (const field of ["studentId", "givenName", "familyName", "birthDate", "completionDate", "averageGrade", "ectsCompleted"]) {
    assert.ok(errors.some((e) => e.includes(field)), `reports ${field}`);
  }
  assert.ok(errors.some((e) => e.includes("NUK-EKZISTON")));
});

test("6. the demo SEMS seed is for the admin and the referent only, and runs the normal intake", async () => {
  const config = testConfig({ DEMO_MODE: "1" });
  const { db, cases } = fakeDb();
  const app = Fastify({ logger: false });
  app.setErrorHandler(errorHandler);
  await app.register(cookie);
  await app.register(staffRoutes, { config, pool: db as never, envelope: testEnvelope as never });
  const as = (role: Role) => ({
    [SESSION_COOKIE]: createSessionToken(
      { id: 1, email: `${role}@demo.invalid`, fullName: "Demo", role, facultyCode: "FIEK" },
      config.env.SESSION_SECRET,
    ),
  });

  assert.equal((await app.inject({ method: "POST", url: "/api/demo/sems-seed" })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/api/demo/sems-seed", cookies: as("dean") })).statusCode, 403);

  const res = await app.inject({ method: "POST", url: "/api/demo/sems-seed", cookies: as("referent") });
  assert.equal(res.statusCode, 200);
  const results = res.json().results as { semsRef: string; status: string; errors?: string[] }[];
  assert.equal(results.length, DEMO_GRADUATIONS.length);
  assert.equal(results.find((r) => r.semsRef === "SEMS-DEMO-A006")?.status, "rejected");
  assert.equal(results.find((r) => r.semsRef === "SEMS-DEMO-A007")?.status, "rejected");
  assert.equal(cases.size, results.filter((r) => r.status === "created").length);

  const again = await app.inject({ method: "POST", url: "/api/demo/sems-seed", cookies: as("admin") });
  assert.ok((again.json().results as { status: string }[]).every((r) => r.status !== "created"), "a second run adds nothing");
  await app.close();
});
