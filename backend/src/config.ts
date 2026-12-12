// Backend configuration. The variable names come from .env.example, the single
// list of names the project uses. Values come from the local .env that
// `npm run setup` creates. Values are never logged or put into error messages.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const ENV_EXAMPLE = path.join(ROOT, ".env.example");

/** Names that may be empty: they have a default, or are filled in by a later step. */
const OPTIONAL = new Set([
  "PORT", // default 3000
  "BESU_IMAGE", // used by docker compose only
  "POSTGRES_PASSWORD", // used by docker compose only; the backend uses DATABASE_URL
  "DEMO_MODE", // default off
  // Written after the contracts are deployed; /api/public/config returns null until then.
  "INSTITUTION_REGISTRY",
  "CREDENTIAL_REGISTRY",
  "VERIFICATION_LOG",
]);

export class ConfigError extends Error {}

/** Reads the variable names (left of "=") from .env.example. */
export function readEnvNames(file: string = ENV_EXAMPLE): string[] {
  const names: string[] = [];
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Z][A-Z0-9_]*)\s*=/.exec(line);
    if (match) names.push(match[1]);
  }
  return names;
}

export interface Config {
  port: number;
  publicUrl: string;
  databaseUrl: string;
  chainId: number;
  rpcUrl: string;
  demoMode: boolean;
  storageDir: string;
  contracts: {
    institutionRegistry: string | null;
    credentialRegistry: string | null;
    verificationLog: string | null;
  };
  /** Every variable from .env.example, for the modules of the other owners. */
  env: Readonly<Record<string, string>>;
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env, names: string[] = readEnvNames()): Config {
  const env: Record<string, string> = {};
  const missing: string[] = [];
  for (const name of names) {
    const value = source[name]?.trim() ?? "";
    if (value === "" && !OPTIONAL.has(name)) missing.push(name);
    env[name] = value;
  }
  if (missing.length > 0) {
    throw new ConfigError(
      `Missing environment variable${missing.length > 1 ? "s" : ""} ${missing.join(", ")}. ` +
        "Run `npm run setup` to create a local .env.",
    );
  }

  return {
    port: integer(env, "PORT", 3000),
    publicUrl: env.PUBLIC_URL.replace(/\/+$/, ""),
    databaseUrl: env.DATABASE_URL,
    chainId: integer(env, "CHAIN_ID"),
    rpcUrl: env.RPC_URL,
    demoMode: env.DEMO_MODE === "1" || env.DEMO_MODE === "true",
    storageDir: path.resolve(ROOT, env.STORAGE_DIR),
    contracts: {
      institutionRegistry: address(env, "INSTITUTION_REGISTRY"),
      credentialRegistry: address(env, "CREDENTIAL_REGISTRY"),
      verificationLog: address(env, "VERIFICATION_LOG"),
    },
    env: Object.freeze(env),
  };
}

function integer(env: Record<string, string>, name: string, fallback?: number): number {
  const raw = env[name];
  if (raw === "" && fallback !== undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) throw new ConfigError(`${name} must be a positive integer`);
  return value;
}

function address(env: Record<string, string>, name: string): string | null {
  const raw = env[name];
  if (raw === "") return null;
  if (!/^0x[0-9a-fA-F]{40}$/.test(raw)) throw new ConfigError(`${name} must be a 0x address`);
  return raw;
}
