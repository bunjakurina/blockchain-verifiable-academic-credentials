// End-to-end test against the running system (Besu network + backend):
// SEMS intake -> referent -> dean -> rector -> seal + anchor + PDF -> verification from the QR
// link and from the PDF -> tampering -> read-only gateway -> revocation -> audit chain.
// Usage: npm run e2e
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import {
  createReadProvider,
  openCopy,
  parseVerificationLink,
  readDiplomaPdf,
  verifyDiploma,
  type AnchorReceipt,
  type ChainConfig,
  type CopyEnvelope,
  type SignedDiplomaCredential,
} from "@academic/shared";
import { randomGraduation } from "../src/demoData";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
dotenv.config({ path: path.join(root, ".env") });
const base = process.env.KADIS_API_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3000}`;
const password = process.env.KADIS_DEMO_PASSWORD ?? "";
const apiKey = process.env.KADIS_SEMS_API_KEY ?? "";

class Client {
  private cookie = "";
  async raw(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(base + url, {
      method,
      headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(this.cookie ? { cookie: this.cookie } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) this.cookie = setCookie.split(";")[0];
    return res;
  }
  async json<T = any>(method: string, url: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
    const res = await this.raw(method, url, body, headers);
    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) throw new Error(`${method} ${url} -> ${res.status}: ${data.error ?? ""}`);
    return data as T;
  }
}

let n = 0;
async function step(label: string, fn: () => Promise<void>) {
  const t = Date.now();
  await fn();
  console.log(`  [ok] ${String(++n).padStart(2)}. ${label} (${Date.now() - t} ms)`);
}

const sems = new Client();
const referent = new Client();
const dean = new Client();
const rector = new Client();
const admin = new Client();
const graduation = randomGraduation();
let id = "";
let detail: any;
let chain!: ChainConfig;
let copy!: { vc: SignedDiplomaCredential; receipt: AnchorReceipt };

console.log(`KADIS e2e kundrejt ${base}`);

await step("backend-i, baza e të dhënave dhe blockchain-i përgjigjen", async () => {
  const h = await sems.json("GET", "/api/health");
  assert.equal(h.ok, true, JSON.stringify(h));
  const cfg = await sems.json("GET", "/api/public/config");
  chain = { chainId: cfg.chainId, diplomaRegistry: cfg.diplomaRegistry, institutionRegistry: cfg.institutionRegistry };
});

await step("lidhësi SEMS refuzon një student me ECTS të pamjaftueshme", async () => {
  const bad = { ...randomGraduation(), ectsCompleted: 100 };
  const res = await sems.raw("POST", "/api/sems/graduations", bad, { "x-api-key": apiKey });
  assert.equal(res.status, 422);
  const body = (await res.json()) as { errors: string[] };
  assert.ok(body.errors.some((e) => e.includes("ECTS")), body.errors.join("; "));
});

await step("lidhësi SEMS refuzon thirrjet pa çelës API", async () => {
  const res = await sems.raw("POST", "/api/sems/graduations", graduation, { "x-api-key": "gabim" });
  assert.equal(res.status, 401);
});

await step(`SEMS dërgon studentin ${graduation.student.givenName} ${graduation.student.familyName}`, async () => {
  const r = await sems.json("POST", "/api/sems/graduations", graduation, { "x-api-key": apiKey });
  assert.equal(r.status, "created");
  id = r.id;
});

await step("stafi hyn në sistem (referent, dekan, rektor, administrator)", async () => {
  await referent.json("POST", "/api/auth/login", { email: "referenti@fiek.uni-pr.test", password });
  await dean.json("POST", "/api/auth/login", { email: "dekani@fiek.uni-pr.test", password });
  await rector.json("POST", "/api/auth/login", { email: "rektori@uni-pr.test", password });
  await admin.json("POST", "/api/auth/login", { email: "admin@uni-pr.test", password });
  const res = await new Client().raw("POST", "/api/auth/login", { email: "dekani@fiek.uni-pr.test", password: "gabim" });
  assert.equal(res.status, 401);
});

await step("ndarja e detyrave: dekani nuk mund ta miratojë para referentit", async () => {
  const res = await dean.raw("POST", `/api/diplomas/${id}/approve`, {});
  assert.equal(res.status, 403);
});

await step("referenti e dërgon te dekani, dekani e miraton", async () => {
  assert.equal((await referent.json("POST", `/api/diplomas/${id}/submit`, {})).status, "submitted");
  assert.equal((await dean.json("POST", `/api/diplomas/${id}/approve`, {})).status, "dean_approved");
});

await step("rektori e miraton: vula, ankorimi, PDF-ja dhe kopja e verifikimit", async () => {
  detail = await rector.json("POST", `/api/diplomas/${id}/approve`, {});
  assert.equal(detail.status, "issued", detail.lastError ?? "");
  assert.match(detail.digest, /^0x[0-9a-f]{64}$/);
  assert.equal(detail.receipt.digest, detail.digest);
  assert.ok(detail.verifyUrl && detail.qrDataUrl);
  console.log(`         blloku #${detail.receipt.blockNumber}, tx ${detail.receipt.transactionHash.slice(0, 18)}…`);
});

