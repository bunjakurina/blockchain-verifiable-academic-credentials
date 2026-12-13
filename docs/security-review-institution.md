# Rishikimi i sigurisë: InstitutionRegistry dhe qasja e stafit

Rishikuese: Rina Bunjaku. Autor i kodit: Rinor Ukshini.
Gjendja e rishikuar: `contracts/InstitutionRegistry.sol`, `backend/src/auth.ts` dhe `allowedActions` në `backend/src/issuance.ts`, në `main` (13 dhjetor 2026, `96afb31`). Kodi nuk u ndryshua. Për çdo pikë emërtohet testi ekzistues, ose shkruhet "nuk ka test".

**Përfundimi i shkurtër.** Rolet në kontratë janë të ndara qartë. Vetëm admini i platformës regjistron, miraton, pezullon, mbyll dhe menaxhon çelësat e vulës. Admini i institucionit menaxhon vetëm lëshuesit e vet. Pezullimi e bllokon lëshimin menjëherë dhe diplomat e vjetra mbeten të lexueshme. Në backend, dekani nuk mund të veprojë si rektor, sepse roli është në një cookie të nënshkruar dhe veprimet i vendos `allowedActions`.

Gjetjet kryesore:
- Një admin institucioni me çelës të komprometuar nuk mund të zëvendësohet nga platforma.
- Backend-i nuk kontrollon nëse çelësi i vulës është revokuar para se të vulosë.
- Ndryshimi i rolit në bazë nuk vlen deri sa të skadojë sesioni (8 orë).

