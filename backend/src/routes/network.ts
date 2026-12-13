// Network status, the issuer's DID document and the read-only JSON-RPC gateway. Owner: Rinor.
// The verifier's browser reads the chain only through POST /rpc, which forwards read methods
// and eth_call to our three contracts. Nothing can be written through it.

import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import { p256ToMultikey } from "@academic/shared";
import { ChainService } from "../chain.ts";
import type { Config } from "../config.ts";
import { HttpError } from "../errors.ts";

export const RPC_METHODS = new Set([
  "eth_chainId",
  "eth_blockNumber",
  "eth_getBlockByNumber",
  "eth_getTransactionReceipt",
  "eth_call",
]);

const MAX_BATCH = 20;

export interface RpcRequest {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
}

/**
 * Returns null when the request may be forwarded, otherwise the reason it is refused.
 * `contracts` are the allowed eth_call targets, lower-case.
 */
export function rpcProblem(request: RpcRequest, contracts: readonly string[]): string | null {
  if (!request || typeof request !== "object" || request.jsonrpc !== "2.0" || typeof request.method !== "string") {
    return "Kërkesë JSON-RPC e pavlefshme";
  }
  if (!RPC_METHODS.has(request.method)) {
    return `Metoda ${request.method} nuk lejohet: kjo portë është vetëm për lexim`;
  }
  if (request.method === "eth_call") {
    const params = Array.isArray(request.params) ? request.params : [];
    const to = String((params[0] as { to?: unknown } | undefined)?.to ?? "").toLowerCase();
    if (!contracts.includes(to)) return "eth_call lejohet vetëm drejt kontratave të projektit";
  }
  return null;
}

const rpcError = (id: unknown, message: string, code = -32601) => ({
  jsonrpc: "2.0",
  id: id ?? null,
  error: { code, message },
});

/** Compressed P-256 public key (33 bytes) of the seal key in SEAL_KEY_PKCS8. */
export function sealPublicKey(pkcs8: string): Uint8Array {
  const privateKey = crypto.createPrivateKey({ key: Buffer.from(pkcs8, "base64url"), format: "der", type: "pkcs8" });
  const jwk = crypto.createPublicKey(privateKey).export({ format: "jwk" });
  const x = Buffer.from(jwk.x!, "base64url");
  const y = Buffer.from(jwk.y!, "base64url");
  return new Uint8Array(Buffer.concat([Buffer.from([y[y.length - 1] & 1 ? 0x03 : 0x02]), x]));
}

export function didDocument(config: Config) {
  const did = config.env.ISSUER_DID;
  const verificationMethod = `${did}#${config.env.SEAL_KEY_ID}`;
  return {
    "@context": ["https://www.w3.org/ns/did/v1", "https://w3id.org/security/multikey/v1"],
    id: did,
    verificationMethod: [
      {
        id: verificationMethod,
        type: "Multikey",
        controller: did,
        publicKeyMultibase: p256ToMultikey(sealPublicKey(config.env.SEAL_KEY_PKCS8)),
      },
    ],
    assertionMethod: [verificationMethod],
  };
}

export interface NetworkRouteDeps {
  config: Config;
  chain?: ChainService;
  /** Replaceable in tests. */
  fetchFn?: typeof fetch;
}

export async function networkRoutes(app: FastifyInstance, { config, chain, fetchFn = fetch }: NetworkRouteDeps) {
  const service = chain ?? new ChainService(config);
  const did = didDocument(config);

  app.get("/api/public/network", async () => {
    try {
      return await service.status();
    } catch {
      throw new HttpError(503, "Nyja e blockchain-it nuk përgjigjet");
    }
  });

  app.get("/.well-known/did.json", async () => did);

  app.post("/rpc", async (request, reply) => {
    const contracts = Object.values(config.contracts)
      .filter((a): a is string => Boolean(a))
      .map((a) => a.toLowerCase());
    const body = request.body as RpcRequest | RpcRequest[];
    const batch = Array.isArray(body) ? body : [body];
    if (batch.length === 0 || batch.length > MAX_BATCH) {
      return reply.code(400).send(rpcError(null, "Grup kërkesash i pavlefshëm", -32600));
    }

    const problems = batch.map((r) => rpcProblem(r, contracts));
    if (problems.some(Boolean)) {
      const errors = batch.map((r, i) =>
        rpcError(r?.id, problems[i] ?? "Grupi u refuzua sepse përmban një kërkesë të ndaluar"),
      );
      return reply.send(Array.isArray(body) ? errors : errors[0]);
    }

    try {
      const res = await fetchFn(config.rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
      return reply.code(res.status).type("application/json").send(await res.text());
    } catch {
      return reply.code(502).send(rpcError(null, "Nyja e blockchain-it nuk përgjigjet", -32000));
    }
  });
}
