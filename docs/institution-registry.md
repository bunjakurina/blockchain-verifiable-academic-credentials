# InstitutionRegistry

`InstitutionRegistry` regjistron institucionet akademike, menaxhon statusin e tyre dhe mban listën e issuer-ave që mund të lëshojnë kredenciale në emër të tyre. `CredentialRegistry` dhe `VerificationLog` e pyesin këtë kontratë përmes `isAuthorizedIssuer` dhe `getInstitution`.

## Rolet

| Roli | Kush është | Çfarë mund të bëjë |
| --- | --- | --- |
| Admini i platformës | Çdo adresë me `DEFAULT_ADMIN_ROLE`. Në deploy, ky rol i jepet adresës që e bën deploy kontratën. | Regjistron, aprovon, suspendon, rikthen dhe mbyll institucione. Autorizon dhe revokon issuer-a për çdo institucion. Vendos DID-in, shton dhe tërheq çelësat e vulës, autorizon dhe revokon verifikuesit. |
| Admini i institucionit | Adresa `admin` e ruajtur te institucioni. | Autorizon dhe revokon issuer-a vetëm për institucionin e vet. Ia kalon rolin një adrese tjetër me `transferInstitutionAdmin`. |
| Issuer-i | Adresa e autorizuar nga një institucion. | Lëshon kredenciale në `CredentialRegistry` kur `isAuthorizedIssuer` është true. |
| Çdo adresë tjetër | | Vetëm lexon: `isAuthorizedIssuer`, `activeInstitutionOf`, `getIssuerInstitution`, `getInstitution`, `idOfDid`, `getInstitutionDid`, `getSealKey`, `isVerifier`. |

Admini i institucionit nuk mund ta ndryshojë statusin e institucionit. Vetëm admini i platformës e bën këtë.

## Statuset

Statusi i institucionit është `None` (0), `Pending` (1), `Approved` (2), `Suspended` (3) ose `Closed` (4). `None` do të thotë që institucioni nuk ekziston.

## Tranzicionet

| Funksioni | Kush e thërret | Nga statusi | Në statusin | Eventi |
| --- | --- | --- | --- | --- |
| `registerInstitution` | Admini i platformës | — | `Pending` | `InstitutionRegistered` |
| `approveInstitution` | Admini i platformës | `Pending` | `Approved` | `InstitutionApproved` |
| `suspendInstitution` | Admini i platformës | `Approved` | `Suspended` | `InstitutionSuspended` |
| `reinstateInstitution` | Admini i platformës | `Suspended` | `Approved` | `InstitutionReinstated` |
| `closeInstitution` | Admini i platformës | `Pending`, `Approved` ose `Suspended` | `Closed` | `InstitutionClosed` |

```
registerInstitution
        │
        ▼
    Pending ──approve──► Approved ──suspend──► Suspended
        │                  │   ▲                  │
        │                  │   └────reinstate─────┘
        │                close                    │
      close                │                    close
        │                  ▼                      │
        └────────────►  Closed  ◄─────────────────┘
```

`Closed` është status final. Nga `Closed` nuk ka asnjë tranzicion tjetër. Çdo tranzicion nga një status i gabuar revertohet me `InvalidStatus(institutionId, statusiAktual)`.

### Rregullat e `registerInstitution`

- `name` nuk mund të jetë bosh (`EmptyName`).
- `admin` nuk mund të jetë adresa zero (`ZeroAddress`).
- `metadataCid` është opsional.
- Id-të fillojnë nga 1 dhe rriten me 1 për çdo institucion të ri. Id 0 nuk përdoret kurrë.
- `registeredAt` merr `block.timestamp`.

## Issuer-at

### `authorizeIssuer(institutionId, issuer)`

- Thirrësi duhet të jetë admini i platformës ose admini aktual i institucionit (`NotPlatformOrInstitutionAdmin`).
- Institucioni duhet të jetë `Approved` (`InvalidStatus`).
- `issuer` nuk mund të jetë adresa zero (`ZeroAddress`).
- `issuer` nuk mund të jetë tashmë i caktuar te ndonjë institucion, as te ky as te një tjetër (`IssuerAlreadyAssigned`).
- Emeton `IssuerAuthorized(institutionId, issuer, by)`.

### `revokeIssuer(institutionId, issuer)`

