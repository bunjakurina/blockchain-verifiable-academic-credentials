# Demo e lëshimit

Të dhëna vetëm fiktive. Institucioni: "Universiteti Demo i Prishtinës" (`did:web:uni-demo.test`), fakulteti FIEK. Studentët A001–A007 vijnë nga `backend/src/demoData.ts`.

## Para demos

```powershell
npm install
npm run setup              # .env lokal me çelësa demo, DEMO_MODE dhe DEMO_PASSWORD
npm run chain:up           # 4 validatorët Besu dhe PostgreSQL
npm run contracts:deploy   # kontratat dhe universiteti demo
npm run backend            # http://127.0.0.1:3000
npm run frontend           # http://localhost:5173
```

Llogaritë demo shfaqen te `/hyr`. Fjalëkalimi është te `.env`, si `DEMO_PASSWORD`.

| Roli | Email-i |
|---|---|
| Referent | `referent@uni-demo.test` |
| Dekan | `dekani@uni-demo.test` |
| Rektor | `rektori@uni-demo.test` |
| Administrator | `admin@uni-demo.test` |

> Ngarkimi, detajet dhe lëshimi kërkojnë enkriptimin, auditimin, kopjen e verifikimit dhe PDF-në e Shefketit (PR #34). Deri sa ai PR të jetë në `main`, këto rrugë kthejnë `503`.

## Rastet A001–A007

Hash-et dhe id-të plotësohen gjatë demos, nga faqja e detajeve të diplomës. Nuk shkruhen paraprakisht.

| Studenti | Programi | Rezultati i pritur | ID e kredencialit | Hash-i i transaksionit | `docHash` |
|---|---|---|---|---|---|
| A001 Albina Krasniqi | Bachelor, Shkenca Kompjuterike (`FIEK-BSC-SK`), 180 ECTS | Pranohet. Lëshohet në demo | ______ | ______ | ______ |
| A002 Driton Berisha | Bachelor, Shkenca Kompjuterike (`FIEK-BSC-SK`), 184 ECTS | Pranohet | ______ | ______ | ______ |
| A003 Elira Gashi | Master, Shkenca Kompjuterike (`FIEK-MSC-SK`), 120 ECTS | Pranohet. Lëshohet, pastaj revokohet me `data-error` | ______ | ______ | ______ |
| A004 Faton Hoxha | Master, Shkenca Kompjuterike (`FIEK-MSC-SK`), 122 ECTS | Pranohet | ______ | ______ | ______ |
| A005 Genta Morina | Bachelor, Telekomunikacion (`FIEK-BSC-TEL`), 180 ECTS | Pranohet: u diplomua më 2025-07-04, brenda akreditimit | ______ | ______ | ______ |
| A006 Hekuran Shala | Bachelor, Telekomunikacion (`FIEK-BSC-TEL`), 181 ECTS | Refuzohet: "Programi nuk ishte i akredituar më 2026-07-03 (akreditimi 2020-10-01 deri 2025-09-30)" | — | — | — |
| A007 Ilirjana Rexhepi | Bachelor, Shkenca Kompjuterike (`FIEK-BSC-SK`), 170 ECTS | Refuzohet: "ECTS të pamjaftueshme: 170 nga 180 të kërkuara" | — | — | — |

Hash-i i transaksionit të revokimit të A003: ______

## Hapat

1. **Ngarkimi nga SEMS.** Hyr si referent dhe hap `/staf`. Shtyp **«Ngarko rastet demo nga SEMS»**.
   - Pritet: 5 të pranuara, A006 dhe A007 të refuzuara me arsyet e tabelës.
   - Skeda **Pranuar nga SEMS** tregon 5.
   - Po ta shtypësh sërish, të pesë dalin "Ekzistonte" dhe nuk krijohen raste të reja.
2. **Referenti dorëzon A001.** Hap A001 dhe shtyp **Dërgo te dekani**. Statusi bëhet "Te dekani".
3. **Dekani miraton.** Dil, hyr si dekan, hap A001 dhe shtyp **Mirato**. Statusi bëhet "Te rektori".
   - Dekani nuk e sheh butonin e lëshimit.
   - Referenti nuk e sheh **Mirato**.
4. **Rektori lëshon.** Hyr si rektor, hap A001 dhe shtyp **Mirato dhe lësho diplomën**. Backend-i:
   - e ndërton dhe e vulos kredencialin;
   - e ankoron në `CredentialRegistry`;
   - krijon kopjen e verifikimit dhe PDF-në.

   Statusi bëhet "Lëshuar". Shëno ID-në e kredencialit, transaksionin dhe gjurmën (SHA-256) nga karta **Diploma e lëshuar**.
5. **PDF-ja me QR.** Shtyp **Shkarko PDF-në** dhe hape. Kodi QR të çon te `/v/<copyId>#k=...`. Pjesa pas `#` nuk i dërgohet serverit. Verifikimi vazhdon te `docs/demo-verify.md`.
6. **Revokimi i A003.**
   - Kaloje A003 nëpër hapat 2–4.
   - Pastaj, si rektor, shtyp **Revoko…**, zgjidh **Gabim në të dhëna** (`data-error`) dhe konfirmo.
   - Statusi bëhet "Revokuar". Karta e miratimit tregon arsyen, bllokun dhe transaksionin e revokimit.
