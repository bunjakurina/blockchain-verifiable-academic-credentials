# Modeli i të dhënave

Sistemi ka tre entitete në blockchain: institucionin, issuer-in dhe kredencialin. Në blockchain ruhet vetëm gjendja që duhet verifikuar, pa të dhëna personale. Diploma si dokument është kredencial W3C VC 2.0 i vulosur. Ajo jeton në PDF dhe, e enkriptuar, në bazën e të dhënave të backend-it.

## Institucioni

Institucioni është organizata akademike që lëshon kredenciale, për shembull një universitet. Ai regjistrohet në `InstitutionRegistry`.

Statusi i institucionit është `None` (0), `Pending` (1), `Approved` (2), `Suspended` (3) ose `Closed` (4). Vetëm institucioni me status `Approved` mund të ketë issuer-a të autorizuar.

Në blockchain ruhen `id`, `name`, `metadataCid`, `admin`, `status` dhe `registeredAt`. `metadataCid` është referenca e metadata-s së institucionit. Përmbajtja e metadata-s nuk ruhet në blockchain.

Çelësi publik i vulës (P-256, i kompresuar) ruhet në `InstitutionRegistry` nën një `keyId`. Me të verifikohet `proof` i kredencialit.

## Issuer-i

Issuer-i është adresa e autorizuar nga një institucion për të lëshuar kredenciale në emër të tij. `isAuthorizedIssuer` është true vetëm kur issuer-i është i autorizuar dhe institucioni është `Approved`.

Në blockchain ruhen adresa e issuer-it dhe `institutionId` i institucionit që e ka autorizuar.

## Kredenciali

Kredenciali është dëshmia që një student ka marrë një titull nga një institucion. Çdo kredencial i përket një institucioni (`institutionId`), e identifikon studentin me `studentIdHash` dhe e ka lëshuar një `issuer`.

`CredentialRegistry` ruan adresën e `InstitutionRegistry`. Prej saj kontrollohet se issuer-i është i autorizuar për atë institucion.

Statusi i kredencialit është `None` (0), `Issued` (1), `Active` (2), `Suspended` (3), `Revoked` (4) ose `Expired` (5). `Expired` llogaritet nga `expiresAt`. Kur kredenciali është `Revoked`, statusi `Revoked` ka përparësi mbi `Expired`.

## Çfarë ruhet në blockchain

Struktura `Credential` mbetet ashtu siç është në `contracts/CredentialRegistry.sol`. Ndryshon vetëm kuptimi i disa fushave:

| Fusha | Roli |
| --- | --- |
| `id` | Identifikuesi numerik i kredencialit. |
| `institutionId` | Institucioni që e lëshon kredencialin. |
| `studentIdHash` | `keccak256(salt \|\| studentId)`. `salt` është i rastësishëm për çdo diplomë dhe ruhet i enkriptuar në bazën e të dhënave. Pa `salt`, hash-i nuk lidhet me studentin. |
| `title` | Titulli i programit, për shembull "Bachelor në Shkenca Kompjuterike". |
| `docHash` | `"0x"` + hex SHA-256 i formës JCS (RFC 8785) të kredencialit VC të vulosur, me `proof` brenda. |
| `ipfsCid` | `"local-"` + hex SHA-256 i PDF-së. PDF-ja ruhet në ruajtjen lokale të backend-it, jo në IPFS. |
| `status` | Gjendja e kredencialit. |
| `issuedAt` | Koha e lëshimit, në sekonda Unix. |
| `expiresAt` | Koha e skadimit, në sekonda Unix. Prej saj llogaritet `Expired`. |
| `issuer` | Adresa që e ka lëshuar kredencialin. |
| `revokedAt` | Koha e revokimit, në sekonda Unix. |
| `revokeReason` | Arsyeja e revokimit. |

Verifikuesi e rillogarit `docHash` nga kredenciali që gjen në PDF ose në kopjen e verifikimit, dhe e krahason me vlerën në blockchain.

## Kredenciali VC 2.0

Diploma është kredencial sipas W3C Verifiable Credentials Data Model 2.0. Backend-i e ndërton nga të dhënat e SEMS-it dhe nga regjistri i programeve, pastaj e vulos.

