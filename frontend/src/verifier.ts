// Runs the whole verification in the browser. The only network calls are public contract
// reads through the read-only RPC gateway; the decryption key never leaves this page.
import { createReadProvider, verifyDiploma, type VerificationResult } from "@academic/shared";
import { getPublicConfig } from "./api";

export async function runVerification(input: { vc: unknown; receipt?: unknown }): Promise<VerificationResult> {
  const cfg = await getPublicConfig();
  const provider = createReadProvider(new URL(cfg.rpcPath, window.location.origin).href, cfg.chainId);
  try {
    return await verifyDiploma(input, provider, {
      chainId: cfg.chainId,
      diplomaRegistry: cfg.diplomaRegistry,
      institutionRegistry: cfg.institutionRegistry,
    });
  } finally {
    provider.destroy();
  }
}
