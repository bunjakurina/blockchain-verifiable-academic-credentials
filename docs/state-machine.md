# Makina e gjendjes së kredencialit

`CredentialRegistry` ruan statusin e kredencialit. Statusi është `None` (0), `Issued` (1), `Active` (2), `Suspended` (3), `Revoked` (4) ose `Expired` (5). `None` do të thotë që kredenciali nuk ekziston.

Statusi i ruajtur ndryshon vetëm me funksionet e kësaj faqeje. `computeStatus` e llogarit përgjigjen e leximit pa e shkruar statusin.

## Kush e thërret

`issueCredential` pyet `IInstitutionRegistry.isAuthorizedIssuer` dhe `getIssuerInstitution`. Thirrësi duhet të jetë issuer i autorizuar, dhe `institutionId` në thirrje duhet të jetë institucioni i atij issuer-i.

`suspendCredential`, `reactivateCredential` dhe `revokeCredential` i thërret issuer-i origjinal i kredencialit ose admini i institucionit të atij kredenciali. Çdo adresë tjetër refuzohet.

## Tranzicionet

`issueCredential` e ruan kredencialin me status `Issued`.

`suspendCredential` kalon nga `Issued` ose `Active` në `Suspended`.

`reactivateCredential` kalon nga `Suspended` në `Active`.

`revokeCredential` kalon nga `Issued`, `Active` ose `Suspended` në `Revoked`. Nga `Revoked` nuk ka tranzicion dalës.

`refreshStatus` e shkruan `Expired` kur data ka kaluar dhe statusi i ruajtur është `Issued`, `Active` ose `Suspended`. Data është `expiresAt`.

`computeStatus` e kthen `Expired` në të njëjtin rast, edhe para se të thirret `refreshStatus`. Kur statusi i ruajtur është `Revoked`, `computeStatus` kthen `Revoked`, edhe nëse data ka kaluar. `Revoked` ka përparësi mbi `Expired`.

```
issueCredential
      │
      ▼
   Issued ──suspendCredential──► Suspended ──reactivateCredential──► Active
      │                              │                                    │
      │                              │◄────────suspendCredential──────────┘
      │                              │
      └──────── revokeCredential ────┴──────── revokeCredential ────► Revoked

Issued, Active ose Suspended ──refreshStatus (data ka kaluar)──► Expired
```

## Tabela

| Statusi aktual | Funksioni | Statusi i ardhshëm | Thirrësi i refuzuar |
| --- | --- | --- | --- |
| `None` | `issueCredential` | `Issued` | Adresë për të cilën `isAuthorizedIssuer` është false, ose thirrje ku `institutionId` nuk është institucioni që kthen `getIssuerInstitution` |
| `Issued` | `suspendCredential` | `Suspended` | Çdo adresë tjetër, përveç issuer-it origjinal dhe adminit të institucionit |
| `Active` | `suspendCredential` | `Suspended` | Çdo adresë tjetër, përveç issuer-it origjinal dhe adminit të institucionit |
| `Suspended` | `reactivateCredential` | `Active` | Çdo adresë tjetër, përveç issuer-it origjinal dhe adminit të institucionit |
| `Issued` | `revokeCredential` | `Revoked` | Çdo adresë tjetër, përveç issuer-it origjinal dhe adminit të institucionit |
| `Active` | `revokeCredential` | `Revoked` | Çdo adresë tjetër, përveç issuer-it origjinal dhe adminit të institucionit |
| `Suspended` | `revokeCredential` | `Revoked` | Çdo adresë tjetër, përveç issuer-it origjinal dhe adminit të institucionit |
| `Issued` | `refreshStatus` | `Expired` | Asnjë, kur data ka kaluar |
| `Active` | `refreshStatus` | `Expired` | Asnjë, kur data ka kaluar |
| `Suspended` | `refreshStatus` | `Expired` | Asnjë, kur data ka kaluar |
| `Revoked` | — | — | Çdo thirrës: nga `Revoked` nuk ka tranzicion dalës |

# Rrjedha e miratimit në backend

