import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { decodeBytes32String, encodeBytes32String, getAddress, isAddress, isHexString, type ContractTransactionResponse, type LogDescription } from "ethers";
import { REVOCATION_REASONS, RecordStatus, ZERO_HASH } from "@kadis/shared";
import { fmtDateTime, shortHex } from "../labels";
import {
  SEPOLIA_CHAIN_ID,
  addKadisNetwork,
  browserProvider,
  connectWallet,
  contractsFor,
  describeError,
  documentDigest,
  explorerAddress,
  explorerTx,
  injected,
  loadDeployments,
  networkName,
  switchToSepolia,
  type Deployment,
  type DocumentDigest,
} from "../wallet";

type Tab = "verify" | "issue" | "govern" | "events";

interface Roles {
  governor: boolean;
  institutionId: number;
  institutionActive: boolean;
  institutionName: string | null;
}

interface TxState {
  kind: "pending" | "ok" | "bad";
  text: string;
  hash?: string;
}

interface RecordView {
  digest: string;
  status: RecordStatus;
  institutionId: number;
  institutionName: string | null;
  issuer: string;
  issuedAt: number;
  revokedAt: number;
  reason: string;
  replacedBy: string;
}

interface ChainEvent {
  name: string;
  block: number;
  tx: string;
  args: string;
}

const KIND_LABEL: Record<DocumentDigest["kind"], string> = {
  "kadis-pdf": "diplomë PDF e KADIS (gjurma e kredencialit të vulosur)",
  "vc-json": "kredencial JSON (gjurma JCS)",
  file: "skedar (SHA-256 e bajtëve)",
};

function reasonText(hex: string): string {
  try {
    const raw = hex === ZERO_HASH ? "" : decodeBytes32String(hex);
    return REVOCATION_REASONS[raw] ?? raw;
  } catch {
    return hex;
  }
}

