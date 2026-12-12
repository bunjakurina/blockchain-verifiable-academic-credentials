import { ethers } from "hardhat";
import type { Signer } from "ethers";

/**
 * Deploys InstitutionRegistry and waits until it is mined. The signer becomes the platform admin.
 * Importing this file deploys nothing: call the function from a deploy script.
 */
export async function deployInstitution(signer: Signer) {
  const factory = await ethers.getContractFactory("InstitutionRegistry", signer);
  const registry = await factory.deploy();
  await registry.waitForDeployment();
  return registry;
}
