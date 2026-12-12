import { ethers } from "hardhat";
import type { Signer } from "ethers";

/**
 * Deploys CredentialRegistry against an existing InstitutionRegistry and waits until it is mined.
 * Importing this file deploys nothing: call the function from a deploy script.
 */
export async function deployCredential(signer: Signer, institutionRegistryAddress: string) {
  const factory = await ethers.getContractFactory("CredentialRegistry", signer);
  const registry = await factory.deploy(institutionRegistryAddress);
  await registry.waitForDeployment();
  return registry;
}