- Thirrësit janë të njëjtët si te `authorizeIssuer`.
- `issuer` duhet t'i përkasë këtij institucioni (`IssuerNotInInstitution`).
- Statusi i institucionit nuk kontrollohet, prandaj issuer-i mund të revokohet edhe kur institucioni është `Suspended` ose `Closed`.
- Rekordi i issuer-it fshihet. Pas kësaj, i njëjti issuer mund të autorizohet përsëri.
- Emeton `IssuerRevoked(institutionId, issuer, by)`.

### Suspendimi dhe mbyllja

`suspendInstitution` dhe `closeInstitution` nuk e fshijnë rekordin e issuer-it. `getIssuerInstitution` vazhdon ta kthejë `institutionId`, por `isAuthorizedIssuer` kthen false. Pas `reinstateInstitution`, `isAuthorizedIssuer` kthen përsëri true pa e autorizuar issuer-in nga e para.

## Transferimi i adminit të institucionit

`transferInstitutionAdmin(institutionId, newAdmin)`:

- Vetëm admini aktual i institucionit mund ta thërrasë (`NotInstitutionAdmin`). Admini i platformës nuk mundet.
- `newAdmin` nuk mund të jetë adresa zero (`ZeroAddress`).
- Emeton `InstitutionAdminTransferred(institutionId, previousAdmin, newAdmin)`.

Pas transferimit, admini i vjetër nuk mund të autorizojë apo revokojë më issuer-a.

## Rregulli i saktë i `isAuthorizedIssuer`

`isAuthorizedIssuer(issuer)` kthen `true` vetëm kur të dy kushtet plotësohen njëkohësisht:

1. `issuer` është aktualisht i caktuar te një institucion, d.m.th. është autorizuar dhe nuk është revokuar më pas.
2. Statusi i atij institucioni, siç e kthen `getInstitution(institutionId).status`, është `Approved` (2).

Në çdo rast tjetër kthen `false`: adresë e panjohur, issuer i revokuar, ose institucion `Pending`, `Suspended` apo `Closed`. Funksioni nuk revertohet kurrë.

## Funksionet e leximit

- `getInstitution(institutionId)` kthen rekordin e institucionit. Revertohet me `UnknownInstitution` për id 0 ose për id që nuk është regjistruar.
- `getIssuerInstitution(issuer)` kthen `institutionId` e issuer-it. Revertohet me `UnknownIssuer` kur issuer-i nuk është caktuar ose është revokuar.

## DID e institucionit

Çdo institucion mund të ketë një DID (Decentralized Identifier), p.sh. `did:web:uni-demo.test`. DID-i është emri me të cilin institucioni del si `issuer` brenda kredencialit (VC). Verifikuesi e krahason DID-in në diplomë me DID-in që zinxhiri ia lidh institucionit.

- `setInstitutionDid(institutionId, did)`: vetëm admini i platformës. Institucioni duhet të ekzistojë, `did` nuk mund të jetë bosh (`EmptyValue`) dhe nuk mund ta ketë një institucion tjetër (`DidAlreadyRegistered`). Nëse institucioni kishte DID tjetër, ai i vjetri lirohet. Emeton `InstitutionDidSet`.
- `idOfDid(did)` kthen id-në e institucionit, ose 0 kur DID-i nuk njihet.
- `getInstitutionDid(institutionId)` kthen DID-in, ose tekst bosh kur nuk është vendosur.

## Çelësat e vulës

Diplomat vulosen elektronikisht me një çelës P-256 të institucionit (`ecdsa-jcs-2019`). Çelësi publik ruhet këtu, me një `keyId`, p.sh. `seal-2026-1`.

```
struct SealKey { bytes publicKey; uint64 addedAt; uint64 revokedAt; }
```

- `addSealKey(institutionId, keyId, publicKey)`: vetëm admini i platformës, pasi konsorciumi e ka kontrolluar çelësin. Institucioni duhet të jetë `Approved` (`InvalidStatus`). `keyId` nuk mund të jetë bosh (`EmptyValue`). `publicKey` duhet të jetë pikë P-256 e kompresuar: 33 bajtë që fillojnë me `0x02` ose `0x03` (`InvalidPublicKey`). I njëjti `keyId` nuk mund të shtohet dy herë (`SealKeyExists`). Emeton `SealKeyAdded`.
- `revokeSealKey(institutionId, keyId)`: vetëm admini i platformës. Çelësi duhet të ekzistojë (`UnknownSealKey`). Vendos `revokedAt` vetëm herën e parë dhe emeton `SealKeyRevoked`; thirrja e dytë nuk ndryshon asgjë.
- `getSealKey(institutionId, keyId)`: kushdo mund ta lexojë. Kur çelësi nuk ekziston, `addedAt` është 0.

