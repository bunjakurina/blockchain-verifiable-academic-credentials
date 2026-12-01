# InstitutionRegistry

`InstitutionRegistry` regjistron institucionet akademike, menaxhon statusin e tyre dhe mban listën e issuer-ave që mund të lëshojnë kredenciale në emër të tyre. `CredentialRegistry` dhe `VerificationLog` e pyesin këtë kontratë përmes `isAuthorizedIssuer` dhe `getInstitution`.

## Rolet

| Roli | Kush është | Çfarë mund të bëjë |
| --- | --- | --- |
| Admini i platformës | Çdo adresë me `DEFAULT_ADMIN_ROLE`. Në deploy, ky rol i jepet adresës që e bën deploy kontratën. | Regjistron, aprovon, suspendon, rikthen dhe mbyll institucione. Autorizon dhe revokon issuer-a për çdo institucion. |
| Admini i institucionit | Adresa `admin` e ruajtur te institucioni. | Autorizon dhe revokon issuer-a vetëm për institucionin e vet. Ia kalon rolin një adrese tjetër me `transferInstitutionAdmin`. |
| Issuer-i | Adresa e autorizuar nga një institucion. | Lëshon kredenciale në `CredentialRegistry` kur `isAuthorizedIssuer` është true. |
| Çdo adresë tjetër | | Vetëm lexon: `isAuthorizedIssuer`, `getIssuerInstitution`, `getInstitution`. |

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

## Testet

Testet janë te `test/InstitutionRegistry.ts`. Ekzekutohen me `npx hardhat test`.
