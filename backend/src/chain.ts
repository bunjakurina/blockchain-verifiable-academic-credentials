// Writes to and reads from the private Besu network. Owner: Rinor.
// The QBFT network has free gas and only allow-listed accounts may send, so every transaction
// is legacy (type 0) with gasPrice 0. Each account has its own queue so nonces never collide.

import {
  Contract,
  JsonRpcProvider,
  Network,
  Wallet,
  type TransactionReceipt,
} from "ethers";
import {
  credentialRegistry,
  fromHex,
  institutionRegistry,
  p256ToMultikey,
  readCredential,
  readCredentialByDocHash,
  readInstitution,
  readSealKey,
  verificationLog,
  type ChainCredential,
  type ChainInstitution,
} from "@academic/shared";
import type { Config } from "./config.ts";
import { HttpError } from "./errors.ts";

const TX = { type: 0, gasPrice: 0n } as const;
const RECEIPT_TIMEOUT_MS = 60_000;

export interface IssueInput {
  institutionId: number | bigint;
  studentIdHash: string;
  title: string;
  docHash: string;
  ipfsCid: string;
  /** Unix seconds, 0 = never expires. */
  expiresAt: number | bigint;
}

export interface TxResult {
  transactionHash: string;
  blockNumber: number;
  blockHash: string;
}

export interface IssueResult extends TxResult {
  credentialId: number;
  credential: ChainCredential;
}

/** Runs tasks one after another, even when one of them fails. */
class Queue {
  private tail: Promise<unknown> = Promise.resolve();
  run<T>(task: () => Promise<T>): Promise<T> {
    const next = this.tail.then(task, task);
    this.tail = next.catch(() => undefined);
    return next;
  }
}

export class ChainService {
  readonly provider: JsonRpcProvider;
  readonly governor: Wallet;
  readonly issuer: Wallet;
  readonly verifier: Wallet;
  private readonly queues = new Map<string, Queue>();

  constructor(private readonly config: Config) {
    const network = Network.from(config.chainId);
    this.provider = new JsonRpcProvider(config.rpcUrl, network, { staticNetwork: network, pollingInterval: 500 });
    this.governor = new Wallet(config.env.GOVERNOR_KEY, this.provider);
    this.issuer = new Wallet(config.env.ISSUER_KEY, this.provider);
    this.verifier = new Wallet(config.env.VERIFIER_KEY, this.provider);
  }

  /** The three contract addresses; 503 until `npm run contracts:deploy` has written them to .env. */
  addresses() {
    const { institutionRegistry: i, credentialRegistry: c, verificationLog: v } = this.config.contracts;
    if (!i || !c || !v) throw new HttpError(503, "Kontratat nuk janë vendosur ende. Ekzekuto `npm run contracts:deploy`.");
    return { institutionRegistry: i, credentialRegistry: c, verificationLog: v };
  }

  institutions(): Contract {
    return institutionRegistry(this.addresses().institutionRegistry, this.provider);
  }

  credentials(runner: Wallet | JsonRpcProvider = this.provider): Contract {
    return credentialRegistry(this.addresses().credentialRegistry, runner);
  }

  verifications(runner: Wallet | JsonRpcProvider = this.provider): Contract {
    return verificationLog(this.addresses().verificationLog, runner);
  }

  private queueFor(wallet: Wallet): Queue {
    let q = this.queues.get(wallet.address);
    if (!q) this.queues.set(wallet.address, (q = new Queue()));
    return q;
  }

  private async mined(tx: { wait: (c?: number, t?: number) => Promise<TransactionReceipt | null> }, what: string) {
    const receipt = await tx.wait(1, RECEIPT_TIMEOUT_MS);
    if (!receipt || receipt.status !== 1) throw new Error(`Transaksioni (${what}) dështoi`);
    return receipt;
  }

  /** Issues a credential from the issuer account, then reads it back and compares it. */
  issue(input: IssueInput): Promise<IssueResult> {
    return this.queueFor(this.issuer).run(async () => {
      const tx = await this.credentials(this.issuer).issueCredential(
        input.institutionId,
        input.studentIdHash,
        input.title,
        input.docHash,
        input.ipfsCid,
        input.expiresAt,
        TX,
      );
      await this.mined(tx, "issueCredential");
      return this.waitAndReadBack(tx.hash, input.docHash);
    });
  }

