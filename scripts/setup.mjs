#!/usr/bin/env node
// KADIS setup: writes the secrets to .env and generates the private Hyperledger Besu network
// (QBFT, 4 validators, node + account allow-lists) in chain/network.
// Running it again keeps existing secrets and the existing network.
//   npm run setup                       fill in whatever is missing
//   npm run setup -- --reset-network    new validator keys and genesis (then: npm run chain:reset)
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Wallet } from "ethers";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENV_FILE = path.join(ROOT, ".env");
const NET_DIR = path.join(ROOT, "chain", "network");
const CHAIN_ID = 38383;
const VALIDATOR_IPS = ["172.16.239.11", "172.16.239.12", "172.16.239.13", "172.16.239.14"];
const DEFAULT_BESU_IMAGE = "hyperledger/besu:26.11.3";
const resetNetwork = process.argv.includes("--reset-network");

const rnd = (bytes) => crypto.randomBytes(bytes).toString("base64url");

function parseEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    let value = m[2];
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    out[m[1]] = value;
  }
  return out;
}

const SECTIONS = [
  ["Rrjeti privat (Hyperledger Besu, QBFT)", ["KADIS_CHAIN_ID", "KADIS_RPC_URL", "BESU_IMAGE"]],
  ["Llogaritë në blockchain: qeverisësi i konsorciumit dhe llogaria lëshuese e UP (prodhim: Web3Signer + HSM)", ["KADIS_GOVERNOR_KEY", "KADIS_ISSUER_KEY"]],
  ["Institucioni lëshues dhe vula elektronike P-256 (prodhim: HSM)", ["KADIS_ISSUER_DID", "KADIS_ISSUER_NAME", "KADIS_SEAL_KEY_ID", "KADIS_SEAL_KEY_PKCS8"]],
  ["Backend", ["PORT", "KADIS_PUBLIC_URL", "POSTGRES_PASSWORD", "DATABASE_URL", "KADIS_MASTER_KEY", "KADIS_SESSION_SECRET", "KADIS_SEMS_API_KEY", "KADIS_STORAGE_DIR"]],
  ["Demo: të gjitha llogaritë e stafit demo përdorin këtë fjalëkalim", ["KADIS_DEMO_MODE", "KADIS_DEMO_PASSWORD"]],
];

function writeEnv(env) {
  const known = new Set(SECTIONS.flatMap(([, keys]) => keys));
  const quote = (v) => (/[\s#"'“”]/.test(v) ? `"${v}"` : v);
  let text = "# KADIS: gjeneruar nga `npm run setup`. Përmban çelësa privatë: mos e ngarko kurrë në git.\n";
  for (const [title, keys] of SECTIONS) {
    text += `\n# ${title}\n`;
    for (const k of keys) text += `${k}=${quote(env[k])}\n`;
  }
  const extra = Object.keys(env).filter((k) => !known.has(k));
  if (extra.length) text += "\n# Të tjera\n" + extra.map((k) => `${k}=${quote(env[k])}`).join("\n") + "\n";
  fs.writeFileSync(ENV_FILE, text);
}

function docker(args) {
  const r = spawnSync("docker", args, { stdio: "inherit" });
  if (r.error) throw new Error(`docker nuk u nis (${r.error.message}). A është Docker Desktop i ndezur?`);
  if (r.status !== 0) throw new Error(`docker ${args.slice(0, 2).join(" ")} dështoi me kodin ${r.status}`);
}

// 1. Secrets
const env = parseEnv(ENV_FILE);
const defaults = {
  KADIS_CHAIN_ID: () => String(CHAIN_ID),
  KADIS_RPC_URL: () => "http://127.0.0.1:8545",
  BESU_IMAGE: () => DEFAULT_BESU_IMAGE,
  KADIS_GOVERNOR_KEY: () => Wallet.createRandom().privateKey,
  KADIS_ISSUER_KEY: () => Wallet.createRandom().privateKey,
  KADIS_ISSUER_DID: () => "did:web:uni-pr.edu",
  KADIS_ISSUER_NAME: () => "Universiteti i Prishtinës “Hasan Prishtina”",
  KADIS_SEAL_KEY_ID: () => "seal-2026-1",
  KADIS_SEAL_KEY_PKCS8: () =>
    crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "der", type: "pkcs8" }).toString("base64url"),
  PORT: () => "3000",
  KADIS_PUBLIC_URL: () => "http://localhost:5173",
  POSTGRES_PASSWORD: () => rnd(18),
  DATABASE_URL: () => `postgres://kadis:${env.POSTGRES_PASSWORD}@127.0.0.1:5433/kadis`,
  KADIS_MASTER_KEY: () => rnd(32),
  KADIS_SESSION_SECRET: () => rnd(32),
  KADIS_SEMS_API_KEY: () => rnd(24),
  KADIS_STORAGE_DIR: () => "storage",
  KADIS_DEMO_MODE: () => "1",
  KADIS_DEMO_PASSWORD: () => rnd(12),
};
const generated = [];
for (const [key, make] of Object.entries(defaults)) {
  if (!env[key]) {
    env[key] = make();
    generated.push(key);
  }
}
writeEnv(env);
console.log(generated.length ? `.env: u gjeneruan ${generated.join(", ")}` : ".env: të gjitha vlerat ekzistonin, asgjë nuk u ndryshua");

