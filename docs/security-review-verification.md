# Rishikimi i sigurisë: VerificationLog dhe verifikuesi

Rishikues: Rinor Ukshini. Autor i kodit: Shefket Bylykbashi.
Gjendja e rishikuar: `contracts/VerificationLog.sol` dhe testet në `main` (13 dhjetor 2026, `eeebdbf`). Për verifikuesin në shfletues e lexova PR #35 (`feature/30-browser-verifier`), që ende nuk është bërë merge.

**Përfundimi i shkurtër.** Kontrata `VerificationLog` i plotëson pesë pikat e saj (1 deri 5), dhe secila ka test që e dëshmon. Porta `/rpc` (pika 7) i refuzon shkrimet dhe ka test. Dy pikat e verifikuesit në shfletues (6 dhe 8) janë të dizajnuara mirë te PR #35, por ende nuk janë në `main` dhe nuk kanë test. Gjetja më e rëndësishme është pika 9: PR #35 lexon ende `DiplomaRegistry` nga KADIS, kontratë që te ne nuk ekziston.

| # | Kërkesa | Si e plotëson kodi | Gjendja | Testi |
|---|---|---|---|---|
| 1 | Thirrësi nuk mund ta japë vetë rezultatin | `verifyCredential(credentialId, docHash)` pranon vetëm id-në dhe gjurmën. Rezultatin e llogarit `_decide()` nga `CredentialRegistry` dhe `InstitutionRegistry`, dhe e njëjta logjikë përdoret edhe te `previewVerification` | ✅ | `VerificationLog: 1. matching hash on an issued credential is Valid`, `11. previewVerification and verifyCredential return the same result` |
| 2 | Përpjekjet e dështuara ruhen | Çdo rezultat, edhe `HashMismatch`, `Revoked`, `Expired`, `Suspended` dhe `InstitutionInactive`, shtohet te historia dhe emetohet `CredentialVerified` | ✅ me një përjashtim (shih më poshtë) | `VerificationLog: 2. a different hash is stored as HashMismatch`, `7. a failed attempt increases the count` |
| 3 | Shkruajnë vetëm verifikuesit e regjistruar | `verifyCredential` bën revert me `NotVerifier` nëse `institutionRegistry.isVerifier(msg.sender)` është false. Kontrolli bëhet në çdo thirrje, prandaj vlen menjëherë edhe pas `revokeVerifier` | ✅ | `VerificationLog: 10. a non-verifier account cannot call verifyCredential` |
| 4 | Revokimi fiton ndaj një skadimi të mëvonshëm | `_decide` e kontrollon `Revoked` para `Expired`. `CredentialRegistry.computeStatus` kthen `Revoked` edhe pasi të ketë kaluar `expiresAt`, dhe `refreshStatus` nuk e kthen mbrapsht | ✅ | `VerificationLog: 3. revoked credential returns Revoked` + `Integration: credential lifecycle: 3. a revoked credential whose expiry has also passed still reads as Revoked` |
| 5 | Institucioni i pezulluar nuk verifikon si "valid" | Pasi kalon kontrolli i statusit, `_decide` e lexon institucionin live dhe kthen `InstitutionInactive` për çdo status tjetër nga `Approved`, edhe kur gjurma përputhet | ✅ | `VerificationLog: 9. suspended institution with a matching hash returns InstitutionInactive` + `Integration: access control: 2. after suspendInstitution the issuer is blocked and issueCredential reverts` |
| 6 | Çelësi i QR-së nuk arrin kurrë te serveri | Te PR #35 QR-ja është `/v/<copyId>#k=<çelësi>`. Shfletuesi nuk e dërgon kurrë pjesën pas `#` te serveri. Kopja ruhet si AES-128-GCM, me `copyId` të lidhur si të dhëna shtesë (AAD) | ⚠️ vetëm në PR #35 | **mungon.** Propozim: `copy: the request for /v/:copyId never contains the key` dhe `copy: a copy decrypted under another copyId fails` |
| 7 | Porta `/rpc` refuzon shkrimet | Lejohen vetëm `eth_chainId`, `eth_blockNumber`, `eth_getBlockByNumber`, `eth_getTransactionReceipt` dhe `eth_call`, ky i fundit vetëm drejt tri kontratave tona. Çdo gjë tjetër kthen -32601. Grupet e kërkesave refuzohen të plota nëse përmbajnë një kërkesë të ndaluar | ✅ | `backend/test/rpc.test.ts: 3. eth_sendRawTransaction and other write or admin methods are refused`, `2. eth_call to another address is refused` |
| 8 | Çelësi i vulës merret nga zinxhiri, jo nga serveri | Te PR #35 `verify.ts` thërret `readSealKey(institutions, institutionId, keyId)` përmes `/rpc` dhe e krahason me kohën e ankorimit (i shtuar para, jo i tërhequr para). `/.well-known/did.json` nuk përdoret për vendimin | ⚠️ vetëm në PR #35 | **mungon.** Propozim: `verify: a seal key served by the server but not on chain fails` |
| 9 | Verifikuesi lexon kontratat tona | Te PR #35 `verifier.ts` dërgon `diplomaRegistry` dhe `verify.ts` thërret `readRecord`, funksione nga KADIS. `shared/src/chain.ts` në `main` ka `credentialRegistry`, `readCredentialByDocHash` dhe `readSealKey` | ❌ | `e2e: issue, read back and verify` (PR #38), që do të dështojë derisa të ndërrohet |

