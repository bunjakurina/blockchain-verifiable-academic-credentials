import path from "node:path";
import dotenv from "dotenv";
import { buildApp } from "./app.ts";
import { type Config, ConfigError, loadConfig, ROOT } from "./config.ts";
import { createPool, runMigrations } from "./db.ts";

dotenv.config({ path: path.join(ROOT, ".env") });

function configOrExit(): Config {
  try {
    return loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
}

const config = configOrExit();

const pool = createPool(config.databaseUrl);
const migrations = await runMigrations(pool);

const app = await buildApp({ config, pool });
app.log.info(`ran ${migrations.length} migration file(s)`);
await app.listen({ port: config.port, host: "127.0.0.1" });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    app
      .close()
      .then(() => pool.end())
      .finally(() => process.exit(0));
  });
}
