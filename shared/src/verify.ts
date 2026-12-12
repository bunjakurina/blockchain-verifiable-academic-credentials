// Verification of a diploma credential against the private chain. It runs in the verifier's
// browser: the only things it asks the network for are public contract reads (eth_call)
// and, optionally, the anchoring transaction's receipt.
import { type Contract, Interface, getBytes, type Provider } from "ethers";
import {
  type ChainConfig,
  type ChainRecord,
  type Institution,
  DIPLOMA_REGISTRY_ABI,
  REVOCATION_REASONS,
  RecordStatus,
  ZERO_HASH,
  diplomaRegistry,
  institutionRegistry,
  readInstitution,
  readRecord,
  readSealKey,
} from "./chain";
import { CRYPTOSUITE, verifyEcdsaJcsProof } from "./dataIntegrity";
import { importP256PublicKey } from "./p256";
import { type AnchorReceipt, type DiplomaCredential, VC_CONTEXT_V2, credentialDigest } from "./vc";

export type CheckState = "ok" | "fail" | "warn" | "skip";

export interface Check {
  id: string;
  label: string;
  state: CheckState;
  detail: string;
}

export type Verdict = "valid" | "revoked" | "invalid";

export interface VerificationResult {
  verdict: Verdict;
  digest?: string;
  checks: Check[];
  credential?: DiplomaCredential;
  record?: ChainRecord;
  institution?: Institution;
  anchoredAt?: string;
  revokedAt?: string;
  revocationReason?: string;
  replacedBy?: string;
  chain: ChainConfig;
}

const iso = (seconds: number) => new Date(seconds * 1000).toISOString();

/** "06.12.2026 14:05" in the viewer's local time. */
export function formatDateTime(value: string | number | Date): string {
  const d = new Date(value);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** "10.07.2026" from "2026-07-10". */
export function formatDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : isoDate;
}

export function short(hex: string, keep = 10): string {
  return hex.length > 2 * keep + 2 ? `${hex.slice(0, keep)}…${hex.slice(-6)}` : hex;
}

function formatProblems(vc: unknown): string[] {
  if (!vc || typeof vc !== "object" || Array.isArray(vc)) return ["nuk është objekt JSON"];
  const c = vc as Record<string, any>;
  const problems: string[] = [];
  if (!Array.isArray(c["@context"]) || c["@context"][0] !== VC_CONTEXT_V2) problems.push("@context nuk është VC 2.0");
  if (!Array.isArray(c.type) || !c.type.includes("VerifiableCredential")) problems.push("mungon tipi VerifiableCredential");
  const issuer = typeof c.issuer === "string" ? c.issuer : c.issuer?.id;
  if (typeof issuer !== "string" || !issuer.startsWith("did:")) problems.push("lëshuesi nuk është DID");
  if (!c.credentialSubject || typeof c.credentialSubject !== "object") problems.push("mungon credentialSubject");
  const p = c.proof;
  if (!p || typeof p !== "object") problems.push("mungon vula (proof)");
  else {
    if (p.type !== "DataIntegrityProof" || p.cryptosuite !== CRYPTOSUITE) problems.push(`vula nuk është ${CRYPTOSUITE}`);
    if (p.proofPurpose !== "assertionMethod") problems.push("proofPurpose duhet të jetë assertionMethod");
    if (typeof p.verificationMethod !== "string") problems.push("mungon verificationMethod");
    if (typeof p.proofValue !== "string" || !p.proofValue.startsWith("z")) problems.push("proofValue i pavlefshëm");
  }
  return problems;
}

const SIGNATURE_LABEL = "Vula elektronike (ECDSA P-256)";

/**
 * For a credential whose digest is not on chain: tells the verifier whether it was altered after
 * sealing (signature broken) or sealed but never anchored. Either way the verdict stays invalid.
 */
