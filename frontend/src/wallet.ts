// MetaMask (EIP-1193) access for the Web3 console: connecting, switching networks, the
// deployments the backend knows of, document digests and readable contract errors.
import {
  BrowserProvider,
  Contract,
  Interface,
  sha256,
  type Eip1193Provider,
} from "ethers";
import {
  DIPLOMA_REGISTRY_ABI,
  INSTITUTION_REGISTRY_ABI,
  credentialDigest,
  readDiplomaPdf,
} from "@kadis/shared";
import { api } from "./api";

interface InjectedProvider extends Eip1193Provider {
  isMetaMask?: boolean;
  on?(event: string, listener: (...args: unknown[]) => void): void;
  removeListener?(event: string, listener: (...args: unknown[]) => void): void;
}

declare global {
  interface Window {
    ethereum?: InjectedProvider;
  }
}

export const SEPOLIA_CHAIN_ID = 11155111;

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
}

export function injected(): InjectedProvider | null {
  return typeof window !== "undefined" && window.ethereum ? window.ethereum : null;
}

export function networkName(chainId: number | null): string {
  if (chainId === SEPOLIA_CHAIN_ID) return "Sepolia (testnet)";
  if (chainId === 38383) return "KADIS · Besu QBFT (lokal)";
  if (chainId === 31337) return "Hardhat (lokal)";
  return chainId ? `chainId ${chainId}` : "–";
}

export function explorerTx(chainId: number | null, hash: string): string | null {
  return chainId === SEPOLIA_CHAIN_ID ? `https://sepolia.etherscan.io/tx/${hash}` : null;
}

export function explorerAddress(chainId: number | null, address: string): string | null {
  return chainId === SEPOLIA_CHAIN_ID ? `https://sepolia.etherscan.io/address/${address}` : null;
}

export async function loadDeployments(): Promise<Deployment[]> {
  return api<Deployment[]>("/api/public/deployments");
}

export async function connectWallet(): Promise<string[]> {
  const eth = injected();
  if (!eth) throw new Error("MetaMask nuk u gjet. Instaloni shtesën MetaMask në shfletues.");
  return (await eth.request({ method: "eth_requestAccounts" })) as string[];
}

export async function switchToSepolia(): Promise<void> {
  const eth = injected();
  if (!eth) throw new Error("MetaMask nuk u gjet.");
  await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0xaa36a7" }] });
}

/** Adds (or switches to) the private KADIS network running on this computer. */
export async function addKadisNetwork(): Promise<void> {
  const eth = injected();
  if (!eth) throw new Error("MetaMask nuk u gjet.");
  await eth.request({
    method: "wallet_addEthereumChain",
    params: [
      {
        chainId: "0x" + (38383).toString(16),
        chainName: "KADIS Besu (lokal)",
        nativeCurrency: { name: "KADIS", symbol: "KAD", decimals: 18 },
        rpcUrls: ["http://127.0.0.1:8545"],
      },
    ],
  });
}

export function browserProvider(): BrowserProvider {
  const eth = injected();
  if (!eth) throw new Error("MetaMask nuk u gjet.");
  return new BrowserProvider(eth);
}

export function contractsFor(d: Deployment, runner: BrowserProvider | Awaited<ReturnType<BrowserProvider["getSigner"]>>) {
  return {
    institutions: new Contract(d.institutionRegistry, INSTITUTION_REGISTRY_ABI, runner),
    diplomas: new Contract(d.diplomaRegistry, DIPLOMA_REGISTRY_ABI, runner),
  };
}

export interface DocumentDigest {
  digest: string;
  kind: "kadis-pdf" | "vc-json" | "file";
}

/**
 * The digest a document is registered under. A KADIS diploma PDF or VC JSON uses the SHA-256 of
 * the credential's JCS form, as the backend anchors it; any other file uses the SHA-256 of its bytes.
 * Changing a single byte of the document gives another digest, which the registry does not know.
 */
export async function documentDigest(file: File): Promise<DocumentDigest> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isPdf = file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf";
  if (isPdf) {
    try {
      const { vc } = await readDiplomaPdf(bytes);
      return { digest: await credentialDigest(vc as object), kind: "kadis-pdf" };
    } catch {
      // not a KADIS diploma: fall through to the file's own digest
    }
  }
  if (file.name.toLowerCase().endsWith(".json")) {
    try {
      const json = JSON.parse(new TextDecoder().decode(bytes));
      const vc = json && typeof json === "object" && "vc" in json ? json.vc : json;
      if (vc && typeof vc === "object" && "proof" in vc) return { digest: await credentialDigest(vc), kind: "vc-json" };
    } catch {
      // not JSON: use the bytes
    }
  }
  return { digest: sha256(bytes), kind: "file" };
}

const ERRORS: Record<string, string> = {
  AccessControlUnauthorizedAccount: "Llogaria nuk ka rolin e qeverisësit.",
  NotAnActiveIssuer: "Llogaria nuk është lëshuese aktive e një institucioni aktiv.",
  EmptyDigest: "Gjurma nuk mund të jetë zero.",
  AlreadyRecorded: "Kjo gjurmë është regjistruar më parë.",
  UnknownDiploma: "Kjo gjurmë nuk është regjistruar.",
  AlreadyRevoked: "Kredenciali është revokuar më parë.",
  WrongInstitution: "Kredenciali i përket një institucioni tjetër.",
  EmptyValue: "Fusha nuk mund të jetë bosh.",
  UnknownInstitution: "Institucioni nuk ekziston.",
  DidAlreadyRegistered: "Ky DID është regjistruar më parë.",
  IssuerAlreadyAssigned: "Llogaria i është caktuar tashmë një institucioni.",
  NotAnIssuer: "Llogaria nuk është lëshuese.",
};

const errorIface = new Interface([
  ...INSTITUTION_REGISTRY_ABI.filter((x) => x.startsWith("error")),
  ...DIPLOMA_REGISTRY_ABI.filter((x) => x.startsWith("error")),
]);

/** A short Albanian message for a failed call or transaction. */
export function describeError(e: unknown): string {
  const err = e as { code?: string; revert?: { name?: string }; data?: string; info?: { error?: { data?: unknown; message?: string } }; shortMessage?: string; message?: string };
  if (err.code === "ACTION_REJECTED") return "Transaksioni u refuzua në MetaMask.";
  let name = err.revert?.name;
  if (!name) {
    const data = typeof err.data === "string" ? err.data : (err.info?.error?.data as { data?: string } | string | undefined);
    const hex = typeof data === "string" ? data : data?.data;
    if (hex) {
      try {
        name = errorIface.parseError(hex)?.name;
      } catch {
        // unknown error data
      }
    }
  }
  if (name) return ERRORS[name] ? `${ERRORS[name]} (${name})` : name;
  if (err.code === "INSUFFICIENT_FUNDS") return "Llogaria nuk ka mjaftueshëm ETH testues për gas.";
  return err.shortMessage ?? err.info?.error?.message ?? err.message ?? String(e);
}
