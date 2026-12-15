# KADIS · Kosovo Academic Diploma Information System

![Solidity](https://img.shields.io/badge/Solidity-0.8.24-363636?logo=solidity)
![Hardhat](https://img.shields.io/badge/Hardhat-2.29-f2c94c)
![Hyperledger Besu](https://img.shields.io/badge/Hyperledger%20Besu-QBFT-2f3134)
![Sepolia](https://img.shields.io/badge/Sepolia-deployed-6c5ce7)
![React](https://img.shields.io/badge/React-19-61dafb?logo=react)
![Fastify](https://img.shields.io/badge/Fastify-5-000000?logo=fastify)
![Tests](https://img.shields.io/badge/tests-23%20kontrata%20%2B%206%20shared-2ea44f)

KADIS i lëshon diplomat e Universitetit të Prishtinës si **kredenciale të verifikueshme** (W3C VC 2.0) dhe i verifikon online, pa noter dhe pa shkuar fizikisht në universitet. Çdo diplomë vuloset elektronikisht me çelësin P-256 të universitetit (`ecdsa-jcs-2019`). Gjurma SHA-256 e saj regjistrohet në një **blockchain privat me leje** (Hyperledger Besu, QBFT, 4 validatorë) ose në **Sepolia** përmes MetaMask. Kushdo e verifikon një diplomë duke skanuar kodin QR: pa llogari, pa i besuar një serveri të vetëm, dhe i gjithë kontrolli bëhet në shfletuesin e verifikuesit.

> Projekt demonstrues me të dhëna **fiktive** (studentë, numra, vendime akreditimi). Repository-ja nuk përmban çelësa privatë, seed phrase, të dhëna personale reale ose pagesa reale.

| | |
|---|---|
| **Universiteti** | Universiteti i Prishtinës “Hasan Prishtina”, Fakulteti i Inxhinierisë Elektrike dhe Kompjuterike (FIEK) |
| **Programi** | Inxhinieri Kompjuterike dhe Softuerike – Master |
| **Lënda** | Teknologjitë Blockchain |
| **Profesori** | Prof. Dr. Vebi Neziri |
| **Studentët** | Shefket Bylygbashi, Rinor Ukshini, Rina Bunjaku |
| **Tema** | Projekti nr. 2 i katalogut: Kredenciale akademike të verifikueshme |

## Përmbajtja

- [Dokumentacioni](#dokumentacioni)
- [Problemi dhe zgjidhja](#problemi-dhe-zgjidhja)
- [Kërkesat e lëndës](#kërkesat-e-lëndës)
- [Arkitektura](#arkitektura)
- [Kontratat inteligjente](#kontratat-inteligjente)
- [Rastet e përdorimit dhe rrjedhat](#rastet-e-përdorimit-dhe-rrjedhat)
- [Struktura e repository-t](#struktura-e-repository-t)
- [Nisja lokale](#nisja-lokale)
- [Konsola Web3 me MetaMask](#konsola-web3-me-metamask)
- [Deploy në Sepolia](#deploy-në-sepolia)
- [Testet](#testet)
- [Siguria](#siguria)
- [Ekipi dhe kontributi](#ekipi-dhe-kontributi)
- [Kodi, libraritë dhe mjetet e ripërdorura](#kodi-libraritë-dhe-mjetet-e-ripërdorura)
- [Probleme të njohura](#probleme-të-njohura)

## Dokumentacioni

| Dokumenti | Përmbajtja |
|---|---|
| [Raporti final (PDF)](docs/KADIS-Raporti-final.pdf) · [Word](docs/KADIS-Raporti-final.docx) | Rastet e përdorimit, diagramet UML dhe të sekuencës, pamjet e aplikacionit, testimi, deploy-i dhe kontributi i anëtarëve |
| [Dokumentacioni teknik](docs/technical-documentation.md) | Arkitektura, rrjeti privat, ku ruhet çdo e dhënë, çdo hap nga SEMS deri te revokimi, struktura e VC-së, kontrollet e verifikimit, sulmet dhe mbrojtja, API-të |
| [Diagrami i arkitekturës](docs/kadis-arkitektura.html) | Faqe HTML me arkitekturën në një pamje |

## Problemi dhe zgjidhja

Sot punëdhënësi ose universiteti jashtë vendit merr një kopje të noterizuar të diplomës. Noteri vërteton vetëm që kopja përputhet me origjinalin, jo që diploma është e vërtetë. Verifikimi zyrtar bëhet me kërkesë te institucioni dhe zgjat ditë.

Në KADIS:

1. **SEMS** i dërgon diplomimin KADIS-it. **Referenti**, **dekani** dhe **rektori** e miratojnë me radhë.
2. KADIS ndërton kredencialin W3C VC 2.0, e kanonizon me JCS (RFC 8785) dhe e vulos me çelësin P-256 të UP-së.
3. Gjurma SHA-256 e kredencialit regjistrohet në `DiplomaRegistry`. Të dhënat personale mbeten jashtë zinxhirit, të enkriptuara në PostgreSQL.
4. I diplomuari merr PDF-në me kod QR. Kushdo e verifikon në shfletues, duke skanuar QR-në ose duke ngarkuar PDF-në.
5. Nëse diploma revokohet, çdo verifikim i mëvonshëm e tregon menjëherë, bashkë me arsyen.

## Kërkesat e lëndës

| Kërkesa | Si plotësohet |
|---|---|
| ≥ 2 smart kontrata të lidhura | `InstitutionRegistry` dhe `DiplomaRegistry`. `DiplomaRegistry` thërret `InstitutionRegistry.activeInstitutionOf` para çdo lëshimi |
| ≥ 3 role | Admin (`DEFAULT_ADMIN_ROLE`), qeverisës (`GOVERNOR_ROLE`), llogari lëshuese e institucionit; në backend: referent, dekan, rektor, administrator |
| ≥ 5 statuse | Rasti: `received`, `submitted`, `dean_approved`, `issuing`, `issued`, `rejected`, `revoked`, `failed`. Në zinxhir: diploma `None`/`Active`/`Revoked`, institucioni aktiv/pezulluar |
| ≥ 5 evente | 8: `InstitutionAdded`, `InstitutionStatusChanged`, `IssuerAdded`, `IssuerRemoved`, `SealKeyAdded`, `SealKeyRevoked`, `DiplomaIssued`, `DiplomaRevoked` |
| ≥ 6 funksione kryesore | `addInstitution`, `setInstitutionActive`, `addIssuer`, `removeIssuer`, `addSealKey`, `revokeSealKey`, `issue`, `issueBatch`, `revoke`, `getRecord` |
| dApp me ≥ 5 pamje + MetaMask | 9 pamje (shih [rrjedhat](#rastet-e-përdorimit-dhe-rrjedhat)), mes tyre `/web3` me MetaMask |
| Deploy lokal + Sepolia | Besu QBFT lokal (chainId 38383) dhe [Sepolia](#deploy-në-sepolia) |
| Off-chain me IPFS ose backend | PDF-ja, VC-ja dhe të dhënat personale ruhen në backend (PostgreSQL + ruajtje vetëm-lexim); në zinxhir vetëm gjurmët |
| Backend Web2 | Fastify 5: API për SEMS dhe stafin, API publike, portë RPC vetëm-lexim, indeksim i eventeve |
| ≥ 15 teste, përfshirë të paautorizuara | 23 teste Hardhat, mes tyre 10 për thirrje të paautorizuara |
| ≥ 3 rrjedha përdoruesi | Lëshimi, verifikimi (i vlefshëm / i revokuar / i falsifikuar), qeverisja dhe lëshimi në Sepolia me MetaMask |

## Arkitektura

```mermaid
flowchart LR
    SEMS["SEMS<br/>(sistemi i studimeve)"] -- "API key" --> BE
    subgraph UP["Universiteti i Prishtinës"]
        BE["Backend KADIS<br/>Fastify 5"]
        DB[("PostgreSQL<br/>PII e enkriptuar")]
        ST[("Ruajtje vetëm-lexim<br/>PDF · VC · kopja")]
        BE --> DB
        BE --> ST
    end
    subgraph BESU["Blockchain privat · Besu QBFT · 4 validatorë"]
        IR["InstitutionRegistry"]
        DR["DiplomaRegistry"]
        DR -- "activeInstitutionOf" --> IR
    end
    subgraph SEP["Sepolia (testnet publik)"]
        IR2["InstitutionRegistry"]
        DR2["DiplomaRegistry"]
    end
    BE -- "issue / revoke" --> DR
    Staff["Referenti · Dekani · Rektori"] --> BE
    Verifier["Verifikuesi<br/>(shfletuesi)"] -- "kopja e enkriptuar" --> BE
    Verifier -- "eth_call përmes /rpc" --> DR
    Verifier -- "çelësi i vulës" --> IR
    Wallet["MetaMask<br/>/web3"] -- "transaksione të nënshkruara" --> DR2
    Wallet --> IR2
```

| Pjesa | Dosja | Teknologjia |
|---|---|---|
| Rrjeti privat | `chain/` | Hyperledger Besu, QBFT, listë e lejuar nyjesh dhe llogarish, gas falas |
| Kontratat | `contracts/` | Solidity 0.8.24, OpenZeppelin AccessControl, Hardhat |
| Kodi i përbashkët | `shared/` | JCS (RFC 8785), ecdsa-jcs-2019, kopja e QR-së, verifikuesi; punon në shfletues dhe Node |
| Backend | `backend/` | Fastify 5, PostgreSQL, ethers 6, pdf-lib, qrcode |
| Frontend | `frontend/` | React 19, Vite, React Router, ethers 6 (MetaMask) |

### Lëshimi: në zinxhir shkon vetëm gjurma

```mermaid
sequenceDiagram
    autonumber
    participant SEMS
    participant BE as Backend KADIS
    participant R as Referenti / Dekani / Rektori
    participant DR as DiplomaRegistry
    SEMS->>BE: POST diplomimi (API key)
    BE->>BE: kontrollon ECTS, notën, akreditimin
    R->>BE: dërgon → miraton → miraton dhe lëshon
    BE->>BE: VC 2.0 → JCS → vula P-256 → SHA-256
    BE->>DR: issue(gjurma)
    DR-->>BE: DiplomaIssued (blloku, tx)
    BE->>DR: getRecord(gjurma) — krahason
    BE-->>R: PDF me QR + kopja e enkriptuar AES-GCM
```

### Verifikimi: serveri nuk e sheh kurrë diplomën e dekriptuar

```mermaid
sequenceDiagram
    autonumber
    actor V as Verifikuesi
    participant B as Shfletuesi
    participant P as Portali KADIS
    participant C as Kontratat (përmes /rpc)
    V->>B: skanon QR-në (/v/<id>#k=<çelësi>)
    B->>P: GET kopja/<id> (pa #k)
    P-->>B: kopja e enkriptuar
    B->>B: dekripton · rillogarit gjurmën (JCS + SHA-256)
    B->>C: getRecord(gjurma) · getInstitution · getSealKey
    C-->>B: statusi, institucioni, çelësi publik P-256
    B->>B: kontrollon vulën, DID-in dhe kohën e çelësit
    B-->>V: E vlefshme · E revokuar (me arsye) · E pavlefshme
```

Më shumë diagrame (rastet e përdorimit, revokimi, lëshimi në Sepolia) janë te [raporti final](docs/KADIS-Raporti-final.pdf).

## Kontratat inteligjente

- **`InstitutionRegistry`**: lista e besuar e konsorciumit. Për çdo institucion ruan DID-in, emrin, statusin, llogaritë që lëshojnë për të dhe **çelësat publikë të vulës** (P-256). Verifikuesi e merr çelësin e vulës nga zinxhiri, jo nga serveri i universitetit. E menaxhojnë qeverisësit (p.sh. MASHTI, AKA).
- **`DiplomaRegistry`**: një regjistrim për çdo diplomë, me çelës gjurmën SHA-256 të kredencialit të vulosur. Ruan institucionin, llogarinë lëshuese, kohën dhe statusin (aktive / e revokuar, me arsye dhe diplomën zëvendësuese). **Asnjë e dhënë personale.** Revokon çdo llogari aktive e të njëjtit institucion, kështu që rrotullimi i çelësave nuk i bllokon diplomat e vjetra.

| Funksioni | Kontrata | Kush e thërret |
|---|---|---|
| `addInstitution(did, name)` | InstitutionRegistry | Qeverisësi |
| `setInstitutionActive(id, active)` | InstitutionRegistry | Qeverisësi (pezullim / rikthim) |
| `addIssuer(id, account)` / `removeIssuer(account)` | InstitutionRegistry | Qeverisësi |
| `addSealKey(id, keyId, publicKey)` / `revokeSealKey(id, keyId)` | InstitutionRegistry | Qeverisësi |
| `issue(digest)` / `issueBatch(digests)` | DiplomaRegistry | Llogaria lëshuese e një institucioni aktiv |
| `revoke(digest, reason, replacedBy)` | DiplomaRegistry | Llogari lëshuese e të njëjtit institucion |
| `getRecord`, `getInstitution`, `getSealKey`, `activeInstitutionOf` | të dyja | Kushdo (vetëm lexim) |

Gabimet e personalizuara (`NotAnActiveIssuer`, `AlreadyRecorded`, `AlreadyRevoked`, `WrongInstitution`, `UnknownSealKey` …) i refuzojnë thirrjet e gabuara pa harxhuar gas të panevojshëm. Konsola `/web3` i përkthen në shqip.

## Rastet e përdorimit dhe rrjedhat

| Pamja | Rruga | Kush |
|---|---|---|
| Ballina | `/` | Kushdo |
| Verifikimi nga QR-ja | `/v/:copyId` | Kushdo |
| Verifikimi me ngarkim PDF/VC | `/verifiko` | Kushdo |
| Rrjeti blockchain | `/rrjeti` | Kushdo |
| Konsola Web3 (MetaMask) | `/web3` | Kushdo; shkrimet sipas rolit në zinxhir |
| Hyrja e stafit | `/hyr` | Stafi |
| Paneli i stafit | `/staf` | Referent, dekan, rektor, administrator |
| Detajet e diplomës | `/staf/diploma/:id` | Stafi |
| Auditimi | `/staf/auditimi` | Administrator, rektor |

Tri rrjedhat e plota të demonstruara në video:

1. **Lëshimi (Besu):** SEMS → referenti → dekani → rektori → vula → `issue` → PDF me QR.
2. **Verifikimi:** QR-ja e një diplome të vlefshme; e njëjta diplomë pas `revoke`; një VC me notë të ndryshuar, që del e pavlefshme.
3. **Sepolia me MetaMask:** qeverisja e institucionit, `issue` i nënshkruar në MetaMask, eventi në Etherscan dhe verifikimi i gjurmës në Sepolia.

## Struktura e repository-t

```
backend/      Fastify: SEMS, rrjedha e miratimit, vula, PDF, kopja, auditimi, /rpc
chain/        docker-compose dhe konfigurimi i rrjetit Besu QBFT
contracts/    InstitutionRegistry, DiplomaRegistry, testet Hardhat, skripti i deploy-it
deployments/  adresat publike të kontratave (kadis.json, sepolia.json)
docs/         raporti final, dokumentacioni teknik, diagrami i arkitekturës
frontend/     React: verifikimi, paneli i stafit, rrjeti, konsola Web3
scripts/      setup.mjs (çelësa dhe genesis), dev.mjs, rregullimi i Docker Desktop
shared/       JCS, P-256, ecdsa-jcs-2019, kopja e QR-së, verifikuesi, ABI-të
```

## Nisja lokale

Kërkohen Node.js 22+ dhe Docker Desktop (me Docker Compose).

```powershell
npm install
npm run setup              # krijon .env me çelësa të rinj dhe rrjetin QBFT në chain/network
npm run chain:up           # 4 validatorë Besu + PostgreSQL
npm run contracts:deploy   # vendos kontratat, regjistron UP, llogarinë lëshuese dhe çelësin e vulës
npm run dev                # backend në :3000 dhe frontend në http://localhost:5173
```

Hapni http://localhost:5173 → **Hyrja e stafit**. Llogaritë demo shfaqen te faqja e hyrjes; fjalëkalimi i tyre është te `.env`, si `KADIS_DEMO_PASSWORD`.

### Rrjedha demo

1. Hyni si **referent** dhe klikoni *Ngarko rastet demo nga SEMS*. Lidhësi i pranon pesë raste dhe refuzon dy: një me akreditim të skaduar dhe një me ECTS të pamjaftueshme.
2. Referenti hap një rast dhe e dërgon te dekani. Hyni si **dekan** dhe miratoni.
3. Hyni si **rektor** dhe klikoni *Mirato dhe lësho diplomën*. Backend-i e ndërton VC-në, e vulos, e ankoron në blockchain, e lexon sërish nga zinxhiri dhe e krahason, pastaj krijon PDF-në me kodin QR.
4. Klikoni *Hap verifikimin* ose skanoni QR-në. Shkarkoni PDF-në dhe ngarkojeni te **Verifiko**.
5. Si rektor, revokojeni diplomën. Verifikimi tani e tregon si të revokuar.

Rastet mund t'i dërgoni edhe si SEMS, nga terminali: `npm run sems:seed`.

## Konsola Web3 me MetaMask

Faqja **MetaMask** (`/web3`) i thërret kontratat drejtpërdrejt nga portofoli i përdoruesit. Çdo shkrim është transaksion që përdoruesi e sheh dhe e nënshkruan vetë në MetaMask; çelësi privat nuk e lë kurrë portofolin.

| Skeda | Kush | Funksionet e kontratave |
|---|---|---|
| Verifiko | Kushdo, pa transaksion | `getRecord`, `getInstitution` |
| Lësho / Revoko | Llogaria lëshuese e institucionit | `issue`, `revoke` |
| Qeverisja | Qeverisësi (`GOVERNOR_ROLE`) | `addInstitution`, `setInstitutionActive`, `addIssuer`, `removeIssuer` |
| Ngjarjet | Kushdo | lexon eventet e të dyja kontratave, me lidhje te Etherscan |

Faqja i njeh rolet e llogarisë së lidhur dhe i shfaq gabimet e kontratës në shqip. Gjurma e një dokumenti llogaritet në shfletues: për një PDF ose JSON të KADIS-it është gjurma JCS e kredencialit, për çdo skedar tjetër SHA-256 e bajtëve. Dokumenti nuk dërgohet askund. Adresat për secilin rrjet merren nga `GET /api/public/deployments`.

## Deploy në Sepolia

1. Krijoni në MetaMask një llogari të re vetëm për teste dhe merrni SepoliaETH nga një faucet.
2. Te `.env` (jo te `.env.example`) vendosni `SEPOLIA_DEPLOYER_KEY`; kjo llogari bëhet qeverisës. Sipas dëshirës: `SEPOLIA_RPC_URL` dhe `SEPOLIA_ISSUER_ADDRESS` (bosh = e njëjta me deployer-in).
3. `npm run contracts:deploy:sepolia`. Skripti vendos kontratat, regjistron UP, llogarinë lëshuese dhe çelësin e vulës, dhe shkruan `deployments/sepolia.json` (vetëm adresa publike).
4. Hapni `/web3`, klikoni *Kalo në Sepolia* dhe lëshoni, revokoni ose verifikoni përmes MetaMask.

| Kontrata | Adresa në Sepolia |
|---|---|
| InstitutionRegistry | [`0xe7195c08713Ef485FEbe1c9655Ef5378E2F47424`](https://sepolia.etherscan.io/address/0xe7195c08713Ef485FEbe1c9655Ef5378E2F47424) |
| DiplomaRegistry | [`0xC7975c16F75C339cDf3b80c8B05eAE2c9dE87fd0`](https://sepolia.etherscan.io/address/0xC7975c16F75C339cDf3b80c8B05eAE2c9dE87fd0) |

Institucioni #1 është UP (`did:web:uni-pr.edu`), me çelësin e vulës `seal-2026-1`. Diplomat e lëshuara përmes MetaMask shihen te skeda *Ngjarjet* dhe në Etherscan, si `DiplomaIssued`.

## Testet

```powershell
npm test           # 6 teste të shared (JCS, base58, P-256, vula, kopja) + 23 teste Hardhat
npm run e2e        # e gjithë rrjedha kundrejt sistemit që po punon (rrjeti + backend)
npm run typecheck
npm run build
```

Testet e kontratave (`contracts/test/registry.test.ts`) mbulojnë:

- **Qeverisjen:** regjistrimi i institucionit, DID-i i dyfishtë, vlerat bosh, pezullimi dhe rikthimi, llogaritë lëshuese, çelësat e vulës dhe revokimi i tyre.
- **Ciklin e diplomës:** lëshimi, lëshimi në grup (atomik), dyfishimi, revokimi me arsye dhe zëvendësim, ruajtja e të dhënave pas revokimit, numëruesit.
- **Thirrjet e paautorizuara (10 teste):** jo-qeverisësi nuk shton, pezullon, heq ose revokon çelësa; jo-admini nuk jep `GOVERNOR_ROLE`; jo-lëshuesi dhe institucioni i pezulluar nuk lëshojnë e nuk revokojnë; një institucion nuk revokon diplomën e tjetrit.
- **Integritetin:** një dokument i ndryshuar jep gjurmë tjetër dhe nuk gjendet në regjistër.

## Siguria

- **Zinxhiri** mban vetëm gjurmë. Të dhënat personale ruhen në PostgreSQL, të enkriptuara me AES-256-GCM, me një çelës të veçantë (DEK) për çdo diplomë, të mbështjellë me çelësin kryesor.
- **Kodi QR** përmban `…/v/<id>#k=<çelësi 128-bit>`. Shfletuesit nuk e dërgojnë kurrë pjesën pas `#`, prandaj portali shërben vetëm tekst të enkriptuar.
- **Porta RPC** publike (`/rpc`) lejon vetëm lexime (`eth_call` vetëm ndaj kontratave të KADIS, receipts, blocks). Në rrjetin privat shkruajnë vetëm llogaritë e lejuara: qeverisësi dhe llogaria lëshuese.
- **Ndarja e detyrave:** referenti, dekani dhe rektori kanë hapa të ndryshëm; askush nuk e miraton dy herë të njëjtin rast.
- **Auditimi:** çdo veprim shkruhet në një regjistër ku çdo hyrje mban gjurmën e hyrjes paraprake. Tabela nuk lejon `UPDATE` ose `DELETE`.
- **Çelësat:** `.env` nuk hyn në repository; `.env.example` ka vetëm vlera bosh ose shembuj. Për Sepolia përdoret vetëm një llogari testuese.

### Çfarë ndryshon në prodhim

| Demo | Prodhim |
|---|---|
| Çelësi i vulës dhe çelësat e llogarive te `.env` | HSM (PKCS#11); llogaritë përmes Web3Signer + HSM |
| 4 validatorë në një kompjuter | Secili validator te një anëtar i konsorciumit (UP, MASHTI, AKA, universitet tjetër) |
| PDF me VC të bashkëngjitur | PDF/A-3 i plotë + vulë PAdES nga i njëjti HSM |
| Dosja `storage/` me skedarë vetëm-lexim | Ruajtje S3 me Object Lock (WORM) |
| Hyrje me fjalëkalim | SSO e universitetit + MFA për dekanin dhe rektorin |
| Çelësi kryesor i enkriptimit te `.env` | KMS/HSM |

## Ekipi dhe kontributi

Puna u nda në tri fusha me pronarë të barabartë. Çdo detyrë u caktua si Issue, u zhvillua në branch `feature/<nr>-<emri>` dhe u bashkua me Pull Request pas review-t nga një anëtar tjetër. Në fund, kontratat e veçanta të fazave të para (`CredentialRegistry`, `VerificationLog`) u bashkuan në dy kontratat e sotme.

### Shefket Bylygbashi · verifikimi

Arkitektura, paketa kriptografike `shared/`, backend-i, enkriptimi me zarf dhe auditimi, kopja e enkriptuar dhe PDF-ja, verifikuesi në shfletues, faqet e verifikimit dhe auditimit, testet e verifikimit dhe e2e, deploy-i në Sepolia, konsola `/web3` me MetaMask, 11 teste të reja të kontratave dhe dokumentacioni.

- Issues: #5, #10, #14, #19, #20, #21, #22, #23, #24, #25, #26, #27, #28
- Pull Requests: #6, #11, #15, #30, #31, #34, #35, #36, #37, #38, #39, #40, #63, #64
- Skedarët kryesorë: `shared/`, `backend/src/{envelope,audit,pdf,storage}.ts`, `frontend/src/pages/{VerifyLink,VerifyUpload,Audit,Web3}.tsx`, `frontend/src/wallet.ts`, `contracts/scripts/deploy.ts`, `docs/`

### Rinor Ukshini · konsorciumi dhe qasja

Rregullat e projektit, rrjeti privat Besu QBFT dhe skripti i setup-it, `InstitutionRegistry` (DID, çelësat e vulës, llogaritë lëshuese), deploy-i dhe mbjellja e konsorciumit, shërbimi i zinxhirit dhe porta RPC vetëm-lexim, hyrja e stafit dhe rolet, faqet Login/Ballina/Rrjeti, testet e integrimit të qasjes dhe review-i i sigurisë së verifikimit.

- Issues: #1, #7, #12, #17, #32, #42, #44, #46, #51, #54, #57, #60
- Pull Requests: #4, #8, #13, #18, #33, #43, #45, #47, #52, #55, #58, #61
- Skedarët kryesorë: `chain/`, `scripts/setup.mjs`, `contracts/contracts/InstitutionRegistry.sol`, `backend/src/{chain,auth}.ts`, `frontend/src/pages/{Login,Home,Network}.tsx`

### Rina Bunjaku · cikli i diplomës

Konfigurimi i Hardhat, modeli i të dhënave dhe makina e gjendjeve, `CredentialRegistry` (sot `DiplomaRegistry`), pranimi nga SEMS dhe tabelat e diplomave, ndërtimi dhe vulosja e VC-së, rrjedha e miratimit dhe e lëshimit, paneli i stafit dhe detajet e diplomës, testet e ciklit të jetës dhe review-i i sigurisë së `InstitutionRegistry`.

- Issues: #2, #9, #16, #29, #41, #48, #49, #50, #53, #56, #59, #62
- Skedarët kryesorë: `contracts/contracts/DiplomaRegistry.sol`, `backend/src/{sems,seal,issuance}.ts`, `backend/src/routes/{sems,staff}.ts`, `frontend/src/pages/{Dashboard,DiplomaDetail}.tsx`

Detajet, me shifra nga GitHub, janë te seksioni *Kontributi i anëtarëve* i [raportit final](docs/KADIS-Raporti-final.pdf).

## Kodi, libraritë dhe mjetet e ripërdorura

- **Kodi referencë:** dizajni dhe pjesë të kodit të `shared/` dhe `backend/` janë përshtatur nga projekti KADIS i Shefket Bylygbashit, i cili shërbeu si model për këtë repository.
- **Kontratat:** [OpenZeppelin Contracts](https://github.com/OpenZeppelin/openzeppelin-contracts) 5 (`AccessControl`), [Hardhat](https://hardhat.org) me `hardhat-toolbox`.
- **Rrjeti:** imazhi Docker zyrtar i [Hyperledger Besu](https://besu.hyperledger.org) dhe PostgreSQL.
- **Backend:** Fastify 5 (`@fastify/cookie`, `@fastify/static`), `pg`, `ethers` 6, `pdf-lib`, `qrcode`, `dotenv`.
- **Frontend:** React 19, React Router 7, Vite 6, `ethers` 6.
- **Standardet:** W3C Verifiable Credentials 2.0, Data Integrity `ecdsa-jcs-2019`, JCS (RFC 8785), `did:web`, EIP-1193 (MetaMask).
- **Mjetet e AI:** Cursor dhe Claude Code ndihmuan në implementim, teste dhe dokumentim. Çdo autor e rishikoi, e testoi dhe e bëri commit vetë punën e vet.

## Probleme të njohura

**Docker Desktop rrëzohet në nisje** me mesazhin `initializing Inference manager` ose `Secrets Engine … The file cannot be accessed by the system`. Disa versione të Windows nuk i fshijnë dot socket-et që Docker ka lënë pas. Ekzekutoni:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\docker-desktop-fix.ps1
```

**Rrjeti nga e para:** `npm run chain:reset` fshin të dhënat e zinxhirit dhe të bazës. Pastaj `npm run chain:up` dhe `KADIS_REDEPLOY=1` + `npm run contracts:deploy`.

**Verifikimi nga telefoni:** nisni frontend-in me `npm run frontend -- --host` dhe vendosni te `.env` `KADIS_PUBLIC_URL=http://<IP-ja e kompjuterit>:5173` para se të lëshoni diploma.

**Konsola `/web3` në rrjetin privat:** Besu i kufizon kërkimet e eventeve në 5000 blloqe, prandaj konsola i lexon eventet në dritare 5000-bllokëshe, nga më e reja te më e vjetra.
