# KADIS · Kosovo Academic Diploma Information System

KADIS i lëshon diplomat e Universitetit të Prishtinës si **kredenciale të verifikueshme** (W3C VC 2.0). Çdo diplomë vuloset elektronikisht me çelësin P-256 të universitetit (`ecdsa-jcs-2019`), dhe gjurma e saj SHA-256 regjistrohet në një **blockchain privat me leje** (Hyperledger Besu, konsensus QBFT, 4 validatorë) përmes kontratave inteligjente. Kushdo mund ta verifikojë një diplomë duke skanuar kodin QR, pa llogari dhe pa i besuar një serveri të vetëm. I gjithë verifikimi bëhet në shfletuesin e verifikuesit.

> Ky është një projekt demonstrues me të dhëna **fiktive** (studentë, numra, vendime akreditimi). Nuk përdor asnjë shërbim të jashtëm blockchain.

| | |
|---|---|
| **Universiteti** | Universiteti i Prishtinës “Hasan Prishtina”, Fakulteti i Inxhinierisë Elektrike dhe Kompjuterike (FIEK) |
| **Programi** | Inxhinieri Kompjuterike dhe Softuerike – Master |
| **Lënda** | Teknologjitë Blockchain |
| **Profesori** | Prof. Dr. Vebi Neziri |
| **Studentët** | Shefket Bylygbashi, Rinor Ukshini, Rina Bunjaku |

## Arkitektura

```
SEMS ──(API key)──► Backend KADIS ──► PostgreSQL (të dhëna personale të enkriptuara me zarf)
                     │  rrjedha: referent → dekan → rektor
                     │  VC 2.0 → JCS → vula P-256 → SHA-256
                     ├──► DiplomaRegistry.issue(gjurma) ──► Besu QBFT (4 validatorë)
                     ├──► PDF me QR + diploma-vc.json + ankorimi.json ──► ruajtje një-herëshe
                     └──► kopje e enkriptuar (AES-128-GCM) për QR-në

Verifikuesi (shfletuesi) ── /v/<id>#k=<çelësi> ──► shkarkon kopjen e enkriptuar, e dekripton lokalisht,
                            rillogarit gjurmën, lexon kontratat (eth_call përmes portës RPC vetëm-lexim),
                            merr çelësin e vulës nga InstitutionRegistry dhe kontrollon nënshkrimin.
```

| Pjesa | Dosja | Teknologjia |
|---|---|---|
| Rrjeti privat | `chain/` | Hyperledger Besu, QBFT, listë e lejuar nyjesh dhe llogarish, gas falas |
| Kontratat | `contracts/` | Solidity 0.8.24, OpenZeppelin AccessControl, Hardhat |
| Kodi i përbashkët | `shared/` | JCS (RFC 8785), ecdsa-jcs-2019, kopja e QR-së, verifikuesi, punon në shfletues dhe Node |
| Backend | `backend/` | Fastify 5, PostgreSQL, ethers 6, pdf-lib |
| Frontend | `frontend/` | React 19, Vite, React Router |

### Kontratat inteligjente

- **InstitutionRegistry**: lista e besuar e konsorciumit. Për çdo institucion ruan DID-in, emrin, statusin, llogaritë që nënshkruajnë për të dhe **çelësat publikë të vulës** (P-256). Verifikuesi e merr çelësin e vulës nga zinxhiri, jo nga serveri i universitetit. E menaxhojnë qeverisësit (p.sh. MASHTI, AKA).
- **DiplomaRegistry**: një regjistrim për çdo diplomë, me çelës gjurmën SHA-256 të kredencialit të vulosur. Ruan institucionin, llogarinë lëshuese, kohën dhe statusin (aktive / e revokuar, me arsye dhe diplomën zëvendësuese). **Asnjë e dhënë personale.** Revokimin mund ta bëjë çdo llogari aktive e të njëjtit institucion, kështu që rrotullimi i çelësave nuk i bllokon diplomat e vjetra.

## Kërkesat

