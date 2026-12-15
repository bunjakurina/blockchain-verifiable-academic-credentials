# KADIS: dokumentacioni teknik

KADIS (Kosovo Academic Diploma Information System) i lëshon diplomat e Universitetit të Prishtinës (UP) si **kredenciale të verifikueshme** (W3C Verifiable Credentials 2.0). Çdo diplomë vuloset elektronikisht me çelësin P-256 të universitetit (`ecdsa-jcs-2019`). Gjurma SHA-256 e diplomës së vulosur regjistrohet në **blockchain-in privat KADIS**, një rrjet Hyperledger Besu me leje, me konsensus QBFT dhe katër validatorë. Në këtë rrjet punojnë dy kontrata inteligjente:

- **InstitutionRegistry** tregon *kush lejohet të lëshojë diploma, me cilën llogari dhe me cilin çelës vule*;
- **DiplomaRegistry** tregon *çfarë u lëshua, kur, nga kush dhe a është ende e vlefshme*.

Verifikuesi e kontrollon diplomën vetë, në shfletues, me deri në **8 kontrolle**. Nuk i duhet llogari, nuk instalon asgjë dhe nuk i shkruan universitetit. Në blockchain nuk shkon asnjë e dhënë personale.

Ky dokument shkon një nivel më poshtë se [README](../README.md). Për një pamje vizuale të arkitekturës, hapni [`kadis-arkitektura.html`](kadis-arkitektura.html) në shfletues.

