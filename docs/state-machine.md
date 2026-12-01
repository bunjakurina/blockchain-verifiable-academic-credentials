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
