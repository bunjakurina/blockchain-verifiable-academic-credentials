/** An error whose message is safe to show to the client. Fastify uses statusCode for the response. */
export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}
