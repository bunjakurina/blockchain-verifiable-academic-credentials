// Writes to the private chain: anchoring and revocation through DiplomaRegistry.
// Transactions are legacy type 0 with gasPrice 0 (the QBFT network has free gas and only
// allow-listed accounts may send). Writes go through one queue so nonces never collide.
import { JsonRpcProvider, Network, Wallet, encodeBytes32String, type Contract } from "ethers";
import {
  RecordStatus,
  ZERO_HASH,
  diplomaRegistry,
  institutionRegistry,
  readInstitution,
  readRecord,
  readSealKey,
  type AnchorReceipt,
  type ChainRecord,
} from "@academic/shared";
import type { Deployment } from "./config";

const TX = { type: 0, gasPrice: 0n } as const;

export class ChainService {
  readonly provider: JsonRpcProvider;
  readonly wallet: Wallet;
  readonly diplomas: Contract;
  readonly institutions: Contract;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    readonly deployment: Deployment,
    rpcUrl: string,
    issuerKey: string,
  ) {
    const network = Network.from(deployment.chainId);
    this.provider = new JsonRpcProvider(rpcUrl, network, { staticNetwork: network, pollingInterval: 500 });
    this.wallet = new Wallet(issuerKey, this.provider);
    if (this.wallet.address !== deployment.issuer) {
      throw new Error(`KADIS_ISSUER_KEY (${this.wallet.address}) nuk është llogaria e regjistruar në kontratë (${deployment.issuer})`);
    }
    this.diplomas = diplomaRegistry(deployment.diplomaRegistry, this.wallet);
    this.institutions = institutionRegistry(deployment.institutionRegistry, this.provider);
  }

  private serialize<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  getRecord(digest: string): Promise<ChainRecord> {
    return readRecord(this.diplomas, digest);
  }

  private async receiptFor(digest: string, txHash: string, blockNumber: number, blockHash: string, record: ChainRecord): Promise<AnchorReceipt> {
    return {
      type: "KadisAnchorReceipt",
      version: 1,
      chainId: this.deployment.chainId,
      registry: this.deployment.diplomaRegistry,
      digest,
      transactionHash: txHash,
      blockNumber,
      blockHash,
      anchoredAt: new Date(record.issuedAt * 1000).toISOString(),
      institutionId: record.institutionId,
      issuerAccount: record.issuer,
    };
  }

  /**
   * Records the digest on chain, then reads the record back and compares it.
   * Idempotent: if the digest is already ours (an earlier attempt), it returns that receipt.
   */
  anchor(digest: string): Promise<AnchorReceipt> {
    return this.serialize(async () => {
      const existing = await this.getRecord(digest);
      if (existing.status !== RecordStatus.None) {
        if (existing.issuer !== this.wallet.address) throw new Error("Kjo gjurmë është regjistruar nga një llogari tjetër");
        const logs = await this.diplomas.queryFilter(this.diplomas.filters.DiplomaIssued(digest), this.deployment.deployedAtBlock);
        if (!logs.length) throw new Error("Regjistrimi ekziston, por ngjarja DiplomaIssued nuk u gjet");
        const log = logs[0];
        return this.receiptFor(digest, log.transactionHash, log.blockNumber, log.blockHash, existing);
      }
      const tx = await this.diplomas.issue(digest, TX);
      const receipt = await tx.wait(1, 60_000);
      if (!receipt || receipt.status !== 1) throw new Error("Transaksioni i ankorimit dështoi");
      const record = await this.getRecord(digest);
      if (record.status !== RecordStatus.Active || record.institutionId !== this.deployment.institutionId || record.issuer !== this.wallet.address) {
        throw new Error("Leximi pas ankorimit nuk përputhet me atë që u dërgua");
      }
      return this.receiptFor(digest, receipt.hash, receipt.blockNumber, receipt.blockHash, record);
    });
  }

  revoke(digest: string, reason: string, replacedBy?: string): Promise<{ transactionHash: string; blockNumber: number; revokedAt: string }> {
    return this.serialize(async () => {
      const tx = await this.diplomas.revoke(digest, encodeBytes32String(reason), replacedBy ?? ZERO_HASH, TX);
      const receipt = await tx.wait(1, 60_000);
      if (!receipt || receipt.status !== 1) throw new Error("Transaksioni i revokimit dështoi");
      const record = await this.getRecord(digest);
      if (record.status !== RecordStatus.Revoked) throw new Error("Revokimi nuk u pasqyrua në regjistër");
      return { transactionHash: receipt.hash, blockNumber: receipt.blockNumber, revokedAt: new Date(record.revokedAt * 1000).toISOString() };
    });
  }

  async status() {
    const d = this.deployment;
    const [block, validators, peers, totalIssued, totalRevoked, institution, sealKey] = await Promise.all([
      this.provider.getBlock("latest"),
      this.provider.send("qbft_getValidatorsByBlockNumber", ["latest"]).catch(() => []) as Promise<string[]>,
      this.provider.send("net_peerCount", []).then((v: string) => Number(v)).catch(() => null),
      this.diplomas.totalIssued() as Promise<bigint>,
      this.diplomas.totalRevoked() as Promise<bigint>,
      readInstitution(this.institutions, d.institutionId),
      readSealKey(this.institutions, d.institutionId, d.sealKeyId),
    ]);
    return {
      chainId: d.chainId,
      consensus: "QBFT",
      client: "Hyperledger Besu",
      blockNumber: block?.number ?? 0,
      blockTime: block ? new Date(block.timestamp * 1000).toISOString() : null,
      validators,
      peers,
      contracts: { diplomaRegistry: d.diplomaRegistry, institutionRegistry: d.institutionRegistry, deployedAtBlock: d.deployedAtBlock },
      totals: { issued: Number(totalIssued), revoked: Number(totalRevoked) },
      institution,
      issuerAccount: this.wallet.address,
      sealKey: { id: d.sealKeyId, ...sealKey },
    };
  }
}
