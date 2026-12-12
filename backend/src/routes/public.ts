// Public routes: no login. Owner: Shefket.

import type { FastifyInstance } from "fastify";
import type { Config } from "../config.ts";
import { pingDb, type Pool } from "../db.ts";

export interface PublicRouteDeps {
  config: Config;
  pool: Pool;
}

export async function publicRoutes(app: FastifyInstance, { config, pool }: PublicRouteDeps) {
  app.get("/api/health", async () => ({ ok: true, db: await pingDb(pool) }));

  app.get("/api/public/config", async () => ({
    chainId: config.chainId,
    institutionRegistry: config.contracts.institutionRegistry,
    credentialRegistry: config.contracts.credentialRegistry,
    verificationLog: config.contracts.verificationLog,
    publicUrl: config.publicUrl,
  }));
}
