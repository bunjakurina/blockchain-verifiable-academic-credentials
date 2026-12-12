import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";

/** An error whose message is safe to show to the client. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/** Every error becomes { error }. No stack trace or internal message reaches the client. */
export function errorHandler(error: FastifyError | Error, request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof HttpError) {
    return reply.status(error.status).send({ error: error.message });
  }

  // Fastify's own client errors (validation, bad JSON, payload too large) are safe to show.
  const status = (error as FastifyError).statusCode;
  if (typeof status === "number" && status >= 400 && status < 500) {
    return reply.status(status).send({ error: error.message });
  }

  request.log.error({ err: error }, "unhandled error");
  return reply.status(500).send({ error: "Internal server error" });
}

export function notFoundHandler(request: FastifyRequest, reply: FastifyReply) {
  return reply.status(404).send({ error: `Route ${request.method} ${request.url.split("?")[0]} not found` });
}
