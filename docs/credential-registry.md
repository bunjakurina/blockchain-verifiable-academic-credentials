# CredentialRegistry

`CredentialRegistry` ruan një regjistrim për çdo diplomë të vulosur. Ai nuk ruan të dhëna personale: studenti identifikohet vetëm me një hash me salt, dhe dokumenti vetëm me `docHash`. Statuset dhe tranzicionet janë në `docs/state-machine.md`. Fushat e strukturës `Credential` janë në `docs/data-model.md`.

Kontrata vendoset pas `InstitutionRegistry` dhe merr adresën e saj në konstruktor. Prej saj përdor vetëm `isAuthorizedIssuer`, `getIssuerInstitution` dhe `getInstitution`.

## Kush mund të thërrasë

| Funksioni | Thirrësi i lejuar | Gabimi kur refuzohet |
| --- | --- | --- |
| `issueCredential` | Issuer për të cilin `isAuthorizedIssuer` është true tani, d.m.th. i autorizuar dhe me institucion `Approved`. `institutionId` duhet të jetë ai që kthen `getIssuerInstitution(msg.sender)`. | `NotAuthorizedIssuer`, `WrongInstitution` |
| `revokeCredential` | Issuer-i origjinal i kredencialit ose admini aktual i institucionit të tij (`getInstitution(institutionId).admin`). | `NotIssuerOrInstitutionAdmin` |
| `suspendCredential` | Issuer-i origjinal ose admini i institucionit. | `NotIssuerOrInstitutionAdmin` |
| `reactivateCredential` | Issuer-i origjinal ose admini i institucionit. | `NotIssuerOrInstitutionAdmin` |
| `refreshStatus` | Kushdo. Funksioni vetëm shkruan `Expired` kur data ka kaluar. | `NotExpired` |
| `getCredential`, `getCredentialInstitution`, `getDocumentHash`, `getByDocHash`, `computeStatus`, `totalIssued`, `totalRevoked` | Kushdo, pa transaksion. | — |

Issuer-i i një institucioni tjetër, ose admini i një institucioni tjetër, nuk mund ta prekë kredencialin. Një id e panjohur, përfshirë `0`, kthen `UnknownCredential` te çdo funksion shkrimi dhe te `getCredential`, `getCredentialInstitution` dhe `getDocumentHash`.

## Lëshimi

`issueCredential` refuzon:

- `studentIdHash` bosh (`EmptyStudentIdHash`). Vlera është `keccak256(salt || studentId)`.
- `docHash` bosh (`EmptyDocHash`).
- `title` bosh (`EmptyTitle`). Titulli është titulli i programit.
- `ipfsCid` bosh (`EmptyIpfsCid`). Vlera është `"local-"` + hex SHA-256 i PDF-së.
- `expiresAt` që nuk është `0` dhe nuk është në të ardhmen (`InvalidExpiry`).
- `docHash` që është lëshuar më parë (`DocHashAlreadyIssued`, me id-në e parë).

Id-të fillojnë nga `1` dhe rriten me një. Kredenciali ruhet me status `Issued`, me `issuedAt` = koha e bllokut dhe `issuer` = `msg.sender`. Ngjarja `CredentialIssued` mban të gjitha fushat e lëshimit. `totalIssued` rritet me një.

## Rregulli i docHash

`docHash` është `"0x"` + hex SHA-256 i formës JCS (RFC 8785) të kredencialit W3C VC 2.0 të vulosur, me `proof` brenda. Backend-i e llogarit pas vulosjes.

Çdo `docHash` lëshohet vetëm një herë. Kontrata mban hartën `docHash => id`, dhe `getByDocHash(docHash)` kthen id-në, ose `0` kur hash-i nuk është lëshuar kurrë. Verifikuesi e rillogarit hash-in nga kredenciali që ka në dorë, e gjen id-në me `getByDocHash` dhe pastaj lexon statusin. Revokimi nuk e liron hash-in: një kredencial i revokuar nuk mund të lëshohet sërish me të njëjtin `docHash`. Diploma e korrigjuar ka kredencial të ri, pra edhe hash të ri.

## Rregulli i skadimit

`expiresAt = 0` do të thotë që kredenciali nuk skadon. Përndryshe kredenciali skadon kur `block.timestamp >= expiresAt`.

`computeStatus` e llogarit statusin pa shkruar asgjë:

1. Nëse statusi i ruajtur është `Revoked`, kthen `Revoked`, edhe kur data ka kaluar.
2. Nëse data ka kaluar, kthen `Expired`.
3. Përndryshe kthen statusin e ruajtur.

Për një id të panjohur, `computeStatus` kthen `None` dhe nuk e kthen transaksionin mbrapsht.

`refreshStatus` e shkruan `Expired` dhe lëshon `StatusChanged` vetëm kur `computeStatus` është `Expired` dhe `Expired` nuk është ruajtur ende. Në çdo rast tjetër kthen `NotExpired`.

Pas skadimit, kredenciali nuk mund të pezullohet as të riaktivizohet: `suspendCredential` dhe `reactivateCredential` e kontrollojnë statusin e llogaritur dhe kthejnë `InvalidStatus` me `Expired`. Revokimi lejohet derisa `Expired` të mos jetë shkruar me `refreshStatus`. Pas kësaj, `revokeCredential` kthen `InvalidStatus`.

## Pezullimi, riaktivizimi dhe revokimi

- `suspendCredential`: vetëm nga `Issued` ose `Active`. Përfundon në `Suspended`.
- `reactivateCredential`: vetëm nga `Suspended`. Përfundon në `Active`.
- `revokeCredential`: nga `Issued`, `Active` ose `Suspended`. Ruan `revokedAt` dhe `revokeReason`, rrit `totalRevoked` dhe lëshon `CredentialRevoked` (me issuer-in origjinal) dhe `StatusChanged`. Një revokim i dytë kthen `AlreadyRevoked`. Nga `Revoked` nuk ka tranzicion dalës.

Çdo ndryshim statusi lëshon `StatusChanged(id, status)`.

## Vendosja

`scripts/deploy/credential.ts` eksporton `deployCredential(signer, institutionRegistryAddress)`. Funksioni e vendos kontratën dhe pret konfirmimin. Importimi i skedarit nuk vendos asgjë. Rendi i vendosjes: `InstitutionRegistry`, `CredentialRegistry(institutionRegistry)`, `VerificationLog(credentialRegistry, institutionRegistry)`.