- Node.js 22 ose më i ri
- Docker Desktop (me Docker Compose)

## Nisja

```powershell
npm install
npm run setup              # krijon .env me çelësa të rinj dhe rrjetin QBFT në chain/network
npm run chain:up           # 4 validatorë Besu + PostgreSQL
npm run contracts:deploy   # vendos kontratat, regjistron UP, llogarinë lëshuese dhe çelësin e vulës
npm run dev                # backend në :3000 dhe frontend në http://localhost:5173
```

Pastaj hapni http://localhost:5173 → **Hyrja e stafit**. Llogaritë demo shfaqen te faqja e hyrjes; fjalëkalimi i tyre është te `.env`, si `KADIS_DEMO_PASSWORD`.

### Rrjedha demo

1. Hyni si **referent**, klikoni *Ngarko rastet demo nga SEMS*. Lidhësi i pranon pesë raste dhe refuzon dy: një me akreditim të skaduar dhe një me ECTS të pamjaftueshme.
2. Referenti hap një rast dhe e dërgon te dekani. Dilni dhe hyni si **dekan**, pastaj miratoni.
3. Hyni si **rektor** dhe klikoni *Mirato dhe lësho diplomën*. Backend-i e ndërton VC-në, e vulos, e ankoron në blockchain, e lexon sërish nga zinxhiri dhe e krahason, pastaj krijon PDF-në me kodin QR.
4. Klikoni *Hap verifikimin* ose skanoni QR-në. Shkarkoni PDF-në dhe ngarkojeni te **Verifiko**.
5. Si rektor, revokojeni diplomën. Verifikimi tani e tregon si të revokuar.

Rastet mund t'i dërgoni edhe si SEMS, nga terminali: `npm run sems:seed`.

### Konsola Web3 me MetaMask

Faqja **MetaMask** (`/web3`) i thërret kontratat drejtpërdrejt nga portofoli i përdoruesit. Çdo shkrim është transaksion që përdoruesi e nënshkruan vetë në MetaMask.

| Skeda | Kush | Funksionet e kontratave |
|---|---|---|
| Verifiko | Kushdo, pa transaksion | `getRecord`, `getInstitution` |
| Lësho / Revoko | Llogaria lëshuese e institucionit | `issue`, `revoke` |
| Qeverisja | Qeverisësi (`GOVERNOR_ROLE`) | `addInstitution`, `setInstitutionActive`, `addIssuer`, `removeIssuer` |
| Ngjarjet | Kushdo | lexon ngjarjet e të dyja kontratave |

Faqja i njeh rolet e llogarisë së lidhur dhe i shfaq gabimet e kontratës në shqip (p.sh. `NotAnActiveIssuer`). Gjurma e një dokumenti llogaritet në shfletues. Për një PDF ose JSON të KADIS-it është gjurma JCS e kredencialit. Për çdo skedar tjetër është SHA-256 e bajtëve. Dokumenti nuk dërgohet askund.

Adresat e kontratave për secilin rrjet faqja i merr nga `GET /api/public/deployments`.

### Deploy në Sepolia

1. Krijoni në MetaMask një llogari të re vetëm për teste dhe merrni SepoliaETH nga një faucet.
2. Te `.env` vendosni `SEPOLIA_DEPLOYER_KEY` (kjo llogari bëhet qeverisës) dhe, sipas dëshirës, `SEPOLIA_RPC_URL` dhe `SEPOLIA_ISSUER_ADDRESS` (llogaria lëshuese; bosh = e njëjta me deployer-in). Shihni `.env.example`.
3. `npm run contracts:deploy:sepolia`. Skripti vendos kontratat, regjistron UP, llogarinë lëshuese dhe çelësin e vulës, dhe shkruan `deployments/sepolia.json`. Ky skedar ruhet në repository, sepse përmban vetëm adresa publike.
4. Hapni `/web3`, klikoni *Kalo në Sepolia* dhe lëshoni, revokoni ose verifikoni kredenciale përmes MetaMask.