| Fusha | Përmbajtja |
| --- | --- |
| `@context` | `["https://www.w3.org/ns/credentials/v2"]` |
| `id` | `urn:uuid:` + id e diplomës në bazën e të dhënave. |
| `type` | `["VerifiableCredential", "DiplomaCredential"]` |
| `issuer` | `{ id, name }`: `id` është DID e institucionit (`did:web:uni-demo.test`), `name` është emri i tij ("Universiteti Demo i Prishtinës"). |
| `validFrom` | Koha e vulosjes, ISO 8601 në UTC, pa milisekonda. |
| `credentialSubject` | Studenti dhe diploma, shih më poshtë. |
| `credentialStatus` | `{ chainId, registry }`: zinxhiri dhe adresa e `CredentialRegistry` ku lexohet statusi. |
| `proof` | Vula, shih më poshtë. |

`credentialSubject` ka këto fusha:

| Fusha | Përmbajtja |
| --- | --- |
| `studentId` | Numri i studentit në SEMS, për shembull `A001`. |
| `givenName` | Emri. |
| `familyName` | Mbiemri. |
| `birthDate` | Data e lindjes, `YYYY-MM-DD`. |
| `birthPlace` | Vendi i lindjes. |
| `achievement` | Diploma, me fushat më poshtë. |

`achievement` ka këto fusha:

| Fusha | Përmbajtja |
| --- | --- |
| `diplomaNumber` | Numri i diplomës, unik në institucion. |
| `title` | Titulli akademik që jep programi. |
| `level` | `Bachelor`, `Master` ose `Doktoraturë`. |
| `eqfLevel` | Niveli EQF, për shembull 6 për Bachelor. |
| `programme` | Emri i programit. |
| `programmeCode` | Kodi i programit. |
| `faculty` | Fakulteti. |
| `ects` | Kreditet ECTS të fituara. |
| `averageGrade` | Nota mesatare, e rrumbullakuar në dy shifra pas presjes. |
| `completionDate` | Data e përfundimit, `YYYY-MM-DD`. |
| `accreditation` | `{ agency, decision, validUntil }`: agjencia, vendimi dhe data deri kur vlen akreditimi i programit. |

`proof` është `DataIntegrityProof` me `cryptosuite` `ecdsa-jcs-2019` dhe çelës P-256. Ai ka `type`, `cryptosuite`, `created`, `verificationMethod`, `proofPurpose` (`assertionMethod`) dhe `proofValue`. `verificationMethod` është DID e institucionit me `keyId` si fragment. Çelësi publik i atij `keyId` lexohet nga `InstitutionRegistry`.

`docHash` llogaritet pasi `proof` të jetë shtuar. Çdo ndryshim në kredencial, edhe në `proof`, e ndryshon hash-in.

## Dëftesa e ankorimit

`AnchorReceipt` është dëshmia që kredenciali u regjistrua në blockchain. Backend-i e krijon pas transaksionit `issueCredential` dhe e bashkëngjit në PDF si skedar JSON, pranë kredencialit VC.

| Fusha | Përmbajtja |
| --- | --- |
| `chainId` | Id e zinxhirit Besu. |
| `registry` | Adresa e `CredentialRegistry`. |
| `digest` | `docHash` i kredencialit. |
| `transactionHash` | Hash-i i transaksionit `issueCredential`. |
| `blockNumber` | Numri i bllokut ku hyri transaksioni. |
| `blockHash` | Hash-i i atij blloku. |
| `anchoredAt` | Koha e bllokut, ISO 8601 në UTC. |
| `institutionId` | Institucioni në `InstitutionRegistry`. |
| `issuerAccount` | Adresa e issuer-it që e dërgoi transaksionin. |

## Baza e të dhënave

Backend-i përdor PostgreSQL. Të dhënat personale nuk ruhen kurrë të hapura. Çdo diplomë ka çelësin e vet të të dhënave (DEK, AES-256-GCM), i cili ruhet vetëm i mbështjellë me çelësin master.

