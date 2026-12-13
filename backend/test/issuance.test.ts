// Approval workflow rules and write-once storage. No database, no chain.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { allowedActions, CASE_STATUSES } from "../src/issuance.ts";
import { createStorage } from "../src/storage.ts";

test("1. a referent cannot approve", () => {
  for (const status of CASE_STATUSES) {
    assert.ok(!allowedActions(status, "referent").includes("approve"), `referent on ${status}`);
  }
  assert.deepEqual(allowedActions("received", "referent"), ["submit", "reject"]);
});

test("2. a dean cannot issue: only the rector's approve on dean_approved starts issuance", () => {
  assert.deepEqual(allowedActions("dean_approved", "dean"), []);
  assert.deepEqual(allowedActions("submitted", "dean"), ["approve", "reject"]);
  assert.deepEqual(allowedActions("dean_approved", "rector"), ["approve", "reject"]);
  assert.deepEqual(allowedActions("dean_approved", "admin"), []);
});

test("3. the same user cannot approve two steps of one case", () => {
  // User 7 submitted the case as referent and now holds the dean role.
  assert.deepEqual(allowedActions("submitted", "dean", { userId: 7, approvers: [7, null, null] }), ["reject"]);
  assert.deepEqual(allowedActions("submitted", "dean", { userId: 8, approvers: [7, null, null] }), ["approve", "reject"]);
  // User 8 approved as dean and now holds the rector role.
  assert.deepEqual(allowedActions("dean_approved", "rector", { userId: 8, approvers: [7, 8, null] }), ["reject"]);
});

test("4. retry and revoke belong to the rector and the admin only", () => {
  assert.deepEqual(allowedActions("failed", "rector"), ["retry"]);
  assert.deepEqual(allowedActions("failed", "admin"), ["retry"]);
  assert.deepEqual(allowedActions("failed", "dean"), []);
  assert.deepEqual(allowedActions("issued", "admin"), ["revoke"]);
  assert.deepEqual(allowedActions("issued", "referent"), []);
  for (const end of ["rejected", "revoked"] as const) {
    for (const role of ["referent", "dean", "rector", "admin"] as const) assert.deepEqual(allowedActions(end, role), []);
  }
});

test("5. a referent or dean of another faculty gets no actions", () => {
  assert.deepEqual(allowedActions("received", "referent", { userFaculty: "FE", caseFaculty: "FIEK" }), []);
  assert.deepEqual(allowedActions("received", "referent", { userFaculty: "FIEK", caseFaculty: "FIEK" }), ["submit", "reject"]);
});

test("6. putOnce refuses to overwrite, makes the file read-only, and stays inside the root", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "storage-test-"));
  try {
    const storage = createStorage(root);
    const stored = await storage.putOnce("pdf/2026/a.pdf.enc", new Uint8Array([1, 2, 3]));
    assert.equal(stored, "pdf/2026/a.pdf.enc");
    assert.deepEqual([...(await storage.readStored(stored))], [1, 2, 3]);

    await assert.rejects(storage.putOnce("pdf/2026/a.pdf.enc", new Uint8Array([9])), /nuk mbishkruhet/);
    assert.deepEqual([...(await storage.readStored(stored))], [1, 2, 3]);
    await assert.rejects(fs.writeFile(path.join(root, "pdf/2026/a.pdf.enc"), "x"), "the file is read-only");

    await assert.rejects(storage.putOnce("../escape.bin", new Uint8Array([1])), /Shteg i pavlefshëm/);
    await assert.rejects(storage.readStored("../../etc/passwd"), /Shteg i pavlefshëm/);
  } finally {
    await fs.chmod(path.join(root, "pdf/2026/a.pdf.enc"), 0o644).catch(() => undefined);
    await fs.rm(root, { recursive: true, force: true });
  }
});
