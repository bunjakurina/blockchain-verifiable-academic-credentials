import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
dotenv.config({ path: path.join(ROOT, ".env") });

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Mungon ${name} në .env. Ekzekuto më parë: npm run setup`);
  return value;
}

function key32(name: string): Buffer {
  const key = Buffer.from(required(name), "base64url");
  if (key.length !== 32) throw new Error(`${name} duhet të jetë 32 bajtë (base64url)`);
  return key;
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  host: process.env.HOST ?? "127.0.0.1",
  /** Origin printed in the QR codes; the verification page lives at {publicUrl}/v/<id>. */
  publicUrl: (process.env.KADIS_PUBLIC_URL ?? "http://localhost:5173").replace(/\/+$/, ""),
  databaseUrl: required("DATABASE_URL"),
  rpcUrl: process.env.KADIS_RPC_URL ?? "http://127.0.0.1:8545",
  issuerKey: required("KADIS_ISSUER_KEY"),
  issuerDid: required("KADIS_ISSUER_DID"),
  issuerName: required("KADIS_ISSUER_NAME"),
  sealKeyId: required("KADIS_SEAL_KEY_ID"),
  sealKeyPkcs8: required("KADIS_SEAL_KEY_PKCS8"),
  masterKey: key32("KADIS_MASTER_KEY"),
  sessionSecret: key32("KADIS_SESSION_SECRET"),
  semsApiKey: required("KADIS_SEMS_API_KEY"),
  demoPassword: required("KADIS_DEMO_PASSWORD"),
  demoMode: process.env.KADIS_DEMO_MODE === "1",
  storageDir: path.resolve(ROOT, process.env.KADIS_STORAGE_DIR ?? "storage"),
  frontendDist: path.join(ROOT, "frontend", "dist"),
};

/** Written by `npm run contracts:deploy`. */
export interface Deployment {
  network: string;
  chainId: number;
  institutionRegistry: string;
  diplomaRegistry: string;
  deployedAtBlock: number;
  governor: string;
  institutionId: number;
  issuer: string;
  did: string;
  sealKeyId: string;
}

let deployment: Deployment | undefined;

export function getDeployment(): Deployment {
  if (!deployment) {
    const file = path.join(ROOT, "deployments", "kadis.json");
    if (!fs.existsSync(file)) throw new Error("Mungon deployments/kadis.json. Ekzekuto: npm run contracts:deploy");
    deployment = JSON.parse(fs.readFileSync(file, "utf8")) as Deployment;
  }
  return deployment;
}
