// Deploys the three contracts and seeds the demo consortium. Owner: Rinor.
//
//   npm run contracts:deploy                                        (Besu, after setup and chain:up)
//   npx hardhat run scripts/deploy-all.ts --network hardhat         (in-memory test run)
//
// On "besu" the keys come from the local .env (npm run setup). On "hardhat" every key that is
// missing is generated in memory for this run. No private key is ever printed.
// Writes deployments/<network>.json and, on besu, the three addresses into .env.
// Set REDEPLOY=1 to deploy again when the recorded contracts already exist.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ethers, network } from "hardhat";
import type { Signer } from "ethers";
import { deployInstitution } from "./deploy/institution";
import { deployCredential } from "./deploy/credential";

const ROOT = path.resolve(__dirname, "..");
const INSTITUTION_NAME = "Universiteti Demo i Prishtinës";
const DEFAULT_DID = "did:web:uni-demo.test";
const DEFAULT_SEAL_KEY_ID = "seal-2026-1";

/**
 * VerificationLog is Shefket's contract. Until his scripts/deploy/verification.ts is on main,
 * it is deployed here directly with the same constructor. Then this becomes deployVerification().
 */
async function deployVerificationLog(signer: Signer, credentialRegistry: string, institutionRegistry: string) {
  const factory = await ethers.getContractFactory("VerificationLog", signer);
  const log = await factory.deploy(credentialRegistry, institutionRegistry);
  await log.waitForDeployment();
  return log;
}

/** Compressed P-256 public key (0x02/0x03 || x) of a PKCS#8 DER private key in base64url. */
export function sealPublicKey(pkcs8: string): string {
  const privateKey = crypto.createPrivateKey({ key: Buffer.from(pkcs8, "base64url"), format: "der", type: "pkcs8" });
  const jwk = crypto.createPublicKey(privateKey).export({ format: "jwk" });
  const x = Buffer.from(jwk.x!, "base64url");
  const y = Buffer.from(jwk.y!, "base64url");
  return "0x" + Buffer.concat([Buffer.from([y[y.length - 1] & 1 ? 0x03 : 0x02]), x]).toString("hex");
}

const inMemory = network.name === "hardhat" || network.name === "localhost";

function value(name: string, makeForTestRun: () => string): string {
  const v = process.env[name]?.trim();
  if (v) return v;
  if (inMemory) return makeForTestRun();
  throw new Error(`${name} is missing in .env. Run \`npm run setup\` first.`);
}

/** Replaces or appends NAME=value lines in the local .env (git-ignored). */
function writeAddressesToEnv(values: Record<string, string>) {
  const file = path.join(ROOT, ".env");
  if (!fs.existsSync(file)) return false;
  let text = fs.readFileSync(file, "utf8");
  for (const [name, v] of Object.entries(values)) {
    const line = `${name}=${v}`;
    const re = new RegExp(`^${name}=.*$`, "m");
    text = re.test(text) ? text.replace(re, line) : text.replace(/\n?$/, `\n${line}\n`);
  }
  fs.writeFileSync(file, text);
  return true;
}

