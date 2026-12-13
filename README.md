# blockchain-verifiable-academic-credentials
Kredenciale akademike të verifikueshme - Grupi 2

## Ekipi

- Rinor Ukshini
- Rina Bunjaku
- Shefket Bylykbashi

Rinor Ukshini owns the consortium and access, Rina Bunjaku owns the diploma lifecycle, and Shefket Bylykbashi owns verification.

## AI assistance

Cursor assists implementation. Each author reviews, tests, and commits their own pull requests.

## Konsorciumi dhe qasja

Rrjeti është privat, me 4 validatorë Hyperledger Besu (QBFT) dhe chain id 2026. Duhet Docker. Detajet janë te `docs/network.md`.

```powershell
npm run setup              # krijon .env lokal, çelësat e nyjeve dhe genesis.json
npm run chain:up           # ngre 4 validatorët dhe PostgreSQL
npm run contracts:deploy   # vendos kontratat dhe regjistron universitetin demo
npx hardhat test           # testet e kontratave, përfshirë integrimin
```

Faqja **Rrjeti** (`/rrjeti`) tregon validatorët, bllokun e fundit, institucionin me DID-in dhe çelësat e vulës. Stafi hyn te `/hyr`. Në demo mode llogaritë demo shfaqen atje, kurse fjalëkalimi është te `.env`, si `DEMO_PASSWORD`.

## Cikli i diplomës

Diploma kalon nga SEMS te referenti, dekani dhe rektori. Miratimi i rektorit e vulos kredencialin VC 2.0, e ankoron në `CredentialRegistry` dhe krijon PDF-në me QR. Detajet janë te `docs/state-machine.md` dhe `docs/api-staff.md`.

```powershell
npm run backend      # backend në http://127.0.0.1:3000
npm run frontend     # portali në http://localhost:5173
```

1. Hyr te `/hyr` si referent dhe hap `/staf`. Shtyp **«Ngarko rastet demo nga SEMS»** (vetëm kur `DEMO_MODE` është aktiv).
2. Referenti e hap rastin dhe e dërgon te dekani.
3. Dekani e miraton.
4. Rektori e miraton dhe e lëshon diplomën.
5. Te detajet e diplomës janë PDF-ja, lidhja e verifikimit dhe transaksioni.
6. Rektori ose administratori mund ta revokojë diplomën me një arsye nga lista.

Hapat me A001–A007 janë te `docs/demo-issuer.md`.

## Verifikimi

Backend-i dëgjon në portin 3000. Ai lexon `.env` lokal që e krijon `npm run setup`.

```powershell
npm install
npm run setup        # .env lokal me çelësa demo
npm run chain:up     # rrjeti Besu dhe PostgreSQL
npm run backend      # backend në http://127.0.0.1:3000
npm run frontend     # portali në http://localhost:5173
```

Testet:

```powershell
npm test             # kontratat (Hardhat), përfshirë VerificationLog
npm run test:shared  # JCS, base58, P-256, vula, kopja
npm run e2e          # e gjithë rrjedha kundrejt rrjetit dhe backend-it që punojnë
```

Hap linkun e QR-së nga PDF-ja, ose ngarko PDF-në te **Verifiko**. Detajet janë te `docs/demo-verify.md`.