/** The dApp side of KADIS: every contract call goes through the user's MetaMask. */
export function Web3() {
  const [deployments, setDeployments] = useState<Deployment[] | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [roles, setRoles] = useState<Roles | null>(null);
  const [tab, setTab] = useState<Tab>("verify");
  const [error, setError] = useState<string | null>(null);
  const hasWallet = !!injected();

  const deployment = useMemo(() => deployments?.find((d) => d.chainId === chainId) ?? null, [deployments, chainId]);

  useEffect(() => {
    loadDeployments().then(setDeployments, (e: Error) => setError(e.message));
  }, []);

  const refreshWallet = useCallback(async () => {
    const eth = injected();
    if (!eth) return;
    const [accounts, chain] = await Promise.all([
      eth.request({ method: "eth_accounts" }) as Promise<string[]>,
      eth.request({ method: "eth_chainId" }) as Promise<string>,
    ]);
    setAccount(accounts[0] ? getAddress(accounts[0]) : null);
    setChainId(Number(chain));
  }, []);

  useEffect(() => {
    const eth = injected();
    if (!eth) return;
    void refreshWallet();
    const onChange = () => void refreshWallet();
    eth.on?.("accountsChanged", onChange);
    eth.on?.("chainChanged", onChange);
    return () => {
      eth.removeListener?.("accountsChanged", onChange);
      eth.removeListener?.("chainChanged", onChange);
    };
  }, [refreshWallet]);

  const refreshRoles = useCallback(async () => {
    setRoles(null);
    if (!account || !deployment) return;
    try {
      const { institutions } = contractsFor(deployment, browserProvider());
      const [role, id] = await Promise.all([institutions.GOVERNOR_ROLE(), institutions.institutionOf(account)]);
      const governor: boolean = await institutions.hasRole(role, account);
      let institutionActive = false;
      let institutionName: string | null = null;
      if (Number(id) !== 0) {
        const inst = await institutions.getInstitution(id);
        institutionActive = inst.active;
        institutionName = inst.name;
      }
      setRoles({ governor, institutionId: Number(id), institutionActive, institutionName });
    } catch (e) {
      setError(describeError(e));
    }
  }, [account, deployment]);

  useEffect(() => {
    void refreshRoles();
  }, [refreshRoles]);

  async function guard(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      await refreshWallet();
    } catch (e) {
      setError(describeError(e));
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Konsola Web3 · MetaMask</h1>
          <p className="muted">
            Ndërveprim i drejtpërdrejtë me kontratat <span className="mono">InstitutionRegistry</span> dhe <span className="mono">DiplomaRegistry</span>{" "}
            përmes portofolit tuaj. Çdo shkrim është transaksion që e nënshkruani vetë në MetaMask; dokumenti mbetet jashtë zinxhirit, në zinxhir shkon vetëm gjurma SHA-256.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-bad">{error}</div>}

      <div className="card">
        <h3>Portofoli</h3>
        {!hasWallet ? (
          <div className="alert alert-warn" style={{ marginBottom: 0 }}>
            MetaMask nuk u gjet në këtë shfletues. Instalojeni nga <a href="https://metamask.io/download/" target="_blank" rel="noreferrer">metamask.io</a> dhe rifreskoni faqen.
          </div>
        ) : (
          <>
            <dl className="kv small">
              <dt>Llogaria</dt>
              <dd className="mono">{account ?? <span className="muted">e palidhur</span>}</dd>
              <dt>Rrjeti</dt>
              <dd>
                {networkName(chainId)}
                {deployment ? <span className="badge tone-ok" style={{ marginLeft: 8 }}>kontratat u gjetën</span> : chainId && <span className="badge tone-warn" style={{ marginLeft: 8 }}>pa kontrata KADIS</span>}
              </dd>
              {deployment && (
                <>
                  <dt>InstitutionRegistry</dt>
                  <dd className="mono"><AddressLink chainId={chainId} address={deployment.institutionRegistry} /></dd>
                  <dt>DiplomaRegistry</dt>
                  <dd className="mono"><AddressLink chainId={chainId} address={deployment.diplomaRegistry} /></dd>
                </>
              )}
              {account && deployment && (
                <>
                  <dt>Rolet</dt>
                  <dd className="actions" style={{ gap: 6 }}>
                    {!roles && <span className="muted">po lexohen…</span>}
                    {roles?.governor && <span className="badge tone-info">Qeverisës i konsorciumit</span>}
                    {roles && roles.institutionId !== 0 && (
                      <span className={`badge ${roles.institutionActive ? "tone-ok" : "tone-bad"}`}>
                        Lëshues · {roles.institutionName} (#{roles.institutionId}){roles.institutionActive ? "" : " · pezulluar"}
                      </span>
                    )}
                    {roles && <span className="badge tone-neutral">Verifikues publik</span>}
                  </dd>
                </>
              )}
            </dl>
            <div className="actions" style={{ marginTop: 14 }}>
              {!account && (
                <button className="btn btn-primary" onClick={() => guard(connectWallet)}>
                  Lidhu me MetaMask
                </button>
              )}
              {chainId !== SEPOLIA_CHAIN_ID && (
                <button className="btn btn-ghost" onClick={() => guard(switchToSepolia)}>
                  Kalo në Sepolia
                </button>
              )}
              {chainId !== 38383 && (
                <button className="btn btn-ghost" onClick={() => guard(addKadisNetwork)}>
                  Shto rrjetin lokal KADIS
                </button>
              )}
            </div>
            {deployments && chainId && !deployment && (
              <p className="muted small" style={{ marginBottom: 0 }}>
                Backend-i njeh kontrata në: {deployments.map((d) => networkName(d.chainId)).join(", ") || "asnjë rrjet"}. Për Sepolia ekzekutoni{" "}
                <span className="mono">npm run contracts:deploy:sepolia</span>.
              </p>
            )}
          </>
        )}
      </div>

      {deployment && (
        <>
          <div className="tabs">
            {(
              [
                ["verify", "Verifiko"],
                ["issue", "Lësho / Revoko"],
                ["govern", "Qeverisja"],
                ["events", "Ngjarjet"],
              ] as [Tab, string][]
            ).map(([key, label]) => (
              <button key={key} className={`tab ${tab === key ? "active" : ""}`} onClick={() => setTab(key)}>
                {label}
              </button>
            ))}
          </div>
          {tab === "verify" && <VerifyPanel deployment={deployment} />}
          {tab === "issue" && <IssuePanel deployment={deployment} chainId={chainId} account={account} roles={roles} />}
          {tab === "govern" && <GovernPanel deployment={deployment} chainId={chainId} account={account} roles={roles} onChange={refreshRoles} />}
          {tab === "events" && <EventsPanel deployment={deployment} chainId={chainId} />}
        </>
      )}
    </>
  );
}

function AddressLink({ chainId, address }: { chainId: number | null; address: string }) {
  const url = explorerAddress(chainId, address);
  return url ? <a href={url} target="_blank" rel="noreferrer">{address}</a> : <>{address}</>;
}

function TxBox({ tx, chainId }: { tx: TxState | null; chainId: number | null }) {
  if (!tx) return null;
  const url = tx.hash ? explorerTx(chainId, tx.hash) : null;
  const tone = tx.kind === "ok" ? "alert-ok" : tx.kind === "bad" ? "alert-bad" : "alert-info";
  return (
    <div className={`alert ${tone}`} style={{ marginTop: 12, marginBottom: 0 }}>
      {tx.text}
      {tx.hash && (
        <div className="mono small" style={{ marginTop: 4 }}>
          tx {url ? <a href={url} target="_blank" rel="noreferrer">{tx.hash}</a> : tx.hash}
        </div>
      )}
    </div>
  );
}

/** Sends a transaction through MetaMask and reports each stage. */
function useTx() {
  const [tx, setTx] = useState<TxState | null>(null);
  const [busy, setBusy] = useState(false);
  async function send(label: string, call: () => Promise<ContractTransactionResponse>, after?: () => void) {
    setBusy(true);
    setTx({ kind: "pending", text: "Konfirmoni transaksionin në MetaMask…" });
    try {
      const sent = await call();
      setTx({ kind: "pending", text: `${label}: transaksioni u dërgua, po pritet blloku…`, hash: sent.hash });
      const receipt = await sent.wait();
      setTx({ kind: "ok", text: `${label}: u konfirmua në bllokun #${receipt?.blockNumber}.`, hash: sent.hash });
      after?.();
    } catch (e) {
      setTx({ kind: "bad", text: describeError(e) });
    } finally {
      setBusy(false);
    }
  }
  return { tx, busy, send };
}

async function signerContracts(d: Deployment) {
  const signer = await browserProvider().getSigner();
  return contractsFor(d, signer);
}

function DigestInput({ value, onChange, label }: { value: string; onChange: (v: string, info?: DocumentDigest) => void; label: string }) {
  const [info, setInfo] = useState<DocumentDigest | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  return (
    <>
      <label className="field">
        {label}
        <input
          type="file"
          accept=".pdf,.json,application/pdf,application/json,*/*"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setFileError(null);
            try {
              const d = await documentDigest(file);
              setInfo(d);
              onChange(d.digest, d);
            } catch (err) {
              setFileError((err as Error).message);
            }
          }}
        />
      </label>
      <label className="field">
        ose gjurma SHA-256 (0x…)
        <input
          className="mono"
          value={value}
          placeholder="0x…"
          onChange={(e) => {
            setInfo(null);
            onChange(e.target.value.trim());
          }}
        />
      </label>
      {info && <p className="muted small">Lloji: {KIND_LABEL[info.kind]}</p>}
      {fileError && <div className="alert alert-bad">{fileError}</div>}
    </>
  );
}