1. [Arkitektura e nivelit të lartë](#1-arkitektura-e-nivelit-të-lartë)
2. [Ku ndodhet blockchain-i privat](#2-ku-ndodhet-blockchain-i-privat)
3. [Ku ruhet secila e dhënë](#3-ku-ruhet-secila-e-dhënë)
4. [Çdo hap, nga SEMS deri te revokimi](#4-çdo-hap-nga-sems-deri-te-revokimi)
5. [Diploma e lëshuar: PDF-ja dhe dy skedarët JSON brenda saj](#5-diploma-e-lëshuar-pdf-ja-dhe-dy-skedarët-json-brenda-saj)
6. [Kontrollet e verifikimit](#6-kontrollet-e-verifikimit)
7. [Sulmet dhe mbrojtja](#7-sulmet-dhe-mbrojtja)
8. [Kontratat inteligjente](#8-kontratat-inteligjente)
9. [API-të dhe faqet](#9-api-të-dhe-faqet)
10. [Demo dhe prodhimi](#10-demo-dhe-prodhimi)
11. [Riprodhimi](#11-riprodhimi)
12. [Kufizime të njohura](#12-kufizime-të-njohura)

Të gjithë personat, numrat dhe vendimet e akreditimit në demo janë fiktive. Shembulli që përdoret gjatë gjithë dokumentit është **Arta Krasniqi**, Bachelor në Inxhinieri Kompjuterike dhe Softuerike (`FIEK-BSC-IKS`), diploma **FIEK-2026-000002**, e lëshuar në demo më 6 dhjetor 2026. Vlerat e zinxhirit për këtë diplomë (blloku, transaksioni, regjistrimi në kontratë) u lexuan sërish nga rrjeti demo më 14 dhjetor 2026 dhe përputhen.

---

## 1. Arkitektura e nivelit të lartë

### 1.1 Pamja e përgjithshme

```mermaid
flowchart LR
  subgraph UPZ["Universiteti i Prishtinës"]
    SEMS["SEMS<br/>të dhënat e studentit"]
    STAF["Stafi<br/>referenti, dekani, rektori"]
    KADIS["KADIS<br/>backend-i, PostgreSQL, PDF"]
  end
  AKA["AKA<br/>akreditimi i programeve"]
  subgraph BC["Blockchain-i privat KADIS: Hyperledger Besu, QBFT, 4 validatorë"]
    IR["InstitutionRegistry<br/>kush lejohet të lëshojë"]
    DR["DiplomaRegistry<br/>çfarë u lëshua"]
  end
  GOV["Qeverisësit e konsorciumit<br/>MASHTI dhe AKA"]
  G["I diplomuari"]
  V["Verifikuesi<br/>punëdhënës, universitet, ENIC-NARIC"]
  SEMS -->|"① diplomimi"| KADIS
  AKA -.->|"periudhat e akreditimit"| KADIS
  STAF -->|"② miratimet"| KADIS
  KADIS -->|"③ issue(gjurma)"| DR
  GOV -->|"institucionet, llogaritë, çelësat e vulës"| IR
  DR -.->|"activeInstitutionOf"| IR
  KADIS -->|"④ PDF me QR"| G
  G -->|"⑤ QR ose PDF"| V
  V -->|"⑥ lexon regjistrimin"| DR
  V -->|"⑥ lexon çelësin e vulës"| IR
```

Arkitektura ka tri shtresa:

1. **Burimet, brenda UP-së.** SEMS sjell të dhënat e studentit. Regjistri i programeve mban periudhat e akreditimit nga AKA. Stafi i UP-së (referenti, dekani, rektori) e miraton diplomën.
2. **KADIS, në rrjetin e UP-së.** Kontrollon rastin, ndërton dhe vulos kredencialin, e ankoron gjurmën në blockchain, krijon PDF-në me kodin QR dhe ruan të dhënat personale të enkriptuara.
3. **Blockchain-i privat i konsorciumit.** Katër validatorë Besu mbajnë dy kontratat. Në prodhim secilin validator e mban një anëtar tjetër i konsorciumit: UP, MASHTI, AKA dhe një universitet tjetër ([seksioni 2](#2-ku-ndodhet-blockchain-i-privat)).

Verifikuesi qëndron jashtë këtyre shtresave. Diplomën e merr nga i diplomuari, kurse provën e lexon në blockchain. Nga KADIS merr vetëm kopjen e enkriptuar të diplomës, kur skanon QR-në; të dhënat personale në bazën e të dhënave nuk i sheh kurrë.

### 1.2 Rrjedha në një faqe: nga SEMS te verifikuesi

| # | Kush | Çfarë ndodh | Statusi ose vendi |
|---|---|---|---|
| 1 | **SEMS** | Kur studenti i plotëson të gjitha detyrimet, SEMS ia dërgon diplomimin KADIS-it me çelës API | `POST /api/sems/graduations` |
| 2 | **Lidhësi SEMS** (në KADIS) | Kontrollon programin, ECTS-të, notën, provimet dhe akreditimin e AKA-s në datën e diplomimit. Rastin e vlefshëm e enkripton dhe e hap; të pavlefshmin e refuzon me arsye | `received` |
| 3 | **Referenti** i fakultetit | Kontrollon rastin dhe e dërgon te dekani | `submitted` |
| 4 | **Dekani** | E miraton | `dean_approved` |
| 5 | **Rektori** | Jep miratimin përfundimtar. Nis lëshimi | `issuing` |
| 6 | **KADIS** | Ndërton VC 2.0, e kanonizon me JCS, e vulos me çelësin P-256 të UP-së dhe llogarit gjurmën SHA-256 | backend-i |
| 7 | **KADIS**, me llogarinë lëshuese të UP-së | Thërret `DiplomaRegistry.issue(gjurma)`. Pasi transaksioni hyn në bllok, e lexon regjistrimin nga zinxhiri dhe e krahason | blockchain-i privat |
| 8 | **KADIS** | Krijon kopjen e enkriptuar për QR-në dhe PDF-në me QR, me VC-në dhe dëftesën brenda. PDF-në e ruan një herë, të enkriptuar | `issued` |
| 9 | **I diplomuari** | Merr PDF-në. Diploma në letër shtypet me të njëjtin QR | |
| 10 | **Verifikuesi** | Skanon QR-në ose ngarkon PDF-në. Shfletuesi dekripton kopjen, rillogarit gjurmën, lexon të dy kontratat dhe kontrollon vulën | shfletuesi |
| 11 | **Rektori**, kur duhet | Revokon diplomën me `DiplomaRegistry.revoke(...)`. Çdo kopje e saj del menjëherë e revokuar | `revoked` |

```mermaid
sequenceDiagram
  autonumber
  participant S as SEMS
  participant K as KADIS
  participant St as Referenti, dekani, rektori
  participant B as Blockchain-i privat
  participant G as I diplomuari
  participant V as Verifikuesi
  S->>K: POST /api/sems/graduations me x-api-key
  K->>K: kontrollet e lidhësit, enkriptimi, statusi received
  St->>K: dërgo, mirato, mirato dhe lësho
  K->>K: VC 2.0, JCS, vula P-256, gjurma SHA-256
  K->>B: DiplomaRegistry.issue(gjurma)
  B-->>K: blloku dhe ngjarja DiplomaIssued
  K->>B: getRecord(gjurma) dhe krahasimi
  K->>G: PDF me QR, me VC-në dhe dëftesën brenda
  G->>V: QR ose PDF
  V->>K: GET /api/public/copies/copyId, vetëm tekst i enkriptuar
  V->>B: eth_call përmes /rpc, getRecord, getInstitution, getSealKey
  V->>V: gjurma, vula, statusi, vendimi
```

### 1.3 Institucionet dhe aktorët

| Institucioni ose aktori | Roli | Çfarë përdor ose mban |
|---|---|---|
| **Universiteti i Prishtinës “Hasan Prishtina” (UP)** | Lëshuesi i diplomave. Institucioni #1 në `InstitutionRegistry` | DID-i `did:web:uni-pr.edu`; çelësi i vulës `did:web:uni-pr.edu#seal-2026-1` (P-256); llogaria lëshuese në blockchain; backend-i KADIS. Në prodhim edhe një validator |
| **FIEK** (Fakulteti i Inxhinierisë Elektrike dhe Kompjuterike) | Fakulteti pilot. Referenti e kontrollon rastin, dekani e miraton | 5 programe demo. Numrat e diplomave fillojnë me `FIEK-` |
| **Rektorati i UP-së** | Rektori jep miratimin përfundimtar, lëshon dhe revokon. Sheh regjistrin e auditimit | Roli `rector` |
| **SEMS** (sistemi elektronik i menaxhimit të studentëve i UP-së) | Burimi i të dhënave. Dërgon diplomimin dhe pyet për statusin e rastit | `POST /api/sems/graduations` dhe `GET /api/sems/graduations/:semsRef`, me `x-api-key` |
| **AKA** (Agjencia e Kosovës për Akreditim) | Akrediton programet për një periudhë. Lidhësi e refuzon diplomimin që bie jashtë periudhës | Vendimi dhe periudha e çdo programi në regjistrin e programeve. Në prodhim edhe bashkëqeverisëse e konsorciumit dhe validator |
| **MASHTI** (Ministria e Arsimit, Shkencës, Teknologjisë dhe Inovacionit) | Qeverisëse e konsorciumit: regjistron institucionet, llogaritë lëshuese dhe çelësat e vulës, dhe pezullon institucione | `GOVERNOR_ROLE` në `InstitutionRegistry`. Në prodhim edhe një validator |
| **Universitet tjetër** i konsorciumit | Mban validatorin e katërt. Mund të bëhet vetë lëshues | Validator. Me `addInstitution` bëhet institucion lëshues |
| **I diplomuari** | Mban diplomën dhe e ndan me kë të dojë | PDF me QR, me VC-në brenda |
| **Verifikuesi** (punëdhënës, universitet tjetër, ENIC-NARIC) | Kontrollon diplomën | Vetëm shfletues: pa llogari dhe pa instalim |

> **Demo dhe prodhim.** Në demo, MASHTI dhe AKA nuk kanë nyje ose llogari të veçanta. Rolin e tyre si qeverisës e luan një llogari e vetme (`KADIS_GOVERNOR_KEY` te `.env`), që i vendos kontratat dhe e regjistron UP-në me `npm run contracts:deploy`. Akreditimet e AKA-s janë vendime fiktive në tabelën `programs` të PostgreSQL, të mbjella nga [`backend/src/demoData.ts`](../backend/src/demoData.ts). Në prodhim qeverisësi është një multisig i MASHTI-t dhe AKA-s, dhe secila prej tyre mban një validator.

### 1.4 Një blockchain, dy kontrata

Blockchain-i u përgjigjet dy pyetjeve të ndryshme, prandaj ka dy kontrata:

| | InstitutionRegistry | DiplomaRegistry |
|---|---|---|
| **Pyetja** | Kush lejohet të lëshojë, me cilën llogari dhe me cilin çelës vule? | A u lëshua kjo diplomë, nga kush, kur, dhe a është ende e vlefshme? |
| **Mban** | Institucionet (DID-i, emri, aktiv ose i pezulluar, koha e regjistrimit), llogaritë lëshuese dhe çelësat publikë të vulës, me kohën e shtimit dhe të tërheqjes | Një regjistrim për çdo gjurmë: institucioni, llogaria, koha e ankorimit, statusi, koha dhe arsyeja e revokimit, diploma zëvendësuese |
| **Shkruan** | Vetëm `GOVERNOR_ROLE` (MASHTI, AKA) | Vetëm llogaritë lëshuese të një institucioni aktiv |
| **Lexon** | Kushdo | Kushdo |
| **Të dhëna personale** | Asnjë | Asnjë: vetëm gjurma |
| **Kodi** | [`InstitutionRegistry.sol`](../contracts/contracts/InstitutionRegistry.sol) | [`DiplomaRegistry.sol`](../contracts/contracts/DiplomaRegistry.sol) |

Para çdo shkrimi, `DiplomaRegistry` pyet `InstitutionRegistry.activeInstitutionOf(msg.sender)`. Kështu asnjë universitet nuk shkruan pa e regjistruar qeverisësit, dhe një institucion i pezulluar nuk mund as të lëshojë, as të revokojë.

### 1.5 Komponentët

```mermaid
flowchart LR
  subgraph SRC["Burimet"]
    SEMS["SEMS"]
    STAF["Stafi i UP-së"]
  end
  subgraph FE["Frontend-i, React 19"]
    STF["Paneli i stafit<br/>/staf"]
    VER["Verifikuesi<br/>/v, /verifiko"]
  end
  subgraph BE["Backend-i KADIS, Fastify 5"]
    LID["Lidhësi SEMS<br/>sems.ts"]
    WF["Rrjedha dhe lëshimi<br/>issuance.ts"]
    VCS["Kredenciali dhe vula<br/>vc.ts, seal.ts"]
    ANK["Ankorimi, radhë me 1 shkrues<br/>chain.ts"]
    PDF["PDF dhe kopja e QR-së<br/>pdf.ts, copy.ts"]
    PUB["Faqet publike dhe porta RPC<br/>routes/public.ts"]
    AUD["Auditimi<br/>audit.ts"]
    DB[("PostgreSQL<br/>diplomas, programs, users<br/>verification_copies, audit_log")]
    FS[("storage/pdf<br/>PDF të enkriptuara")]
  end
  subgraph BC["Blockchain-i privat"]
    DR["DiplomaRegistry"]
    IR["InstitutionRegistry"]
  end
  SEMS -->|"POST /api/sems/graduations"| LID
  STAF --> STF
  STF -->|"/api/diplomas"| WF
  LID --> DB
  WF --> VCS
  VCS --> ANK
  ANK -->|"issue, revoke"| DR
  WF --> PDF
  PDF --> FS
  PDF --> DB
  WF --> AUD
  AUD --> DB
  VER -->|"/api/public/copies"| PUB
  VER -->|"/rpc, vetëm lexim"| PUB
  PUB -->|"eth_call"| DR
  PUB -->|"eth_call"| IR
```

| Moduli | Skedari | Puna |
|---|---|---|
| Lidhësi SEMS | [`backend/src/sems.ts`](../backend/src/sems.ts), [`backend/src/routes/sems.ts`](../backend/src/routes/sems.ts) | Kontrollon diplomimin kundrejt regjistrit të programeve dhe akreditimit, dhe hap rastin |
| Rrjedha dhe lëshimi | [`backend/src/issuance.ts`](../backend/src/issuance.ts) | Statuset, ndarja e detyrave, lëshimi, rinisja, revokimi |
| Ankorimi | [`backend/src/chain.ts`](../backend/src/chain.ts) | Radha e shkrimeve, `issue` dhe `revoke`, leximi pas shkrimit, gjendja e rrjetit |
| Vula | [`backend/src/seal.ts`](../backend/src/seal.ts), [`shared/src/dataIntegrity.ts`](../shared/src/dataIntegrity.ts) | `ecdsa-jcs-2019` me çelësin P-256 të UP-së; dokumenti DID |
| Kredenciali | [`shared/src/vc.ts`](../shared/src/vc.ts) | VC 2.0 e diplomës, gjurma, dëftesa e ankorimit |
| JCS | [`shared/src/jcs.ts`](../shared/src/jcs.ts) | Kanonizimi sipas RFC 8785, para çdo hash-i dhe nënshkrimi |
| Çelësat P-256 | [`shared/src/p256.ts`](../shared/src/p256.ts) | Ngjeshja dhe zgjerimi i pikës, formati Multikey |
| Kopja e QR-së | [`shared/src/copy.ts`](../shared/src/copy.ts) | AES-128-GCM mbi gzip; çelësi vetëm në fragmentin e URL-së |
| ABI-të dhe leximet | [`shared/src/chain.ts`](../shared/src/chain.ts) | ABI-të e kontratave, arsyet e revokimit, leximet e tipizuara |
| Verifikuesi | [`shared/src/verify.ts`](../shared/src/verify.ts), [`frontend/src/verifier.ts`](../frontend/src/verifier.ts) | Kontrollet. I njëjti kod punon në shfletues dhe në testin e2e |
| PDF | [`backend/src/pdf.ts`](../backend/src/pdf.ts), [`shared/src/pdfAttachments.ts`](../shared/src/pdfAttachments.ts) | Vizatimi i diplomës; leximi i dy bashkëngjitjeve |
| Enkriptimi me zarf | [`backend/src/envelope.ts`](../backend/src/envelope.ts) | Një DEK për çdo diplomë, i mbështjellë me çelësin kryesor |
| Ruajtja | [`backend/src/storage.ts`](../backend/src/storage.ts) | Shkrim një herë, skedarë vetëm-lexim |
| Auditimi | [`backend/src/audit.ts`](../backend/src/audit.ts) | Zinxhiri i hash-eve dhe kontrolli i tij |
| Hyrja e stafit | [`backend/src/auth.ts`](../backend/src/auth.ts) | scrypt, sesioni me HMAC, rolet, kufiri i tentimeve |
| Faqet publike dhe porta RPC | [`backend/src/routes/public.ts`](../backend/src/routes/public.ts) | Konfigurimi, kopjet, gjendja e rrjetit, dokumenti DID, `/rpc` |
| Kontratat | [`contracts/contracts/`](../contracts/contracts/) | `InstitutionRegistry`, `DiplomaRegistry` |
| Rrjeti | [`chain/docker-compose.yml`](../chain/docker-compose.yml), [`scripts/setup.mjs`](../scripts/setup.mjs) | 4 validatorë Besu dhe PostgreSQL; gjenerimi i rrjetit dhe i sekreteve |

### 1.6 Shërbimet në demo

| Shërbimi | Teknologjia | Adresa | Qëllimi |
|---|---|---|---|
| `validator1` | Hyperledger Besu 26.11.3 | `127.0.0.1:8545` (JSON-RPC) | Nyja ku backend-i shkruan dhe lexon |
| `validator2`, `validator3`, `validator4` | Hyperledger Besu 26.11.3 | vetëm brenda rrjetit Docker | Validatorët e tjerë të QBFT |
| `postgres` | PostgreSQL 17 (alpine) | `127.0.0.1:5433` | Rastet, të dhënat e enkriptuara, regjistri i auditimit |
| Backend-i | Node.js 22, Fastify 5, ethers 6, pdf-lib | `127.0.0.1:3000` | API-të, lëshimi, porta RPC vetëm-lexim |
| Frontend-i | React 19, Vite 6, React Router 7 | `localhost:5173` | Portali i verifikimit dhe paneli i stafit. Vite i përcjell `/api`, `/rpc` dhe `/.well-known` te backend-i |

Pas `npm run build`, backend-i e shërben vetë frontend-in nga `frontend/dist`, me Content-Security-Policy në çdo faqe HTML.

### 1.7 Kufijtë e besimit

| Kufiri | Kontrolli |
|---|---|
| SEMS → KADIS | Çelës API në header-in `x-api-key`, i krahasuar në kohë konstante. Thirrja është idempotente sipas `semsRef`: i njëjti rast, i dërguar dy herë, kthen rastin ekzistues |
| Stafi → KADIS | Fjalëkalimi ruhet me scrypt. Sesioni është cookie `kadis_session`, e nënshkruar me HMAC-SHA256 (`httpOnly`, `SameSite=Strict`, 8 orë). Lejohen jo më shumë se 10 tentime të dështuara për IP në 10 minuta. Çdo rol vepron vetëm në statusin e vet (ndarja e detyrave) |
| KADIS → blockchain | Shkruan vetëm llogaria lëshuese e UP-së, nga një radhë e vetme, që nonce-t të mos përplasen. Besu pranon transaksione vetëm nga `accounts-allowlist`, kontrata vetëm nga llogari lëshuese aktive. Pas çdo shkrimi, KADIS e lexon regjistrimin dhe e krahason |
| Shfletuesi → `/rpc` | Lejohen vetëm `eth_chainId`, `net_version`, `eth_blockNumber`, `eth_call`, `eth_getCode`, `eth_getBlockByNumber`, `eth_getBlockByHash`, `eth_getTransactionReceipt`, `eth_getTransactionByHash` dhe `eth_getLogs`. `eth_call` dhe `eth_getLogs` lejohen vetëm ndaj dy kontratave të KADIS. Grupe deri në 20 kërkesa, me afat 10 sekonda. Çdo shkrim refuzohet |
| Shfletuesi → `/api/public/copies/:id` | Kthehet vetëm tekst i enkriptuar, me `cache-control: no-store`. Çelësi është vetëm në fragmentin e URL-së, që shfletuesi nuk e dërgon kurrë |
| Të gjitha përgjigjet | `x-content-type-options: nosniff`, `referrer-policy: no-referrer`, `x-frame-options: DENY`. Gabimet 5xx nuk e zbulojnë mesazhin e brendshëm |

> Porta RPC vetëm i përcjell leximet te nyja. Shfletuesi e rillogarit vetë gjurmën dhe e verifikon vetë nënshkrimin, por përgjigjet e kontratave (regjistrimi, institucioni, çelësi i vulës) i merr nga porta. Shih [Kufizime të njohura](#12-kufizime-të-njohura).

---

## 2. Ku ndodhet blockchain-i privat

Blockchain-i privat KADIS është rrjeti i vetë konsorciumit. Nuk varet nga Ethereum ose nga ndonjë rrjet publik, nuk ka token dhe nuk ka tarifa. Ai ndodhet në nyjet Hyperledger Besu që mbajnë anëtarët e konsorciumit. Në demo, të katër nyjet punojnë si kontejnerë Docker në të njëjtin kompjuter.

### 2.1 Në demo: katër kontejnerë Docker në një kompjuter

```mermaid
flowchart TB
  subgraph PC["Kompjuteri i demos, Docker Desktop"]
    subgraph NET["Rrjeti Docker kadis-besu, 172.16.239.0/24"]
      V1["validator1<br/>172.16.239.11<br/>bootnode"]
      V2["validator2<br/>172.16.239.12"]
      V3["validator3<br/>172.16.239.13"]
      V4["validator4<br/>172.16.239.14"]
    end
    PG[("postgres<br/>PostgreSQL 17")]
    BE["Backend-i KADIS<br/>127.0.0.1:3000"]
    FE["Frontend-i, Vite<br/>localhost:5173"]
  end
  BR["Shfletuesi"]
  V1 <-->|"P2P 30303"| V2
  V1 <--> V3
  V1 <--> V4
  V2 <--> V3
  V2 <--> V4
  V3 <--> V4
  BE -->|"JSON-RPC 127.0.0.1:8545"| V1
  BE -->|"127.0.0.1:5433"| PG
  FE -->|"proxy /api, /rpc"| BE
  BR --> FE
```

| Kontejneri | IP në rrjetin Docker | Nga kompjuteri | Të dhënat |
|---|---|---|---|
| `kadis-validator1-1` | `172.16.239.11` | JSON-RPC në `127.0.0.1:8545`, vetëm nga ky kompjuter | vëllimi `validator1-data` |
| `kadis-validator2-1` | `172.16.239.12` | i paarritshëm | vëllimi `validator2-data` |
| `kadis-validator3-1` | `172.16.239.13` | i paarritshëm | vëllimi `validator3-data` |
| `kadis-validator4-1` | `172.16.239.14` | i paarritshëm | vëllimi `validator4-data` |
| `kadis-postgres-1` | rrjeti `kadis_default` | `127.0.0.1:5433` | vëllimi `postgres-data` |

Validatorët lidhen mes vete në portën P2P 30303, brenda rrjetit Docker `kadis-besu`. Nyjet 2, 3 dhe 4 e gjejnë rrjetin përmes validatorit 1 (`BOOTNODE` te `chain/.env`). Zinxhiri ruhet i plotë në secilin nga katër vëllimet.

> Katër validatorë në një kompjuter e provojnë protokollin, jo pavarësinë. Zinxhiri shton një provë të pavarur përtej vulës së UP-së vetëm kur secilin validator e mban një institucion tjetër.

### 2.2 Konfigurimi i rrjetit

Skedarët e rrjetit i krijon `npm run setup` ([`scripts/setup.mjs`](../scripts/setup.mjs)), me `besu operator generate-blockchain-config` brenda Docker-it:

| Skedari | Përmbajtja |
|---|---|
| `chain/network/genesis.json` | `chainId` 38383; rregullat Berlin dhe London nga blloku 0; `zeroBaseFee: true`; QBFT me një bllok çdo 2 sekonda (`blockperiodseconds: 2`), `epochlength: 30000`, `requesttimeoutseconds: 4`; validatorët fillestarë në `extraData`; qeverisësi dhe llogaria lëshuese me balancë në `alloc` |
| `chain/network/node1..4/key` | Çelësi privat i secilës nyje, që përcakton identitetin `enode`. Sekret |
| `chain/network/permissions_config.toml` | `accounts-allowlist`: qeverisësi dhe llogaria lëshuese. `nodes-allowlist`: katër `enode`-t e validatorëve |
| `chain/.env` | `BESU_IMAGE`, `BOOTNODE` dhe `POSTGRES_PASSWORD` për `docker-compose.yml` |
| `deployments/kadis.json` | Adresat e kontratave, blloku i vendosjes, qeverisësi, ID-ja e institucionit, llogaria lëshuese, DID-i dhe ID-ja e çelësit të vulës. E shkruan `npm run contracts:deploy` |

Opsionet e nyjeve ([`chain/docker-compose.yml`](../chain/docker-compose.yml)): çmimi minimal i gas-it 0; JSON-RPC me API-të `ETH`, `NET`, `WEB3` dhe `QBFT`; arsyeja e revert-it e aktivizuar; sinkronizim `FULL`; lejet e nyjeve dhe të llogarive nga `permissions_config.toml`.

Vetitë që dalin nga ky konfigurim:

- **Finalitet i menjëhershëm.** QBFT nuk ka degëzime: një bllok i pranuar nuk kthehet mbrapsht. KADIS pret vetëm 1 konfirmim.
- **Toleranca.** Me 4 validatorë (n = 3f + 1, pra f = 1), rrjeti vazhdon edhe kur një nyje bie ose sillet keq.
- **Pa tarifa.** `zeroBaseFee` dhe çmim minimal 0. KADIS dërgon transaksione të tipit 0 me `gasPrice: 0`.
- **EVM London.** Kontratat kompilohen me `evmVersion: "london"` (pa `PUSH0`), që të përputhen me rregullat e rrjetit.

### 2.3 Kush shkruan dhe kush lexon

| Shtresa | Kush shkruan | Kush lexon |
|---|---|---|
| Rrjeti (Besu) | Vetëm llogaritë në `accounts-allowlist`: qeverisësi dhe llogaria lëshuese e UP-së. Lidhen vetëm nyjet në `nodes-allowlist` | Kushdo që arrin JSON-RPC-në e një nyjeje. Në demo kjo është vetëm `127.0.0.1:8545` |
| `InstitutionRegistry` | Vetëm `GOVERNOR_ROLE` | Kushdo |
| `DiplomaRegistry` | Vetëm llogaritë lëshuese të një institucioni aktiv | Kushdo |
| Publiku | Askush: porta `/rpc` refuzon çdo shkrim | Përmes portës `/rpc` të backend-it, vetëm lexime ndaj dy kontratave |

Shkrimin e mbrojnë dy shtresa lejesh. Lista e Besu-s ndalon çdo llogari të panjohur para se transaksioni të hyjë në bllok. Kontrata ndalon çdo llogari që nuk e ka regjistruar qeverisësi.

### 2.4 Gjendja e rrjetit demo

Lexuar drejtpërdrejt nga nyja `validator1` më 14 dhjetor 2026, vetëm me lexime:

| | |
|---|---|
| Rrjeti | Hyperledger Besu 26.11.3, QBFT, `chainId` 38383 |
| Blloku zero | 06.12.2026, 14:55:22 UTC |
| Blloku i fundit | #76 003 |
| Validatorët | `0x07d17adff6bb1b5cf5231b654338c0bee19bdabf`<br/>`0x28cfe44afe44886debbfeaed87c2240119144959`<br/>`0x997c48c17828ba1a2a4b446187d34f1e5c6c08c3`<br/>`0xd645443c90c2f972ee79637401c00c3b12b3b4ad` |
| Lidhjet e `validator1` | 3, me tre validatorët e tjerë |
| `InstitutionRegistry` | `0xC0B51d87AB86a2E0D269571AC04c765014Ad709f` |
| `DiplomaRegistry` | `0x817BF4435d602c17dEEb1F2EB6E081ADB5702112` |
| Qeverisësi | `0x52301034f8b97D0c57Cf546f6BA200baD14598BA` |
| Institucioni #1 | Universiteti i Prishtinës “Hasan Prishtina”, `did:web:uni-pr.edu`, aktiv, i regjistruar më 06.12.2026, 14:58:55 UTC |
| Llogaria lëshuese e UP-së | `0x4da6Be5935f2F08aD09d88b0AE904fD923Ef1cBB` |
| Çelësi i vulës `seal-2026-1` | `0x0224e3a5e260134db265e2751628e2344954b53dafaa4a68d87e93d7b49dda0dbe` (P-256 i ngjeshur), i regjistruar më 06.12.2026, 14:58:59 UTC, i patërhequr |
| Diplomat | 4 të ankoruara, 2 prej tyre të revokuara me arsyen `data-error` |

Këto vlera i përkasin vetëm këtij kompjuteri: `npm run setup` në një kompjuter tjetër krijon çelësa, validatorë dhe adresa të reja. Faqja **Rrjeti blockchain** (`/rrjeti`) i tregon këto vlera dhe i rifreskon çdo 3 sekonda.

### 2.5 Në prodhim: një validator te secili anëtar

```mermaid
flowchart LR
  subgraph UPD["UP"]
    KB["KADIS<br/>backend-i, HSM, PostgreSQL"]
    VU["Validatori i UP-së"]
  end
  subgraph MD["MASHTI"]
    VM["Validatori i MASHTI-t"]
  end
  subgraph AD["AKA"]
    VA["Validatori i AKA-s"]
  end
  subgraph XD["Universitet tjetër"]
    VX["Validatori"]
  end
  MS["Multisig MASHTI dhe AKA<br/>GOVERNOR_ROLE"]
  GW["Porta publike vetëm-lexim<br/>pas WAF dhe CDN"]
  W["Verifikuesit"]
  VU <--> VM
  VU <--> VA
  VU <--> VX
  VM <--> VA
  VM <--> VX
  VA <--> VX
  KB -->|"issue, revoke"| VU
  MS -->|"InstitutionRegistry"| VM
  W --> GW
  GW --> VU
  GW -.-> VM
```

- **Validatorët.** UP, MASHTI, AKA dhe një universitet tjetër mbajnë nga një nyje Besu, secili në infrastrukturën e vet. Lidhen vetëm nyjet në `nodes-allowlist`. Një validator i ri shtohet me votim QBFT nga validatorët ekzistues.
- **Qeverisja.** `GOVERNOR_ROLE` e mban një multisig i MASHTI-t dhe AKA-s, jo një llogari e vetme.
- **Çelësat.** Llogaria lëshuese nënshkruan përmes Web3Signer me HSM. Çelësi i vulës nuk del nga HSM-ja (PKCS#11).
- **Leximi publik.** Nyjet nuk dalin në internet. Publiku lexon përmes portës vetëm-lexim, pas WAF dhe CDN, me kufizim kërkesash. Çdo anëtar mund të mbajë portën e vet.
- **Zonat e rrjetit.** Zona publike (portali dhe porta RPC), zona e aplikacioneve (backend-i) dhe zona e kufizuar (PostgreSQL, HSM, nyjet Besu).
- **Monitorimi.** Lartësia e bllokut, numri i lidhjeve dhe i validatorëve, radha e ankorimit dhe dështimet. Besu i nxjerr metrikat për Prometheus.

### 2.6 Pse blockchain privat dhe jo publik

| Çështja | Blockchain privat i konsorciumit | Zinxhir publik |
|---|---|---|
| Kostoja | Pa tarifa; paguhet vetëm infrastruktura e nyjeve | Tarifë për çdo transaksion, në një token me çmim të ndryshueshëm |
| Kush shkruan | Vetëm llogaritë që lejon konsorciumi | Kushdo që ka token |
| Kush lexon | Kushdo, përmes portës vetëm-lexim | Kushdo |
| Finaliteti | I menjëhershëm, pas çdo blloku (2 sekonda) | Varet nga rrjeti |
| Besimi | Aq i pavarur sa janë operatorët e validatorëve | I pavarur nga çdo institucion |
| Privatësia | Vetëm gjurmë; edhe ritmi i lëshimit mbetet brenda konsorciumit | Vetëm gjurmë, por kushdo e sheh ritmin e lëshimit |

Vendimi kryesor i qeverisjes: nëse UP-ja i mban të katër validatorët, zinxhiri nuk shton asnjë provë të pavarur përtej vulës. Prandaj secilin validator duhet ta mbajë një anëtar tjetër.

---

## 3. Ku ruhet secila e dhënë

| E dhëna | Ku | Forma | Kush e lexon |
|---|---|---|---|
| Të dhënat personale dhe akademike: emri, data dhe vendi i lindjes, ID e studentit, ECTS-të, nota mesatare, tema, data e diplomimit | PostgreSQL, `diplomas.pii` | AES-256-GCM me **çelës të veçantë për çdo diplomë** (DEK). DEK-u ruhet i mbështjellë me `KADIS_MASTER_KEY` (AAD `kadis-dek`). AAD e të dhënave: `<id>:pii` | Vetëm backend-i KADIS |
| Kredenciali i vulosur (VC) | PostgreSQL `diplomas.vc` (AAD `<id>:vc`), brenda PDF-së dhe brenda kopjes së QR-së | JSON, W3C VC 2.0 | Stafi, i diplomuari dhe kushdo me të cilin ai e ndan |
| Gjurma e VC-së | PostgreSQL `diplomas.vc_digest`, `DiplomaRegistry`, `ankorimi.json` | `0x` dhe 64 shifra heksadecimale | Publike |
| Dëftesa e ankorimit | PostgreSQL `diplomas.receipt`, brenda PDF-së si `ankorimi.json`, në kopjen e QR-së | JSON `KadisAnchorReceipt` | Si VC-ja |
| PDF-ja e diplomës | `storage/pdf/<viti>/<id>-<koha>.pdf.enc`, **e shkruar një herë** (flamuri `wx`, skedar vetëm-lexim). SHA-256 e saj në `diplomas.pdf_sha256` | AES-256-GCM me DEK-un e diplomës (AAD `<id>:pdf`) | Stafi, që e shkarkon dhe ia jep të diplomuarit |
| Kopja e verifikimit për QR-në | PostgreSQL `verification_copies.envelope` | AES-128-GCM mbi gzip(JSON `{vc, receipt}`), me AAD `kadis-copy:<copyId>`. Çelësi është vetëm në URL, pas `#k=` | Kushdo që ka lidhjen. Jo serveri |
| Çelësi i kopjes | PostgreSQL `diplomas.copy_key` | I enkriptuar me DEK-un (AAD `<id>:copy-key`), që stafi ta shfaqë QR-në sërish | Vetëm backend-i |
| Regjistrimi i diplomës | `DiplomaRegistry` | Institucioni, llogaria, koha, statusi, koha dhe arsyeja e revokimit (kod `bytes32`), gjurma e diplomës zëvendësuese | Publik |
| Institucionet, llogaritë lëshuese, çelësat e vulës | `InstitutionRegistry` | DID-i, emri, statusi; çelësi publik P-256 i ngjeshur (33 bajtë), me `addedAt` dhe `revokedAt` | Publik |
| Regjistri i programeve dhe akreditimi i AKA-s | PostgreSQL `programs` | Kodi, fakulteti, niveli, EQF, ECTS-të e kërkuara, titulli, vendimi i AKA-s dhe periudha | Backend-i |
| Llogaritë e stafit | PostgreSQL `users` | Hash scrypt i fjalëkalimit, roli, fakulteti | Backend-i |
| Regjistri i auditimit | PostgreSQL `audit_log` | Hyrje të lidhura me hash: `hash = SHA-256(prev_hash \| JCS(hyrja))`. Një trigger e ndalon `UPDATE` dhe `DELETE` | Rektori dhe administratori |
| Sekretet | `.env` në demo | Çelësat e qeverisësit dhe të llogarisë lëshuese, çelësi i vulës (PKCS#8), çelësi kryesor, sekreti i sesionit, çelësi API i SEMS-it | Vetëm procesi. Në prodhim: HSM, KMS, Web3Signer |

**Rregulli:** të dhënat personale nuk dalin kurrë të paenkriptuara nga PostgreSQL dhe nuk shkojnë kurrë në zinxhir. Në zinxhir ka vetëm gjurmë, statuse dhe kode. Nëse fshihen VC-ja dhe kopjet e saj jashtë zinxhirit, gjurma në zinxhir nuk lidhet më me askënd.

---

## 4. Çdo hap, nga SEMS deri te revokimi

### Hapi 0: Përgatitja (një herë për çdo mjedis)

| Komanda | Çfarë bën |
|---|---|
| `npm install` | Instalon varësitë e katër paketave: `shared`, `contracts`, `backend`, `frontend` |
| `npm run setup` | Shkruan `.env` me sekrete të reja: çelësat secp256k1 të qeverisësit dhe të llogarisë lëshuese, çelësin P-256 të vulës, çelësin kryesor, sekretin e sesionit, çelësin API të SEMS-it, fjalëkalimin e bazës dhe atë të demos. Gjeneron rrjetin QBFT me 4 validatorë në `chain/network`, listat e lejuara dhe `chain/.env`. Kur ekzekutohet sërish, i mban sekretet dhe rrjetin ekzistues. `npm run setup -- --reset-network` krijon rrjet të ri (pastaj `npm run chain:reset`) |
| `npm run chain:up` | Nis 4 validatorët Besu dhe PostgreSQL (`docker compose up -d`) |
| `npm run contracts:deploy` | Me llogarinë e qeverisësit, vendos `InstitutionRegistry` dhe `DiplomaRegistry`, pastaj regjistron UP-në: `addInstitution("did:web:uni-pr.edu", "Universiteti i Prishtinës “Hasan Prishtina”")`, `addIssuer(1, llogaria lëshuese)` dhe `addSealKey(1, "seal-2026-1", çelësi publik P-256)`. Shkruan `deployments/kadis.json`. Nëse kontratat ekzistojnë, nuk bën asgjë, përveçse me `KADIS_REDEPLOY=1` |
| `npm run dev` | Nis backend-in (`:3000`) dhe frontend-in (`:5173`) |

Në nisje, backend-i ([`backend/src/app.ts`](../backend/src/app.ts)) zbaton skemën ([`schema.sql`](../backend/src/schema.sql)), mbjell regjistrin e programeve dhe llogaritë demo, dhe lidhet me rrjetin. Ndalet nëse `KADIS_ISSUER_KEY` nuk është llogaria e regjistruar te `deployments/kadis.json`. Paralajmëron nëse çelësi i vulës te `.env` nuk është ai që është regjistruar në `InstitutionRegistry`, sepse atëherë çdo verifikim do të dështonte.

### Hapi 1: SEMS dërgon diplomimin

Kur studenti i ka plotësuar të gjitha detyrimet, SEMS e thërret lidhësin ([`backend/src/routes/sems.ts`](../backend/src/routes/sems.ts)):

```http
POST /api/sems/graduations
x-api-key: <KADIS_SEMS_API_KEY>
content-type: application/json
```

```json
{
  "semsRef": "SEMS-FIEK-2026-0001",
  "student": {
    "studentId": "FIEK-2023-0117",
    "givenName": "Arta",
    "familyName": "Krasniqi",
    "birthDate": "2004-04-15",
    "birthPlace": "Prishtinë"
  },
  "programCode": "FIEK-BSC-IKS",
  "ectsCompleted": 180,
  "averageGrade": 9.12,
  "thesisTitle": "Verifikimi i diplomave me kredenciale të verifikueshme dhe blockchain",
  "completionDate": "2026-07-10",
  "allExamsPassed": true
}
```

Lidhësi ([`backend/src/sems.ts`](../backend/src/sems.ts)) e refuzon rastin, me të gjitha arsyet në një listë, nëse nuk plotësohet ndonjë nga këto kushte:

- `semsRef`, ID e studentit, emri, mbiemri dhe vendi i lindjes janë të pranishme, dhe datat janë të vlefshme (`YYYY-MM-DD`).
- Data e diplomimit nuk është në të ardhmen, dhe data e lindjes është të paktën 16 vjet para saj.
- Nota mesatare është ndërmjet 6 dhe 10, ECTS-të janë numër i plotë, dhe SEMS konfirmon `allExamsPassed: true`.
- Programi ekziston në regjistrin e programeve, dhe ECTS-të arrijnë sa kërkon programi.
- **AKA:** data e diplomimit bie brenda periudhës së akreditimit të programit (`accredited_from` deri `accredited_until`).

Regjistri i programeve në demo (vendimet e AKA-s janë fiktive):

| Kodi | Programi | Niveli (EQF) | ECTS | Vendimi i AKA-s | Akredituar |
|---|---|---|---|---|---|
| `FIEK-BSC-IKS` | Inxhinieri Kompjuterike dhe Softuerike | Bachelor (6) | 180 | `AKA-DEMO-2024/017` | 01.10.2024 – 30.09.2029 |
| `FIEK-BSC-TEL` | Telekomunikacion | Bachelor (6) | 180 | `AKA-DEMO-2023/044` | 01.10.2023 – 30.09.2028 |
| `FIEK-BSC-EEN` | Elektroenergjetikë | Bachelor (6) | 180 | `AKA-DEMO-2023/045` | 01.10.2023 – 30.09.2028 |
| `FIEK-MSC-IKS` | Inxhinieri Kompjuterike dhe Softuerike | Master (7) | 120 | `AKA-DEMO-2024/018` | 01.10.2024 – 30.09.2029 |
| `FIEK-BSC-PIL` | Program pilot, me akreditim të skaduar | Bachelor (6) | 180 | `AKA-DEMO-2020/099` | 01.10.2020 – 30.09.2025 |

Përgjigjet e lidhësit:

| Përgjigjja | Kur |
|---|---|
| `201` me `{status: "created", id, diplomaNumber}` | Rasti u pranua |
| `200` me `{status: "duplicate", id, diplomaNumber}` | I njëjti `semsRef` ekziston, prandaj kthehet rasti ekzistues |
| `422` me `{error, errors: [...]}` | Të dhënat nuk i plotësojnë kushtet |
| `401` | Çelësi API mungon ose është i gabuar |

Kur e pranon rastin, KADIS:

1. i jep numrin e diplomës `<fakulteti>-<viti i diplomimit>-<numri rendor me 6 shifra>`, p.sh. `FIEK-2026-000002`;
2. krijon një DEK të ri për këtë diplomë dhe i enkripton të dhënat personale me të;
3. e vendos statusin `received` dhe shkruan `sems.received` në regjistrin e auditimit, në të njëjtin transaksion të bazës.

Një rast i refuzuar shkruhet në auditim si `sems.rejected`, bashkë me arsyet. Nga 7 rastet demo, 5 pranohen dhe 2 refuzohen:

- **Gent Shala** refuzohet: akreditimi i `FIEK-BSC-PIL` mbaroi më 30.09.2025, kurse ai u diplomua më 14.07.2026.
- **Lirie Kelmendi** refuzohet: ka 172 nga 180 ECTS.

SEMS mund ta pyesë rastin më vonë, me të njëjtin çelës API. `GET /api/sems/graduations/:semsRef` kthen statusin, gjurmën dhe, pasi diploma lëshohet, lidhjen e verifikimit, që SEMS ta shtypë si QR në diplomën në letër.

Në demo, rolin e SEMS-it e luan komanda `npm run sems:seed`, që i dërgon 7 rastet me HTTP dhe çelës API, ose butoni **Ngarko rastet demo nga SEMS** në panelin e stafit. Butoni **+ Student i ri demo** dërgon një student të rastësishëm, me `semsRef` të ri.

### Hapi 2: Referenti, dekani, rektori

```mermaid
stateDiagram-v2
  [*] --> received: SEMS, rasti u pranua
  received --> submitted: referenti e dërgon
  submitted --> dean_approved: dekani e miraton
  dean_approved --> issuing: rektori e miraton
  issuing --> issued: lëshimi përfundoi
  issuing --> failed: një hap dështoi
  failed --> issuing: rektori ose administratori e rinis
  issued --> revoked: rektori ose administratori e revokon
  received --> rejected: referenti e refuzon
  submitted --> rejected: dekani e refuzon
  dean_approved --> rejected: rektori e refuzon
```

- **Ndarja e detyrave.** Çdo rol vepron vetëm mbi rastet në statusin e vet ([`allowedActions`](../backend/src/issuance.ts)): referenti mbi `received`, dekani mbi `submitted`, rektori mbi `dean_approved`. Dekani nuk mund të miratojë para referentit; testi e2e e kontrollon këtë (`403`).
- **Çdo kalim është compare-and-set mbi statusin:** `UPDATE … WHERE id = $1 AND status = $2`. Nëse rasti ka ndryshuar ndërkohë, kërkesa merr `409`. Hyrja e auditimit shkruhet në të njëjtin transaksion.
- **Refuzimi kërkon arsye me shkrim**, që ruhet deri në 500 shenja.
- **Leximi.** Çdo anëtar i stafit i sheh rastet dhe detajet e tyre. Regjistrin e plotë të auditimit e shohin vetëm rektori dhe administratori.
- **Në ndërfaqe:** referenti klikon *Dërgo te dekani*, dekani *Mirato*, rektori *Mirato dhe lësho diplomën*. Kush ka të drejtë refuzimi sheh edhe *Refuzo…*.

### Hapi 3: Lëshimi (miratimi i rektorit)

```mermaid
sequenceDiagram
  autonumber
  participant R as Rektori
  participant K as Backend-i KADIS
  participant Q as Radha e ankorimit
  participant D as DiplomaRegistry
  participant I as InstitutionRegistry
  R->>K: mirato, statusi bëhet issuing
  K->>K: dekripton të dhënat me DEK-un, lexon programin
  K->>K: ndërton VC 2.0, credentialStatus tregon DiplomaRegistry
  K->>K: vula ecdsa-jcs-2019 me çelësin P-256 seal-2026-1
  K->>K: gjurma = SHA-256(JCS(VC e vulosur)), VC-ja ruhet e enkriptuar
  K->>Q: anchor(gjurma)
  Q->>D: getRecord(gjurma), a ekziston?
  Q->>D: issue(gjurma), transaksion tip 0, gasPrice 0
  D->>I: activeInstitutionOf(llogaria lëshuese)
  I-->>D: 1, UP-ja është aktive
  D-->>Q: ngjarja DiplomaIssued, p.sh. blloku 142
  Q->>D: getRecord(gjurma) dhe krahasimi
  Q-->>K: dëftesa KadisAnchorReceipt
  K->>K: kopja AES-128-GCM për QR-në, PDF me dy bashkëngjitje
  K->>K: PDF e enkriptuar në storage, statusi issued, auditimi
```

Çfarë ndodh në secilën fazë ([`backend/src/issuance.ts`](../backend/src/issuance.ts), funksioni `issue()`):

1. **Kredenciali.** KADIS i dekripton të dhënat personale me DEK-un e diplomës dhe ndërton një W3C VC 2.0 të tipit `KadisDiplomaCredential` ([`shared/src/vc.ts`](../shared/src/vc.ts)):
   - lëshuesi është `did:web:uni-pr.edu`, me emrin e UP-së;
   - `credentialSubject` mban ID-në e studentit, emrin, mbiemrin, datën dhe vendin e lindjes, dhe `achievement` me numrin e diplomës, titullin, nivelin, nivelin EQF, programin dhe kodin e tij, fakultetin, ECTS-të, notën mesatare (shkalla 6–10), datën e diplomimit, akreditimin e AKA-s (agjencia, vendimi, afati) dhe temën;
   - `credentialStatus` është `{id: "eip155:38383:<DiplomaRegistry>", type: "KadisBlockchainStatus", chainId, registry}`, pra tregon kontratën ku do të gjendet gjurma;
   - `validFrom` është koha e lëshimit.
2. **Vula.** KADIS shton një `DataIntegrityProof` me `ecdsa-jcs-2019` ([`shared/src/dataIntegrity.ts`](../shared/src/dataIntegrity.ts)). Nënshkruhet `SHA-256(JCS(konfigurimi i provës)) ‖ SHA-256(JCS(VC pa provë))` me ECDSA P-256, dhe `proofValue = "z" + base58btc(r‖s)`. Metoda e verifikimit është `did:web:uni-pr.edu#seal-2026-1`.
3. **Gjurma.** `gjurma = SHA-256(JCS(VC e vulosur))`, pra mbulon edhe vulën. JCS (RFC 8785) jep të njëjtat bajte për të njëjtin JSON, pavarësisht hapësirave dhe renditjes së fushave. VC-ja e vulosur dhe gjurma ruhen **para ankorimit**, që një rinisje të përdorë të njëjtin kredencial dhe të njëjtën gjurmë. Auditimi shkruan `diploma.sealed`.
4. **Ankorimi** ([`backend/src/chain.ts`](../backend/src/chain.ts), `anchor()`). Të gjitha shkrimet kalojnë nga një radhë e vetme, që nonce-t të mos përplasen. Radha:
   - lexon `getRecord(gjurma)`. Nëse gjurma është regjistruar më parë nga e njëjta llogari (në një provë të mëparshme), e rindërton dëftesën nga ngjarja `DiplomaIssued` dhe nuk shkruan sërish;
   - përndryshe dërgon `issue(gjurma)` nga llogaria lëshuese, si transaksion të tipit 0 me `gasPrice: 0`, dhe pret 1 konfirmim, deri në 60 sekonda;
   - pas bllokut e lexon regjistrimin sërish dhe kërkon statusin `Active`, institucionin 1 dhe llogarinë lëshuese. Nëse diçka nuk përputhet, ndalet me gabim.

   Auditimi shkruan `diploma.anchored`, me transaksionin dhe bllokun.
5. **Dëftesa.** `KadisAnchorReceipt` mban `chainId`-n, kontratën, gjurmën, transaksionin, bllokun dhe hash-in e tij, kohën e ankorimit (`issuedAt` nga zinxhiri), institucionin dhe llogarinë lëshuese.
6. **Kopja e QR-së** ([`shared/src/copy.ts`](../shared/src/copy.ts)). KADIS krijon një `copyId` (UUID i rastësishëm) dhe një çelës të rastësishëm 128-bit, dhe ruan vetëm `AES-128-GCM(gzip(JSON {vc, receipt}))`, me `kadis-copy:<copyId>` si AAD. Kodi QR tregon `{KADIS_PUBLIC_URL}/v/<copyId>#k=<çelësi>`. Shfletuesit nuk e dërgojnë kurrë te serveri pjesën pas `#`, prandaj portali nuk mund t'i lexojë kopjet që shërben.
7. **PDF-ja** ([`backend/src/pdf.ts`](../backend/src/pdf.ts)). Diplomë A4 horizontale, me kodin QR, me fundfaqe që tregon vulën, bllokun dhe gjurmën, dhe me **dy skedarë JSON të bashkëngjitur** ([seksioni 5](#5-diploma-e-lëshuar-pdf-ja-dhe-dy-skedarët-json-brenda-saj)).
8. **Ruajtja.** PDF-ja enkriptohet me DEK-un dhe shkruhet një herë: `putOnce` refuzon të mbishkruajë. Ruhet edhe SHA-256 e saj. Në një transaksion të vetëm, kopja shkon në `verification_copies`, statusi bëhet `issued` dhe auditimi shkruan `diploma.issued`.

**Dështimi dhe rinisja.** Çdo gabim e kalon rastin në `failed`, e ruan mesazhin dhe shkruan `diploma.issue_failed`; rektori merr përgjigjen `502`. Rektori ose administratori klikon *Provo sërish lëshimin*. VC-ja e ruajtur përdoret sërish, pra edhe gjurma mbetet e njëjta, dhe `anchor()` nuk krijon regjistrim të dytë nëse gjurma është tashmë në zinxhir. Për një rast kufitar të kësaj rruge, shih [Kufizime të njohura](#12-kufizime-të-njohura).

### Hapi 4: I diplomuari e merr diplomën

Te faqja e diplomës, stafi:

- klikon **Shkarko PDF-në**. Backend-i e lexon skedarin e enkriptuar, e dekripton, kontrollon që SHA-256 e tij të jetë ajo që u ruajt dhe shkruan `diploma.pdf_downloaded` në auditim;
- sheh kodin QR dhe mund të klikojë **Hap verifikimin**.

SEMS e merr lidhjen e verifikimit me `GET /api/sems/graduations/:semsRef`, që QR-ja të shtypet edhe në diplomën në letër. Në prodhim, i diplomuari mund ta marrë PDF-në përmes portalit ose përmes eKosovës.

### Hapi 5: Verifikimi

Ka dy hyrje, dhe të dyja përfundojnë te i njëjti verifikues ([`shared/src/verify.ts`](../shared/src/verify.ts)):

1. **Skanimi i QR-së.** Hapet `/v/<copyId>#k=<çelësi>`. Shfletuesi e shkarkon zarfin e enkriptuar nga `/api/public/copies/<copyId>` dhe e dekripton vetë, duke marrë `{vc, receipt}`.
2. **Faqja `/verifiko`.** Verifikuesi e tërheq PDF-në e diplomës në faqe. Shfletuesi i nxjerr `diploma-vc.json` dhe `ankorimi.json` me pdf-lib ([`readDiplomaPdf`](../shared/src/pdfAttachments.ts)). PDF-ja **nuk ngarkohet** askund. Pranohet edhe vetëm `diploma-vc.json`, ose lidhja e QR-së e ngjitur me dorë.

Pastaj shfletuesi merr `/api/public/config` (`chainId` dhe adresat e dy kontratave) dhe krijon një lidhje vetëm-lexim me portën `/rpc` ([`frontend/src/verifier.ts`](../frontend/src/verifier.ts)).

```mermaid
sequenceDiagram
  participant V as Shfletuesi i verifikuesit
  participant P as Portali KADIS
  participant D as DiplomaRegistry
  participant I as InstitutionRegistry
  V->>P: GET /api/public/copies/copyId
  P-->>V: zarfi i enkriptuar
  V->>V: dekriptimi me çelësin nga fragmenti i URL-së
  V->>P: GET /api/public/config
  V->>V: kontrollet 1 dhe 2, formati dhe gjurma
  V->>D: getRecord(gjurma) përmes /rpc, kontrolli 3
  V->>I: getInstitution(id), kontrolli 4
  V->>I: getSealKey(id, seal-2026-1), kontrolli 5
  V->>V: vula ecdsa-jcs-2019, kontrolli 6
  V->>V: statusi i regjistrimit, kontrolli 7
  V->>P: eth_getTransactionReceipt përmes /rpc, kontrolli 8
  V->>V: vendimi
```

Rezultati del si **Diplomë e vlefshme**, **Diplomë e revokuar** ose **Diplomë e pavlefshme** ([seksioni 6](#6-kontrollet-e-verifikimit)), me listën e kontrolleve dhe me të dhënat e diplomës nga VC-ja. Kur diploma është e pavlefshme, faqja shënon që të dhënat e treguara **nuk janë konfirmuar**.

### Hapi 6: Revokimi

Rektori ose administratori hap një diplomë të lëshuar dhe zgjedh *Revoko…*. Arsyeja zgjidhet nga një listë e mbyllur dhe ruhet në zinxhir si kod i shkurtër, jo si tekst i lirë:

| Kodi në zinxhir | Arsyeja |
|---|---|
| `data-error` | Gabim në të dhëna |
| `replaced` | Zëvendësuar me diplomë të korrigjuar |
| `senate-decision` | Vendim i Senatit |
| `court-decision` | Vendim gjyqësor |
| `fraud` | Parregullsi / mashtrim |

Mund të shënojë edhe numrin e diplomës zëvendësuese, që duhet të jetë një diplomë tjetër e lëshuar; gjurma e saj shkon në `replacedBy`. Pas konfirmimit, KADIS ([`revokeDiploma`](../backend/src/issuance.ts)):

1. thërret `DiplomaRegistry.revoke(gjurma, arsyeja si bytes32, replacedBy ose zero)` përmes radhës së ankorimit;
2. kontrata kontrollon që llogaria të jetë aktive, që diploma të ekzistojë, të mos jetë revokuar dhe t'i përkasë të njëjtit institucion. Pastaj ruan statusin `Revoked`, kohën, arsyen dhe zëvendësuesen, dhe lëshon ngjarjen `DiplomaRevoked`;
3. KADIS e lexon regjistrimin sërish dhe kërkon statusin `Revoked`;
4. e kalon rastin në `revoked` (compare-and-set) dhe ruan transaksionin, bllokun, kohën dhe emrin e atij që e revokoi. Auditimi shkruan `diploma.revoked`.

PDF-ja në duart e të diplomuarit nuk ndryshon. Statusi jeton në zinxhir, prandaj çdo kopje e diplomës (PDF, QR, letër) verifikohet tani si **e revokuar**, me arsyen, kohën dhe diplomën zëvendësuese. Revokimi nuk zhbëhet.

**Korrigjimi**, p.sh. për një gabim në emër: lëshohet diplomë e re, me rast të ri nga SEMS dhe me gjurmë të re. E vjetra revokohet me `replaced` dhe lidhet me të renë përmes `replacedBy`.

### Hapi 7: Zgjerimi dhe rrotullimi i çelësave

- **Një universitet i ri.** Qeverisësi thërret `addInstitution(did, emri)`, `addIssuer(id, llogaria)` dhe `addSealKey(id, keyId, çelësi publik)`. Llogaria e re lëshuese duhet shtuar edhe te `accounts-allowlist` në `permissions_config.toml` të çdo nyjeje. Verifikuesi nuk ka nevojë për asgjë të re, sepse institucionin dhe çelësin i lexon nga regjistrimi i diplomës. Backend-i i sotëm i shërben një institucioni (një DID, një llogari, një çelës vule), prandaj secili universitet mban instancën e vet të KADIS-it, derisa backend-i të zgjerohet për shumë institucione.
- **Rrotullimi i çelësit të vulës.** Qeverisësi shton çelësin e ri (`addSealKey`) dhe tërheq të vjetrin (`revokeSealKey`). Diplomat e ankoruara para tërheqjes mbeten të vlefshme, me paralajmërim në kontrollin 5. Një diplomë e ankoruar pas tërheqjes dështon.
- **Rrotullimi i llogarisë lëshuese.** `addIssuer` për llogarinë e re dhe `removeIssuer` për të vjetrën. Regjistrimet e vjetra mbeten, dhe çdo llogari aktive e të njëjtit institucion mund t'i revokojë.
- **Pezullimi.** `setInstitutionActive(id, false)`: institucioni nuk lëshon dhe nuk revokon më. Diplomat e lëshuara më parë mbeten të vlefshme, me paralajmërim në kontrollin 4.
- **Diplomat e vjetra.** Gjeneratat që janë në SEMS mund të ankorohen në grupe me `issueBatch`. Kontrata e mbështet; backend-i sot ankoron një diplomë në një transaksion.
- **Validatorët.** Një anëtar i ri shtohet në `nodes-allowlist` dhe me votim QBFT.

---

## 5. Diploma e lëshuar: PDF-ja dhe dy skedarët JSON brenda saj

PDF-ja është diplomë e zakonshme, që mund të shtypet. Tri gjëra e bëjnë të verifikueshme:

1. **Kodi QR** (poshtë djathtas, *Skano për verifikim*) hap kopjen e enkriptuar të verifikimit. Mjafton një foto ose një kopje në letër.
2. **Fundfaqja** e thotë me fjalë: data e lëshimit, metoda e vulës (`did:web:uni-pr.edu#seal-2026-1`, `ecdsa-jcs-2019`), rrjeti (`chainId` 38383), blloku dhe gjurma SHA-256.
3. **Dy skedarë JSON të bashkëngjitur** brenda PDF-së (skedarë të ngulitur, `/EmbeddedFiles`). Duken te paneli i bashkëngjitjeve në Adobe Acrobat Reader ose në Firefox, dhe faqja `/verifiko` i lexon automatikisht.

| Skedari | Çfarë është | Përshkrimi i ruajtur në PDF |
|---|---|---|
| `diploma-vc.json` | **Diploma vetë**, e lexueshme nga makina: VC 2.0 e vulosur nga UP (`application/vc`, `AFRelationship: Alternative`) | *Kredenciali i verifikueshëm (W3C VC 2.0) i diplomës, i vulosur me ecdsa-jcs-2019* |
| `ankorimi.json` | **Dëftesa e ankorimit**: ku dhe kur u regjistrua gjurma në blockchain (`application/json`, `AFRelationship: Supplement`) | *Dëftesa e ankorimit në blockchain-in privat KADIS* |

Në faqe janë edhe: “REPUBLIKA E KOSOVËS”, emri i universitetit dhe i fakultetit, “DIPLOMË”, emri i të diplomuarit, data dhe vendi i lindjes, programi, ECTS-të, nota mesatare, titulli, data e diplomimit, numri i diplomës, ID e studentit, vendimi i akreditimit, vijat e nënshkrimit të dekanit dhe të rektorit, dhe shenja e vulës elektronike P-256. Të dhënat meta të PDF-së (titulli, autori, gjuha `sq-AL`, data) marrin kohën e ankorimit.

### 5.1 `diploma-vc.json`: kredenciali i vulosur

Diploma e Artës, siç e lëshoi KADIS në demo. Vetëm `proofValue` është shkurtuar:

```json
{
  "@context": ["https://www.w3.org/ns/credentials/v2"],
  "id": "urn:uuid:eec61cbb-61b0-4f03-bec8-0b7e4e4f8e6d",
  "type": ["VerifiableCredential", "KadisDiplomaCredential"],
  "issuer": {
    "id": "did:web:uni-pr.edu",
    "name": "Universiteti i Prishtinës “Hasan Prishtina”"
  },
  "validFrom": "2026-12-06T15:02:52Z",
  "name": "Diplomë Bachelor - Inxhinieri Kompjuterike dhe Softuerike",
  "credentialSubject": {
    "type": "Graduate",
    "studentId": "FIEK-2023-0117",
    "givenName": "Arta",
    "familyName": "Krasniqi",
    "birthDate": "2004-04-15",
    "birthPlace": "Prishtinë",
    "achievement": {
      "type": "Diploma",
      "diplomaNumber": "FIEK-2026-000002",
      "title": "Bachelor i Shkencave Inxhinierike (BSc) në Inxhinieri Kompjuterike dhe Softuerike",
      "level": "Bachelor",
      "eqfLevel": 6,
      "programme": "Inxhinieri Kompjuterike dhe Softuerike",
      "programmeCode": "FIEK-BSC-IKS",
      "faculty": "Fakulteti i Inxhinierisë Elektrike dhe Kompjuterike",
      "ects": 180,
      "averageGrade": 9.12,
      "gradingScale": "6-10",
      "completionDate": "2026-07-10",
      "accreditation": {
        "agency": "Agjencia e Kosovës për Akreditim (AKA)",
        "decision": "AKA-DEMO-2024/017",
        "validUntil": "2029-09-30"
      },
      "thesisTitle": "Verifikimi i diplomave me kredenciale të verifikueshme dhe blockchain"
    }
  },
  "credentialStatus": {
    "id": "eip155:38383:0x817BF4435d602c17dEEb1F2EB6E081ADB5702112",
    "type": "KadisBlockchainStatus",
    "chainId": 38383,
    "registry": "0x817BF4435d602c17dEEb1F2EB6E081ADB5702112"
  },
  "proof": {
    "type": "DataIntegrityProof",
    "cryptosuite": "ecdsa-jcs-2019",
    "created": "2026-12-06T15:02:52Z",
    "verificationMethod": "did:web:uni-pr.edu#seal-2026-1",
    "proofPurpose": "assertionMethod",
    "@context": ["https://www.w3.org/ns/credentials/v2"],
    "proofValue": "z4wqhGHXPQH8hEJH…ZxB4S4BAo4c2"
  }
}
```

- `credentialStatus` tregon kontratën `DiplomaRegistry` në rrjetin 38383. Është **nën vulë**, prandaj nuk mund të ndryshohet pa e prishur vulën. Verifikuesi e merr adresën e kontratës nga konfigurimi i portalit, që tregon të njëjtën adresë.
- `proof` është vula elektronike e UP-së: ECDSA P-256 mbi kredencialin në formë JCS. Çelësin publik të `#seal-2026-1` verifikuesi nuk e merr nga kredenciali dhe as nga serveri i UP-së, por nga `InstitutionRegistry` (kontrolli 5).
- Të dhënat personale janë këtu, në skedarin e të diplomuarit. **Nuk** janë në blockchain.

### 5.2 `ankorimi.json`: dëftesa e ankorimit

```json
{
  "type": "KadisAnchorReceipt",
  "version": 1,
  "chainId": 38383,
  "registry": "0x817BF4435d602c17dEEb1F2EB6E081ADB5702112",
  "digest": "0x4f5a7f08d09d5b5e05b9efd5dfc0e627fb1a658b840efacac518405c7c231a15",
  "transactionHash": "0x5b31da00e2ff00e202df400aeaf9f1913cceb099fb571ea412d47f9d35af19c7",
  "blockNumber": 142,
  "blockHash": "0xc3bfb707178c3693c7750c6cd3dbd517b0f528d15990ad654f70f7695889bd99",
  "anchoredAt": "2026-12-06T15:02:53.000Z",
  "institutionId": 1,
  "issuerAccount": "0x4da6Be5935f2F08aD09d88b0AE904fD923Ef1cBB"
}
```

Dëftesa qëndron jashtë VC-së, sepse VC-ja nuk mund ta mbajë gjurmën e vet. Ajo vetëm i shkurton kërkimet dhe i lejon verifikuesit ta zbulojë herët një VC të ndryshuar (kontrolli 2). Verifikuesi **nuk i beson**: regjistrimin e kërkon në kontratë me gjurmën që e llogarit vetë.

### 5.3 Regjistrimi në `DiplomaRegistry`

`getRecord(0x4f5a7f08…7c231a15)`, i lexuar nga zinxhiri më 14 dhjetor 2026:

```text
institutionId: 1
issuer:        0x4da6Be5935f2F08aD09d88b0AE904fD923Ef1cBB
issuedAt:      1796569373      // 06.12.2026 15:02:53 UTC (16:02:53 në Kosovë), blloku #142
status:        1               // 0 nuk ekziston · 1 aktive · 2 e revokuar
revokedAt:     0
reason:        0x00…00         // p.sh. "data-error" pas revokimit
replacedBy:    0x00…00         // gjurma e diplomës zëvendësuese
```

Transaksioni `0x5b31da00…af19c7` është i tipit 0, me `gasPrice` 0, nga llogaria lëshuese te `DiplomaRegistry`. Thirrja është `issue(bytes32)` (selektori `0x0f75e81f`), me gjurmën si argument. Hash-i i bllokut #142 në zinxhir është `0xc3bfb707…89bd99`, i njëjtë me atë të dëftesës.

### 5.4 Si lidhen skedarët me zinxhirin

```mermaid
flowchart LR
  VC["diploma-vc.json<br/>credentialStatus.registry = 0x817B...2112"]
  H["SHA-256(JCS(VC))<br/>0x4f5a7f08...7c231a15"]
  RC["ankorimi.json<br/>digest 0x4f5a7f08..."]
  DR["DiplomaRegistry 0x817B...2112<br/>getRecord(0x4f5a7f08...)<br/>statusi 1, institucioni 1, blloku 142"]
  IR["InstitutionRegistry 0xC0B5...709f<br/>institucioni 1 = did:web:uni-pr.edu<br/>seal-2026-1 = 0x0224e3a5..."]
  VC --> H
  H -->|"e njëjtë me"| RC
  H -->|"çelësi i regjistrimit"| DR
  VC -->|"credentialStatus"| DR
  VC -->|"proof.verificationMethod"| IR
  DR -->|"institutionId"| IR
```

### 5.5 Rillogaritni gjurmën vetë

Nxirreni `diploma-vc.json` nga PDF-ja (p.sh. nga paneli i bashkëngjitjeve në Firefox), pastaj:

```bash
python -c "import json,hashlib; d=json.load(open('diploma-vc.json',encoding='utf-8')); print('0x'+hashlib.sha256(json.dumps(d,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest())"
```

Për këto dokumente, `sort_keys` me ndarës kompaktë jep të njëjtat bajte si JCS-ja e projektit; u provua kundrejt [`shared/src/jcs.ts`](../shared/src/jcs.ts). Rezultati duhet të jetë i njëjtë me `digest` te `ankorimi.json` dhe me çelësin e regjistrimit në `DiplomaRegistry`.

---

## 6. Kontrollet e verifikimit

Çdo kontroll mbaron në një nga këto gjendje:

- **ok**;
- **warn**: diploma mbetet e vlefshme, por verifikuesi duhet ta dijë diçka;
- **fail**;
- **skip**: kontrolli nuk u krye, sepse mungon një parakusht.

Kontrollet bëhen në shfletuesin e verifikuesit, me këtë radhë ([`verifyDiploma()`](../shared/src/verify.ts)). I njëjti kod ekzekutohet edhe në testin e2e.

| # | Kontrolli (`id`) | Burimi | Çfarë krahasohet | Dështon kur |
|---|---|---|---|---|
| 1 | Formati i kredencialit (`format`) | Kredenciali | Struktura VC 2.0, lëshuesi si DID, `DataIntegrityProof` me `ecdsa-jcs-2019` | Nuk është kredencial KADIS. **Ndalet këtu** |
| 2 | Gjurma kriptografike (`digest`) | Kredenciali dhe dëftesa | `SHA-256(JCS(VC))` kundrejt `digest` të dëftesës, kur ka dëftesë | VC-ja në PDF ose në kopje u ndryshua pas ankorimit |
| 3 | Regjistrimi në blockchain (`record`) | `DiplomaRegistry` | `getRecord(gjurma)` ekziston | Gjurma nuk është në zinxhir: VC e ndryshuar, ose e lëshuar jashtë KADIS-it. **Ndalet këtu**, me diagnozë të vulës |
| 4 | Institucioni lëshues (`institution`) | `InstitutionRegistry` | DID-i i institucionit që ankoroi = lëshuesi i VC-së | DID-të ndryshojnë. Institucion i pezulluar më vonë: **warn** |
| 5 | Çelësi i vulës (`sealKey`) | `InstitutionRegistry` | Metoda i përket DID-it; çelësi ekziston dhe ishte i vlefshëm në kohën e ankorimit | I panjohur, i shtuar pas ankorimit, ose i tërhequr para tij. I tërhequr më vonë: **warn** |
| 6 | Vula elektronike (`signature`) | UP-ja, me çelësin nga kontrolli 5 | Prova `ecdsa-jcs-2019` mbi VC-në | Çdo ndryshim në VC pas vulosjes, ose vulë nga një çelës tjetër |
| 7 | Statusi i diplomës (`status`) | `DiplomaRegistry` | Statusi i regjistrimit | E revokuar: tregohen koha, arsyeja dhe zëvendësuesja. Vendimi bëhet *e revokuar* |
| 8 | Transaksioni i ankorimit (`transaction`), vetëm kur ka dëftesë | Zinxhiri | Receipt-i i transaksionit ka ngjarjen `DiplomaIssued` për këtë gjurmë, nga `DiplomaRegistry` | Nuk përputhet: vetëm **warn**, sepse burimi i së vërtetës mbetet regjistri |

### Vendimi

| Vendimi | Kur |
|---|---|
| **Diplomë e vlefshme** | Asnjë *fail* në kontrollet 1–6, dhe regjistrimi në zinxhir është aktiv |
| **Diplomë e revokuar** | Asnjë *fail* në kontrollet 1–6, por regjistrimi është i revokuar. Diploma ishte e vërtetë, por është tërhequr |
| **Diplomë e pavlefshme** | Çdo *fail* në kontrollet 1–6 |

Një *warn* nuk e ndryshon kurrë vendimin.

### Koha që ka rëndësi

Vlefshmëria e çelësit të vulës gjykohet në **t = `issuedAt`**, kohën e bllokut ku u ankorua diploma. Këtë kohë e vendos kontrata nga `block.timestamp`; nuk është pretendim i lëshuesit, si `validFrom` ose `proof.created`. Kështu një çelës i vjedhur dhe i tërhequr nuk mund të përdoret për diploma “me datë të vjetër”: zinxhiri tregon kur u ankorua vërtet diploma.

Statusi i institucionit nuk ka nevojë për histori. `DiplomaRegistry` nuk lejon që një institucion i pezulluar të shkruajë, prandaj çdo regjistrim dëshmon vetë që institucioni ishte aktiv në bllokun e vet.

Akreditimi i programit kontrollohet nga lidhësi SEMS kur e pranon rastin ([hapi 1](#hapi-1-sems-dërgon-diplomimin)). Vendimi i AKA-s shkruhet në VC dhe është nën vulë, por verifikuesi nuk e pyet AKA-n: në këtë version akreditimet nuk janë në zinxhir.

### Ndalimet e hershme dhe diagnoza

Kur gjurma nuk gjendet në zinxhir (kontrolli 3), verifikimi ndalet me **e pavlefshme**. Para se të ndalet, `diagnoseUnanchored()` e kërkon DID-in e lëshuesit në `InstitutionRegistry`, merr çelësin e vulës dhe kontrollon nënshkrimin. Kështu i tregon verifikuesit cili rast është:

- *Nënshkrimi nuk përputhet me përmbajtjen: dokumenti është ndryshuar pas vulosjes.*
- *Nënshkrimi është i saktë, por diploma nuk është regjistruar në blockchain. Mos e pranoni.* Ky është rasti, p.sh., i një VC-je të vulosur me një çelës të vjedhur, por të paankoruar.

Nëse lëshuesi ose çelësi nuk janë në regjistër, diagnoza del *skip*.

### Çdo kontroll në detaje

#### Kontrolli 1: Formati i kredencialit (`format`)

- **Hyrja:** vetëm kredenciali.
- **Si:** `@context[0]` është `https://www.w3.org/ns/credentials/v2`; `type` përmban `VerifiableCredential`; lëshuesi është DID; `credentialSubject` ekziston; `proof` është `DataIntegrityProof` me `cryptosuite: ecdsa-jcs-2019`, `proofPurpose: assertionMethod`, një `verificationMethod` dhe një `proofValue` multibase (`z…`).
- **Pse:** asgjë tjetër nuk kontrollohet me siguri mbi një strukturë që nuk është kredencial KADIS.

#### Kontrolli 2: Gjurma kriptografike (`digest`)

- **Hyrja:** kredenciali dhe, kur vjen bashkë me të, dëftesa (nga PDF-ja ose nga kopja e QR-së).
- **Si:** `gjurma = SHA-256(JCS(VC))`. Nëse ka dëftesë, `digest` i saj duhet të jetë i njëjtë.
- **Zbulon:** një `diploma-vc.json` të ndryshuar, kur dëftesa ka mbetur e vjetra. Krahasimi vendimtar bëhet me zinxhirin, te kontrolli 3.

#### Kontrolli 3: Regjistrimi në blockchain (`record`)

- **Hyrja:** gjurma e llogaritur në shfletues dhe adresa e `DiplomaRegistry` nga `/api/public/config`.
- **Si:** `eth_call` për `getRecord(gjurma)`, përmes `/rpc`. Statusi `None` do të thotë që kjo gjurmë nuk është ankoruar kurrë.
- **Zbulon:** çdo ndryshim në VC, qoftë edhe një shenjë (nota, emri, data), dhe çdo VC të krijuar jashtë KADIS-it. Kur dështon, verifikimi ndalet dhe bëhet diagnoza e vulës.

#### Kontrolli 4: Institucioni lëshues (`institution`)

- **Hyrja:** `record.institutionId` dhe `getInstitution(id)`.
- **Si:** DID-i i institucionit që ankoroi gjurmën duhet të jetë i njëjtë me `issuer` të VC-së.
- **Rezultati:** **ok**; **warn** nëse institucioni është pezulluar pas lëshimit; **fail** nëse DID-të ndryshojnë, p.sh. kur një institucion tjetër i konsorciumit ankoron një VC që pretendon se është e UP-së.

#### Kontrolli 5: Çelësi i vulës (`sealKey`)

- **Hyrja:** `proof.verificationMethod` dhe `getSealKey(institutionId, keyId)`.
- **Si:** metoda duhet të jetë `<DID-i i institucionit>#<keyId>`. Çelësi duhet të jetë i regjistruar (`addedAt ≠ 0`), i regjistruar para ankorimit (`addedAt ≤ issuedAt`) dhe jo i tërhequr para tij (`revokedAt = 0` ose `revokedAt > issuedAt`).
- **Rezultati:** **ok**; **warn** nëse çelësi u tërhoq **pas** kësaj diplome, e cila mbetet e vlefshme; **fail** në rastet e tjera.
- Çelësi publik vjen gjithmonë nga zinxhiri: 33 bajtë P-256 të ngjeshur, që shfletuesi i zgjeron ([`shared/src/p256.ts`](../shared/src/p256.ts)) dhe i importon në WebCrypto.

#### Kontrolli 6: Vula elektronike (`signature`)

- **Hyrja:** VC-ja dhe çelësi nga kontrolli 5.
- **Si:** verifikimi W3C Data Integrity `ecdsa-jcs-2019`: hash-i i konfigurimit të provës (pa `proofValue`) bashkë me hash-in e VC-së pa provë, dhe kontrolli i nënshkrimit ECDSA P-256 (64 bajtë `r‖s`, në base58btc).
- **Zbulon:** çdo ndryshim në çdo fushë pas vulosjes. Një VC të ndryshuar zakonisht e kap më herët kontrolli 3. Kontrolli 6 kap një VC që është në zinxhir, por që nuk e ka vulën e UP-së, p.sh. një VC e ankoruar nga një llogari lëshuese e vjedhur, pa çelësin e vulës.

#### Kontrolli 7: Statusi i diplomës (`status`)

- **Hyrja:** `record.status`, `revokedAt`, `reason` dhe `replacedBy`.
- **Si:** `Active` jep **ok**. `Revoked` jep gjendjen *fail*, me kohën, arsyen (nga `REVOCATION_REASONS`) dhe gjurmën e diplomës zëvendësuese, kur ka. Vendimi bëhet **e revokuar**, jo *e pavlefshme*.

#### Kontrolli 8: Transaksioni i ankorimit (`transaction`)

- **Hyrja:** `transactionHash` nga dëftesa. Kontrolli bëhet vetëm kur ka dëftesë.
- **Si:** `eth_getTransactionReceipt`. Transaksioni duhet të ketë sukses dhe të ketë një log nga `DiplomaRegistry` me temën e `DiplomaIssued` dhe me gjurmën si temë të parë të indeksuar.
- **Rezultati:** **ok** ose **warn**. Nuk e ndryshon vendimin, sepse dëftesa vetëm shton detaje.

---

## 7. Sulmet dhe mbrojtja

| Sulmi | Si zbulohet ose ndalohet |
|---|---|
| Ndryshohet teksti i dukshëm i PDF-së (emri, nota) | Verifikuesi tregon të dhënat nga `diploma-vc.json` e vulosur, jo tekstin e shtypur. Ndryshimi duket sapo krahasohen |
| Ndryshohet `diploma-vc.json` brenda PDF-së | **2** (kundrejt dëftesës) dhe **3** (gjurma nuk është në zinxhir). Diagnoza: *ndryshuar pas vulosjes*. Testi e2e e provon me një notë të ndryshuar |
| Ndryshohen bashkë VC-ja dhe `ankorimi.json` | **3**: gjurma e re nuk është në zinxhir |
| Krijohet një kredencial i rremë, me çelësin e vet | **3**: në zinxhir shkruajnë vetëm llogaritë e lejuara (lista e Besu-s dhe `NotAnActiveIssuer`) |
| Vidhet çelësi i vulës, por jo llogaria lëshuese | **3**: VC-ja e re nuk mund të ankorohet. Diagnoza: *nënshkrimi i saktë, por i paregjistruar*. Qeverisësi e tërheq çelësin me `revokeSealKey` |
| Vidhet llogaria lëshuese, por jo çelësi i vulës | **6**: gjurma ankorohet, por vula nuk përputhet me çelësin e UP-së. Qeverisësi e heq llogarinë me `removeIssuer`; çdo shkrim mbetet i dukshëm në zinxhir |
| Vidhen të dyja | Diplomat e ankoruara pas `revokeSealKey` dështojnë në **5**; ato të mëparshmet mund të revokohen. Në prodhim çelësat janë në HSM dhe llogaria nënshkruan përmes Web3Signer |
| Një institucion tjetër i konsorciumit ankoron një VC “të UP-së” | **4**: DID-i i institucionit në regjistrim nuk është ai i VC-së |
| Një universitet revokon diplomën e një tjetri | Kontrata e refuzon: `WrongInstitution` |
| E njëjta diplomë ankorohet dy herë | Kontrata e refuzon: `AlreadyRecorded` |
| Lëshim pas pezullimit të institucionit | Kontrata e refuzon: `NotAnActiveIssuer` |
| Diplomë “me datë të vjetër”, pas tërheqjes së çelësit | **5**: koha që gjykohet është ajo e bllokut, jo e lëshuesit |
| Program pa akreditim në datën e diplomimit | Lidhësi SEMS e refuzon rastin (`422`) |
| Shkrim përmes portës publike | Porta `/rpc` refuzon çdo metodë jashtë listës. Edhe sikur të kalonte, Besu pranon vetëm llogaritë e lejuara. Testi e2e e provon me `eth_sendRawTransaction` |
| `eth_call` ndaj kontratave të tjera | Porta e refuzon |
| Thyerja e serverit të KADIS-it | Të dhënat personale janë të enkriptuara, me DEK për çdo diplomë. Kopjet e QR-së nuk lexohen pa fragmentin e URL-së. Regjistri i auditimit nuk lejon `UPDATE` dhe `DELETE`. Vendimi i verifikimit nuk varet nga baza e të dhënave |
| Numërimi i diplomave | ID-të publike janë UUID të rastësishme; numri i diplomës nuk del në URL |
| Validator i komprometuar | QBFT toleron një nga katër |
| Hamendësimi i fjalëkalimeve të stafit | scrypt dhe kufiri prej 10 tentimesh në 10 minuta për IP |
| Punonjës keqdashës | Tre role të ndara, compare-and-set mbi statusin, auditim me zinxhir hash-esh |

---

## 8. Kontratat inteligjente

Solidity 0.8.24, OpenZeppelin `AccessControl` 5, Hardhat. Optimizuesi është i ndezur (200 ekzekutime), me `evmVersion: london`.

### 8.1 InstitutionRegistry

Ndërfaqja, e shkurtuar ([kodi i plotë](../contracts/contracts/InstitutionRegistry.sol)):

```solidity
struct Institution { string did; string name; bool active; uint64 registeredAt; }
struct SealKey { bytes publicKey; uint64 addedAt; uint64 revokedAt; }   // P-256 i ngjeshur, 33 bajtë

// vetëm GOVERNOR_ROLE (konstruktori ia jep edhe DEFAULT_ADMIN_ROLE administratorit)
function addInstitution(string did, string name) returns (uint32 id);  // DID unik, aktiv që në fillim
function setInstitutionActive(uint32 id, bool active);
function addIssuer(uint32 id, address issuer);                          // një llogari, një institucion
function removeIssuer(address issuer);
function addSealKey(uint32 id, string keyId, bytes publicKey);
function revokeSealKey(uint32 id, string keyId);                        // revokedAt vendoset një herë

// lexim për këdo
function institutionCount() view returns (uint32);
function getInstitution(uint32 id) view returns (Institution);
function idOfDid(string did) view returns (uint32);
function institutionOf(address issuer) view returns (uint32);
function activeInstitutionOf(address issuer) view returns (uint32);     // 0 kur institucioni është i pezulluar
function getSealKey(uint32 id, string keyId) view returns (SealKey);    // addedAt == 0: nuk ekziston

event InstitutionAdded(uint32 indexed id, string did, string name);
event InstitutionStatusChanged(uint32 indexed id, bool active);
event IssuerAdded(uint32 indexed id, address indexed issuer);
event IssuerRemoved(uint32 indexed id, address indexed issuer);
event SealKeyAdded(uint32 indexed id, string keyId, bytes publicKey);
event SealKeyRevoked(uint32 indexed id, string keyId);
```

### 8.2 DiplomaRegistry

Ndërfaqja, e shkurtuar ([kodi i plotë](../contracts/contracts/DiplomaRegistry.sol)):

```solidity
enum Status { None, Active, Revoked }
struct Record {
  uint32 institutionId; address issuer; uint64 issuedAt;
  Status status; uint64 revokedAt; bytes32 reason; bytes32 replacedBy;
}

// vetëm llogaritë lëshuese të një institucioni aktiv
function issue(bytes32 digest);
function issueBatch(bytes32[] digests);                                  // p.sh. një ditë diplomimi
function revoke(bytes32 digest, bytes32 reason, bytes32 replacedBy);     // çdo llogari aktive e të njëjtit institucion

// lexim për këdo
function getRecord(bytes32 digest) view returns (Record);
function totalIssued() view returns (uint256);
function totalRevoked() view returns (uint256);
function institutions() view returns (address);                          // InstitutionRegistry, i pandryshueshëm

event DiplomaIssued(bytes32 indexed digest, uint32 indexed institutionId, address indexed issuer);
event DiplomaRevoked(bytes32 indexed digest, uint32 indexed institutionId, bytes32 reason, bytes32 replacedBy);
```

### 8.3 Çfarë refuzojnë kontratat

| Gabimi | Çfarë ndalon |
|---|---|
| `NotAnActiveIssuer` | Një llogari e panjohur, ose llogaria e një institucioni të pezulluar, nuk shkruan dot |
| `EmptyDigest`, `AlreadyRecorded` | Gjurmë bosh, ose e njëjta gjurmë dy herë |
| `UnknownDiploma`, `AlreadyRevoked` | Revokimi bëhet një herë dhe vetëm për diploma që ekzistojnë |
| `WrongInstitution` | Një universitet nuk revokon diplomat e një tjetri |
| `DidAlreadyRegistered`, `IssuerAlreadyAssigned` | Një DID i përket një institucioni; një llogari lëshon vetëm për një institucion |
| `InvalidPublicKey`, `SealKeyExists`, `UnknownSealKey` | Pranohen vetëm çelësa P-256 të ngjeshur (33 bajtë, me `0x02` ose `0x03` në fillim), dhe një ID çelësi nuk ripërdoret |
| `UnknownInstitution`, `EmptyValue`, `NotAnIssuer` | ID e panjohur, vlerë bosh, ose heqja e një llogarie që nuk është lëshuese |
| `AccessControlUnauthorizedAccount` (OpenZeppelin) | Çdo ndryshim i regjistrit të institucioneve nga dikush pa `GOVERNOR_ROLE` |

### 8.4 Gas-i i matur në rrjetin demo

| Veprimi | Gas | Kostoja |
|---|---|---|
| `issue`, diploma e parë në kontratë | 103 500 | 0 € |
| `issue`, diplomat e tjera (p.sh. e Artës, blloku 142) | ≈ 86 400 | 0 € |
| `revoke`, revokimi i parë | 86 314 | 0 € |
| `revoke`, revokimet e tjera | 69 202 | 0 € |

Veprimi i parë kushton më shumë, sepse numëruesi (`totalIssued` ose `totalRevoked`) kalon nga zero. Çmimi i gas-it është 0, prandaj asnjë veprim nuk paguhet.

### 8.5 Testet e kontratave

23 teste Hardhat ([`contracts/test/registry.test.ts`](../contracts/test/registry.test.ts)):

- **`InstitutionRegistry`:** DID-të janë unikë; vetëm qeverisësit e ndryshojnë listën; një llogari i shërben një institucioni; çelësat e vulës publikohen dhe e mbajnë historinë; institucionet e panjohura refuzohen; administratori zero dhe vlerat bosh refuzohen; vetëm qeverisësit pezullojnë dhe riaktivizojnë një institucion; vetëm qeverisësit heqin llogaritë lëshuese; vetëm qeverisësit tërheqin çelësat e vulës, dhe vetëm një herë; vetëm administratori cakton qeverisës të rinj.
- **`DiplomaRegistry`:** regjistrimi nuk ka të dhëna personale; një gjurmë e panjohur kthen regjistrim bosh; llogaritë joaktive refuzohen; dublikatat dhe gjurmët bosh refuzohen; `issueBatch` regjistron një grup në një transaksion; revokimi bëhet me arsye dhe vetëm brenda të njëjtit institucion; diplomat e vjetra mbeten të menaxhueshme pas rrotullimit të llogarisë; regjistri zero refuzohet; as i huaji as qeverisësi nuk lëshojnë ose revokojnë; institucioni i pezulluar nuk revokon; një grup me dublikatë refuzohet i tëri; revokimi nuk e mbishkruan lëshimin; dokumenti i ndryshuar jep gjurmë tjetër që nuk është në zinxhir.

Rreth gjysma e testeve kontrollojnë thirrje të paautorizuara (i huaj, qeverisës që prek diplomat, lëshues i një institucioni tjetër ose të pezulluar).

---

## 9. API-të dhe faqet

### 9.1 API-të e backend-it

| Metoda dhe shtegu | Kush | Çfarë bën |
|---|---|---|
| `GET /api/health` | Publike | `{ok, db, blockNumber}` |
| `GET /api/public/config` | Publike | `chainId`, adresat e dy kontratave, `rpcPath: "/rpc"` dhe lëshuesi. Në demo edhe llogaritë demo |
| `GET /api/public/network` | Publike | Gjendja e rrjetit: blloku, validatorët, lidhjet, kontratat, numrat, institucioni, llogaria lëshuese, çelësi i vulës |
| `GET /api/public/copies/:id` | Publike | Zarfi i enkriptuar i kopjes së verifikimit |
| `POST /rpc` | Publike | Porta JSON-RPC vetëm-lexim (shih [1.7](#17-kufijtë-e-besimit)) |
| `GET /.well-known/did.json` | Publike | Dokumenti DID i lëshuesit (`Multikey`), për pajtueshmëri me `did:web`. Verifikuesi i KADIS-it nuk e përdor: çelësin e merr nga zinxhiri |
| `POST /api/sems/graduations` | SEMS, me `x-api-key` | Pranimi i një diplomimi ([hapi 1](#hapi-1-sems-dërgon-diplomimin)) |
| `GET /api/sems/graduations/:semsRef` | SEMS, me `x-api-key` | Statusi, gjurma dhe lidhja e verifikimit |
| `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | Stafi | Hyrja dhe sesioni |
| `GET /api/diplomas?status=` | Stafi | Lista e rasteve; emrat dekriptohen në server |
| `GET /api/diplomas/:id` | Stafi | Detajet, veprimet e lejuara për rolin, QR-ja, historiku i auditimit |
| `POST /api/diplomas/:id/:action` | Stafi, sipas rolit | `submit`, `approve`, `reject` (me `{reason}`), `revoke` (me `{reason, replacedBy?}`), `retry` |
| `GET /api/diplomas/:id/pdf` | Stafi | PDF-ja e dekriptuar, pas kontrollit SHA-256 |
| `GET /api/audit` | Rektori, administratori | 200 hyrjet e fundit dhe kontrolli i gjithë zinxhirit të auditimit |
| `POST /api/demo/sems-seed` | Stafi, vetëm në demo | Rastet demo të SEMS-it (`{mode: "standard" \| "random"}`) |

### 9.2 Faqet e frontend-it

| Shtegu | Faqja | Kush |
|---|---|---|
| `/` | Faqja hyrëse | Publike |
| `/v/:copyId#k=…` | Verifikimi nga QR-ja | Publike |
| `/verifiko` | Verifikimi me PDF, me `diploma-vc.json` ose me lidhje | Publike |
| `/rrjeti` | Gjendja e blockchain-it, e rifreskuar çdo 3 sekonda | Publike |
| `/web3` | Konsola Web3: MetaMask, verifikim, lëshim, revokim, qeverisje, ngjarje | Publike; shkrimet sipas rolit në kontratë |
| `/hyr` | Hyrja e stafit | Publike |
| `/staf` | Lista e diplomave, filtrat, rastet demo | Stafi |
| `/staf/diploma/:id` | Detajet, rrjedha, veprimet, QR-ja, historiku | Stafi |
| `/staf/auditimi` | Regjistri i auditimit dhe kontrolli i zinxhirit | Rektori, administratori |

Çdo faqe ngarkohet si pjesë më vete: një telefon që hap lidhjen e QR-së ngarkon vetëm verifikuesin.

### 9.3 Llogaritë demo

| Email | Roli |
|---|---|
| `referenti@fiek.uni-pr.test` | Referent i FIEK |
| `dekani@fiek.uni-pr.test` | Dekan i FIEK |
| `rektori@uni-pr.test` | Rektor i UP |
| `admin@uni-pr.test` | Administrator i KADIS |

Fjalëkalimi i përbashkët është te `.env`, si `KADIS_DEMO_PASSWORD`.

---

## 10. Demo dhe prodhimi

| Demo | Propozimi për prodhim |
|---|---|
| Çelësi i vulës dhe çelësat e llogarive te `.env` | HSM (PKCS#11); llogaritë nënshkruajnë përmes Web3Signer me HSM |
| 4 validatorë në një kompjuter | Secili validator te një anëtar: UP, MASHTI, AKA, një universitet tjetër |
| Qeverisësi është një llogari e vetme | Multisig i MASHTI-t dhe AKA-s |
| Akreditimet e AKA-s në tabelën `programs`, me vendime fiktive | Të dhëna nga regjistri i AKA-s për programet e akredituara |
| SEMS simulohet, me çelës API | Lidhje me SEMS-in e UP-së, me mTLS |
| PDF me VC të bashkëngjitur | PDF/A-3 i plotë dhe vulë PAdES nga i njëjti HSM |
| Dosja `storage/` me skedarë vetëm-lexim | Ruajtje objektesh me Object Lock (WORM) |
| Hyrje me fjalëkalim | SSO e universitetit dhe MFA për dekanin dhe rektorin |
| Çelësi kryesor i enkriptimit te `.env` | KMS ose HSM |
| Porta RPC brenda backend-it | Pas WAF dhe CDN, me kufizim kërkesash; çdo anëtar mund të ketë portën e vet |
| `did:web:uni-pr.edu` dhe adresat e portalit janë të propozuara | Domene dhe certifikata reale të UP-së |

---

## 11. Riprodhimi

Kërkesat: Node.js 22 ose më i ri dhe Docker Desktop.

```powershell
npm install
npm run setup              # .env me çelësa të rinj dhe rrjeti QBFT në chain/network
npm run chain:up           # 4 validatorë Besu dhe PostgreSQL
npm run contracts:deploy   # kontratat, UP-ja, llogaria lëshuese, çelësi i vulës
npm run dev                # backend-i në :3000, frontend-i në http://localhost:5173

npm test                   # 6 teste të kodit të përbashkët dhe 12 teste Hardhat
npm run e2e                # e gjithë rrjedha, 15 hapa, kundrejt sistemit që po punon
npm run typecheck
```

Testet e kodit të përbashkët ([`shared/test/shared.test.ts`](../shared/test/shared.test.ts)) mbulojnë JCS-në, base58btc, base64url, ngjeshjen e çelësave P-256 dhe Multikey, vulën `ecdsa-jcs-2019` (edhe zbulimin e ndryshimeve) dhe kopjen e QR-së, që hapet vetëm me çelësin dhe ID-në e saj.

Testi e2e ([`backend/scripts/e2e.ts`](../backend/scripts/e2e.ts)) kërkon që rrjeti dhe backend-i të jenë të ndezur. Ai kalon këta 15 hapa:

1. backend-i, baza e të dhënave dhe blockchain-i përgjigjen;
2. lidhësi SEMS refuzon një student me ECTS të pamjaftueshme;
3. lidhësi SEMS refuzon thirrjet pa çelës API;
4. SEMS dërgon një student të rastësishëm;
5. stafi hyn në sistem (referent, dekan, rektor, administrator), dhe një fjalëkalim i gabuar refuzohet;
6. ndarja e detyrave: dekani nuk mund ta miratojë para referentit;
7. referenti e dërgon te dekani, dekani e miraton;
8. rektori e miraton: vula, ankorimi, PDF-ja dhe kopja e verifikimit;
9. verifikuesi e hap kopjen nga lidhja e QR-së, dhe kopja publike nuk ka tekst të qartë;
10. verifikimi përmes portës RPC jep diplomë të vlefshme, me çdo kontroll **ok**;
11. një notë e ndryshuar zbulohet menjëherë;
12. PDF-ja ka VC-në dhe dëftesën të bashkëngjitura, dhe verifikohet;
13. porta publike RPC refuzon shkrimet dhe thirrjet ndaj kontratave të tjera;
14. rektori e revokon diplomën, dhe verifikimi e tregon si të revokuar;
15. SEMS e sheh statusin, dhe zinxhiri i auditimit është i paprekur.

Për ta parë zinxhirin vetë, hapni faqen `/rrjeti`, ose pyeteni nyjen drejtpërdrejt nga kompjuteri i demos (Git Bash):

```bash
curl -s -X POST http://127.0.0.1:8545 -H 'content-type: application/json' \
  --data '{"jsonrpc":"2.0","id":1,"method":"qbft_getValidatorsByBlockNumber","params":["latest"]}'
```

Rrjeti nga e para: `npm run chain:reset` i fshin të dhënat e zinxhirit dhe të bazës. Pastaj ekzekutoni `npm run chain:up`, dhe në PowerShell `$env:KADIS_REDEPLOY=1; npm run contracts:deploy`. Për problemet e njohura të Docker Desktop dhe për verifikimin nga telefoni, shih [README](../README.md#probleme-të-njohura).

---

## 12. Kufizime të njohura

1. **Rinisja pas ankorimit në një zinxhir të gjatë.** Kur gjurma është tashmë në zinxhir, `anchor()` e rindërton dëftesën me `queryFilter(DiplomaIssued(gjurma), deployedAtBlock)`, pra duke kërkuar nga blloku i vendosjes deri te blloku i fundit. Besu nuk pranon `eth_getLogs` mbi më shumë se 5 000 blloqe (opsioni `--rpc-max-logs-range`, me vlerë të paracaktuar 5000). Në rrjetin demo, një kërkesë e tillë kthen gabimin `-32005 Requested range exceeds maximum RPC range limit`. Me një bllok në 2 sekonda, rreth 3 orë pas vendosjes së kontratave, *Provo sërish lëshimin* për një diplomë që ishte ankoruar tashmë do të dështonte sërish. Lëshimet e zakonshme nuk preken. Zgjidhje e mundshme: të ruhet hash-i i transaksionit para pritjes, ose ngjarjet të kërkohen në pjesë me nga 5 000 blloqe.
2. **Porta RPC është pikë besimi.** Shfletuesi e rillogarit vetë gjurmën dhe e kontrollon vetë vulën, por përgjigjet e kontratave (regjistrimi, institucioni, çelësi) i merr nga porta `/rpc` e serverit që i shërben faqen. Nga i njëjti server vijnë edhe adresat e kontratave (`/api/public/config`). Një server i komprometuar mund të kthejë përgjigje të rreme. Në prodhim, çdo anëtar i konsorciumit mund të mbajë portën e vet, dhe verifikuesi do të mund ta zgjidhte portën ose të krahasonte dy porta; kodi i sotëm e merr portën nga origjina e faqes.
3. **Akreditimi nuk është në zinxhir.** Periudhat e akreditimit të AKA-s janë në tabelën `programs` të KADIS-it dhe kontrollohen vetëm kur pranohet rasti nga SEMS. Verifikuesi e sheh vendimin e AKA-s në VC, nën vulën e UP-së, por nuk e kontrollon te AKA-ja.
4. **Një institucion për backend.** Backend-i ka një DID, një llogari lëshuese dhe një çelës vule (`.env`). Kontratat dhe verifikuesi i mbështetin shumë institucione; backend-i ende jo.
5. **Koka e regjistrit të auditimit nuk ankorohet.** Zinxhiri i hash-eve e zbulon ndryshimin ose fshirjen e një hyrjeje, dhe trigger-i i ndalon. Por një administrator i bazës që e çaktivizon trigger-in dhe e rishkruan gjithë zinxhirin nuk zbulohet, sepse koka e zinxhirit nuk ruhet jashtë bazës, p.sh. në blockchain.
6. **Lista e llogarive të Besu-s është skedar.** Një llogari e re lëshuese shtohet te `permissions_config.toml` i çdo nyjeje. API-ja `PERM` e Besu-s nuk është e aktivizuar, prandaj ndryshimi kërkon rinisjen e nyjeve.
