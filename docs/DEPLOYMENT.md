# Deployment

IssuerDesk has three things to deploy: the contracts' code (uploaded by
whoever deploys a token), the demo token on testnet, and the static web app.
There is no server.

## 1. Build the contracts

Needs Rust (from `rust-toolchain.toml`) and Stellar CLI 30.1.0.

```bash
scripts/build-contracts.sh
```

This builds the 14 contracts, copies the WASM into `packages/sdk/wasm/` and
writes the SHA-256 of each file to `packages/sdk/src/wasm-hashes.ts` and
`deployments/wasm-hashes.json`. The web app and CLI upload these exact files.
`scripts/build-contracts.sh --check` rebuilds and fails if anything differs
from what is committed; CI runs it.

## 2. Deploy the demo token on testnet

```bash
scripts/deploy-testnet.sh
```

The script checks the contract build, builds the SDK and CLI, and runs
`issuerdesk demo-setup --network testnet`, which:

1. creates and funds (Friendbot) a deployer key and three made-up investor
   keys, kept in `.issuerdesk/testnet/keys.json` (git-ignored, mode 0600);
2. uploads the code and deploys the full stack: token, compliance with all
   seven rule modules, identity verifier, identity registry, claim topics and
   issuers, and a claim issuer with a generated issuer key;
3. onboards demo investors A (country 840), B (276) and C (76), each labelled
   "made-up data";
4. runs the main flow: mint, a transfer refused by the country rule, the fix,
   the transfer, a partial freeze, a wallet freeze and a recovery;
5. writes every address, code hash and transaction hash to
   `deployments/testnet.json`.

Progress is saved in `.issuerdesk/testnet/demo-progress.json`. If the script
stops, run it again: every step is checked on chain first, and nothing is
sent twice. A second run on a finished deployment sends no transactions.

Commit `deployments/testnet.json`, then save the log once:

```bash
node packages/cli/dist/index.js log-export "$(jq -r .token.address deployments/testnet.json)" --network testnet --out deployments/testnet-log.json --from "$(jq -r .deployLedger deployments/testnet.json)"
```

### After a testnet reset

Testnet is reset from time to time, and every contract disappears. To deploy
again:

```bash
rm deployments/testnet-log.json
```

```bash
scripts/deploy-testnet.sh --fresh
```

Then save the log as above and commit both files. `--fresh` starts a new
deployment id, so every address changes. Nothing else needs editing: the web
app and README read the demo token from `deployments/testnet.json`.

## 3. Keep the demo alive

`.github/workflows/demo-upkeep.yml` runs every day:

- `issuerdesk log-export` merges new events into
  `deployments/testnet-log.json` and commits it, so the demo log stays
  complete although RPC keeps only about 7 days of events;
- `issuerdesk extend-ttl --fund-payer` extends every demo contract, investor
  identity and code entry to 14 days, paid by a new Friendbot-funded key, so
  no secret is stored in GitHub.

The workflow asks for `contents: write` so it can push the log. If your
organisation limits what workflows may request, allow it for this
repository.

`.github/workflows/testnet.yml` runs the health check on the demo token and
the live SDK tests against testnet every Monday.

## 4. Host the web app on Vercel

The app is a standard Next.js build with no API routes and no secrets.

1. Import the repository in Vercel.
2. Set **Root Directory** to `apps/web`. `apps/web/vercel.json` sets the
   install command (`pnpm install --frozen-lockfile` at the repository root)
   and the build command (build the SDK, then the app).
3. Environment variable (optional): `NEXT_PUBLIC_ISSUERDESK_NETWORK=testnet`.
   This is the default.

The public demo at https://issuerdesk-five.vercel.app was deployed this way from the command line:
create the project with Root Directory `apps/web` and Node 22, then run
`vercel deploy --prod` at the repository root. `.vercelignore` keeps the Rust
`target/` folder and `node_modules` out of the upload. Keep Vercel's deployment
protection on **Standard** so previews stay private and the production
domain is public.

The build copies the demo deployment, its saved log and the contract WASM
into the app (`apps/web/scripts/sync-demo.mjs`). Redeploy after the demo log
workflow commits, or connect the repository so every push redeploys.

Any static host that runs `next build` and `next start`, or serves Next.js,
works the same way.

## 5. Local network (tests)

```bash
docker run -d --name stellar-local -p 8000:8000 stellar/quickstart --local --enable rpc,horizon,friendbot
```

```bash
node packages/cli/dist/index.js demo-setup --network local
```

`deployments/local.json` is git-ignored. Build the app with
`NEXT_PUBLIC_ISSUERDESK_NETWORK=local` to use it.