async function main() {
  const outFile = path.join(ROOT, "deployments", `${network.name}.json`);
  if (!inMemory && fs.existsSync(outFile) && process.env.REDEPLOY !== "1") {
    const previous = JSON.parse(fs.readFileSync(outFile, "utf8"));
    if ((await ethers.provider.getCode(previous.contracts.institutionRegistry.address)) !== "0x") {
      console.log(`Already deployed on ${network.name}: ${outFile}`);
      console.log("Set REDEPLOY=1 to deploy again.");
      return;
    }
  }

  const [governor] = await ethers.getSigners();
  const issuer = value("ISSUER_KEY", () => ethers.Wallet.createRandom().privateKey);
  const verifier = value("VERIFIER_KEY", () => ethers.Wallet.createRandom().privateKey);
  const issuerAddress = new ethers.Wallet(issuer).address;
  const verifierAddress = new ethers.Wallet(verifier).address;
  const did = value("ISSUER_DID", () => DEFAULT_DID);
  const sealKeyId = value("SEAL_KEY_ID", () => DEFAULT_SEAL_KEY_ID);
  const sealKey = sealPublicKey(
    value("SEAL_KEY_PKCS8", () =>
      crypto
        .generateKeyPairSync("ec", { namedCurve: "P-256" })
        .privateKey.export({ format: "der", type: "pkcs8" })
        .toString("base64url"),
    ),
  );

  const { chainId } = await ethers.provider.getNetwork();
  console.log(`Network ${network.name} (chain id ${chainId}), governor ${governor.address}`);

  // 1. Contracts, in the order of the project rule.
  const institutions = await deployInstitution(governor);
  const institutionAddress = await institutions.getAddress();
  const institutionBlock = (await institutions.deploymentTransaction()!.wait())!.blockNumber;

  const credentials = await deployCredential(governor, institutionAddress);
  const credentialAddress = await credentials.getAddress();
  const credentialBlock = (await credentials.deploymentTransaction()!.wait())!.blockNumber;

  const verifications = await deployVerificationLog(governor, credentialAddress, institutionAddress);
  const verificationAddress = await verifications.getAddress();
  const verificationBlock = (await verifications.deploymentTransaction()!.wait())!.blockNumber;

  console.log(`  InstitutionRegistry ${institutionAddress}`);
  console.log(`  CredentialRegistry  ${credentialAddress}`);
  console.log(`  VerificationLog     ${verificationAddress}`);

  // 2. The demo institution: registered with the issuer account as its admin, approved, with its DID.
  const reg = institutions.connect(governor);
  const registerTx = await reg.registerInstitution(INSTITUTION_NAME, "", issuerAddress);
  const registerReceipt = await registerTx.wait();
  const registered = registerReceipt!.logs
    .map((log) => {
      try {
        return reg.interface.parseLog(log);
      } catch {
        return null;
      }
    })
    .find((parsed) => parsed?.name === "InstitutionRegistered");
  const institutionId: bigint = registered!.args.institutionId;

  await (await reg.approveInstitution(institutionId)).wait();
  await (await reg.setInstitutionDid(institutionId, did)).wait();

  // 3. Seal key, issuer and verifier.
  await (await reg.addSealKey(institutionId, sealKeyId, sealKey)).wait();
  await (await reg.authorizeIssuer(institutionId, issuerAddress)).wait();
  await (await reg.authorizeVerifier(verifierAddress)).wait();

  console.log(`  Institution ${institutionId}: ${INSTITUTION_NAME} (${did})`);
  console.log(`  Seal key ${did}#${sealKeyId} = ${sealKey}`);
  console.log(`  Issuer   ${issuerAddress}`);
  console.log(`  Verifier ${verifierAddress}`);

  // 4. Record the deployment.
  const out = {
    network: network.name,
    chainId: Number(chainId),
    contracts: {
      institutionRegistry: { address: institutionAddress, block: institutionBlock },
      credentialRegistry: { address: credentialAddress, block: credentialBlock },
      verificationLog: { address: verificationAddress, block: verificationBlock },
    },
    governor: governor.address,
    issuer: issuerAddress,
    verifier: verifierAddress,
    institutionId: Number(institutionId),
    did,
    sealKeyId,
    deployedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(out, null, 2) + "\n");
  console.log(`\nWrote deployments/${network.name}.json`);
  console.log(JSON.stringify(out, null, 2));

  if (!inMemory) {
    const updated = writeAddressesToEnv({
      INSTITUTION_REGISTRY: institutionAddress,
      CREDENTIAL_REGISTRY: credentialAddress,
      VERIFICATION_LOG: verificationAddress,
    });
    if (updated) console.log("Updated INSTITUTION_REGISTRY, CREDENTIAL_REGISTRY and VERIFICATION_LOG in .env");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