## Detaje

**Pika 2: përjashtimi.** Id-ja e panjohur (`UnknownCredential`) dhe gjurma bosh (`EmptyHash`) bëjnë revert. Si rrjedhojë këto përpjekje nuk ruhen, edhe pse enum-i ka vlerat `UnknownId` dhe `EmptyHash`. Testi `6. unknown id reverts and nothing is stored` e konfirmon këtë sjellje. Për të dhëna të gabuara hyrëse kjo është e pranueshme. Atëherë, megjithatë, `UnknownId` dhe `EmptyHash` duhet të hiqen nga enum-i ose të dokumentohen si "nuk kthehen kurrë". Përndryshe frontend-i mund të presë një rezultat që nuk vjen kurrë.

**Pikat 3 deri 5 testohen me një mock.** Testet e `VerificationLog` përdorin `MockCredentialRegistry`, sepse në kohën kur u shkruan `CredentialRegistry` ishte ende skelet. Tani kontrata e vërtetë është në `main`. Testi i integrimit nga PR #38 (`VerificationHistory`) do ta mbyllë këtë boshllëk: verifikim, revokim dhe pezullim, të gjitha me të dy regjistrat e vërtetë.

**Privatësia e historisë.** `getVerifications` dhe `listVerifications` janë publike. Kushdo që di një `credentialId` mund të shohë cila llogari verifikuese e ka kontrolluar diplomën dhe kur. Kjo mund të zbulojë p.sh. se një student ka aplikuar për punë te një punëdhënës. Në zinxhir nuk ka emra, por adresat e verifikuesve janë të njohura nga regjistri. Rekomandim: kjo të përmendet te `docs/verification-log.md`, dhe të mendojmë nëse historia duhet të lexohet vetëm nga institucioni.

**Porta `/rpc`.** Ajo nuk ka kufi kërkesash për IP, kështu që një klient mund ta ngarkojë nyjen me `eth_call`. Për demon kjo nuk është problem. Në prodhim duhet një kufi kërkesash, si `@fastify/rate-limit` ose një proxy para saj.

**Pika 6.** Dizajni është i saktë, por varet nga dy gjëra që duhet të ruhen. E para: asnjë faqe nuk duhet ta ridrejtojë dhe as ta logojë URL-në e plotë me `#k=` te serveri. E dyta: faqja `/v/:copyId` nuk duhet të ngarkojë skripta të jashtme që lexojnë `location.hash`. Mbrojtja kundër ndryshimit të kopjes vjen nga AES-GCM. Megjithatë, nëse dikush e ndërron ciphertext-in, verifikimi duhet të përfundojë me mesazhin "kopja është dëmtuar" dhe jo me një gabim të përgjithshëm.

## Tri pyetje për Shefketin

1. Kur do ta kalosh `verify.ts` dhe `verifier.ts` (PR #35) nga `DiplomaRegistry`/`readRecord` te `credentialRegistry` dhe `readCredentialByDocHash` nga `shared/src/chain.ts` në `main`? Kështu e2e-ja me kontratat e vërteta mund të kalojë.
2. A duhet që një përpjekje me id të panjohur të ruhet si `UnknownId` në histori, apo vendosim që revert-i është sjellja e duhur dhe i heqim `UnknownId` e `EmptyHash` nga enum-i?
3. Historia e verifikimeve tregon publikisht cili verifikues kontrolloi cilën diplomë. A e pranojmë këtë për demon, apo ta kufizojmë leximin e saj vetëm te institucioni dhe te verifikuesi që e bëri?
