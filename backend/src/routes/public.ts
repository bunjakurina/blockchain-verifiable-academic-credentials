// Public endpoints: configuration, encrypted verification copies, network status, the issuer's
// DID document and the read-only JSON-RPC gateway the verifier's browser uses.
import fs from "node:fs";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import type { ChainService } from "../chain";
import { ROOT, config } from "../config";
import { pool } from "../db";
import { DEMO_USERS } from "../demoData";
import { HttpError } from "../errors";
import { didDocument } from "../seal";

const READ_METHODS = new Set([
  "eth_chainId",
  "net_version",
  "eth_blockNumber",
  "eth_call",
  "eth_getCode",
  "eth_getBlockByNumber",
  "eth_getBlockByHash",
  "eth_getTransactionReceipt",
  "eth_getTransactionByHash",
  "eth_getLogs",
]);

interface RpcRequest {
  jsonrpc?: string;
  id?: unknown;
  method?: unknown;
  params?: unknown;
}

function rpcProblem(req: RpcRequest, contracts: string[]): string | null {
  if (!req || typeof req !== "object" || req.jsonrpc !== "2.0" || typeof req.method !== "string") return "Kërkesë JSON-RPC e pavlefshme";
  if (!READ_METHODS.has(req.method)) return `Metoda ${req.method} nuk lejohet: kjo portë është vetëm për lexim`;
  const params = Array.isArray(req.params) ? req.params : [];
  if (req.method === "eth_call" && !contracts.includes(String(params[0]?.to ?? "").toLowerCase())) {
    return "eth_call lejohet vetëm ndaj kontratave të KADIS";
  }
  if (req.method === "eth_getLogs") {
    const address = params[0]?.address;
    const list = (Array.isArray(address) ? address : [address]).map((a) => String(a ?? "").toLowerCase());
    if (list.some((a) => !contracts.includes(a))) return "eth_getLogs lejohet vetëm për kontratat e KADIS";
  }
  return null;
}

export function publicRoutes(app: FastifyInstance, chain: ChainService) {
  const d = chain.deployment;
  const contracts = [d.diplomaRegistry.toLowerCase(), d.institutionRegistry.toLowerCase()];

  app.get("/api/health", async () => {
    const [db, blockNumber] = await Promise.all([
      pool.query("SELECT 1").then(() => true, () => false),
      chain.provider.getBlockNumber().catch(() => null),
    ]);
    return { ok: db && blockNumber !== null, db, blockNumber };
  });

  app.get("/api/public/config", async () => ({
    chainId: d.chainId,
    diplomaRegistry: d.diplomaRegistry,
    institutionRegistry: d.institutionRegistry,
    rpcPath: "/rpc",
    network: "KADIS · Hyperledger Besu (QBFT)",
    issuer: { did: config.issuerDid, name: config.issuerName },
    demoMode: config.demoMode,
    demoAccounts: config.demoMode ? DEMO_USERS.map((u) => ({ email: u.email, role: u.role, fullName: u.fullName })) : [],
  }));

  app.get("/api/public/network", async () => chain.status());

  // Every deployment the dApp can talk to through MetaMask (KADIS Besu, Sepolia), by chain id.
  // The files hold only public data: addresses, block numbers and the DID.
  app.get("/api/public/deployments", async () => {
    const dir = path.join(ROOT, "deployments");
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")) : [];
    return files.flatMap((f) => {
      try {
        const x = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
        return [{
          network: x.network,
          chainId: x.chainId,
          institutionRegistry: x.institutionRegistry,
          diplomaRegistry: x.diplomaRegistry,
          deployedAtBlock: x.deployedAtBlock,
          governor: x.governor,
          institutionId: x.institutionId,
          issuer: x.issuer,
          did: x.did,
        }];
      } catch {
        return [];
      }
    });
  });

  app.get("/api/public/copies/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new HttpError(404, "Kopja e verifikimit nuk u gjet");
    const { rows } = await pool.query<{ envelope: unknown }>("SELECT envelope FROM verification_copies WHERE id = $1", [id.toLowerCase()]);
    if (!rows[0]) throw new HttpError(404, "Kopja e verifikimit nuk u gjet");
    reply.header("cache-control", "no-store");
    return rows[0].envelope;
  });

  app.get("/.well-known/did.json", async () => didDocument());

  app.post("/rpc", async (req, reply) => {
    const body = req.body as RpcRequest | RpcRequest[];
    const batch = Array.isArray(body) ? body : [body];
    if (batch.length === 0 || batch.length > 20) {
      return reply.code(400).send({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Grup kërkesash i pavlefshëm" } });
    }
    const problems = batch.map((r) => rpcProblem(r, contracts));
    if (problems.some(Boolean)) {
      const errors = batch.map((r, i) => ({
        jsonrpc: "2.0",
        id: r?.id ?? null,
        error: { code: -32601, message: problems[i] ?? "Grupi u refuzua sepse përmban një kërkesë të ndaluar" },
      }));
      return reply.send(Array.isArray(body) ? errors : errors[0]);
    }
    try {
      const res = await fetch(config.rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
      return reply.code(res.status).type("application/json").send(await res.text());
    } catch {
      return reply.code(502).send({ jsonrpc: "2.0", id: null, error: { code: -32000, message: "Nyja e blockchain-it nuk përgjigjet" } });
    }
  });
}
