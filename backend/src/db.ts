// PostgreSQL access: one pool, a transaction helper and the startup migrations.
// Every owner adds their tables as a .sql file in backend/src/sql/. The files
// run in alphabetical order on every start, so they must be idempotent
// (CREATE TABLE IF NOT EXISTS, CREATE OR REPLACE ...).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

export const SQL_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "sql");

// DATE columns stay "YYYY-MM-DD" strings instead of local-midnight Date objects.
pg.types.setTypeParser(pg.types.builtins.DATE, (value: string) => value);

export type Pool = pg.Pool;
export type Db = pg.PoolClient;

export function createPool(databaseUrl: string): Pool {
  return new pg.Pool({ connectionString: databaseUrl, max: 10 });
}

export async function withTx<T>(pool: Pool, fn: (client: Db) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export function listMigrations(dir: string = SQL_DIR): string[] {
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort();
}

/** Runs every .sql file in backend/src/sql/ in alphabetical order, each in its own transaction. */
export async function runMigrations(pool: Pool, dir: string = SQL_DIR): Promise<string[]> {
  const files = listMigrations(dir);
  for (const name of files) {
    const sql = fs.readFileSync(path.join(dir, name), "utf8");
    try {
      await withTx(pool, (client) => client.query(sql));
    } catch (error) {
      throw new Error(`Migration ${name} failed: ${(error as Error).message}`);
    }
  }
  return files;
}

export async function pingDb(pool: Pool): Promise<boolean> {
  try {
    await pool.query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}
