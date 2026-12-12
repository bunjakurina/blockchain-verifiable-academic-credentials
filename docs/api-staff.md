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

## Gjendja e enkriptimit

Moduli i enkriptimit (`backend/src/envelope.ts`) është i Shefketit dhe ende nuk është në `main`. `backend/src/sems.ts` përdor të njëjtat emra (`newDataKey`, `encrypt`, `aad`) përmes ndërfaqes `Envelope`. Deri sa moduli të bashkohet dhe të kalohet te `semsRoutes` në `app.ts`, `POST /api/sems/graduations` kthen `503` dhe nuk ruan asgjë. Kështu të dhënat personale nuk ruhen kurrë pa enkriptim.