| Kontrata | Adresa në Sepolia |
|---|---|
| InstitutionRegistry | [`0xe7195c08713Ef485FEbe1c9655Ef5378E2F47424`](https://sepolia.etherscan.io/address/0xe7195c08713Ef485FEbe1c9655Ef5378E2F47424) |
| DiplomaRegistry | [`0xC7975c16F75C339cDf3b80c8B05eAE2c9dE87fd0`](https://sepolia.etherscan.io/address/0xC7975c16F75C339cDf3b80c8B05eAE2c9dE87fd0) |

Qeverisësi dhe llogaria lëshuese në Sepolia: `0xa8b9c05026fef6f4F82294d1De972c394453bC1D`. Institucioni #1 është UP (`did:web:uni-pr.edu`), me çelësin e vulës `seal-2026-1`.

### Testet

```powershell
npm test         # 6 teste të kodit të përbashkët (JCS, base58, P-256, vula, kopja) dhe 23 teste të kontratave (Hardhat)
npm run e2e      # e gjithë rrjedha kundrejt sistemit që po punon (rrjeti + backend)
npm run typecheck
```

## Siguria

- **Zinxhiri** mban vetëm gjurmë. Të dhënat personale ruhen në PostgreSQL, të enkriptuara me AES-256-GCM, me një çelës të veçantë (DEK) për çdo diplomë. DEK-u ruhet i mbështjellë me çelësin kryesor.
- **Kodi QR** përmban `…/v/<id>#k=<çelësi 128-bit>`. Shfletuesit nuk e dërgojnë kurrë pjesën pas `#`, prandaj portali shërben vetëm tekst të enkriptuar dhe nuk mund ta lexojë vetë.
- **Porta RPC** publike (`/rpc`) lejon vetëm lexime (`eth_call` vetëm ndaj kontratave të KADIS, receipts, blocks). Shkrimet në rrjet i lejon vetëm lista e llogarive të Besu: qeverisësi dhe llogaria lëshuese.
- **Ndarja e detyrave**: referenti, dekani dhe rektori kanë hapa të ndryshëm. Askush nuk mund ta miratojë rastin e vet dy herë.
- **Auditimi**: çdo veprim shkruhet në një regjistër ku çdo hyrje mban gjurmën e hyrjes paraprake. Tabela nuk lejon `UPDATE` ose `DELETE`.

### Çfarë ndryshon në prodhim

| Demo | Prodhim |
|---|---|
| Çelësi i vulës dhe çelësat e llogarive te `.env` | HSM (PKCS#11); llogaritë përmes Web3Signer + HSM |
| 4 validatorë në një kompjuter | Secili validator te një anëtar i konsorciumit (UP, MASHTI, AKA, universitet tjetër) |
| PDF me VC të bashkëngjitur | PDF/A-3 i plotë + vulë PAdES nga i njëjti HSM |
| Dosja `storage/` me skedarë vetëm-lexim | Ruajtje S3 me Object Lock (WORM) |
| Hyrje me fjalëkalim | SSO e universitetit + MFA për dekanin dhe rektorin |
| Çelësi kryesor i enkriptimit te `.env` | KMS/HSM |

## Probleme të njohura

**Docker Desktop rrëzohet në nisje** me mesazhin `initializing Inference manager` ose `Secrets Engine … The file cannot be accessed by the system`. Disa versione të Windows nuk i fshijnë dot socket-et që Docker ka lënë pas. Ekzekutoni:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\docker-desktop-fix.ps1
```

**Rrjeti nga e para**: `npm run chain:reset` fshin të dhënat e zinxhirit dhe të bazës. Pastaj ekzekutoni `npm run chain:up` dhe `KADIS_REDEPLOY=1` + `npm run contracts:deploy`.

**Verifikimi nga telefoni**: nisni frontend-in me `npm run frontend -- --host` dhe vendosni te `.env` `KADIS_PUBLIC_URL=http://<IP-ja e kompjuterit>:5173` para se të lëshoni diploma.
