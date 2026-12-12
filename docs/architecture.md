# Arkitektura

Sistemi i lëshon diplomat si kredenciale të verifikueshme (W3C VC 2.0). Çdo diplomë vuloset me çelësin P-256 të institucionit (`ecdsa-jcs-2019`), dhe gjurma e saj regjistrohet në një blockchain privat me leje (Hyperledger Besu, QBFT). Kushdo mund ta verifikojë diplomën duke skanuar kodin QR. I gjithë verifikimi bëhet në shfletuesin e verifikuesit, pa llogari dhe pa i besuar një serveri të vetëm.

Dizajni ndjek projektin KADIS si model. Kodi është i yni. Të gjitha të dhënat janë fiktive: institucioni demo është "Universiteti Demo i Prishtinës" (`did:web:uni-demo.test`), studentët janë A001 deri A007.

## 1. Pamja e përgjithshme

```
SEMS ──(x-api-key)──► backend (Fastify) ──► PostgreSQL (të dhëna personale të enkriptuara me zarf)
                        │  rrjedha: referent → dekan → rektor
                        │  VC 2.0 → JCS → vula P-256 → SHA-256 = docHash
                        ├──► CredentialRegistry.issueCredential(docHash) ──► Besu QBFT (4 validatorë)
                        ├──► PDF me QR + diploma-vc.json + ankorimi.json ──► storage/ (një-herëshe)
                        └──► kopje e enkriptuar (AES-128-GCM) për QR-në

Verifikuesi (shfletuesi) ── {PUBLIC_URL}/v/<copyId>#k=<çelësi> ──►
    GET /api/public/copies/:id   shkarkon kopjen e enkriptuar, e dekripton lokalisht
    rillogarit docHash
    POST /rpc (vetëm-lexim)      lexon CredentialRegistry dhe InstitutionRegistry me eth_call
    InstitutionRegistry          merr çelësin publik të vulës sipas keyId dhe kontrollon nënshkrimin
```

Serveri nuk e sheh kurrë pjesën pas `#`, prandaj shërben vetëm tekst të enkriptuar.

## 2. Pjesët e sistemit

| Dosja | Çka bën | Teknologjia | Pronari |
|---|---|---|---|
| `chain/` | Rrjeti privat, 4 validatorë, listë e lejuar nyjesh dhe llogarish, gas falas | Hyperledger Besu, QBFT, Docker Compose | Rinor |
| `contracts/` | `InstitutionRegistry`, `CredentialRegistry`, `VerificationLog` | Solidity 0.8.24, OpenZeppelin AccessControl, Hardhat | Rinor, Rina, Shefket (një kontratë secili) |
| `shared/` | JCS, base58, P-256, vula, kopja e QR-së, bashkëngjitjet e PDF-së, verifikuesi | TypeScript, WebCrypto, punon në shfletues dhe Node | Shefket (`vc.ts` Rina, `chain.ts` Rinor) |
| `backend/` | SEMS, rrjedha e miratimit, vula, ankorimi, PDF, kopjet, auditimi, porta `/rpc` | Fastify 5, PostgreSQL, ethers 6, pdf-lib, qrcode | të tre, sipas skedarëve në rregullin e projektit |
| `frontend/` | Hyrja e stafit, paneli, verifikimi me link dhe me ngarkim, auditimi | React 19, Vite, React Router | të tre, sipas faqeve |

## 3. Kontratat

| Kontrata | Funksioni që shkruan | Kush mund ta thërrasë |
|---|---|---|
| `InstitutionRegistry` | `registerInstitution`, `approveInstitution`, `suspendInstitution`, `reinstateInstitution`, `closeInstitution` | qeverisësi (`DEFAULT_ADMIN_ROLE`) |
| | `authorizeIssuer`, `revokeIssuer`, `transferInstitutionAdmin` | qeverisësi ose admini i institucionit |
| | `addSealKey`, `revokeSealKey` | qeverisësi ose admini i institucionit |
| | `authorizeVerifier`, `revokeVerifier` | qeverisësi |
| `CredentialRegistry` | `issueCredential` | issuer i autorizuar, vetëm kur `activeInstitutionOf(issuer)` është institucioni i kredencialit |
| | `suspendCredential`, `reactivateCredential`, `revokeCredential` | issuer aktiv i të njëjtit institucion |
| | `refreshStatus` | kushdo (vetëm e kalon në `Expired` kur ka kaluar `expiresAt`) |
| `VerificationLog` | `verifyCredential` | vetëm verifikues i regjistruar në `InstitutionRegistry` |

Funksionet e lexura (`isAuthorizedIssuer`, `activeInstitutionOf`, `getSealKey`, `getCredential`, `getByDocHash`, `computeStatus`, `previewVerification`, `getVerifications`) janë publike.

Statusi i institucionit: `None 0`, `Pending 1`, `Approved 2`, `Suspended 3`, `Closed 4`. Statusi i kredencialit: `None 0`, `Issued 1`, `Active 2`, `Suspended 3`, `Revoked 4`, `Expired 5`. `Revoked` fiton mbi `Expired`.

Rendi i deploy-it:

1. `InstitutionRegistry()`
2. `CredentialRegistry(institutionRegistry)`
3. `VerificationLog(credentialRegistry, institutionRegistry)`

Rendi i vendimit në `VerificationLog`: id e panjohur (revert), gjurmë bosh (revert), `revoked`, `expired`, `suspended`, `institution-inactive`, `hash-mismatch`, `valid`.

