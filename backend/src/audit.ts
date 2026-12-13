// Hash-chained audit log: hash = SHA-256(prev_hash | JCS({at, actor, action, entityId, details})).
// Changing or deleting any entry breaks every hash after it; the table also refuses UPDATE/DELETE.
import crypto from "node:crypto";
import { canonicalize } from "@academic/shared";
import { type Db, pool, withTx } from "./db";

const GENESIS = "0".repeat(64);

interface Entry {
  at: string;
  actor: string;
  action: string;
  entityId: string | null;
  details: unknown;
}

function entryHash(prev: string, e: Entry): string {
  const body = canonicalize({ at: e.at, actor: e.actor, action: e.action, entityId: e.entityId, details: e.details });
  return crypto.createHash("sha256").update(`${prev}|${body}`).digest("hex");
}

/** Appends an entry inside the caller's transaction (the advisory lock keeps the chain linear). */
export async function appendAudit(client: Db, actor: string, action: string, entityId: string | null, details: Record<string, unknown> = {}) {
  await client.query("SELECT pg_advisory_xact_lock(733101)");
  const last = await client.query<{ hash: string }>("SELECT hash FROM audit_log ORDER BY id DESC LIMIT 1");
  const prev = last.rows[0]?.hash ?? GENESIS;
  const at = new Date().toISOString();
  const hash = entryHash(prev, { at, actor, action, entityId, details });
  await client.query(
    "INSERT INTO audit_log (at, actor, action, entity_id, details, prev_hash, hash) VALUES ($1, $2, $3, $4, $5, $6, $7)",
    [at, actor, action, entityId, JSON.stringify(details), prev, hash],
  );
}

export function audit(actor: string, action: string, entityId: string | null, details: Record<string, unknown> = {}) {
  return withTx((client) => appendAudit(client, actor, action, entityId, details));
}

export interface AuditRow {
  id: string;
  at: Date;
  actor: string;
  action: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  prev_hash: string;
  hash: string;
}

export async function verifyAuditChain(): Promise<{ ok: boolean; count: number; head: string; brokenAt?: string }> {
  const { rows } = await pool.query<AuditRow>("SELECT * FROM audit_log ORDER BY id");
  let prev = GENESIS;
  for (const r of rows) {
    const expected = entryHash(prev, { at: r.at.toISOString(), actor: r.actor, action: r.action, entityId: r.entity_id, details: r.details });
    if (r.prev_hash !== prev || r.hash !== expected) return { ok: false, count: rows.length, head: prev, brokenAt: r.id };
    prev = r.hash;
  }
  return { ok: true, count: rows.length, head: prev };
}
