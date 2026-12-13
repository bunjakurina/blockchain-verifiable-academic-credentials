import fs from "node:fs";
import cookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import { bytesEqual, readSealKey } from "@academic/shared";
import { getBytes } from "ethers";
import Fastify, { LogController, type FastifyError } from "fastify";
import { SESSION_COOKIE, readSession } from "./auth";
import { ChainService } from "./chain";
import { config, getDeployment } from "./config";
import { migrate } from "./db";
import { HttpError } from "./errors";
import { publicRoutes } from "./routes/public";
import { semsRoutes } from "./routes/sems";
import { staffRoutes } from "./routes/staff";
import { sealPublicKey } from "./seal";
import { seed } from "./seed";

export async function buildApp() {
  const app = Fastify({
    logger: { level: process.env.LOG_LEVEL ?? "info" },
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: 1_000_000,
  });

  await migrate();
  await seed();
  const chain = new ChainService(getDeployment(), config.rpcUrl, config.issuerKey);
  try {
    const d = chain.deployment;
    const onChain = await readSealKey(chain.institutions, d.institutionId, d.sealKeyId);
    if (onChain.addedAt === 0 || !bytesEqual(getBytes(onChain.publicKey), sealPublicKey())) {
      app.log.warn("Çelësi i vulës në .env nuk përputhet me atë të regjistruar në blockchain; verifikimet do të dështojnë.");
    }
    app.log.info(`Lidhur me rrjetin KADIS (chainId ${d.chainId}), DiplomaRegistry ${d.diplomaRegistry}, blloku ${await chain.provider.getBlockNumber()}`);
  } catch (e) {
    app.log.warn(`Rrjeti blockchain nuk u arrit (${(e as Error).message}). Nis rrjetin me: npm run chain:up`);
  }

  await app.register(cookie);
  app.decorateRequest("user", null);
  app.addHook("onRequest", async (req) => {
    req.user = readSession(req.cookies[SESSION_COOKIE]);
  });
  app.addHook("onSend", async (_req, reply, payload) => {
    reply.header("x-content-type-options", "nosniff");
    reply.header("referrer-policy", "no-referrer");
    reply.header("x-frame-options", "DENY");
    return payload;
  });
  app.setErrorHandler((err: FastifyError | HttpError, req, reply) => {
    const status = err.statusCode ?? 500;
    if (status >= 500) req.log.error(err);
    const safe = err instanceof HttpError || status < 500;
    reply.code(status).send({ error: safe ? err.message : "Gabim i brendshëm i serverit", details: err instanceof HttpError ? err.details : undefined });
  });

  publicRoutes(app, chain);
  staffRoutes(app, chain);
  semsRoutes(app);

  // The built frontend (npm run build), with SPA fallback; in development Vite serves it.
  if (fs.existsSync(config.frontendDist)) {
    const csp = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
    // Every HTML page (/, /index.html and the SPA fallback) gets the CSP.
    app.addHook("onSend", async (_req, reply, payload) => {
      if (String(reply.getHeader("content-type") ?? "").startsWith("text/html")) reply.header("content-security-policy", csp);
      return payload;
    });
    await app.register(fastifyStatic, { root: config.frontendDist, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      // Page routes fall back to the SPA; a missing file (e.g. an old /assets/*.js) stays a 404.
      const path = req.url.split(/[?#]/)[0];
      if (req.method === "GET" && !path.startsWith("/api/") && !path.startsWith("/rpc") && !/\.[a-z0-9]+$/i.test(path)) {
        return reply.type("text/html").sendFile("index.html");
      }
      return reply.code(404).send({ error: "Nuk u gjet" });
    });
  } else {
    app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: "Nuk u gjet" }));
  }
  return app;
}