| Tabela | Çfarë ruan | Skedari SQL | Pronari |
| --- | --- | --- | --- |
| `programs` | Programet e studimit: kodi, fakulteti, emri, niveli, `eqf_level`, `required_ects`, `degree_title`, vendimi dhe periudha e akreditimit. Nuk ka të dhëna personale. | `backend/src/sql/diplomas.sql` | Rina |
| `diplomas` | Rastet e diplomave dhe statusi i tyre në rrjedhën e miratimit. | `backend/src/sql/diplomas.sql` | Rina |
| `verification_copies` | Kopjet e verifikimit që shërben portali publik: vetëm tekst i enkriptuar. Çelësi është në fragmentin e QR-së. | `backend/src/sql/diplomas.sql` | Rina |
| `users` | Stafi: email, emri, roli (`referent`, `dean`, `rector`, `admin`), fakulteti, hash-i i fjalëkalimit. | `backend/src/sql/users.sql` | Rinor |
| `audit_log` | Gjurma e auditimit, vetëm me shtim. Çdo rresht mban hash-in e rreshtit të mëparshëm. | `backend/src/sql/audit.sql` | Shefket |

Në `diplomas`, vetëm kolonat me të dhëna personale janë të enkriptuara. Kolonat e tjera janë të hapura, që rrjedha e miratimit të mund të kërkojë dhe të filtrojë.

| Kolona | Ruajtja | Përmbajtja |
| --- | --- | --- |
| `id` | E hapur | UUID e diplomës. Përdoret edhe në `id` të VC-së. |
| `sems_ref` | E hapur | Referenca e rastit në SEMS, unike. |
| `diploma_number` | E hapur | Numri i diplomës, unik. |
| `program_code`, `faculty_code` | E hapur | Programi dhe fakulteti. |
| `status` | E hapur | Statusi i rastit, shih `docs/state-machine.md`. |
| `wrapped_dek` | E mbështjellë | DEK i diplomës, i mbështjellë me çelësin master. |
| `pii` | E enkriptuar | Të dhënat e studentit nga SEMS, `salt` i `studentIdHash`, ECTS, nota mesatare dhe data e përfundimit. |
| `vc` | E enkriptuar | Kredenciali VC i vulosur. Ruhet pas vulosjes, që një përsëritje të ankorojë të njëjtin `docHash`. |
| `vc_digest` | E hapur | `docHash`, unik. |
| `credential_id` | E hapur | `id` e kredencialit në `CredentialRegistry`. |
| `receipt` | E hapur | `AnchorReceipt`. |
| `copy_id` | E hapur | Id e kopjes së verifikimit. |
| `copy_key` | E enkriptuar | Çelësi i kopjes së verifikimit. |
| `pdf_path`, `pdf_sha256` | E hapur | Vendi i PDF-së së enkriptuar në ruajtje dhe hash-i i PDF-së. |
| `rejection_reason`, `revocation`, `last_error` | E hapur | Arsyeja e refuzimit, të dhënat e revokimit, gabimi i fundit i lëshimit. |
| `created_at`, `updated_at`, `issued_at` | E hapur | Kohët. |

## Ku jeton secila e dhënë

| E dhëna | Në blockchain | Në bazë, e enkriptuar | Në PDF | Në QR |
| --- | --- | --- | --- | --- |
| Emri, mbiemri, data dhe vendi i lindjes | Jo | Po | Po | Jo |
| `studentId` | Jo, vetëm `studentIdHash` | Po | Po, në VC | Jo |
| `salt` i `studentIdHash` | Jo | Po | Jo | Jo |
| Programi, titulli, ECTS, nota mesatare | Vetëm `title` | Po, në `pii` dhe `vc` | Po | Jo |
| Kredenciali VC i vulosur | Jo, vetëm `docHash` | Po | Po, si skedar i bashkëngjitur | Jo |
| `AnchorReceipt` | Jo, por çdo fushë e tij mund të lexohet nga zinxhiri | Jo, ruhet i hapur | Po, si skedar i bashkëngjitur | Jo |
| Statusi i kredencialit | Po | Jo, statusi i rastit ruhet i hapur | Jo | Jo |
| Hash-i i PDF-së | Po, në `ipfsCid` | Jo, ruhet i hapur | Jo | Jo |
| Çelësi i kopjes së verifikimit | Jo | Po | Po, brenda QR-së | Po, në fragmentin `#k=` |
| Id e kopjes së verifikimit | Jo | Jo, ruhet e hapur | Po, brenda QR-së | Po, në shteg: `/v/<copyId>` |

Lidhja e QR-së është `{PUBLIC_URL}/v/<copyId>#k=<çelës 128-bit>`. Shfletuesi nuk e dërgon fragmentin te serveri, prandaj serveri nuk e sheh kurrë çelësin.