await step("verifikuesi hap kopjen nga lidhja e QR-së (çelësi mbetet në #)", async () => {
  const link = parseVerificationLink(detail.verifyUrl);
  assert.ok(link);
  const envelope = await sems.json<CopyEnvelope>("GET", `/api/public/copies/${link.copyId}`);
  assert.ok(!JSON.stringify(envelope).includes(graduation.student.familyName), "kopja publike nuk duhet të ketë tekst të qartë");
  copy = await openCopy(link.copyId, envelope, link.key);
  assert.equal(copy.vc.credentialSubject.familyName, graduation.student.familyName);
});

const provider = createReadProvider(`${base}/rpc`, chain.chainId);

await step("verifikimi përmes portës RPC: diplomë e vlefshme", async () => {
  const result = await verifyDiploma(copy, provider, chain);
  for (const c of result.checks) console.log(`         ${c.state.padEnd(4)} ${c.label}: ${c.detail}`);
  assert.equal(result.verdict, "valid");
  assert.ok(result.checks.every((c) => c.state === "ok"));
});

await step("një notë e ndryshuar zbulohet menjëherë", async () => {
  const forged = structuredClone(copy.vc);
  forged.credentialSubject.achievement.averageGrade = 10;
  const result = await verifyDiploma({ vc: forged }, provider, chain);
  assert.equal(result.verdict, "invalid");
  assert.equal(result.checks.find((c) => c.id === "record")?.state, "fail");
});

await step("PDF-ja ka VC-në dhe dëftesën të bashkëngjitura dhe verifikohet", async () => {
  const res = await rector.raw("GET", `/api/diplomas/${id}/pdf`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/pdf");
  const fromPdf = await readDiplomaPdf(new Uint8Array(await res.arrayBuffer()));
  const result = await verifyDiploma(fromPdf, provider, chain);
  assert.equal(result.verdict, "valid");
  assert.equal(result.digest, detail.digest);
});

await step("porta publike RPC refuzon shkrimet dhe thirrjet ndaj kontratave të tjera", async () => {
  const send = await sems.json("POST", "/rpc", { jsonrpc: "2.0", id: 1, method: "eth_sendRawTransaction", params: ["0x00"] });
  assert.ok(send.error?.message.includes("vetëm për lexim"), JSON.stringify(send));
  const call = await sems.json("POST", "/rpc", { jsonrpc: "2.0", id: 2, method: "eth_call", params: [{ to: "0x" + "11".repeat(20), data: "0x" }, "latest"] });
  assert.ok(call.error, JSON.stringify(call));
});

await step("rektori e revokon diplomën dhe verifikimi e tregon si të revokuar", async () => {
  const d = await rector.json("POST", `/api/diplomas/${id}/revoke`, { reason: "data-error" });
  assert.equal(d.status, "revoked");
  const result = await verifyDiploma(copy, provider, chain);
  assert.equal(result.verdict, "revoked");
  assert.equal(result.revocationReason, "Gabim në të dhëna");
});

await step("SEMS e sheh statusin; zinxhiri i auditimit është i paprekur", async () => {
  const s = await sems.json("GET", `/api/sems/graduations/${graduation.semsRef}`, undefined, { "x-api-key": apiKey });
  assert.equal(s.status, "revoked");
  const auditLog = await admin.json("GET", "/api/audit");
  assert.equal(auditLog.integrity.ok, true);
  console.log(`         ${auditLog.integrity.count} hyrje auditimi, koka ${auditLog.integrity.head.slice(0, 16)}…`);
});

console.log(`\nTë gjitha ${n} hapat kaluan.`);
provider.destroy();
