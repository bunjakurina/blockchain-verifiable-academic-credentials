# Skenari i videos (8–10 minuta)

Secili del në kamerë për pjesën e vet. Në ekran nuk shfaqet asnjë seed phrase, çelës privat ose e dhënë e vërtetë studenti. `.env` nuk hapet.

| Koha | Kush | Çka tregohet |
|---|---|---|
| 0:00–1:00 | Shefket | Arkitektura (`docs/architecture.md`): SEMS → backend → PostgreSQL; rrjeti privat Hyperledger Besu me QBFT dhe 4 validatorë; tri kontratat `InstitutionRegistry`, `CredentialRegistry`, `VerificationLog`; verifikimi në shfletues pa i besuar serverit |
| 1:00–3:30 | Rinor | Ngre rrjetin (`npm run chain:up`), deploy dhe seed i konsorciumit, regjistron institucionin dhe DID-in, shton çelësin e vulës, autorizon issuer-in dhe verifikuesin, hyrja e stafit dhe rolet; pezullon institucionin dhe tregon që lëshimi dështon |
| 3:30–6:00 | Rina | SEMS dërgon 7 raste (5 pranohen, 2 refuzohen); referent → dekan → rektor; lëshimi: VC, vula, ankorimi, PDF me QR; revokimi i A003 |
| 6:00–8:30 | Shefket | Skanon QR-në e A001 → `valid` dhe shpjegon shtatë kontrollet; ngarkon PDF-në → `valid`; ngarkon PDF-në me një bajt të ndryshuar → `invalid` te `digest`; hap A003 → `revoked`; verifikuesi demo e ruan kontrollin dhe faqja e historikut e tregon; faqja e auditimit tregon zinxhirin e paprekur |
| 8:30–9:30 | të tre | Adresat e tri kontratave në rrjet (nga `/api/public/config`) dhe kush e ka secilën: `InstitutionRegistry` Rinor, `CredentialRegistry` Rina, `VerificationLog` Shefket |
