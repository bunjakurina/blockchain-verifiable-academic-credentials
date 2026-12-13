# Rishikimi i sigurisë: CredentialRegistry dhe lëshimi

Rishikues: Shefket Bylykbashi. Autore e kodit: Rina Bunjaku.
Gjendja e rishikuar: `contracts/CredentialRegistry.sol` në `main` (12 dhjetor 2026) dhe backend-i i lëshimit nga KADIS (`backend/src/issuance.ts`, `backend/src/chain.ts`, PR #34).

**Përfundimi i shkurtër.** Në `CredentialRegistry` të gjitha funksionet që shkruajnë kthejnë ende `revert("not implemented")`, kurse funksionet e leximit kthejnë vlera bosh. Prandaj tash për tash nuk ka si të lëshohet ose të ndryshohet asnjë kredencial pa autorizim. Pikat më poshtë janë kërkesat që logjika e Rinës duhet t'i plotësojë, secila me testin që e dëshmon. Gjetja më e rëndësishme është pika 9: backend-i nga KADIS thërret ende `DiplomaRegistry`, jo `CredentialRegistry`.

| # | Rreziku | Çka duhet të ndodhë | Gjendja tash | Testi |
|---|---|---|---|---|
| 1 | Lëshim pa autorizim | `issueCredential` bën revert për çdo llogari që nuk është issuer i autorizuar | revert "not implemented" për të gjithë | `CredentialRegistry: a stranger cannot issue` |
| 2 | Issuer i institucionit tjetër | issuer-i i institucionit A nuk lëshon për `institutionId` të B-së; kontrolli bëhet me `activeInstitutionOf(msg.sender) == institutionId` | mungon | `CredentialRegistry: issuer of institution 1 cannot issue for institution 2` |
| 3 | `docHash` i dyfishtë | e njëjta gjurmë nuk regjistrohet dy herë, përndryshe `getByDocHash` bëhet i paqartë | `getByDocHash` nuk ekziston ende | `CredentialRegistry: the same docHash cannot be issued twice` |
| 4 | Revokim i dyfishtë | revokimi i dytë bën revert dhe nuk e ndryshon `revokedAt` ose `revokeReason` | mungon | `CredentialRegistry: revoking twice reverts` |
| 5 | Skadimi kundrejt revokimit | `computeStatus` kthen `Revoked` edhe pasi të ketë kaluar `expiresAt` | kthen gjithmonë `None` | `CredentialRegistry: Revoked wins over Expired` |
| 6 | Regjistri i institucioneve lexohet "live" | `issueCredential` e pyet `InstitutionRegistry` në çdo thirrje, prandaj institucioni i pezulluar nuk lëshon më | konstruktori e ruan adresën; thirrja mungon | `AccessControl: suspended institution blocks issuance` (integrimi i Rinorit) |
| 7 | Të dhëna personale në zinxhir | në zinxhir shkojnë vetëm `studentIdHash = keccak256(salt ‖ studentId)`, titulli i programit dhe `ipfsCid = local-<sha256>`; emri kurrë | struktura e lejon një `title` të lirë dhe `revokeReason` string | `CredentialRegistry: issued event carries no name` + kontroll në backend që `title` vjen nga programi |
| 8 | Backend-i bie mes transaksionit dhe PDF-së | rasti kalon në `failed`; `retry` ankoron **të njëjtën** gjurmë dhe nuk krijon regjistrim të dytë | KADIS: `vc` dhe `vc_digest` ruhen para ankorimit; `anchor()` është idempotent (nëse gjurma ekziston dhe është e jona, kthen dëftesën e vjetër) | `issuance: retry after a crash anchors the same digest once` (e2e, PR #38) |
| 9 | Backend-i flet me kontratën e gabuar | `chain.ts` thërret `CredentialRegistry.issueCredential(...)` dhe e lexon me `getByDocHash` | `chain.ts` nga KADIS thërret `DiplomaRegistry.issue(digest)` dhe `getRecord(digest)`; ky ABI nuk ekziston te ne | `e2e: issue, read back and verify` (dështon derisa të ndërrohet) |
| 10 | Ndarja e detyrave | referenti, dekani dhe rektori kanë hapa të ndryshëm; askush nuk miraton dy hapa | `allowedActions` kontrollon rolin dhe statusin; me një rol për përdorues kjo mjafton | `issuance: referent cannot approve`, `dean cannot issue` (Rina, #29) |
| 11 | Garë mes dy klikimeve | dy kërkesa njëkohësisht nuk e lëshojnë diplomën dy herë | `move()` bën `UPDATE ... WHERE status = $from` dhe kërkon `rowCount = 1`; ankorimi kalon në një radhë me një shkrues | `issuance: a second approve returns 409` |

## Detaje

**Pika 3 dhe 9 lidhen bashkë.** Verifikuesi (`shared/src/verify.ts`) dhe `VerificationLog` e gjejnë kredencialin sipas gjurmës ose id-së. Nëse `CredentialRegistry` nuk e mban `docHash` unik dhe nuk ofron `getByDocHash`, kontrolli `record` në shfletues nuk ka çka të lexojë. Kur Rina e shton `getByDocHash`, `chain.ts` dhe `verify.ts` duhet të kalojnë nga `DiplomaRegistry` në `CredentialRegistry` në të njëjtin hap.

**Pika 7.** `revokeReason` është `string`, kështu që aty mund të shkruhet tekst i lirë, edhe një emër. KADIS përdor kode të shkurtra (`data-error`, `senate-decision`) nga `REVOCATION_REASONS`. Rekomandim: kontrata ose të pranojë `bytes32`, ose backend-i të lejojë vetëm kodet nga lista.

**Pika 8.** Rrjedha e KADIS-it e trajton mirë rënien: gjurma ruhet në bazë para transaksionit, `anchor()` e kontrollon zinxhirin para se të dërgojë, dhe PDF-ja shkruhet me `putOnce` vetëm pas leximit mbrapsht. Rreziku që mbetet është një regjistrim në zinxhir pa PDF. Ky rast shfaqet si `failed` dhe zgjidhet me `retry`.

**`refreshStatus`.** Kushdo mund ta thërrasë. Kjo është në rregull vetëm nëse funksioni e kalon kredencialin vetëm në `Expired`, kur `block.timestamp >= expiresAt` dhe `expiresAt != 0`, dhe kurrë nuk e kthen një `Revoked` mbrapsht.

## Tri pyetje për Rinën

1. A do ta shtosh `getByDocHash` dhe kontrollin që `docHash` të jetë unik te `issueCredential`, që `chain.ts` dhe verifikuesi të kalojnë nga `DiplomaRegistry` në `CredentialRegistry`?
2. Kush mund ta revokojë një kredencial pasi issuer-i që e lëshoi të jetë hequr ose institucioni të jetë pezulluar? KADIS lejon çdo llogari aktive të të njëjtit institucion, që rrotullimi i çelësave të mos i bllokojë diplomat e vjetra.
3. A do të jetë `revokeReason` një kod i shkurtër nga lista (`data-error`, `senate-decision`) në vend të tekstit të lirë, që në zinxhir të mos përfundojë kurrë ndonjë e dhënë personale?