async function diagnoseUnanchored(vc: DiplomaCredential & Record<string, unknown>, institutions: Contract): Promise<[CheckState, string]> {
  try {
    const did = typeof vc.issuer === "string" ? (vc.issuer as string) : vc.issuer.id;
    const vm = vc.proof!.verificationMethod;
    const id = Number(await institutions.idOfDid(did));
    if (!id || !vm.startsWith(`${did}#`)) return ["skip", "Lëshuesi nuk është në regjistrin e konsorciumit, prandaj vula nuk mund të kontrollohet."];
    const key = await readSealKey(institutions, id, vm.slice(did.length + 1));
    if (key.addedAt === 0) return ["skip", "Çelësi i vulës nuk është i regjistruar në blockchain."];
    const ok = await verifyEcdsaJcsProof(vc, await importP256PublicKey(getBytes(key.publicKey))).catch(() => false);
    return [
      "fail",
      ok
        ? "Nënshkrimi është i saktë, por diploma nuk është regjistruar në blockchain. Mos e pranoni."
        : "Nënshkrimi nuk përputhet me përmbajtjen: dokumenti është ndryshuar pas vulosjes.",
    ];
  } catch {
    return ["skip", "Nuk u kontrollua."];
  }
}

function asReceipt(value: unknown): AnchorReceipt | undefined {
  const r = value as AnchorReceipt | undefined;
  return r && r.type === "KadisAnchorReceipt" && typeof r.digest === "string" ? r : undefined;
}

