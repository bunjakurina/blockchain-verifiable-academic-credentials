# API publike

Rrugët publike nuk kërkojnë hyrje. Backend-i dëgjon në `http://127.0.0.1:{PORT}` (parazgjedhja `3000`). Çdo gabim kthehet si `{ "error": "<mesazh>" }`, pa stack trace.

Rrugët e tjera publike (`/api/public/network`, `/api/public/copies/:id`, `/.well-known/did.json`, `POST /rpc`, `/api/verifications/:credentialId`) shtohen në issues të mëvonshme dhe përshkruhen këtu kur të shtohen.

## GET /api/health

Tregon që backend-i punon dhe a arrin bazën e të dhënave. Kthen gjithmonë `200`; `db` është `false` kur PostgreSQL nuk përgjigjet.

```json
{ "ok": true, "db": true }
```

## GET /api/public/config

Të dhënat që i duhen verifikuesit në shfletues: rrjeti, adresat e tri kontratave dhe adresa publike e portalit (ku jetojnë linket `/v/<copyId>`). Adresat janë `null` derisa kontratat të vendosen në rrjet.

```json
{
  "chainId": 38383,
  "institutionRegistry": "0x5FbDB2315678afecb367f032d93F642f64180aa3",
  "credentialRegistry": "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512",
  "verificationLog": "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0",
  "publicUrl": "http://localhost:5173"
}
```

## Konfigurimi

Emrat e variablave merren nga `.env.example`. Vlerat janë te `.env` lokal, që e krijon `npm run setup`. Nëse mungon një variabël e detyrueshme, backend-i nuk niset dhe e shkruan emrin e saj, p.sh. `Missing environment variable DATABASE_URL`. Vlera e variablave nuk shkruhet kurrë në log.

Mund të mbeten bosh: `PORT` (3000), `BESU_IMAGE` dhe `POSTGRES_PASSWORD` (vetëm për Docker), `DEMO_MODE` (i fikur), dhe adresat e kontratave deri te deploy-i.

## Baza e të dhënave

Në nisje backend-i ekzekuton çdo skedar `.sql` në `backend/src/sql/`, me radhë alfabetike, secilin në transaksionin e vet. Skedarët duhet të jenë idempotentë (`CREATE TABLE IF NOT EXISTS`).

Nisja: `npm run backend`.
