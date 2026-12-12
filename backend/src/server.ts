import { buildApp } from "./app";
import { config } from "./config";

const app = await buildApp();
await app.listen({ port: config.port, host: config.host });
app.log.info(`KADIS backend në http://${config.host}:${config.port} · portali publik i verifikimit: ${config.publicUrl}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    app.close().finally(() => process.exit(0));
  });
}
