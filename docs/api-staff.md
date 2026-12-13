# API e SEMS-it dhe e stafit

Kjo faqe përshkruan rrugët që i takojnë Rinës. Rrugët e hyrjes së stafit janë te Rinor. Rrugët publike janë te `docs/api-public.md`.

Çdo gabim kthehet si `{ "error": "<mesazh>" }`. Mesazhet janë në shqip dhe nuk përmbajnë kurrë të dhëna të brendshme.

## Lidhësi i SEMS-it

SEMS është sistemi i informacionit për studentët. Kur një student i plotëson të gjitha kushtet për diplomë, SEMS e dërgon rastin te backend-i. Backend-i e kontrollon dhe hap një rast diplome me status `received`. Pastaj rasti kalon nëpër rrjedhën e miratimit në `docs/state-machine.md`.

Lidhja është makinë me makinë. SEMS e dërgon çelësin `SEMS_API_KEY` në header-in `x-api-key`. Pa këtë çelës, ose me çelës të gabuar, çdo kërkesë kthen `401`. Çelësi krahasohet në kohë konstante dhe nuk shkruhet kurrë në log.

### POST /api/sems/graduations

Hap një rast diplome.

Kërkesa:

```json
{
  "semsRef": "SEMS-DEMO-A001",
  "student": {
    "studentId": "A001",
    "givenName": "Albina",
    "familyName": "Krasniqi",
    "birthDate": "2003-04-12",
    "birthPlace": "Prishtinë"
  },
  "programCode": "FIEK-BSC-SK",
  "ectsCompleted": 180,
  "averageGrade": 9.12,
  "completionDate": "2026-07-03",
  "allExamsPassed": true,
  "thesisTitle": "Opsionale"
}
```

| Fusha | Rregulli |
| --- | --- |
| `semsRef` | E detyrueshme, deri 64 shenja. Identifikon rastin në SEMS dhe është unike. |
| `student.studentId`, `givenName`, `familyName`, `birthPlace` | Të detyrueshme, tekst jo bosh. |
| `student.birthDate`, `completionDate` | Data `YYYY-MM-DD`. `completionDate` nuk mund të jetë në të ardhmen. |
| `programCode` | Duhet të ekzistojë në tabelën `programs`. |
| `ectsCompleted` | Numër i plotë, të paktën `required_ects` i programit. |
| `averageGrade` | Numër ndërmjet 6 dhe 10. Ruhet i rrumbullakuar në dy shifra pas presjes. |
| `completionDate` | Duhet të bjerë brenda periudhës së akreditimit të programit, nga `accredited_from` deri `accredited_until`. |
| `allExamsPassed` | Duhet të jetë `true`. |
| `thesisTitle` | Opsionale, deri 300 shenja. |

Përgjigjet:

| Kodi | Kur | Trupi |
| --- | --- | --- |
| `201` | U hap rast i ri me status `received`. | `{ "status": "created", "id": "<uuid>", "diplomaNumber": "FIEK-2026-000001" }` |
| `200` | Ky `semsRef` ka tashmë rast. Nuk krijohet rast i dytë. | `{ "status": "duplicate", "id": "<uuid>", "diplomaNumber": "FIEK-2026-000001" }` |
| `401` | `x-api-key` mungon ose është i gabuar. | `{ "error": "Çelës API i pavlefshëm" }` |
| `422` | Rasti nuk i plotëson kushtet. `errors` i liston të gjitha arsyet. | `{ "error": "Të dhënat nuk i plotësojnë kushtet për diplomë", "errors": ["ECTS të pamjaftueshme: 170 nga 180 të kërkuara"] }` |
| `503` | Moduli i enkriptimit ende nuk është i lidhur (shih më poshtë). | `{ "error": "Enkriptimi i të dhënave personale nuk është ende i disponueshëm" }` |

Numri i diplomës ka formën `<fakulteti>-<viti i përfundimit>-<numër rendor me 6 shifra>`. Numri rendor vjen nga sekuenca `diploma_number_seq`.

Të dhënat personale ruhen vetëm të enkriptuara. Për çdo rast krijohet një çelës i ri i të dhënave (DEK). Emri, data dhe vendi i lindjes, `studentId`, ECTS, nota mesatare, data e përfundimit dhe `salt` i `studentIdHash` enkriptohen me AES-256-GCM dhe ruhen në `diplomas.pii`. DEK ruhet vetëm i mbështjellë me çelësin master, në `diplomas.wrapped_dek`. Të hapura mbeten vetëm `sems_ref`, numri i diplomës, programi, fakulteti dhe statusi.

