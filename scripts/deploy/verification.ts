import { ethers } from "hardhat";
import type { Signer } from "ethers";

/** Deploys VerificationLog. Deploy order: InstitutionRegistry, CredentialRegistry, VerificationLog. */
export async function deployVerification(
  signer: Signer,
  credentialRegistryAddress: string,
  institutionRegistryAddress: string,
) {
  const factory = await ethers.getContractFactory("VerificationLog", signer);
  const log = await factory.deploy(credentialRegistryAddress, institutionRegistryAddress);
  await log.waitForDeployment();
  return log;
}