const governor = new Wallet(env.KADIS_GOVERNOR_KEY).address;
const issuer = new Wallet(env.KADIS_ISSUER_KEY).address;

// 2. Network: validator keys and genesis (only when missing or on --reset-network)
const nodeKey = (i, file = "key") => path.join(NET_DIR, `node${i}`, file);
const haveNetwork = fs.existsSync(path.join(NET_DIR, "genesis.json")) && [1, 2, 3, 4].every((i) => fs.existsSync(nodeKey(i, "key.pub")));
if (!haveNetwork || resetNetwork) {
  console.log(`Po gjenerohet rrjeti QBFT me 4 validatorë (imazhi ${env.BESU_IMAGE})...`);
  fs.rmSync(NET_DIR, { recursive: true, force: true });
  fs.mkdirSync(NET_DIR, { recursive: true });
  const balance = { balance: "0x21e19e0c9bab2400000" };
  const qbftConfig = {
    genesis: {
      config: {
        chainId: CHAIN_ID,
        berlinBlock: 0,
        londonBlock: 0,
        zeroBaseFee: true,
        qbft: { blockperiodseconds: 2, epochlength: 30000, requesttimeoutseconds: 4 },
      },
      nonce: "0x0",
      timestamp: "0x" + Math.floor(Date.now() / 1000).toString(16),
      gasLimit: "0x1fffffffffffff",
      difficulty: "0x1",
      mixHash: "0x63746963616c2062797a616e74696e65206661756c7420746f6c6572616e6365",
      coinbase: "0x0000000000000000000000000000000000000000",
      alloc: { [governor.slice(2).toLowerCase()]: balance, [issuer.slice(2).toLowerCase()]: balance },
    },
    blockchain: { nodes: { generate: true, count: 4 } },
  };
  fs.writeFileSync(path.join(NET_DIR, "qbftConfigFile.json"), JSON.stringify(qbftConfig, null, 2));
  // The image's entrypoint runs the command twice when started as root (a permission pre-check,
  // then the real run), which makes the generator fail on its own output; call besu directly.
  docker([
    "run", "--rm", "--user", "root", "--entrypoint", "/opt/besu/bin/besu",
    "--mount", `type=bind,source=${NET_DIR},target=/data`,
    env.BESU_IMAGE,
    "operator", "generate-blockchain-config",
    "--config-file=/data/qbftConfigFile.json", "--to=/data/networkFiles", "--private-key-file-name=key",
  ]);
  const keysDir = path.join(NET_DIR, "networkFiles", "keys");
  const addresses = fs.readdirSync(keysDir).sort();
  if (addresses.length !== 4) throw new Error(`Pritej 4 çelësa validatorësh, u gjetën ${addresses.length}`);
  addresses.forEach((address, i) => {
    fs.mkdirSync(path.join(NET_DIR, `node${i + 1}`));
    for (const f of ["key", "key.pub"]) fs.copyFileSync(path.join(keysDir, address, f), nodeKey(i + 1, f));
    console.log(`  validator${i + 1}: ${address} @ ${VALIDATOR_IPS[i]}`);
  });
  fs.copyFileSync(path.join(NET_DIR, "networkFiles", "genesis.json"), path.join(NET_DIR, "genesis.json"));
  fs.rmSync(path.join(NET_DIR, "networkFiles"), { recursive: true, force: true });
} else {
  console.log("chain/network ekziston: çelësat e validatorëve dhe genesis mbeten të njëjtë");
}

// 3. Allow-lists and compose variables (always rewritten from the current keys)
const enodes = [1, 2, 3, 4].map(
  (i) => `enode://${fs.readFileSync(nodeKey(i, "key.pub"), "utf8").trim().replace(/^0x/, "")}@${VALIDATOR_IPS[i - 1]}:30303`,
);
fs.writeFileSync(
  path.join(NET_DIR, "permissions_config.toml"),
  [
    "# Gjeneruar nga scripts/setup.mjs",
    "# Vetëm këto llogari mund të dërgojnë transaksione (qeverisësi dhe llogaria lëshuese e UP). Leximi është i lirë.",
    `accounts-allowlist=[${[governor, issuer].map((a) => `"${a.toLowerCase()}"`).join(", ")}]`,
    "",
    "# Vetëm validatorët e konsorciumit mund të lidhen me rrjetin.",
    "nodes-allowlist=[",
    enodes.map((e) => `  "${e}"`).join(",\n"),
    "]",
    "",
  ].join("\n"),
);
fs.writeFileSync(
  path.join(ROOT, "chain", ".env"),
  `# Gjeneruar nga scripts/setup.mjs (variablat e docker-compose.yml)\nBESU_IMAGE=${env.BESU_IMAGE}\nBOOTNODE=${enodes[0]}\nPOSTGRES_PASSWORD=${env.POSTGRES_PASSWORD}\n`,
);

console.log(`\nQeverisësi i konsorciumit: ${governor}`);
console.log(`Llogaria lëshuese e UP:    ${issuer}`);
console.log("\nHapat e radhës:\n  npm run chain:up\n  npm run contracts:deploy\n  npm run dev");