Para se kredenciali të shkojë në blockchain, diploma kalon nëpër një rast në backend. Statusi i rastit ruhet në kolonën `status` të tabelës `diplomas`. Ai është `received`, `submitted`, `dean_approved`, `issuing`, `issued`, `rejected`, `revoked` ose `failed`.

Ky status nuk është statusi në blockchain. Kredenciali krijohet në `CredentialRegistry` vetëm gjatë `issuing`.

## Rolet

`referent` e kontrollon rastin që erdhi nga SEMS dhe e dorëzon. `dean` e miraton në emër të fakultetit. `rector` jep miratimin e fundit, dhe me të fillon lëshimi. `admin` mund të përsërisë një lëshim që dështoi dhe mund të revokojë.

Askush nuk miraton dy hapa të të njëjtit rast. Çdo hap i takon një roli tjetër, dhe backend-i refuzon një veprim nga përdoruesi që e ka bërë tashmë një hap tjetër në atë rast.

## Tranzicionet

Rasti krijohet me `received` kur SEMS dërgon `POST /api/sems/graduations`.

`referent` e dorëzon: `received` kalon në `submitted`.

`dean` e miraton: `submitted` kalon në `dean_approved`.

`rector` e miraton: `dean_approved` kalon në `issuing`. Gjatë `issuing`, backend-i e ndërton kredencialin VC, e vulos, thërret `issueCredential`, krijon kopjen e verifikimit dhe PDF-në. Kur gjithçka kryhet, rasti kalon në `issued`.

Nëse lëshimi dështon, rasti kalon nga `issuing` në `failed` dhe gabimi ruhet në `last_error`. `rector` ose `admin` e përsërit: `failed` kalon përsëri në `issuing`. Kredenciali i vulosur ruhet pas përpjekjes së parë, prandaj përsëritja ankoron të njëjtin `docHash`.

Refuzimi lejohet nga `received`, `submitted` dhe `dean_approved`, dhe çon në `rejected`. Arsyeja është e detyrueshme dhe ruhet në `rejection_reason`. Refuzon roli që ka radhën në atë status.

`rector` ose `admin` e revokon një diplomë të lëshuar: `issued` kalon në `revoked`. Revokimi thërret edhe `revokeCredential` në `CredentialRegistry`, prandaj kredenciali në blockchain kalon në `Revoked`. Rasti kalon në `revoked` vetëm pasi transaksioni të jetë kryer.

Nga `rejected` dhe `revoked` nuk ka tranzicion dalës.

```
received ──referent submit──► submitted ──dean approve──► dean_approved ──rector approve──► issuing ──► issued
                                                                                             │  ▲         │
received, submitted, dean_approved ──reject──► rejected                              dështim │  │ retry   │ revoke
                                                                                             ▼  │         ▼
                                                                                          failed┘      revoked

retry: rector ose admin.   revoke: rector ose admin, thërret edhe revokeCredential.
```

## Tabela

| Statusi aktual | Roli | Veprimi | Statusi i ardhshëm |
| --- | --- | --- | --- |
| — | SEMS (`x-api-key`) | `POST /api/sems/graduations` | `received` |
| `received` | `referent` | `submit` | `submitted` |
| `received` | `referent` | `reject` | `rejected` |
| `submitted` | `dean` | `approve` | `dean_approved` |
| `submitted` | `dean` | `reject` | `rejected` |
| `dean_approved` | `rector` | `approve` | `issuing` |
| `dean_approved` | `rector` | `reject` | `rejected` |
| `issuing` | backend | lëshimi u krye | `issued` |
| `issuing` | backend | lëshimi dështoi | `failed` |
| `failed` | `rector` ose `admin` | `retry` | `issuing` |
| `issued` | `rector` ose `admin` | `revoke`, që thërret `revokeCredential` | `revoked` |
| `rejected` | — | — | Nuk ka tranzicion dalës |
| `revoked` | — | — | Nuk ka tranzicion dalës |

Veprimet thirren me `POST /api/diplomas/:id/:action`. Çdo kombinim tjetër i statusit dhe rolit refuzohet, dhe çdo tranzicion shkruhet në `audit_log`.
