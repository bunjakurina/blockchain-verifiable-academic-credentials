// Connector endpoints for SEMS (machine-to-machine, API key in the x-api-key header).
import crypto from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { config } from "../config";
import { pool } from "../db";
import { HttpError } from "../errors";
import { type DiplomaRow, verificationLink } from "../issuance";
import { intakeGraduation } from "../sems";

function requireApiKey(req: FastifyRequest) {
  const given = Buffer.from(String(req.headers["x-api-key"] ?? ""));
  const expected = Buffer.from(config.semsApiKey);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) throw new HttpError(401, "Çelës API i pavlefshëm");
}

export function semsRoutes(app: FastifyInstance) {
  /** SEMS reports a student who has met every requirement for the diploma. */
  app.post("/api/sems/graduations", async (req, reply) => {
    requireApiKey(req);
    const result = await intakeGraduation(req.body, "SEMS");
    if (result.status === "rejected") {
      return reply.code(422).send({ error: "Të dhënat nuk i plotësojnë kushtet për diplomë", errors: result.errors });
    }
    return reply.code(result.status === "created" ? 201 : 200).send(result);
  });

  /** SEMS polls the case; once issued it receives the verification link to print as QR on paper. */
  app.get("/api/sems/graduations/:semsRef", async (req) => {
    requireApiKey(req);
    const { semsRef } = req.params as { semsRef: string };
    const { rows } = await pool.query<DiplomaRow>("SELECT * FROM diplomas WHERE sems_ref = $1", [semsRef]);
    const row = rows[0];
    if (!row) throw new HttpError(404, "Rasti nuk u gjet");
    return {
      semsRef,
      diplomaNumber: row.diploma_number,
      status: row.status,
      digest: row.vc_digest,
      verifyUrl: row.status === "issued" || row.status === "revoked" ? await verificationLink(row) : null,
    };
  });
}
