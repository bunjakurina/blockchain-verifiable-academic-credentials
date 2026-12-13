// Builds the Fastify app. Each owner adds only the import and the register
// line of their own routes, under their own comment.

import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import type { Config } from "./config.ts";
import type { Pool } from "./db.ts";
import { errorHandler, notFoundHandler } from "./errors.ts";
import { publicRoutes } from "./routes/public.ts";
import { authRoutes } from "./routes/auth.ts";
import { networkRoutes } from "./routes/network.ts";
import { semsRoutes } from "./routes/sems.ts";
import { staffRoutes } from "./routes/staff.ts";

export interface AppDeps {
  config: Config;
  pool: Pool;
  logger?: boolean;
}

export async function buildApp({ config, pool, logger = true }: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logger && {
      level: "info",
      // Never log credentials, cookies or the API key.
      redact: ["req.headers.authorization", "req.headers.cookie", "req.headers[\"x-api-key\"]"],
    },
    bodyLimit: 1024 * 1024,
  });

  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler(notFoundHandler);
  await app.register(cookie);

  // NETWORK AND AUTH ROUTES (Rinor)
  await app.register(authRoutes, { config, pool });
  await app.register(networkRoutes, { config });

  // SEMS AND STAFF ROUTES (Rina)
  await app.register(semsRoutes, { config, pool });
  await app.register(staffRoutes, { config, pool });

  // PUBLIC AND AUDIT ROUTES (Shefket)
  await app.register(publicRoutes, { config, pool });

  return app;
}
