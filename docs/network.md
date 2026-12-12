# Rrjeti privat Besu (QBFT)

Pronar: Rinor Ukshini.

Kontratat tona nuk punojnë në një rrjet publik. Ato punojnë në një rrjet privat me leje, ku vetëm anëtarët e konsorciumit (p.sh. ministria, agjencia e akreditimit, universitetet) mbajnë nyje dhe vetëm llogaritë e lejuara mund të shkruajnë. Leximi është i lirë për këdo që ka qasje në RPC.

## Çka është QBFT

QBFT (Quorum Byzantine Fault Tolerance) është protokoll konsensusi për rrjete me leje. Nuk ka minim dhe nuk ka “stake”. Një grup i njohur validatorësh propozojnë dhe votojnë çdo bllok me radhë. Një bllok pranohet kur e nënshkruajnë më shumë se dy të tretat e validatorëve, dhe pastaj është përfundimtar: nuk ka “fork” dhe nuk ka pritje për konfirmime.

Parametrat tanë janë te `chain/network/qbftConfigFile.json`:

| Parametri | Vlera | Kuptimi |
|---|---|---|
| `chainId` | 2026 | Identifikuesi i rrjetit tonë |
| `blockperiodseconds` | 2 | Një bllok i ri çdo 2 sekonda |
| `epochlength` | 30000 | Pas kaq blloqesh rifillojnë votat e grumbulluara |
| `requesttimeoutseconds` | 4 | Pas kaq sekondash pa bllok kalohet te propozuesi tjetër |

Gas-i është falas (`zeroBaseFee`, `BESU_MIN_GAS_PRICE=0`), sepse qasjen e kontrollon lista e llogarive, jo pagesa.

## Pse 4 validatorë

QBFT duron `f` validatorë që bien ose sillen keq kur ka të paktën `3f + 1` validatorë. Me 4 validatorë, `f = 1`: rrjeti vazhdon të prodhojë blloqe edhe kur njëri nyje bie. Me 3 validatorë nuk durohet asnjë dështim, prandaj 4 është minimumi i arsyeshëm.

Në demo, të katër validatorët punojnë në një kompjuter me Docker. Në prodhim, secili do të ishte te një anëtar tjetër i konsorciumit.

## Llogaritë me leje

`chain/network/permissions_config.toml` ka dy lista:

- `accounts-allowlist`: vetëm këto llogari mund të dërgojnë transaksione.
  - **governor** (Rinor): bën deploy-in e kontratave dhe menaxhon `InstitutionRegistry`.
  - **issuer** (Rina): llogaria lëshuese e institucionit demo, thërret `CredentialRegistry`.
  - **verifier** (Shefket): organizata verifikuese demo, shkruan në `VerificationLog`.
- `nodes-allowlist`: vetëm katër validatorët mund të lidhen me rrjetin.

Çdo llogari tjetër mund të lexojë (`eth_call`), por transaksioni i saj refuzohet nga nyja.

## Çka krijon `npm run setup`

`scripts/setup.mjs` gjeneron gjithçka me çelësa të rinj dhe të rastësishëm:

| Skedari | Përmbajtja | Në git? |
|---|---|---|
| `.env` | Çelësat e governor, issuer, verifier, vula P-256, çelësi kryesor, sekretet e backend-it | Jo |
| `chain/.env` | `BESU_IMAGE`, `BOOTNODE`, `POSTGRES_PASSWORD` për Docker Compose | Jo |
| `chain/network/node1..4/key` | Çelësat privatë të validatorëve | Jo |
| `chain/network/genesis.json` | Blloku zanafillës, me validatorët në `extraData` | Jo |
| `chain/network/permissions_config.toml` | Listat e lejeve | Jo |

Në git janë vetëm shabllonet: `genesis.template.json`, `permissions_config.template.toml` dhe `qbftConfigFile.json`.

Skripta shtyp vetëm adresat, kurrë një çelës privat. Nëse `.env` ekziston, ajo ndalon dhe nuk ndryshon asgjë.

## Komandat

Duhet Node.js 22 ose më i ri dhe Docker Desktop.

```powershell
npm install
npm run setup        # krijon .env dhe chain/network
npm run chain:up     # 4 validatorë Besu + PostgreSQL në 127.0.0.1:5433
npm run chain:logs   # ndiq log-et; duhet të shihen blloqe të reja çdo 2 sekonda
```

Kontrolli që blloqet rriten:

```powershell
Invoke-RestMethod -Uri http://127.0.0.1:8545 -Method Post -ContentType "application/json" -Body '{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}'
Invoke-RestMethod -Uri http://127.0.0.1:8545 -Method Post -ContentType "application/json" -Body '{"jsonrpc":"2.0","method":"qbft_getValidatorsByBlockNumber","params":["latest"],"id":1}'
```

Thirreni të parën dy herë me disa sekonda ndërmjet: numri duhet të rritet. E dyta duhet të kthejë 4 adresa.

Ndalja dhe fillimi nga e para:

```powershell
npm run chain:down    # ndal rrjetin, të dhënat mbeten
npm run chain:reset   # ndal dhe fshij të dhënat e zinxhirit dhe të bazës
```

Për çelësa krejt të rinj: `npm run chain:reset`, fshini `.env` dhe `chain/.env`, pastaj `npm run setup` përsëri.

## Deploy-i dhe përgatitja e konsorciumit

Pasi rrjeti prodhon blloqe:

```powershell
npm run contracts:deploy
```

`scripts/deploy-all.ts` me llogarinë **governor**:

1. vendos `InstitutionRegistry`, `CredentialRegistry(institutionRegistry)` dhe `VerificationLog(credentialRegistry, institutionRegistry)`;
2. regjistron "Universiteti Demo i Prishtinës" me llogarinë **issuer** si admin, e aprovon dhe i vendos DID-in `did:web:uni-demo.test`;
3. nxjerr çelësin publik P-256 nga `SEAL_KEY_PKCS8` dhe e regjistron me `SEAL_KEY_ID`;
4. autorizon llogarinë **issuer** dhe llogarinë **verifier**;
5. shkruan `deployments/besu.json` dhe i vendos `INSTITUTION_REGISTRY`, `CREDENTIAL_REGISTRY` dhe `VERIFICATION_LOG` te `.env`.

Nëse kontratat ekzistojnë tashmë në rrjet, skripta nuk i vendos sërish. Për një deploy të ri: `$env:REDEPLOY="1"; npm run contracts:deploy`.

Provë pa Docker, me çelësa që krijohen në memorie:

```powershell
npx hardhat run scripts/deploy-all.ts --network hardhat
```

Ky rezultat shkon te `deployments/hardhat.json`, që Git e injoron.

Hardhat e lexon `.env` vetë. Kur `RPC_URL`, `CHAIN_ID` dhe `GOVERNOR_KEY` janë aty, rrjeti `besu` bëhet i disponueshëm, p.sh. `npx hardhat run scripts/deploy-all.ts --network besu`. Pa `.env`, `npx hardhat compile` dhe `npx hardhat test` punojnë njësoj në rrjetin `hardhat`.
