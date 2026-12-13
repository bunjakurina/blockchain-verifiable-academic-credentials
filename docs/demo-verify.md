# Demo e verifikimit

Të dhëna vetëm fiktive. Institucioni: "Universiteti Demo i Prishtinës" (`did:web:uni-demo.test`). Studentët A001–A007. Para demos: `npm run setup`, `npm run chain:up`, deploy dhe seed i konsorciumit, `npm run backend`, `npm run frontend`, pastaj lëshimi i diplomave të A001 dhe A003 nga rrjedha e stafit.

Hash-et e transaksioneve plotësohen gjatë demos.

| # | Rasti | Hapat | Pritet | Transaksioni |
|---|---|---|---|---|
| 1 | QR i A001 | Hap linkun `/v/<copyId>#k=...` nga PDF-ja e A001 | `valid`, të shtatë kontrollet në rregull | |
| 2 | PDF e A001 | Ngarko PDF-në te **Verifiko** | `valid` | |
| 3 | PDF e ndryshuar | Ndrysho një bajt te `diploma-vc.json` brenda PDF-së dhe ngarkoje | `invalid`, dështon kontrolli `digest` | |
| 4 | A003 e revokuar | Rektori e revokon A003 me arsyen `data-error`, pastaj hap QR-në e saj | `revoked` | |
| 5 | Verifikuesi demo e ruan kontrollin | Llogaria e verifikuesit thërret `verifyCredential(id, docHash)` për A001 | `Valid` në `VerificationLog`; faqja **Historiku** e tregon | |
| 6 | Auditimi | Hap **Auditimi** si rektor | zinxhiri i gjurmëve është i paprekur | |

## Thirrjet me curl

```powershell
# Rrjeti, adresat e kontratave dhe adresa publike
curl http://127.0.0.1:3000/api/public/config

# Kopja e enkriptuar e një diplome (vetëm tekst i enkriptuar; çelësi është vetëm pas # në QR)
curl http://127.0.0.1:3000/api/public/copies/<copyId>

# Historiku i verifikimeve të një kredenciali nga VerificationLog
curl http://127.0.0.1:3000/api/verifications/<credentialId>
```

Rruga `/api/verifications/:credentialId` lexon `listVerifications` nga zinxhiri.
