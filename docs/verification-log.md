# VerificationLog

`VerificationLog` ruan në zinxhir çdo kontroll që një verifikues i regjistruar (p.sh. punëdhënësi demo) bën mbi një kredencial. Kontrata nuk mban të dhëna personale: vetëm id-në e kredencialit, adresën e verifikuesit, gjurmën që u kontrollua, rezultatin dhe kohën.

Pronari: Shefket Bylykbashi.

## Verifikimi publik mbetet falas dhe vetëm-lexim

Kushdo mund ta thërrasë `previewVerification(credentialId, docHash)`. Ai jep të njëjtin vendim si `verifyCredential`, por nuk shkruan asgjë dhe nuk kërkon llogari. Verifikuesi në shfletues nuk ka nevojë për këtë kontratë fare: ai lexon `CredentialRegistry` dhe `InstitutionRegistry` drejtpërdrejt.

Në `VerificationLog` shkruajnë vetëm organizatat që qeverisësi i ka regjistruar si verifikues në `InstitutionRegistry` (`authorizeVerifier`). Çdo llogari tjetër merr `NotVerifier`.

## Rendi i vendimit

| # | Kushti | Rezultati |
|---|---|---|
| 1 | Kredenciali nuk ekziston (`computeStatus` = `None`) | revert `UnknownCredential`, asgjë nuk ruhet |
| 2 | `docHash` është `bytes32(0)` | revert `EmptyHash`, asgjë nuk ruhet |
| 3 | `computeStatus` = `Revoked` | `Revoked` |
| 4 | `computeStatus` = `Expired` | `Expired` |
| 5 | `computeStatus` = `Suspended` | `Suspended` |
| 6 | Institucioni i kredencialit nuk është `Approved` | `InstitutionInactive` |
| 7 | `docHash` ndryshon nga `getDocumentHash` | `HashMismatch` |
| 8 | Përndryshe | `Valid` |

`Revoked` vjen para `Expired`, sepse revokimi është vendim i institucionit dhe fiton mbi skadimin.

## Edhe dështimet ruhen

Çdo thirrje e `verifyCredential` që nuk bën revert ruhet, edhe kur rezultati është `HashMismatch`, `Revoked` ose `InstitutionInactive`. Kështu historiku tregon edhe përpjekjet me dokument të ndryshuar. Çdo kontroll lëshon ngjarjen `CredentialVerified`.

## Funksionet

| Funksioni | Kush | Çka bën |
|---|---|---|
| `verifyCredential(credentialId, docHash)` | verifikues i regjistruar | vendos, ruan dhe kthen rezultatin |
| `previewVerification(credentialId, docHash)` | kushdo | i njëjti vendim, pa ruajtur |
| `getVerificationCount(credentialId)` | kushdo | numri i kontrolleve |
| `getVerifications(credentialId)` | kushdo | i gjithë historiku |
| `getLatestVerification(credentialId)` | kushdo | kontrolli i fundit; revert `NoVerifications` kur s'ka asnjë |
| `listVerifications(credentialId, offset, limit)` | kushdo | një faqe e historikut, `limit` nga 1 deri 50 |

## Deploy

`VerificationLog(credentialRegistry, institutionRegistry)` vendoset i treti, pas `InstitutionRegistry` dhe `CredentialRegistry`. Moduli: `scripts/deploy/verification.ts` (`deployVerification`).

## Testet

`test/VerificationLog.ts`, 12 teste. Derisa logjika e `CredentialRegistry` të jetë gati, testet përdorin `contracts/test/MockCredentialRegistry.sol` me të njëjtat funksione leximi. `InstitutionRegistry` është kontrata e vërtetë.
