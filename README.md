# blockchain-verifiable-academic-credentials
Kredenciale akademike të verifikueshme - Grupi 2

## Ekipi

- Rinor Ukshini
- Rina Bunjaku
- Shefket Bylykbashi

Rinor Ukshini owns the consortium and access, Rina Bunjaku owns the diploma lifecycle, and Shefket Bylykbashi owns verification.

## AI assistance

Cursor assists implementation. Each author reviews, tests, and commits their own pull requests.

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