  /**
   * Waits for the transaction, finds its CredentialIssued event, re-reads the credential from the
   * contract and checks that the stored docHash, issuer and id are the ones that were sent.
   */
  async waitAndReadBack(txHash: string, docHash: string): Promise<IssueResult> {
    const receipt = await this.provider.waitForTransaction(txHash, 1, RECEIPT_TIMEOUT_MS);
    if (!receipt || receipt.status !== 1) throw new Error("Transaksioni i lëshimit nuk u gjet ose dështoi");

    const registry = this.credentials();
    const event = receipt.logs
      .filter((log) => log.address.toLowerCase() === this.addresses().credentialRegistry.toLowerCase())
      .map((log) => registry.interface.parseLog(log))
      .find((parsed) => parsed?.name === "CredentialIssued");
    if (!event) throw new Error("Ngjarja CredentialIssued mungon te transaksioni");

    const credentialId = Number(event.args.id);
    const credential = await readCredentialByDocHash(registry, docHash);
    if (
      !credential ||
      credential.id !== credentialId ||
      credential.docHash.toLowerCase() !== docHash.toLowerCase() ||
      credential.issuer !== this.issuer.address
    ) {
      throw new Error("Leximi pas lëshimit nuk përputhet me atë që u dërgua");
    }
    return {
      credentialId,
      credential,
      transactionHash: receipt.hash,
      blockNumber: receipt.blockNumber,
      blockHash: receipt.blockHash,
    };
  }

  /** Revokes from the issuer account and checks that the contract now reports Revoked. */
  revoke(credentialId: number | bigint, reason: string): Promise<TxResult & { revokedAt: number }> {
    return this.queueFor(this.issuer).run(async () => {
      const tx = await this.credentials(this.issuer).revokeCredential(credentialId, reason, TX);
      const receipt = await this.mined(tx, "revokeCredential");
      const credential = await readCredential(this.credentials(), credentialId);
      if (credential.revokedAt === 0) throw new Error("Revokimi nuk u pasqyrua në regjistër");
      return {
        transactionHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        blockHash: receipt.blockHash,
        revokedAt: credential.revokedAt,
      };
    });
  }

  /** Records a verification from the demo verifier account in VerificationLog. */
  recordVerification(credentialId: number | bigint, docHash: string): Promise<TxResult & { result: number }> {
    return this.queueFor(this.verifier).run(async () => {
      const log = this.verifications(this.verifier);
      const tx = await log.verifyCredential(credentialId, docHash, TX);
      const receipt = await this.mined(tx, "verifyCredential");
      const event = receipt.logs
        .map((l) => {
          try {
            return log.interface.parseLog(l);
          } catch {
            return null;
          }
        })
        .find((parsed) => parsed?.name === "CredentialVerified");
      return {
        transactionHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        blockHash: receipt.blockHash,
        result: event ? Number(event.args.result) : -1,
      };
    });
  }

  /** The institution of the issuer account with every seal key it ever registered. */
  async institutionOverview() {
    const registry = this.institutions();
    const credentials = this.credentials();
    const id: bigint = await registry.getIssuerInstitution(this.issuer.address);
    const [institution, added, totalIssued, totalRevoked] = await Promise.all([
      id === 0n ? Promise.resolve(null) : readInstitution(registry, id),
      id === 0n ? Promise.resolve([]) : registry.queryFilter(registry.filters.SealKeyAdded(id), 0),
      credentials.totalIssued() as Promise<bigint>,
      credentials.totalRevoked() as Promise<bigint>,
    ]);
    const keyIds = [...new Set(added.map((log) => ("args" in log ? String(log.args.keyId) : "")).filter(Boolean))];
    const sealKeys = await Promise.all(
      keyIds.map(async (keyId) => {
        const key = await readSealKey(registry, id, keyId);
        return {
          keyId,
          verificationMethod: institution?.did ? `${institution.did}#${keyId}` : keyId,
          publicKeyMultibase: p256ToMultikey(fromHex(key.publicKey)),
          addedAt: key.addedAt,
          revokedAt: key.revokedAt,
        };
      }),
    );
    return {
      institution: institution as ChainInstitution | null,
      sealKeys,
      totals: { issued: Number(totalIssued), revoked: Number(totalRevoked) },
    };
  }

  /**
   * What the Network page shows. Works before deploy too: then `deployed` is false and the
   * institution part is null.
   */
  async status() {
    const [block, validators, peers] = await Promise.all([
      this.provider.getBlock("latest"),
      this.provider.send("qbft_getValidatorsByBlockNumber", ["latest"]).catch(() => []) as Promise<string[]>,
      this.provider
        .send("net_peerCount", [])
        .then((v: string) => Number(v))
        .catch(() => null),
    ]);
    const deployed = Object.values(this.config.contracts).every(Boolean);
    const overview = deployed ? await this.institutionOverview() : null;
    return {
      chainId: this.config.chainId,
      consensus: "QBFT",
      client: "Hyperledger Besu",
      blockNumber: block?.number ?? 0,
      blockTime: block ? new Date(block.timestamp * 1000).toISOString() : null,
      validators,
      peers,
      deployed,
      contracts: this.config.contracts,
      accounts: {
        governor: this.governor.address,
        issuer: this.issuer.address,
        verifier: this.verifier.address,
      },
      institution: overview?.institution ?? null,
      sealKeys: overview?.sealKeys ?? [],
      totals: overview?.totals ?? { issued: 0, revoked: 0 },
    };
  }
}
