# Kontributi i Rinor Ukshinit

Roli: pronar i **konsorciumit dhe i qasjes**. Kam ndërtuar rrjetin privat Hyperledger Besu (QBFT), kontratën `InstitutionRegistry` me DID-in, çelësat e vulës dhe verifikuesit, deploy-in e konsorciumit, shërbimin e zinxhirit me portën `/rpc` vetëm për lexim, si dhe hyrjen e stafit me role.

## Issues

| Plani | GitHub | Titulli | PR |
|---|---|---|---|
| 1 | #1 | Hardhat setup and institution contract surface | |
| 7 | #7 | InstitutionRegistry logic and tests | |
| 12 | #12 | Update project rule for the KADIS design | |
| 15 | #17 | Private Besu QBFT network and setup script | |
| 19 | #32 | InstitutionRegistry DID, seal keys, and verifiers | |
| 22 | #44 | Deploy and seed the consortium | |
| 23 | #46 | Chain service, read-only RPC gateway, network API | |
| 24 | #42 | Staff login and roles | |
| 31 | #51 | Login, Home, and Network pages | |
| 34 | #54 | Access-control integration tests | |
| 39 | #57 | Security review of VerificationLog and the verifier | |
| 40 | #60 | Rinor contribution and README section | |

## Skedarët

- **Kontratat:** `contracts/InstitutionRegistry.sol`, `contracts/IInstitutionRegistry.sol`
- **Rrjeti:** `chain/docker-compose.yml`, `chain/network/` (shabllonet e genesis dhe të lejeve), `scripts/setup.mjs`, `hardhat.config.ts` (rrjeti `besu`)
- **Deploy:** `scripts/deploy/institution.ts`, `scripts/deploy-all.ts`
- **Kodi i përbashkët:** `shared/src/chain.ts` (ABI-të dhe leximi i kontratave)
- **Backend:**
  - zinxhiri dhe rrjeti: `backend/src/chain.ts`, `routes/network.ts`;
  - hyrja e stafit: `backend/src/auth.ts`, `seed.ts`, `routes/auth.ts`, `sql/users.sql`.
- **Frontend:** `frontend/src/auth.tsx`, `pages/Home.tsx`, `pages/Login.tsx`, `pages/Network.tsx`, `pages/pages.css`
- **Dokumentet:** `docs/network.md`, `docs/institution-registry.md`, `docs/security-review-verification.md`, `.cursor/rules/project.mdc`

## Testet

| Testi | Ku | Sa |
|---|---|---|
| `InstitutionRegistry`: rolet, aprovimi, pezullimi, mbyllja, DID-i, çelësat e vulës, verifikuesit | `test/InstitutionRegistry.ts` | 20 |
| Integrimi: pezullimi e bllokon lëshimin, diplomat e vjetra lexohen, çelësi i revokuar mbetet i lexueshëm | `test/integration/AccessControl.ts` | 4 |
| Hyrja e stafit: fjalëkalimi, cookie e ndryshuar ose e skaduar, rolet 401/403, llogaritë demo | `backend/test/auth.test.ts` | 5 |
| Porta `/rpc`: leximet lejohen, shkrimet dhe adresat e tjera refuzohen | `backend/test/rpc.test.ts` | 3 |

Kontratat testohen me `npx hardhat test`, kurse backend-i me `npm -w @academic/backend test`.

## Demo

1. `npm run setup` krijon `.env` lokal, çelësat e katër nyjeve, `genesis.json` dhe listat e lejeve.
2. `npm run chain:up` ngre katër validatorët Besu dhe PostgreSQL.
3. Faqja **Rrjeti** (`/rrjeti`) tregon 4 validatorët, chain id 2026 dhe bllokun që rritet çdo 2 sekonda.
4. `npm run contracts:deploy` vendos tri kontratat dhe regjistron "Universiteti Demo i Prishtinës".
   - Hash-i i transaksionit të deploy-it: ______
5. Faqja **Rrjeti** tregon tani institucionin me statusin "Aprovuar", DID-in `did:web:uni-demo.test` dhe çelësin e vulës `seal-2026-1` si të vlefshëm.
6. Hyrja (`/hyr`) me secilin rol, njëri pas tjetrit: referenti, dekani, rektori dhe administratori. Secili rol sheh vetëm veprimet që ia lejon `allowedActions`.
7. Pezullimi i institucionit me llogarinë e qeverisësit (`suspendInstitution`):
   - Hash-i: ______
   
   Pastaj rektori provon ta lëshojë një diplomë dhe lëshimi dështon me `NotAuthorizedIssuer`. Faqja **Rrjeti** e tregon institucionin si "Pezulluar".
8. Rikthimi me `reinstateInstitution`:
   - Hash-i: ______
   
   Lëshimi funksionon sërish pa e ri-autorizuar lëshuesin.