### GET /api/sems/graduations/:semsRef

SEMS e ndjek rastin. Përgjigjja nuk ka të dhëna personale.

```json
{
  "semsRef": "SEMS-DEMO-A001",
  "diplomaNumber": "FIEK-2026-000001",
  "status": "received",
  "docHash": null,
  "credentialId": null
}
```

`status` është një nga statuset e rastit: `received`, `submitted`, `dean_approved`, `issuing`, `issued`, `rejected`, `revoked`, `failed`. `docHash` dhe `credentialId` mbushen pasi diploma të ankorohet në `CredentialRegistry`.

| Kodi | Kur |
| --- | --- |
| `200` | Rasti u gjet. |
| `401` | `x-api-key` mungon ose është i gabuar. |
| `404` | Nuk ka rast me këtë `semsRef`. |

## Rrugët e stafit

Çdo rrugë kërkon një përdorues të stafit të kyçur (cookie `session`, shih rrugët e hyrjes te Rinor). Pa sesion kthehet `401`. Çfarë mund të bëjë secili rol vendoset nga `allowedActions` në `backend/src/issuance.ts`, sipas `docs/state-machine.md`.

### GET /api/diplomas

Lista e rasteve, më të rejat sipër. Filtri opsional `?status=received` pranon vetëm statuset e rastit. Një status i panjohur kthen `400`.

```json
{
  "diplomas": [
    {
      "id": "<uuid>",
      "diplomaNumber": "FIEK-2026-000001",
      "name": "Albina Krasniqi",
      "studentId": "A001",
      "programme": "Shkenca Kompjuterike",
      "level": "Bachelor",
      "completionDate": "2026-07-03",
      "status": "received",
      "updatedAt": "2026-12-13T09:00:00.000Z"
    }
  ],
  "demoMode": true
}
```

`demoMode` i tregon faqes së stafit nëse duhet të shfaqë butonin «Ngarko rastet demo nga SEMS».

### GET /api/diplomas/:id

Detajet e një rasti, me të dhënat personale të deshifruara vetëm për stafin, dhe veprimet që përdoruesi mund të bëjë tani.

```json
{
  "id": "<uuid>",
  "semsRef": "SEMS-DEMO-A001",
  "diplomaNumber": "FIEK-2026-000001",
  "status": "issued",
  "student": { "studentId": "A001", "givenName": "Albina", "familyName": "Krasniqi", "birthDate": "2003-04-12", "birthPlace": "Prishtinë" },
  "ects": 180,
  "averageGrade": 9.12,
  "completionDate": "2026-07-03",
  "thesisTitle": null,
  "programme": { "code": "FIEK-BSC-SK", "name": "Shkenca Kompjuterike", "level": "Bachelor", "eqfLevel": 6, "faculty": "...", "degreeTitle": "...", "requiredEcts": 180, "accreditation": { "agency": "...", "decision": "...", "from": "2023-10-01", "until": "2028-09-30" } },
  "docHash": "0x...",
  "credentialId": 1,
  "receipt": { "chainId": 2026, "registry": "0x...", "digest": "0x...", "transactionHash": "0x...", "blockNumber": 42, "blockHash": "0x...", "anchoredAt": "2026-12-13T09:01:00Z", "institutionId": 1, "issuerAccount": "0x..." },
  "revocation": null,
  "rejectionReason": null,
  "lastError": null,
  "verifyUrl": "http://localhost:5173/v/<copyId>#k=<çelësi>",
  "pdfAvailable": true,
  "copyId": "<copyId>",
  "actions": ["revoke"],
  "revocationReasons": { "data-error": "Gabim në të dhëna", "replaced": "...", "senate-decision": "...", "court-decision": "...", "fraud": "..." },
  "history": [
    { "at": "2026-12-13T09:00:00.000Z", "actor": "referent@... (referent)", "action": "diploma.submitted", "details": {} }
  ]
}
```