| # | Pyetja | Si e trajton kodi | Gjendja | Testi |
|---|---|---|---|---|
| 1 | Kush regjistron dhe kush miraton | `registerInstitution` dhe `approveInstitution` kanë `onlyRole(DEFAULT_ADMIN_ROLE)`. Admini i institucionit nuk e miraton dot institucionin e vet | ✅ | `InstitutionRegistry: 1. platform admin can register`, `2. a stranger cannot register`, `3. platform admin can approve`, `4. the institution admin cannot approve` |
| 2 | Çka i bën pezullimi lëshuesve | `isAuthorizedIssuer` kthen `false`, prandaj `issueCredential` bën revert me `NotAuthorizedIssuer`. Lidhja lëshues → institucion ruhet, dhe pas `reinstateInstitution` lëshuesi punon sërish pa u ri-autorizuar | ✅ | `InstitutionRegistry: 9. suspendInstitution makes isAuthorizedIssuer false`, `10. reinstateInstitution restores it` + `Integration: access control: 2. after suspendInstitution the issuer is blocked and issueCredential reverts` |
| 3 | Çka i bën pezullimi `activeInstitutionOf` | Kthen `0` gjatë pezullimit dhe id-në sërish pas rikthimit | ✅ | `InstitutionRegistry: 19. activeInstitutionOf returns 0 after suspendInstitution` + `Integration: access control: 2.` |
| 4 | Diplomat e vjetra pas pezullimit | Mbeten të lexueshme. `VerificationLog` kthen `InstitutionInactive` edhe kur gjurma përputhet | ✅ | `Integration: access control: 3. a credential issued before the suspension can still be read`, `VerificationLog: 9. suspended institution with a matching hash returns InstitutionInactive` |
| 5 | A rihapet një institucion i mbyllur | Jo. `Closed` është përfundimtar: `approveInstitution`, `reinstateInstitution`, `closeInstitution` dhe `authorizeIssuer` bëjnë revert me `InvalidStatus` | ✅ | `InstitutionRegistry: 11. closeInstitution is terminal and later authorize reverts` |
| 6 | Kush shton ose revokon një çelës vule | Vetëm admini i platformës (`onlyRole(DEFAULT_ADMIN_ROLE)`), jo admini i institucionit. `addSealKey` kërkon institucion `Approved` dhe çelës P-256 të ngjeshur (33 bajt, `0x02`/`0x03`). `revokeSealKey` nuk e kontrollon statusin e institucionit, kështu që një çelës mund të revokohet edhe gjatë pezullimit | ✅ për shtimin, ⚠️ për revokimin | `InstitutionRegistry: 15.`, `16. addSealKey rejects a 32-byte or wrongly prefixed key`, `17. a stranger cannot add a seal key`. Që një i huaj nuk mund të bëjë `revokeSealKey`: **nuk ka test** |
| 7 | Diplomat e vjetra pas revokimit të çelësit | Çelësi mbetet në zinxhir me `revokedAt`. Diplomat e ankoruara para `revokedAt` mund të kontrollohen ende. Vendimi "i shtuar para, jo i tërhequr para" bëhet vetëm te verifikuesi në shfletues (PR #35), jo në `main` | ✅ në kontratë, ⚠️ në verifikues | `InstitutionRegistry: 18. revokeSealKey sets revokedAt and keeps the key readable`, `Integration: access control: 4. after revokeSealKey the key stays readable with revokedAt set`. Për krahasimin me kohën e ankorimit: **nuk ka test** |
| 8 | A mund të bëhet front-run `transferInstitutionAdmin` | Thirrjen mund ta bëjë vetëm admini aktual, prandaj një i huaj nuk ka çka të fitojë nga front-running. Rreziku i vërtetë është tjetër: transferimi bëhet me një hap, pa pranim nga adresa e re, dhe platforma nuk ka mënyrë ta ndërrojë adminin | ⚠️ | `InstitutionRegistry: 12. after transferInstitutionAdmin the old admin cannot authorize`. Që një i huaj nuk mund ta thërrasë (`NotInstitutionAdmin`): **nuk ka test** |
| 9 | A mund të veprojë dekani si rektor në backend | Jo. Roli është në cookie-n e sesionit, i nënshkruar me HMAC-SHA256, dhe një ndryshim i rolit e prish nënshkrimin. `allowedActions` i jep miratimin e `dean_approved` vetëm rektorit, dhe i njëjti përdorues nuk mund të miratojë dy hapa të një rasti | ✅ | `auth: 2. a tampered cookie is rejected`, `3. requireUser(["rector"]) refuses a dean with 403`, `issuance: 2. a dean cannot issue: only the rector's approve on dean_approved starts issuance`, `3. the same user cannot approve two steps of one case`. Kërkesa HTTP `POST /api/diplomas/:id/approve` nga një dekan mbi një rast `dean_approved`: **nuk ka test** |

## Detaje

**Pika 6: revokimi i çelësit nga një i huaj.** Kodi e mbron `revokeSealKey` me `onlyRole(DEFAULT_ADMIN_ROLE)`, njësoj si `addSealKey`, por testi 17 kontrollon vetëm `addSealKey`. Një rresht i tillë në test do ta mbyllte këtë boshllëk.

**Pika 7: backend-i mund të vulosë me një çelës të revokuar.** `seal.ts` e merr çelësin privat nga `.env` (`SEAL_KEY_PKCS8`) dhe nuk e lexon `revokedAt` nga zinxhiri para se të vulosë. Nëse platforma e revokon çelësin, por `.env` nuk ndërrohet, backend-i vazhdon të lëshojë diploma të vulosura me të. Këto diploma do të dështojnë te verifikuesi, sepse do të jenë ankoruar pas `revokedAt`. Rekomandim: para çdo lëshimi, backend-i të thërrasë `getSealKey` dhe të ndalet me `503` nëse `revokedAt != 0`.

**Pika 8: admini që nuk mund të zëvendësohet.** Nëse çelësi i adminit të institucionit vidhet, sulmuesi mund ta kalojë adminin te një adresë e vet para se institucioni të reagojë. Platforma mund të revokojë lëshuesit (`revokeIssuer` lejohet edhe për adminin e platformës), por nuk mund ta ndërrojë adminin. E vetmja rrugëdalje është `closeInstitution`, që është përfundimtare. Transferimi me një hap ka edhe një rrezik më të zakonshëm: një adresë e gabuar e humb adminin përgjithmonë. Në rrjetin tonë privat Besu, transaksionet në pritje i shohin vetëm nyjet e konsorciumit, prandaj front-running nga jashtë nuk është realist.

**Pezullimi nuk e ndal revokimin e diplomave.** `CredentialRegistry._requireIssuerOrInstitutionAdmin` nuk e kontrollon statusin e institucionit. Lëshuesi ose admini i një institucioni të pezulluar, madje edhe të mbyllur, mund të revokojë ose pezullojë diplomat e veta. Kjo mund të jetë e qëllimshme, që një institucion i mbyllur të korrigjojë gabimet, por duhet shkruar në dokumentim. Nuk ka test.

**Lëshuesi i një institucioni të mbyllur mbetet i lidhur.** Lidhja `_issuerInstitution` fshihet vetëm me `revokeIssuer`. Derisa të fshihet, e njëjta adresë nuk mund të autorizohet në një institucion tjetër (`IssuerAlreadyAssigned`). Kodi e thotë këtë në koment, por nuk ka test.

**Një admin i vetëm i platformës.** `DEFAULT_ADMIN_ROLE` mbahet nga deployer-i (`GOVERNOR_KEY`). Nuk ka multisig dhe as vonesë kohore. Ai mund ta japë rolin edhe dikujt tjetër, ose ta heqë nga vetja me `renounceRole`, dhe pas kësaj askush nuk mund të miratojë institucione. Për demon kjo është në rregull. Nuk ka test.

**Sesioni pas ndryshimit të rolit.** Sesioni nuk ruhet në server: cookie-ja vlen 8 orë dhe roli brenda saj nuk rilexohet nga tabela `users`. Nëse një dekan hiqet nga roli, ai mund të veprojë si dekan deri sa t'i skadojë cookie-ja. Ndarja e detyrave (pika 9) e kufizon dëmin, por nuk e heq. Nuk ka test.

## Tri pyetje për Rinorin

1. A duhet që admini i platformës të mund ta zëvendësojë adminin e një institucioni (për shembull me `replaceInstitutionAdmin` vetëm gjatë pezullimit), apo ta bëjmë `transferInstitutionAdmin` me dy hapa (propozim, pastaj pranim nga adresa e re)?
2. A duhet që `requireUser` ta rilexojë rolin nga tabela `users` në çdo kërkesë që ndryshon diçka, që heqja e një roli të vlejë menjëherë dhe jo pas 8 orësh?
3. A duhet që një institucion i pezulluar ose i mbyllur të mund të revokojë ende diplomat e veta? Nëse po, a e shkruajmë te `docs/` dhe a shtojmë një test integrimi për këtë?
