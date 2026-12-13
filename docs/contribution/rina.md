# Kontributi i Rina Bunjakut

Roli: pronare e **ciklit të jetës së diplomës**. Kam ndërtuar:
- kontratën `CredentialRegistry`;
- pranimin e rasteve nga SEMS;
- kredencialin VC 2.0 me vulën elektronike;
- rrjedhën e miratimit dhe të lëshimit (referent → dekan → rektor);
- skeletin e frontend-it dhe faqet e stafit;
- testet e ciklit të jetës dhe rishikimin e sigurisë së `InstitutionRegistry` dhe të qasjes së stafit.

## Issues

| Plani | GitHub | Titulli | PR |
|---|---|---|---|
| 2 | #2 | Credential contract surface and data model | |
| 9 | #9 | Credential state machine | |
| 14 | #16 | Data model v2 and approval workflow | |
| 17 | #29 | Frontend router and layout | |
| 20 | #41 | CredentialRegistry logic and tests | |
| 25 | #48 | SEMS intake and diploma tables | |
| 26 | #49 | Diploma VC and electronic seal | |
| 29 | #50 | Issuance workflow | |
| 32 | #53 | Paneli i stafit dhe detajet e diplomës | |
| 35 | #56 | Testet e integrimit për ciklin e jetës së diplomës | |
| 37 | #59 | Rishikimi i sigurisë: InstitutionRegistry dhe qasja e stafit | |
| 41 | #62 | Kontributi i Rinës, seksioni në README dhe demo e lëshimit | |

## Skedarët

- **Kontrata:** `contracts/CredentialRegistry.sol`, `scripts/deploy/credential.ts`
- **Kodi i përbashkët:** `shared/src/vc.ts` (kredenciali VC 2.0, `AnchorReceipt`, `credentialDigest`)
- **Backend:**
  - pranimi nga SEMS: `backend/src/sems.ts`, `demoData.ts`, `routes/sems.ts`, `sql/diplomas.sql`, `scripts/sems-seed.ts`;
  - vula: `backend/src/seal.ts`;
  - lëshimi: `backend/src/issuance.ts`, `storage.ts`, `routes/staff.ts` (edhe `POST /api/demo/sems-seed`).
- **Frontend:**
  - skeleti: `frontend/` (Vite, router, `api.ts`, `labels.ts`, `components/Layout.tsx`, `components/StatusBadge.tsx`, `styles.css`);
  - faqet e stafit: `pages/Dashboard.tsx`, `pages/DiplomaDetail.tsx`, `pages/staff.css`.
- **Dokumentet:** `docs/data-model.md`, `docs/state-machine.md`, `docs/credential-registry.md`, `docs/api-staff.md`, `docs/security-review-institution.md`, `docs/demo-issuer.md`

## Testet

| Testi | Ku | Sa |
|---|---|---|
| `CredentialRegistry`: lëshimi, `docHash` unik, revokimi, pezullimi dhe riaktivizimi, skadimi | `test/CredentialRegistry.ts` | 12 |
| Integrimi: pezullim → riaktivizim, skadimi me `refreshStatus`, revokimi fiton ndaj skadimit | `test/integration/Lifecycle.ts` | 3 |
| Pranimi nga SEMS: rast i vlefshëm i enkriptuar, A006 dhe A007 refuzohen, çelësi i API-së, ngarkimi demo vetëm për admin dhe referent | `backend/test/sems.test.ts` | 6 |
| Rrjedha: kush mund të miratojë, ndarja e detyrave, fakulteti, `putOnce` | `backend/test/issuance.test.ts` | 6 |
| Kredenciali VC dhe vula | `shared/test/vc.test.ts` | 3 |

Kontratat testohen me `npx hardhat test`. Backend-i testohet me `npm -w @academic/backend test`, kurse kodi i përbashkët me `npm run test:shared`.

## Demo

Hapat e plotë dhe tabela për A001–A007 janë te `docs/demo-issuer.md`. Hash-et plotësohen gjatë demos.

1. Ngarkimi nga SEMS: si referent, te `/staf`, shtyp **«Ngarko rastet demo nga SEMS»**. Pranohen 5 raste, A001–A005. Refuzohen 2, me arsyet:
   - A006: "Programi nuk ishte i akredituar më 2026-07-03 (akreditimi 2020-10-01 deri 2025-09-30)";
   - A007: "ECTS të pamjaftueshme: 170 nga 180 të kërkuara".
2. Referenti e hap A001 dhe shtyp **Dërgo te dekani**.
3. Dekani e hap A001 dhe shtyp **Mirato**.
4. Rektori e hap A001 dhe shtyp **Mirato dhe lësho diplomën**. Rasti kalon në `issued`.
   - ID e kredencialit: ______
   - Hash-i i transaksionit: ______
   - `docHash`: ______
5. Te detajet e A001: **Shkarko PDF-në**. Kodi QR në PDF hap `/v/<copyId>#k=...`.
6. A003 kalon nëpër të njëjtat hapa. Pastaj rektori shtyp **Revoko…** dhe zgjedh arsyen **Gabim në të dhëna** (`data-error`). Rasti kalon në `revoked`.
   - Hash-i i transaksionit të revokimit: ______