`history` vjen nga tabela `audit_log`, më e vjetra sipër. Deri sa `audit.ts` (#34) të jetë në main, tabela nuk ekziston dhe `history` është bosh. `revocationReasons` i jep faqes listën e arsyeve, që frontend-i të mos varet nga `@academic/shared`.

`404` kur rasti nuk ekziston.

### POST /api/diplomas/:id/:action

Ekzekuton një veprim mbi rastin dhe kthen detajet e reja, me të njëjtën formë si `GET /api/diplomas/:id`. Veprimet:

| Veprimi | Roli | Statusi | Trupi | Rezultati |
| --- | --- | --- | --- | --- |
| `submit` | `referent` | `received` | — | `submitted` |
| `approve` | `dean` | `submitted` | — | `dean_approved` |
| `approve` | `rector` | `dean_approved` | — | `issuing`, pastaj `issued` ose `failed` |
| `reject` | roli që ka radhën | `received`, `submitted`, `dean_approved` | `{ "reason": "tekst" }` | `rejected` |
| `retry` | `rector`, `admin` | `failed` | — | `issuing`, pastaj `issued` ose `failed` |
| `revoke` | `rector`, `admin` | `issued` | `{ "reason": "data-error" }` | `revoked` |

Arsyet e revokimit janë kodet nga `REVOCATION_REASONS`: `data-error`, `replaced`, `senate-decision`, `court-decision`, `fraud`. Në blockchain shkon vetëm kodi, kurrë tekst i lirë.

Ndarja e detyrave: kush ka bërë `submit` ose `approve` në një rast nuk mund të bëjë një tjetër `submit` ose `approve` në të njëjtin rast, edhe nëse i ndryshon roli. Referenti dhe dekani veprojnë vetëm mbi rastet e fakultetit të tyre.

| Kodi | Kur |
| --- | --- |
| `200` | Veprimi u krye. |
| `400` | Mungon arsyeja e refuzimit, ose arsyeja e revokimit nuk është në listë. |
| `403` | Roli, statusi ose ndarja e detyrave nuk e lejojnë veprimin. |
| `404` | Rasti ose veprimi nuk ekziston. |
| `409` | Rasti ndryshoi ndërkohë, për shembull nga një klikim i dytë. |
| `502` | Lëshimi dështoi. Rasti është tani `failed` dhe gabimi është në `lastError`. |
| `503` | Një modul i nevojshëm ende nuk është i lidhur (shih më poshtë), ose kontratat nuk janë vendosur. |

### Lëshimi

Miratimi i rektorit e kalon rastin në `issuing` dhe ekzekuton këto hapa:

1. Ndërton kredencialin VC 2.0 (`buildDiplomaCredential`) dhe e vulos (`sealCredential`).
2. Llogarit `docHash` = SHA-256 i JCS të kredencialit të vulosur. Kredenciali i vulosur ruhet i enkriptuar, që një përsëritje të përdorë të njëjtin `docHash`.
3. Thërret `ChainService.issue`, i cili e lexon kredencialin mbrapsht nga `CredentialRegistry` dhe e krahason. `studentIdHash` = `keccak256(salt || studentId)`, `title` = titulli i programit.
4. Ruan dëftesën e ankorimit (`receipt`) dhe `credential_id`.
5. Krijon kopjen e verifikimit (`sealCopy`) dhe lidhjen `PUBLIC_URL/v/<copyId>#k=<çelësi>`.
6. Krijon PDF-në (`renderDiplomaPdf`), e enkripton dhe e ruan me `putOnce` në `STORAGE_DIR`. Skedari nuk mbishkruhet dhe bëhet vetëm për lexim.
7. Statusi bëhet `issued`.

Nëse një hap dështon, rasti kalon në `failed` dhe gabimi ruhet në `last_error`. `retry` i rinis hapat. Një `docHash` nuk lëshohet kurrë dy herë: nëse dëftesa është ruajtur, ankorimi kapërcehet; nëse transaksioni u krye por dëftesa nuk u ruajt, dëftesa rindërtohet nga zinxhiri.

Çdo veprim shkruan një hyrje në auditim: `diploma.submitted`, `diploma.dean_approved`, `diploma.rector_approved`, `diploma.sealed`, `diploma.anchored`, `diploma.issued`, `diploma.issue_failed`, `diploma.retry`, `diploma.rejected`, `diploma.revoked`, `diploma.pdf_downloaded`.

**`ipfsCid`.** PDF-ja përmban dëftesën e ankorimit, pra hash-in e transaksionit, prandaj hash-i i PDF-së nuk mund të dihet para `issueCredential`. Për këtë arsye `ipfsCid` = `"local-"` + hex i `docHash`, që e emërton kredencialin e vulosur sipas përmbajtjes. Hash-i i PDF-së ruhet në bazë, në `pdf_sha256`.

### GET /api/diplomas/:id/pdf

Shkarkon PDF-në e diplomës (`application/pdf`). Backend-i e deshifron dhe kontrollon që SHA-256 të përputhet me `pdf_sha256`. `404` kur PDF-ja nuk është krijuar ende.

## Të dhënat demo

Kur `DEMO_MODE=1`, backend-i në nisje i shton ose i përditëson tre programet demo në tabelën `programs`. Të gjitha të dhënat janë fiktive (`backend/src/demoData.ts`).

| Kodi | Programi | ECTS | Akreditimi |
| --- | --- | --- | --- |
| `FIEK-BSC-SK` | Bachelor, Shkenca Kompjuterike | 180 | 2023-10-01 deri 2028-09-30 |
| `FIEK-MSC-SK` | Master, Shkenca Kompjuterike | 120 | 2024-10-01 deri 2029-09-30 |
| `FIEK-BSC-TEL` | Bachelor, Telekomunikacion | 180 | 2020-10-01 deri 2025-09-30 |

Shtatë studentët demo janë `A001` deri `A007`. `A001` deri `A005` pranohen. `A006` refuzohet, sepse u diplomua më 2026-07-03, pasi akreditimi i Telekomunikacionit kishte përfunduar. `A007` refuzohet, sepse ka 170 ECTS nga 180 të kërkuara.

Skripta `backend/scripts/sems-seed.ts` luan rolin e SEMS-it: i dërgon të shtatë rastet dhe shtyp sa u pranuan dhe sa u refuzuan. Backend-i duhet të jetë i nisur:

```
npm -w @academic/backend exec tsx scripts/sems-seed.ts
```

Pritet: 5 të pranuara, 2 të refuzuara. Kur skripta ekzekutohet sërish, të pesë kthehen si ekzistuese, jo si raste të reja.

### POST /api/demo/sems-seed

Bën të njëjtën gjë nga paneli i stafit, me butonin «Ngarko rastet demo nga SEMS». Rruga ekziston vetëm kur `DEMO_MODE=1` (përndryshe `404`) dhe lejohet vetëm për `admin` dhe `referent` (`401` pa sesion, `403` për rolet e tjera). Rastet kalojnë nëpër të njëjtin `intakeGraduation` si API e SEMS-it. Kthen `503` pa enkriptimin (#34).

```json
{
  "results": [
    { "semsRef": "SEMS-DEMO-A001", "name": "Albina Krasniqi", "status": "created", "diplomaNumber": "FIEK-2026-000001" },
    { "semsRef": "SEMS-DEMO-A006", "name": "...", "status": "rejected", "errors": ["..."] }
  ]
}
```

`status` është `created`, `duplicate` ose `rejected`.

## Faqet e stafit

- `/staf` (`Dashboard.tsx`): skeda sipas statusit me numrin e rasteve, tabela e rasteve dhe, në demo, butoni i ngarkimit nga SEMS. Një klikim në rresht hap detajet.
- `/staf/diploma/:id` (`DiplomaDetail.tsx`): të dhënat e deshifruara, hapat e miratimit, historiku i auditimit, butonat vetëm për veprimet nga `actions`, dritarja e revokimit me arsyet nga `revocationReasons`, dhe pas lëshimit lidhjet për PDF-në, për `/v/<copyId>#k=<çelësi>` dhe të dhënat e transaksionit.

Të dyja faqet janë brenda `RequireUser`: pa sesion përdoruesi dërgohet te `/hyr`.

## Modulet që ende nuk janë në main

Enkriptimi (`envelope.ts`), auditimi (`audit.ts`), kopja e verifikimit (`sealCopy`) dhe PDF-ja (`renderDiplomaPdf`) janë të Shefketit dhe ende nuk janë në `main`. `sems.ts` dhe `issuance.ts` i përdorin me të njëjtat emra dhe nënshkrime përmes ndërfaqeve. Deri sa modulet të bashkohen dhe t'u kalohen `semsRoutes` dhe `staffRoutes` në `app.ts`:

- `POST /api/sems/graduations` kthen `503` dhe nuk ruan asgjë, që të dhënat personale të mos ruhen kurrë pa enkriptim.
- Rrugët e stafit që lexojnë të dhëna personale ose bëjnë veprime kthejnë `503`, sepse çdo veprim duhet të shkruhet në auditim.