Çelësi i tërhequr nuk fshihet. Kështu diplomat e ankoruara para `revokedAt` mbeten të verifikueshme, ndërsa diplomat e ankoruara pas asaj kohe refuzohen.

### Pse verifikuesi i lexon nga zinxhiri

Nëse verifikuesi do ta merrte çelësin e vulës nga serveri i universitetit, kushdo që e kontrollon atë server mund të vendoste çelësin e vet dhe të vuloste diploma false. Kur çelësi është në zinxhir, atë mund ta shtojë vetëm admini i platformës (konsorciumi), dhe çdo ndryshim mbetet i dukshëm në histori me kohën e vet. Verifikuesi në shfletues e lexon çelësin me `getSealKey`, kontrollon që është shtuar para ankorimit të diplomës dhe që nuk është tërhequr para tij, dhe vetëm atëherë e kontrollon nënshkrimin.

## `activeInstitutionOf`

`activeInstitutionOf(issuer)` kthen id-në e institucionit të issuer-it vetëm kur `isAuthorizedIssuer(issuer)` është true, pra issuer-i është i caktuar dhe institucioni është `Approved`. Në çdo rast tjetër kthen 0. Pas `suspendInstitution` kthen 0, dhe pas `reinstateInstitution` kthen sërish id-në.

## Llogaritë e verifikuesve

Verifikuesi është llogaria e një organizate (p.sh. një punëdhënës demo) që lejohet të shkruajë kontrollet e veta në `VerificationLog`. Verifikimi publik mbetet falas dhe vetëm-lexim; vetëm verifikuesit e regjistruar e lënë një gjurmë në zinxhir.

- `authorizeVerifier(verifier)`: vetëm admini i platformës. Adresa nuk mund të jetë zero (`ZeroAddress`) dhe nuk mund të jetë tashmë verifikues (`VerifierAlreadyAuthorized`). Emeton `VerifierAuthorized`.
- `revokeVerifier(verifier)`: vetëm admini i platformës. Adresa duhet të jetë verifikues (`NotAVerifier`). Emeton `VerifierRevoked`.
- `isVerifier(account)`: kushdo mund ta lexojë.

## Gabimet

| Gabimi | Kur ndodh |
| --- | --- |
| `AccessControlUnauthorizedAccount` | Funksionet e adminit të platformës thirren nga një adresë pa `DEFAULT_ADMIN_ROLE`. |
| `EmptyName` | `name` është bosh te `registerInstitution`. |
| `ZeroAddress` | `admin`, `issuer` ose `newAdmin` është adresa zero. |
| `UnknownInstitution` | `institutionId` nuk ekziston. |
| `UnknownIssuer` | `getIssuerInstitution` për një issuer pa institucion. |
| `InvalidStatus` | Tranzicion nga status i gabuar, ose `authorizeIssuer` kur institucioni nuk është `Approved`. |
| `NotInstitutionAdmin` | `transferInstitutionAdmin` thirret nga dikush që nuk është admini aktual i institucionit. |
| `NotPlatformOrInstitutionAdmin` | `authorizeIssuer` ose `revokeIssuer` thirret nga një adresë e huaj. |
| `IssuerAlreadyAssigned` | Issuer-i është tashmë i caktuar te një institucion. |
| `IssuerNotInInstitution` | `revokeIssuer` për një issuer që nuk i përket atij institucioni. |
| `EmptyValue` | `did` ose `keyId` është bosh. |
| `DidAlreadyRegistered` | DID-in e ka tashmë një institucion. |
| `InvalidPublicKey` | Çelësi i vulës nuk është 33 bajtë ose nuk fillon me `0x02`/`0x03`. |
| `SealKeyExists` | `keyId` është përdorur tashmë për këtë institucion. |
| `UnknownSealKey` | `revokeSealKey` për një çelës që nuk ekziston. |
| `VerifierAlreadyAuthorized` | Adresa është tashmë verifikues. |
| `NotAVerifier` | `revokeVerifier` për një adresë që nuk është verifikues. |

## Testet

Testet janë te `test/InstitutionRegistry.ts`: 12 për ciklin e institucionit dhe issuer-at, dhe 8 (13–20) për DID-in, çelësat e vulës, `activeInstitutionOf` dhe verifikuesit. Ekzekutohen me `npx hardhat test`.