export async function verifyDiploma(
  input: { vc: unknown; receipt?: unknown },
  provider: Provider,
  chain: ChainConfig,
): Promise<VerificationResult> {
  const checks: Check[] = [];
  const result: VerificationResult = { verdict: "invalid", checks, chain };
  const add = (id: string, label: string, state: CheckState, detail: string) => {
    checks.push({ id, label, state, detail });
    return state;
  };

  // 1. Format
  const problems = formatProblems(input.vc);
  if (add("format", "Formati i kredencialit", problems.length ? "fail" : "ok", problems.length ? problems.join("; ") : `W3C VC 2.0 · DataIntegrityProof · ${CRYPTOSUITE}`) === "fail") {
    return result;
  }
  const vc = input.vc as DiplomaCredential & Record<string, unknown>;
  result.credential = vc;

  // 2. Digest (and the receipt, if one came with the credential)
  const digest = await credentialDigest(vc);
  result.digest = digest;
  const receipt = asReceipt(input.receipt);
  if (receipt && receipt.digest.toLowerCase() !== digest) {
    add("digest", "Gjurma kriptografike (SHA-256 e JCS)", "fail", `${short(digest)} nuk përputhet me dëftesën e ankorimit (${short(receipt.digest)}): të dhënat janë ndryshuar.`);
  } else {
    add("digest", "Gjurma kriptografike (SHA-256 e JCS)", "ok", receipt ? `${short(digest)}, e njëjtë me dëftesën e ankorimit` : short(digest));
  }

  // 3. Record on chain
  const diplomas = diplomaRegistry(chain.diplomaRegistry, provider);
  const institutions = institutionRegistry(chain.institutionRegistry, provider);
  const record = await readRecord(diplomas, digest);
  if (record.status === RecordStatus.None) {
    add("record", "Regjistrimi në blockchain-in KADIS", "fail", "Kjo gjurmë nuk gjendet në regjistër: diploma është ndryshuar ose nuk është lëshuar përmes KADIS.");
    add("signature", SIGNATURE_LABEL, ...(await diagnoseUnanchored(vc, institutions)));
    return result;
  }
  result.record = record;
  result.anchoredAt = iso(record.issuedAt);
  add("record", "Regjistrimi në blockchain-in KADIS", "ok", `Ankoruar më ${formatDateTime(result.anchoredAt)} nga llogaria ${short(record.issuer)}`);

  // 4. Institution
  const institution = await readInstitution(institutions, record.institutionId);
  result.institution = institution;
  const issuerDid = typeof vc.issuer === "string" ? (vc.issuer as string) : vc.issuer.id;
  let mandatoryOk = true;
  if (institution.did !== issuerDid) {
    mandatoryOk = false;
    add("institution", "Institucioni lëshues", "fail", `Diploma thotë ${issuerDid}, por regjistri e lidh gjurmën me ${institution.did}.`);
  } else if (!institution.active) {
    add("institution", "Institucioni lëshues", "warn", `${institution.name} (${institution.did}) është pezulluar pas lëshimit; diplomat e mëparshme mbeten të regjistruara.`);
  } else {
    add("institution", "Institucioni lëshues", "ok", `${institution.name} (${institution.did}), institucion i regjistruar në konsorcium`);
  }

  // 5. Seal key, taken from the chain rather than from the issuer's web server
  const vm = vc.proof!.verificationMethod;
  let publicKey: CryptoKey | undefined;
  if (!vm.startsWith(`${institution.did}#`)) {
    mandatoryOk = false;
    add("sealKey", "Çelësi i vulës", "fail", `Metoda ${vm} nuk i përket ${institution.did}.`);
  } else {
    const keyId = vm.slice(institution.did.length + 1);
    const key = await readSealKey(institutions, record.institutionId, keyId);
    if (key.addedAt === 0) {
      mandatoryOk = false;
      add("sealKey", "Çelësi i vulës", "fail", `Çelësi ${keyId} nuk është i regjistruar për këtë institucion.`);
    } else if (key.addedAt > record.issuedAt) {
      mandatoryOk = false;
      add("sealKey", "Çelësi i vulës", "fail", `Çelësi ${keyId} u regjistrua pas ankorimit të diplomës.`);
    } else if (key.revokedAt !== 0 && key.revokedAt <= record.issuedAt) {
      mandatoryOk = false;
      add("sealKey", "Çelësi i vulës", "fail", `Çelësi ${keyId} ishte tërhequr më ${formatDateTime(iso(key.revokedAt))}, para ankorimit.`);
    } else {
      publicKey = await importP256PublicKey(getBytes(key.publicKey));
      add(
        "sealKey",
        "Çelësi i vulës",
        key.revokedAt ? "warn" : "ok",
        key.revokedAt
          ? `${keyId}: u tërhoq më ${formatDateTime(iso(key.revokedAt))}, pas lëshimit të kësaj diplome, prandaj diploma mbetet e vlefshme.`
          : `${keyId} (P-256), i regjistruar në blockchain më ${formatDateTime(iso(key.addedAt))}`,
      );
    }
  }

  // 6. Signature
  if (publicKey) {
    let signatureOk = false;
    try {
      signatureOk = await verifyEcdsaJcsProof(vc, publicKey);
    } catch {
      signatureOk = false;
    }
    if (!signatureOk) mandatoryOk = false;
    add("signature", SIGNATURE_LABEL, signatureOk ? "ok" : "fail", signatureOk ? "Nënshkrimi është i saktë për përmbajtjen e plotë të diplomës" : "Nënshkrimi nuk përputhet me përmbajtjen.");
  } else {
    add("signature", SIGNATURE_LABEL, "skip", "Nuk u kontrollua sepse çelësi nuk u pranua.");
  }

  // 7. Status
  if (record.status === RecordStatus.Revoked) {
    result.revokedAt = iso(record.revokedAt);
    result.revocationReason = REVOCATION_REASONS[record.reason] ?? record.reason;
    if (record.replacedBy !== ZERO_HASH) result.replacedBy = record.replacedBy;
    add("status", "Statusi i diplomës", "fail", `E revokuar më ${formatDateTime(result.revokedAt)}: ${result.revocationReason}${result.replacedBy ? `. Zëvendësuar nga ${short(result.replacedBy)}` : ""}`);
  } else {
    add("status", "Statusi i diplomës", "ok", "Aktive, e parevokuar");
  }

  // 8. Anchoring transaction (optional: the receipt only adds detail)
  if (receipt?.transactionHash) {
    const tx = await provider.getTransactionReceipt(receipt.transactionHash);
    const topic = new Interface(DIPLOMA_REGISTRY_ABI).getEvent("DiplomaIssued")!.topicHash;
    const found =
      tx?.status === 1 &&
      tx.logs.some((l) => l.address.toLowerCase() === chain.diplomaRegistry.toLowerCase() && l.topics[0] === topic && l.topics[1] === digest);
    add(
      "transaction",
      "Transaksioni i ankorimit",
      found ? "ok" : "warn",
      found ? `${short(receipt.transactionHash)} në bllokun #${tx!.blockNumber}` : "Dëftesa nuk përputhet me transaksionin në zinxhir (regjistri më lart mbetet burimi i së vërtetës).",
    );
  }

  const digestOk = checks.find((c) => c.id === "digest")?.state === "ok";
  result.verdict = !mandatoryOk || !digestOk ? "invalid" : record.status === RecordStatus.Revoked ? "revoked" : "valid";
  return result;
}
