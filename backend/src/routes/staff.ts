// Staff endpoints for diploma cases: list, detail, workflow actions and the PDF. Owner: Rina.
// Every route needs a signed-in staff user (requireUser, Rinor). What each role may do is decided
// by allowedActions in issuance.ts. In demo mode, POST /api/demo/sems-seed loads the fictional SEMS cases.

import type { FastifyInstance } from "fastify";
import { requireUser } from "../auth.ts";
import { ChainService } from "../chain.ts";
import type { Config } from "../config.ts";
import type { Pool } from "../db.ts";
import { HttpError } from "../errors.ts";
import { ACTIONS, type Action, createIssuance, type IssuanceDeps } from "../issuance.ts";
import { DEMO_GRADUATIONS, DEMO_PROGRAMS } from "../demoData.ts";
import { createSeal, type Seal, sealSettingsFromEnv } from "../seal.ts";
import { intakeGraduation, seedPrograms } from "../sems.ts";
import { createStorage } from "../storage.ts";

export interface StaffRouteDeps extends Partial<Omit<IssuanceDeps, "config" | "pool">> {
  config: Config;
  pool: Pool;
}

export async function staffRoutes(app: FastifyInstance, deps: StaffRouteDeps) {
  const { config, pool } = deps;
  const secret = config.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is empty. Run `npm run setup`.");

  // Created on first use, so the routes load even before the chain and the seal key are set up.
  let chain: ChainService | undefined;
  let seal: Seal | undefined;
  const issuance = createIssuance({
    ...deps,
    config,
    pool,
    storage: deps.storage ?? createStorage(config.storageDir),
    chain: deps.chain ?? (() => (chain ??= new ChainService(config))),
    seal: deps.seal ?? (() => (seal ??= createSeal(sealSettingsFromEnv(config.env)))),
  });

  const signedIn = requireUser(secret);

  app.get<{ Querystring: { status?: string } }>("/api/diplomas", { preHandler: signedIn }, async (request) => {
    const status = request.query.status || undefined;
    return { diplomas: await issuance.listDiplomas(status), demoMode: config.demoMode };
  });

  app.get<{ Params: { id: string } }>("/api/diplomas/:id", { preHandler: signedIn }, async (request) => {
    return issuance.diplomaDetail(request.params.id, request.user!);
  });

  app.post<{ Params: { id: string; action: string }; Body: { reason?: unknown } | undefined }>(
    "/api/diplomas/:id/:action",
    { preHandler: signedIn },
    async (request) => {
      const { id, action } = request.params;
      if (!ACTIONS.includes(action as Action)) throw new HttpError(404, "Veprim i panjohur");
      await issuance.performAction(id, request.user!, action as Action, request.body ?? {});
      return issuance.diplomaDetail(id, request.user!);
    },
  );

  app.get<{ Params: { id: string } }>("/api/diplomas/:id/pdf", { preHandler: signedIn }, async (request, reply) => {
    const { pdf, filename } = await issuance.diplomaPdf(request.params.id);
    await deps.audit?.(`${request.user!.email} (${request.user!.role})`, "diploma.pdf_downloaded", request.params.id);
    return reply.type("application/pdf").header("content-disposition", `attachment; filename="${filename}"`).send(pdf);
  });

  // Demo only: sends the fictional graduations in demoData.ts through the same SEMS intake as the real API.
  if (config.demoMode) {
    app.post("/api/demo/sems-seed", { preHandler: requireUser(secret, ["admin", "referent"]) }, async () => {
      const envelope = deps.envelope;
      if (!envelope) throw new HttpError(503, "Enkriptimi (envelope.ts) nuk është ende në main");
      await seedPrograms(pool, DEMO_PROGRAMS);
      const results = [];
      for (const g of DEMO_GRADUATIONS) {
        const r = await intakeGraduation(g, pool, envelope);
        results.push({
          semsRef: g.semsRef,
          name: `${g.student.givenName} ${g.student.familyName}`,
          status: r.status,
          diplomaNumber: "diplomaNumber" in r ? r.diplomaNumber : undefined,
          errors: "errors" in r ? r.errors : undefined,
        });
      }
      return { results };
    });
  }
}