const isDigest = (v: string) => isHexString(v, 32);

function VerifyPanel({ deployment }: { deployment: Deployment }) {
  const [digest, setDigest] = useState("");
  const [record, setRecord] = useState<RecordView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function check(value = digest) {
    if (!isDigest(value)) return;
    setBusy(true);
    setError(null);
    setRecord(null);
    try {
      const { diplomas, institutions } = contractsFor(deployment, browserProvider());
      const r = await diplomas.getRecord(value);
      const status = Number(r.status) as RecordStatus;
      let institutionName: string | null = null;
      if (status !== RecordStatus.None) institutionName = (await institutions.getInstitution(r.institutionId)).name;
      setRecord({
        digest: value,
        status,
        institutionId: Number(r.institutionId),
        institutionName,
        issuer: r.issuer,
        issuedAt: Number(r.issuedAt),
        revokedAt: Number(r.revokedAt),
        reason: reasonText(r.reason),
        replacedBy: r.replacedBy,
      });
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-2">
      <div className="card">
        <h3>Verifiko një kredencial</h3>
        <p className="muted small">
          Ngarkoni diplomën (PDF ose JSON) ose ngjitni gjurmën. Gjurma llogaritet në shfletues dhe kërkohet në <span className="mono">DiplomaRegistry</span>; leximi nuk kërkon
          transaksion.
        </p>
        <DigestInput
          label="Dokumenti"
          value={digest}
          onChange={(v) => {
            setDigest(v);
            if (isDigest(v)) void check(v);
          }}
        />
        <button className="btn btn-primary" disabled={!isDigest(digest) || busy} onClick={() => check()}>
          {busy ? "Po lexohet…" : "Kontrollo në zinxhir"}
        </button>
        {error && <div className="alert alert-bad" style={{ marginTop: 12 }}>{error}</div>}
      </div>
      <div className="card">
        <h3>Rezultati</h3>
        {!record ? (
          <p className="muted">Asnjë kontroll ende.</p>
        ) : record.status === RecordStatus.None ? (
          <div className="alert alert-bad" style={{ marginBottom: 0 }}>
            <strong>E panjohur.</strong> Kjo gjurmë nuk është regjistruar. Dokumenti nuk është lëshuar nga një institucion i autorizuar, ose është ndryshuar.
          </div>
        ) : (
          <>
            {record.status === RecordStatus.Active ? (
              <div className="alert alert-ok">
                <strong>E vlefshme.</strong> Kredenciali është regjistruar dhe nuk është revokuar.
              </div>
            ) : (
              <div className="alert alert-bad">
                <strong>E revokuar · e pavlefshme.</strong> Arsyeja: {record.reason || "–"}
              </div>
            )}
            <dl className="kv small">
              <dt>Gjurma</dt>
              <dd className="mono">{shortHex(record.digest, 14)}</dd>
              <dt>Institucioni</dt>
              <dd>{record.institutionName} (#{record.institutionId})</dd>
              <dt>Llogaria lëshuese</dt>
              <dd className="mono">{record.issuer}</dd>
              <dt>Lëshuar më</dt>
              <dd>{fmtDateTime(record.issuedAt * 1000)}</dd>
              {record.status === RecordStatus.Revoked && (
                <>
                  <dt>Revokuar më</dt>
                  <dd>{fmtDateTime(record.revokedAt * 1000)}</dd>
                  {record.replacedBy !== ZERO_HASH && (
                    <>
                      <dt>Zëvendësuar nga</dt>
                      <dd className="mono">{shortHex(record.replacedBy, 14)}</dd>
                    </>
                  )}
                </>
              )}
            </dl>
          </>
        )}
      </div>
    </div>
  );
}

function RoleNote({ ok, children }: { ok: boolean; children: ReactNode }) {
  return ok ? null : <div className="alert alert-warn">{children}</div>;
}

function IssuePanel({ deployment, chainId, account, roles }: { deployment: Deployment; chainId: number | null; account: string | null; roles: Roles | null }) {
  const [digest, setDigest] = useState("");
  const [revokeDigest, setRevokeDigest] = useState("");
  const [reason, setReason] = useState("data-error");
  const [replacedBy, setReplacedBy] = useState("");
  const issue = useTx();
  const revoke = useTx();
  const canIssue = !!roles && roles.institutionId !== 0 && roles.institutionActive;

  return (
    <>
      <RoleNote ok={!account || canIssue}>
        Llogaria e lidhur nuk është lëshuese aktive. Kontrata do ta refuzojë transaksionin (<span className="mono">NotAnActiveIssuer</span>). Lidhuni me llogarinë lëshuese ose
        kërkojini qeverisësit ta shtojë.
      </RoleNote>
      <div className="grid grid-2">
        <div className="card">
          <h3>Lësho kredencial</h3>
          <p className="muted small">PDF-ja mbetet te ju ose te backend-i; në zinxhir regjistrohet vetëm gjurma, institucioni, llogaria dhe koha.</p>
          <DigestInput label="Dokumenti që lëshohet" value={digest} onChange={setDigest} />
          <button
            className="btn btn-primary"
            disabled={!account || !isDigest(digest) || issue.busy}
            onClick={() => issue.send("Lëshimi", async () => (await signerContracts(deployment)).diplomas.issue(digest))}
          >
            Lësho (issue)
          </button>
          <TxBox tx={issue.tx} chainId={chainId} />
        </div>
        <div className="card">
          <h3>Revoko kredencial</h3>
          <p className="muted small">Pas revokimit, çdo verifikim e tregon kredencialin si të pavlefshëm. Historia e lëshimit nuk fshihet.</p>
          <DigestInput label="Dokumenti që revokohet" value={revokeDigest} onChange={setRevokeDigest} />
          <label className="field">
            Arsyeja
            <select value={reason} onChange={(e) => setReason(e.target.value)}>
              {Object.entries(REVOCATION_REASONS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Zëvendësuar nga (gjurma e diplomës së korrigjuar, opsionale)
            <input className="mono" value={replacedBy} placeholder="0x…" onChange={(e) => setReplacedBy(e.target.value.trim())} />
          </label>
          <button
            className="btn btn-danger"
            disabled={!account || !isDigest(revokeDigest) || (replacedBy !== "" && !isDigest(replacedBy)) || revoke.busy}
            onClick={() =>
              revoke.send("Revokimi", async () =>
                (await signerContracts(deployment)).diplomas.revoke(revokeDigest, encodeBytes32String(reason), replacedBy || ZERO_HASH),
              )
            }
          >
            Revoko
          </button>
          <TxBox tx={revoke.tx} chainId={chainId} />
        </div>
      </div>
    </>
  );
}

interface InstitutionRow {
  id: number;
  did: string;
  name: string;
  active: boolean;
  registeredAt: number;
}

function GovernPanel({
  deployment,
  chainId,
  account,
  roles,
  onChange,
}: {
  deployment: Deployment;
  chainId: number | null;
  account: string | null;
  roles: Roles | null;
  onChange: () => void;
}) {
  const [list, setList] = useState<InstitutionRow[] | null>(null);
  const [did, setDid] = useState("");
  const [name, setName] = useState("");
  const [issuerId, setIssuerId] = useState("1");
  const [issuerAddr, setIssuerAddr] = useState("");
  const add = useTx();
  const issuer = useTx();
  const status = useTx();

  const load = useCallback(async () => {
    const { institutions } = contractsFor(deployment, browserProvider());
    const count = Number(await institutions.institutionCount());
    const rows: InstitutionRow[] = [];
    for (let id = 1; id <= count; id++) {
      const i = await institutions.getInstitution(id);
      rows.push({ id, did: i.did, name: i.name, active: i.active, registeredAt: Number(i.registeredAt) });
    }
    setList(rows);
  }, [deployment]);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = () => {
    void load();
    onChange();
  };

  return (
    <>
      <RoleNote ok={!account || !!roles?.governor}>
        Llogaria e lidhur nuk ka rolin <span className="mono">GOVERNOR_ROLE</span>. Kontrata i refuzon këto veprime (<span className="mono">AccessControlUnauthorizedAccount</span>).
      </RoleNote>
      <div className="card">
        <h3>Institucionet në regjistër</h3>
        {!list ? (
          <p className="muted">Po lexohen…</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Emri</th>
                  <th>DID</th>
                  <th>Regjistruar</th>
                  <th>Statusi</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((i) => (
                  <tr key={i.id}>
                    <td>{i.id}</td>
                    <td>{i.name}</td>
                    <td className="mono small">{i.did}</td>
                    <td className="small">{fmtDateTime(i.registeredAt * 1000)}</td>
                    <td>{i.active ? <span className="badge tone-ok">Aktiv</span> : <span className="badge tone-bad">Pezulluar</span>}</td>
                    <td>
                      <button
                        className={`btn btn-sm ${i.active ? "btn-ghost" : "btn-primary"}`}
                        disabled={!account || status.busy}
                        onClick={() =>
                          status.send(i.active ? "Pezullimi" : "Rikthimi", async () => (await signerContracts(deployment)).institutions.setInstitutionActive(i.id, !i.active), refresh)
                        }
                      >
                        {i.active ? "Pezullo" : "Riaktivizo"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <TxBox tx={status.tx} chainId={chainId} />
      </div>
      <div className="grid grid-2">
        <div className="card">
          <h3>Shto institucion</h3>
          <label className="field">
            DID
            <input className="mono" value={did} placeholder="did:web:uni-prizren.com" onChange={(e) => setDid(e.target.value)} />
          </label>
          <label className="field">
            Emri
            <input value={name} placeholder="Universiteti i Prizrenit" onChange={(e) => setName(e.target.value)} />
          </label>
          <button
            className="btn btn-primary"
            disabled={!account || !did.trim() || !name.trim() || add.busy}
            onClick={() => add.send("Shtimi i institucionit", async () => (await signerContracts(deployment)).institutions.addInstitution(did.trim(), name.trim()), refresh)}
          >
            Shto institucionin
          </button>
          <TxBox tx={add.tx} chainId={chainId} />
        </div>
        <div className="card">
          <h3>Llogaritë lëshuese</h3>
          <label className="field">
            Institucioni
            <select value={issuerId} onChange={(e) => setIssuerId(e.target.value)}>
              {(list ?? []).map((i) => (
                <option key={i.id} value={i.id}>
                  #{i.id} {i.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Adresa
            <input className="mono" value={issuerAddr} placeholder="0x…" onChange={(e) => setIssuerAddr(e.target.value.trim())} />
          </label>
          <div className="actions">
            <button
              className="btn btn-primary"
              disabled={!account || !isAddress(issuerAddr) || issuer.busy}
              onClick={() => issuer.send("Shtimi i lëshuesit", async () => (await signerContracts(deployment)).institutions.addIssuer(Number(issuerId), issuerAddr), refresh)}
            >
              Shto lëshues
            </button>
            <button
              className="btn btn-ghost"
              disabled={!account || !isAddress(issuerAddr) || issuer.busy}
              onClick={() => issuer.send("Heqja e lëshuesit", async () => (await signerContracts(deployment)).institutions.removeIssuer(issuerAddr), refresh)}
            >
              Hiq lëshuesin
            </button>
          </div>
          <TxBox tx={issuer.tx} chainId={chainId} />
        </div>
      </div>
    </>
  );
}

const EVENT_LIMIT = 50;
const LOG_WINDOW = 5000;
const MAX_WINDOWS = 60;

function formatArgs(log: LogDescription): string {
  const names = log.fragment.inputs.map((i) => i.name);
  return names
    .map((n, idx) => {
      const v = log.args[idx];
      const text = typeof v === "string" && v.startsWith("0x") && v.length > 20 ? shortHex(v, 8) : String(v);
      return `${n}=${n === "reason" && typeof v === "string" ? reasonText(v) || "–" : text}`;
    })
    .join(" · ");
}

function EventsPanel({ deployment, chainId }: { deployment: Deployment; chainId: number | null }) {
  const [events, setEvents] = useState<ChainEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const provider = browserProvider();
      const { institutions, diplomas } = contractsFor(deployment, provider);
      const byAddress = new Map([
        [deployment.institutionRegistry.toLowerCase(), institutions.interface],
        [deployment.diplomaRegistry.toLowerCase(), diplomas.interface],
      ]);
      // Nodes cap eth_getLogs ranges (Besu: 5000 blocks), so read backwards in windows
      // until enough events are found or the deployment block is reached.
      const latest = await provider.getBlockNumber();
      const found: ChainEvent[] = [];
      for (let to = latest, rounds = 0; to >= deployment.deployedAtBlock && found.length < EVENT_LIMIT && rounds < MAX_WINDOWS; rounds++) {
        const from = Math.max(deployment.deployedAtBlock, to - LOG_WINDOW + 1);
        const logs = await provider.getLogs({ address: [...byAddress.keys()], fromBlock: from, toBlock: to });
        for (const log of logs.reverse()) {
          const parsed = byAddress.get(log.address.toLowerCase())?.parseLog(log);
          if (parsed) found.push({ name: parsed.name, block: log.blockNumber, tx: log.transactionHash, args: formatArgs(parsed) });
        }
        to = from - 1;
      }
      setEvents(found.slice(0, EVENT_LIMIT));
    } catch (e) {
      setError(describeError(e));
    }
  }, [deployment]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="card">
      <div className="actions" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <h3 style={{ margin: 0 }}>Ngjarjet e kontratave (deri në {EVENT_LIMIT} të fundit)</h3>
        <button className="btn btn-ghost btn-sm" onClick={() => void load()}>
          Rifresko
        </button>
      </div>
      {error && <div className="alert alert-bad">{error}</div>}
      {!events ? (
        <p className="muted">Po lexohen…</p>
      ) : events.length === 0 ? (
        <p className="muted">Asnjë ngjarje.</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Blloku</th>
                <th>Ngjarja</th>
                <th>Të dhënat</th>
                <th>Transaksioni</th>
              </tr>
            </thead>
            <tbody>
              {events.map((e, i) => {
                const url = explorerTx(chainId, e.tx);
                return (
                  <tr key={`${e.tx}-${i}`}>
                    <td>#{e.block}</td>
                    <td>
                      <span className={`badge ${e.name === "DiplomaRevoked" || e.name.endsWith("Removed") || e.name.endsWith("Revoked") ? "tone-bad" : "tone-info"}`}>{e.name}</span>
                    </td>
                    <td className="mono small">{e.args}</td>
                    <td className="mono small">{url ? <a href={url} target="_blank" rel="noreferrer">{shortHex(e.tx, 8)}</a> : shortHex(e.tx, 8)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
