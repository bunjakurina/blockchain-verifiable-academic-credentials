# Modeli i të dhënave

Sistemi ka tre entitete: institucionin, issuer-in dhe kredencialin. Gjendja që duhet verifikuar ruhet në blockchain. Skedari i dokumentit qëndron në IPFS.

## Institucioni

Institucioni është organizata akademike që lëshon kredenciale, për shembull një universitet. Ai regjistrohet në `InstitutionRegistry`.

Statusi i institucionit është `None` (0), `Pending` (1), `Approved` (2), `Suspended` (3) ose `Closed` (4). Vetëm institucioni me status `Approved` mund të ketë issuer-a të autorizuar.

Në blockchain ruhen `id`, `name`, `metadataCid`, `admin`, `status` dhe `registeredAt`. `metadataCid` është referenca e metadata-s në IPFS. Përmbajtja e metadata-s qëndron në IPFS.

## Issuer-i

Issuer-i është adresa e autorizuar nga një institucion për të lëshuar kredenciale në emër të tij. `isAuthorizedIssuer` është true vetëm kur issuer-i është i autorizuar dhe institucioni është `Approved`.

Në blockchain ruhen adresa e issuer-it dhe `institutionId` i institucionit që e ka autorizuar.

## Kredenciali

Kredenciali është dëshmia që një student ka marrë një titull ose dokument nga një institucion. Çdo kredencial i përket një institucioni (`institutionId`), e identifikon studentin me `studentIdHash` dhe e ka lëshuar një `issuer`.

`CredentialRegistry` ruan adresën e `InstitutionRegistry`. Prej saj kontrollohet se issuer-i është i autorizuar për atë institucion.

Statusi i kredencialit është `None` (0), `Issued` (1), `Active` (2), `Suspended` (3), `Revoked` (4) ose `Expired` (5). `Expired` llogaritet nga `expiresAt`. Kur kredenciali është `Revoked`, statusi `Revoked` ka përparësi mbi `Expired`.

## Çfarë ruhet në blockchain

Për çdo kredencial, në blockchain ruhen këto fusha:

| Fusha | Roli |
| --- | --- |
| `id` | Identifikuesi numerik i kredencialit. |
| `institutionId` | Institucioni që e lëshon kredencialin. |
| `studentIdHash` | Hash `bytes32` i identitetit të studentit. |
| `title` | Titulli i kredencialit. |
| `docHash` | `ethers.sha256` i bajtëve të papërpunuar të skedarit. |
| `ipfsCid` | CID e dokumentit në IPFS. |
| `status` | Gjendja e kredencialit. |
| `issuedAt` | Koha e lëshimit, në sekonda Unix. |
| `expiresAt` | Koha e skadimit, në sekonda Unix. Prej saj llogaritet `Expired`. |
| `issuer` | Adresa që e ka lëshuar kredencialin. |
| `revokedAt` | Koha e revokimit, në sekonda Unix. |
| `revokeReason` | Arsyeja e revokimit. |

## Çfarë qëndron në IPFS

Në IPFS qëndron skedari i dokumentit: diploma, certifikata ose transkripti. Bajtet e skedarit mbeten në IPFS.

Ngarkimi kthen `ipfsCid` dhe `docHash`. `ipfsCid` tregon ku gjendet skedari. `docHash` është `ethers.sha256` i bajtëve të papërpunuar të atij skedari. Verifikuesi rillogarit hash-in nga skedari dhe e krahason me `docHash` në blockchain.
