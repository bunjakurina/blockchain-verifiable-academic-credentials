// Deploys both registries to the private network, registers UP with its issuer account and
// seal key, and writes the addresses to ../deployments/<network>.json for the backend.
// Usage: npm run contracts:deploy   (after `npm run setup` and `npm run chain:up`)
//        npm run contracts:deploy:sepolia   (needs SEPOLIA_DEPLOYER_KEY with test ETH in .env)
// Set KADIS_REDEPLOY=1 to deploy again even if the recorded contracts already exist.
// On Sepolia the deployer is the governor, and the issuer account is SEPOLIA_ISSUER_ADDRESS
// (a MetaMask account), or the deployer itself when that is not set.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ethers, network } from "hardhat";
import { isAddress } from "ethers";

/** Compressed P-256 public key (0x02/0x03 || x) of the seal key kept in .env. */
function sealPublicKey(pkcs8: string): string {
  const priv = crypto.createPrivateKey({ key: Buffer.from(pkcs8, "base64url"), format: "der", type: "pkcs8" });
  const jwk = crypto.createPublicKey(priv).export({ format: "jwk" });
  const x = Buffer.from(jwk.x!, "base64url");
  const y = Buffer.from(jwk.y!, "base64url");
  return "0x" + Buffer.concat([Buffer.from([y[y.length - 1] & 1 ? 0x03 : 0x02]), x]).toString("hex");
}

async function main() {
  const env = (name: string) => {
    const v = process.env[name];
    if (!v) throw new Error(`${name} mungon në .env; ekzekuto \`npm run setup\`.`);
    return v;
  };
  const signers = await ethers.getSigners();
  if (!signers.length) throw new Error(`Rrjeti ${network.name} nuk ka llogari; për Sepolia vendos SEPOLIA_DEPLOYER_KEY në .env.`);
  const onSepolia = network.name === "sepolia";
  const sepoliaIssuer = process.env.SEPOLIA_ISSUER_ADDRESS;
  if (onSepolia && sepoliaIssuer && !isAddress(sepoliaIssuer)) throw new Error("SEPOLIA_ISSUER_ADDRESS nuk është adresë e vlefshme");
  const issuer = onSepolia ? ethers.getAddress(sepoliaIssuer || signers[0].address) : new ethers.Wallet(env("KADIS_ISSUER_KEY")).address;
  const sealKey = sealPublicKey(env("KADIS_SEAL_KEY_PKCS8"));
  const sealKeyId = env("KADIS_SEAL_KEY_ID");
  const did = env("KADIS_ISSUER_DID");
  const name = env("KADIS_ISSUER_NAME");

  const outFile = path.resolve(__dirname, "..", "..", "deployments", `${network.name}.json`);
  if (fs.existsSync(outFile) && process.env.KADIS_REDEPLOY !== "1") {
    const prev = JSON.parse(fs.readFileSync(outFile, "utf8"));
    if ((await ethers.provider.getCode(prev.diplomaRegistry)) !== "0x") {
      console.log(`Kontratat janë vendosur më parë: ${prev.diplomaRegistry}. (KADIS_REDEPLOY=1 për t'i vendosur sërish)`);
      return;
    }
  }

  const [governor] = signers;
  const { chainId } = await ethers.provider.getNetwork();
  console.log(`rrjeti ${network.name} (chainId ${chainId}), qeverisësi ${governor.address}`);
  if (onSepolia) console.log(`balanca ${ethers.formatEther(await ethers.provider.getBalance(governor.address))} SepoliaETH`);

  const institutions = await ethers.deployContract("InstitutionRegistry", [governor.address]);
  await institutions.waitForDeployment();
  const diplomas = await ethers.deployContract("DiplomaRegistry", [await institutions.getAddress()]);
  await diplomas.waitForDeployment();
  console.log(`InstitutionRegistry ${await institutions.getAddress()}`);
  console.log(`DiplomaRegistry     ${await diplomas.getAddress()}`);

  await (await institutions.addInstitution(did, name)).wait();
  const institutionId = await institutions.idOfDid(did);
  await (await institutions.addIssuer(institutionId, issuer)).wait();
  await (await institutions.addSealKey(institutionId, sealKeyId, sealKey)).wait();
  console.log(`institucioni ${institutionId}: ${name} (${did})`);
  console.log(`  llogaria lëshuese ${issuer}`);
  console.log(`  çelësi i vulës ${did}#${sealKeyId} = ${sealKey}`);

  const deployReceipt = await diplomas.deploymentTransaction()?.wait();
  const out = {
    network: network.name,
    chainId: Number(chainId),
    institutionRegistry: await institutions.getAddress(),
    diplomaRegistry: await diplomas.getAddress(),
    deployedAtBlock: deployReceipt?.blockNumber ?? (await ethers.provider.getBlockNumber()),
    governor: governor.address,
    institutionId: Number(institutionId),
    issuer,
    did,
    sealKeyId,
  };
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(out, null, 2) + "\n");
  console.log(`u shkrua deployments/${network.name}.json`);
  if (onSepolia) {
    console.log(`https://sepolia.etherscan.io/address/${out.institutionRegistry}`);
    console.log(`https://sepolia.etherscan.io/address/${out.diplomaRegistry}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