## 4. Çka shkon në zinxhir dhe çka jo

Zinxhiri nuk mban të dhëna personale.

| E dhëna | Ku ruhet |
|---|---|
| Emri, data e lindjes, nota mesatare, ID e studentit | PostgreSQL, të enkriptuara me AES-256-GCM, një DEK për çdo diplomë; VC dhe PDF te i diplomuari |
| `studentIdHash = keccak256(salt ‖ studentId)` | zinxhir; `salt` i enkriptuar në bazë |
| `title` (titulli i programit, jo emri i studentit) | zinxhir |
| `docHash` = `0x` + hex `SHA-256(JCS(VC e vulosur))` | zinxhir, `ankorimi.json`, bazë |
| `ipfsCid` = `local-` + hex SHA-256 e PDF-së | zinxhir |
| Statusi, `expiresAt`, institucioni, issuer-i | zinxhir |
| Çelësi publik i vulës (33 bajtë, i kompresuar) me `keyId`, p.sh. `seal-2026-1` | `InstitutionRegistry`; çelësi privat vetëm në backend |
| Kush verifikoi dhe kur | `VerificationLog`, vetëm për verifikues të regjistruar (adresë, jo emër) |

## 5. Rrjedha e lëshimit

SEMS dërgon rastin te `POST /api/sems/graduations`. Rasti kalon `received → submitted → dean_approved → issuing → issued`; mund të përfundojë edhe `rejected`, `revoked` ose `failed`. Referenti dërgon, dekani miraton, rektori miraton dhe lëshon. Askush nuk miraton dy hapa të të njëjtit rast.

Kur rektori lëshon:

1. **Build VC**: ndërtohet VC 2.0 me fushat e diplomës.
2. **JCS**: kanonizohet sipas RFC 8785.
3. **Seal**: vuloset me `ecdsa-jcs-2019` dhe çelësin P-256 të institucionit.
4. **Digest**: `docHash = SHA-256(JCS(VC e vulosur))`.
5. **Anchor**: `CredentialRegistry.issueCredential(...)` me llogarinë e issuer-it.
6. **Read back and compare**: regjistrimi lexohet nga zinxhiri dhe krahasohet me atë që u dërgua.
7. **Encrypted copy + QR**: VC dhe dëftesa ngjeshen dhe enkriptohen me AES-128-GCM; çelësi 128-bit shkon vetëm në `#k=` të QR-së.
8. **PDF**: PDF me QR, me `diploma-vc.json` dhe `ankorimi.json` të bashkëngjitura.
9. **Write-once storage**: PDF-ja ruhet një herë në `storage/`, vetëm-lexim.

Çdo hap shkruhet në regjistrin e auditimit, ku çdo hyrje mban gjurmën e hyrjes paraprake.

## 6. Rrjedha e verifikimit

Verifikuesi hap linkun e QR-së (`/v/<copyId>#k=...`) ose ngarkon PDF-në. Shfletuesi i bën këto kontrolle me radhë:

| # | Id | Çka kontrollohet |
|---|---|---|
| 1 | `format` | VC ka strukturën e pritur dhe `proof` me `ecdsa-jcs-2019` |
| 2 | `digest` | `SHA-256(JCS(VC))` rillogaritet |
| 3 | `record` | `getByDocHash` gjen regjistrimin dhe gjurma përputhet |
| 4 | `institution` | institucioni i regjistrimit është `Approved` |
| 5 | `sealKey` | çelësi i vulës me `keyId` e `verificationMethod` ekziston dhe nuk është tërhequr |
| 6 | `signature` | nënshkrimi P-256 vlen me atë çelës |
| 7 | `status` | `computeStatus` nuk është `Revoked`, `Suspended` ose `Expired` |

Verdikti është `valid`, `revoked` ose `invalid`. Leximet nga zinxhiri kalojnë përmes `POST /rpc`, që lejon vetëm `eth_call` ndaj tri kontratave tona, receipts dhe blocks. Verifikuesi i regjistruar (p.sh. punëdhënësi demo) mund ta ruajë kontrollin edhe në `VerificationLog`.

## 7. Demo dhe prodhim

| Demo | Prodhim |
|---|---|
| Çelësat (qeverisësi, issuer-i, verifikuesi, vula, çelësi kryesor) në `.env` lokal nga `npm run setup` | HSM (PKCS#11) për vulën; llogaritë përmes Web3Signer + HSM; çelësi kryesor në KMS |
| 4 validatorë në një kompjuter | Një validator te secili anëtar i konsorciumit |
| Dosja `storage/` me skedarë vetëm-lexim | Ruajtje objektesh me Object Lock (WORM) |
| Hyrje me fjalëkalim | SSO e universitetit + MFA për dekanin dhe rektorin |
| PDF me VC të bashkëngjitur | PDF/A-3 + vulë PAdES nga i njëjti HSM |

## 8. Dokumentet e tjera

- Modeli i të dhënave dhe rrjedha e miratimit: `data-model.md`, `state-machine.md`
- Kontratat: `institution-registry.md`, `credential-registry.md`, `verification-log.md`
- Rrjeti: `network.md`
- API: `api-public.md`, `api-staff.md`
- Demo: `demo-issuer.md`, `demo-verify.md`
- Rishikimet e sigurisë: `security-review-institution.md`, `security-review-credential.md`, `security-review-verification.md`
- Kontributi: `contribution/rinor.md`, `contribution/rina.md`, `contribution/shefket.md`, `video-script.md`
