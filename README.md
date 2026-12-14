# LongTail Radar — Solana Token Due-Diligence Agent

Built for **Long Tail: AI Agents with CoinGecko Data** (Superteam Earn, AI Agents track).

Paste a Solana token mint address. The agent pulls live CoinGecko market/onchain
data plus read-only Solana RPC state, scores the token against a risk model
adapted from real mint-precheck experience, and writes a due-diligence memo with
a verdict — **AMAN** (safe) / **WASPADA** (caution) / **BAHAYA** (danger) —
where every figure carries its source. Data that cannot be fetched is listed
as unavailable, never invented.

Read-only by design: no wallet connection, no signing, no spending.

## Screenshots (live, 13 Dec 2026)

![BONK check — WASPADA 72/100, fail-closed](screenshots/01-ui-bonk.png)

![USDC check — centralization risk scored](screenshots/02-ui-usdc.png)

![Small token check — BAHAYA, reserve kill flag](screenshots/03-ui-qtc-bahaya.png)

## Narrative radar

The demo also runs a fresh narrative radar over CoinGecko/GeckoTerminal
trending pools (reserve >= $10k). Each row separates **Skor Ramai** (fresh
attention: 15m/1h momentum, 1h volume/liquidity, trader breadth) from
**Skor Entry** (whether entering now still makes sense after 24h extension,
churn, liquidity, and distribution penalties), with a stage badge such as
`Awal — pantau`, `Panas — tunggu pullback`, `Extended — jangan kejar`, or
`Distribusi — hindari`. Ranking blends both scores so yesterday's churn does
not stay on top. Related-coin search covers the same name and the same
narrative theme (for example planets), with the oldest pool marked as OG.

## Live demo

https://dreamonly-1.github.io/longtail-radar/ — static build, the same agent modules
run client-side in the browser (CoinGecko/GeckoTerminal + Solana RPC, CORS).
Deep link a token: `?address=<mint>`. Demo video (1:10, narrated):
https://dreamonly-1.github.io/longtail-radar/longtail-radar-demo-short.mp4

## Run the demo locally

Requirements: Node.js 18+ (zero npm dependencies).

```bash
cp .env.example .env        # optional: fill COINGECKO_API_KEY (see below)
node server.mjs             # web UI at http://localhost:8787
```

Or from the CLI:

```bash
node src/check.mjs EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v          # USDC memo
node src/check.mjs DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 --json  # BONK, JSON
npm test                    # scoring unit tests (offline)
```

Without an API key the app still runs end-to-end on CoinGecko's public
GeckoTerminal onchain API + public Solana RPC. With a key, the CoinGecko
onchain token-info endpoint (holders distribution, security data) is added.

## Environment

See `.env.example`:

- `COINGECKO_API_KEY` — CoinGecko API key (hackathon Analyst access). Sent as
  `x-cg-demo-api-key` header. Never commit `.env`.
- `SOLANA_RPC_URL` — Solana JSON-RPC endpoint (default public mainnet-beta).
  A dedicated RPC is recommended: the public endpoint rate-limits
  `getTokenLargestAccounts` on hot mints (observed live, HTTP 429).
- `PORT` — web UI port (default 8787).

## How CoinGecko API is used

CoinGecko data is the core of the product — every market figure in the memo
comes from it:

- **GeckoTerminal onchain API** (CoinGecko's onchain product, public):
  `GET /api/v2/networks/solana/tokens/{address}` — price, market cap, FDV,
  total pool reserve (exit liquidity), 24h volume, CoinGecko coin id.
  `GET /api/v2/networks/solana/tokens/{address}/pools` — DEX pools with
  reserve, volume, transactions, price change, pool creation time.
  Pools claiming reserve > 2× the token's total reserve are dropped as
  spoof/manipulated (observed live: a fake $5.9B pool on USDC).
- **CoinGecko API** `GET /api/v3/coins/solana/contract/{address}` — coin
  identity, categories, market cap cross-check.
- **CoinGecko API onchain** `GET /api/v3/onchain/networks/solana/tokens/{address}/info`
  (API key required; returns 401 without one) — holder distribution
  (top-10 share) and token security/info fields when available. The memo
  states explicitly when this layer is unavailable.

Attribution: market data by CoinGecko.

## How Solana is used

The agent analyzes Solana SPL tokens using live Solana chain state via
JSON-RPC (read-only):

- `getAccountInfo` on the mint account — **mint authority** and **freeze
  authority** status (can supply still be inflated? can accounts be frozen?),
  decimals, supply, token program.
- `getTokenLargestAccounts` + `getTokenSupply` — holder concentration
  (top-1 / top-10 share of supply; includes pool vaults/CEX, so it is an
  upper bound and the memo says so).

No wallet is connected and no transaction is ever built or signed.

## Scoring model (100 points)

Adapted from screening hundreds of BSC free mints: the checks that separated
safe mints from drains, translated to Solana SPL tokens.

| Factor | Max | What it measures |
|---|---|---|
| Liquidity (exit depth) | 25 | Total pool reserve tiers ($2k/$10k/$50k/$250k/$1M) + reserve/market-cap ratio |
| Holder concentration | 20 | Top-10 accounts' share of supply |
| Mint/freeze authority | 20 | −12 if mint authority alive, −8 if freeze authority alive |
| Pool age & activity | 15 | Oldest pool age tiers + 24h transaction count |
| Volume & price stability | 20 | 24h volume tiers, volume/reserve turnover, \|24h price change\| |

Verdict: ≥70 AMAN, 45–69 WASPADA, <45 BAHAYA. Kill flags force BAHAYA
regardless of score: total reserve < $2k; one account > 60% of supply on an
unlisted token; pool < 1 day old with mint authority still alive (classic
launch-rug pattern). Missing critical data scores 0 for that factor and caps
the verdict at WASPADA — fail-closed, never assumed safe. Active authority on
a large listed issuer (e.g. a stablecoin) is still scored as centralization
risk, with an explanatory note in the memo.

## Project layout

```
server.mjs          zero-dependency web UI + /api/check JSON endpoint
public/index.html   one-page UI (input address -> verdict + memo)
src/data.mjs        CoinGecko/GeckoTerminal + Solana RPC data layer
src/scoring.mjs     token risk model (documented above)
src/radar-score.mjs fresh-attention + entry-stage radar scoring
src/memo.mjs        memo renderer, every figure sourced
src/check.mjs       CLI entry point
test/               offline scoring unit tests
evidence/           saved live test memos (USDC, BONK — 12 Dec 2026)
```

## Status / known limits

- Live-tested 12 Dec 2026 on USDC and BONK (see `evidence/`).
- CoinGecko onchain holder/security endpoint needs the Analyst API key;
  without it that layer is reported unavailable in the memo.
- Public Solana RPC rate-limits `getTokenLargestAccounts`; set
  `SOLANA_RPC_URL` to a dedicated endpoint for reliable holder data.
- Not financial advice. A research aid with sourced figures.
