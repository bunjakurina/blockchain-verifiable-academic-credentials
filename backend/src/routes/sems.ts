// SEMS connector endpoints. Owner: Rina.
// Machine to machine: SEMS sends the API key in the x-api-key header. No staff session here.

import crypto from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Config } from "../config.ts";
import { DEMO_PROGRAMS } from "../demoData.ts";
import { HttpError } from "../errors.ts";
import { type Envelope, intakeGraduation, type Query, seedPrograms } from "../sems.ts";

export interface SemsRouteDeps {
  config: Config;
  /** A pg pool, or (in tests) anything with the same query method. */
  pool: Query;
  // TODO(#34): pass Shefket's envelope module from app.ts once it is merged. Until then intake
  // answers 503 instead of storing personal data without encryption.
  envelope?: Envelope;
}

/** Compares in constant time. An empty configured key never matches. */
export function apiKeyMatches(given: unknown, expected: string): boolean {
  if (!expected || typeof given !== "string") return false;
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

interface StatusRow {
  diploma_number: string;
  status: string;
  vc_digest: string | null;
  credential_id: string | null;
}

export async function semsRoutes(app: FastifyInstance, { config, pool, envelope }: SemsRouteDeps) {
  const apiKey = config.env.SEMS_API_KEY ?? "";
  if (!apiKey) throw new Error("SEMS_API_KEY is empty. Run `npm run setup`.");

  if (config.demoMode) {
    const count = await seedPrograms(pool, DEMO_PROGRAMS);
    app.log.info(`demo programmes ready: ${count}`);
  }

  const requireApiKey = async (request: FastifyRequest) => {
    if (!apiKeyMatches(request.headers["x-api-key"], apiKey)) throw new HttpError(401, "Çelës API i pavlefshëm");
  };

  /** SEMS reports a student who has met every requirement for the diploma. */
  app.post("/api/sems/graduations", { preHandler: requireApiKey }, async (request, reply) => {
    if (!envelope) throw new HttpError(503, "Enkriptimi i të dhënave personale nuk është ende i disponueshëm");
    const result = await intakeGraduation(request.body, pool, envelope);
    if (result.status === "rejected") {
      return reply.code(422).send({ error: "Të dhënat nuk i plotësojnë kushtet për diplomë", errors: result.errors });
    }
    return reply.code(result.status === "created" ? 201 : 200).send(result);
  });

  /** SEMS follows the case. No personal data in the answer. */
  app.get<{ Params: { semsRef: string } }>(
    "/api/sems/graduations/:semsRef",
    { preHandler: requireApiKey },
    async (request) => {
      const { semsRef } = request.params;
      const { rows } = await pool.query<StatusRow>(
        "SELECT diploma_number, status, vc_digest, credential_id FROM diplomas WHERE sems_ref = $1",
        [semsRef],
      );
      const row = rows[0];
      if (!row) throw new HttpError(404, "Rasti nuk u gjet");
      return {
        semsRef,
        diplomaNumber: row.diploma_number,
        status: row.status,
        docHash: row.vc_digest,
        credentialId: row.credential_id === null ? null : Number(row.credential_id),
      };
    },
  );
}
