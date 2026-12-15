// Data layer: CoinGecko (+ GeckoTerminal, CoinGecko's onchain product) and
// Solana JSON-RPC, all read-only. Every fetch failure is recorded in
// `unavailable[]` and surfaced in the memo — figures are never invented.

const num = (v) => {
  const n = typeof v === "string" ? Number(v) : v;
  return Number.isFinite(n) ? n : null;
};

async function getJson(url, { headers = {}, timeoutMs = 15000 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetch(url, { headers: { accept: "application/json", ...headers }, signal: ctl.signal });
      const body = await r.json().catch(() => null);
      if (!r.ok) throw new Error(`HTTP ${r.status}${body?.status?.error_message ? ": " + body.status.error_message : ""}`);
      return body;
    } catch (e) {
      lastErr = e;
      if (attempt < 2) await new Promise((s) => setTimeout(s, 1500 * (attempt + 1)));
    } finally { clearTimeout(t); }
  }
  throw lastErr;
}

async function solanaRpc(rpcUrls, method, params) {
  let lastErr;
  for (const rpcUrl of [].concat(rpcUrls)) {
    try {
      const r = await fetch(rpcUrl, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      const body = await r.json().catch(() => null);
      if (!r.ok || body?.error) throw new Error(body?.error?.message ?? `RPC HTTP ${r.status}`);
      return body.result;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

export function isValidSolanaAddress(a) {
  return typeof a === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a.trim());
}

export async function fetchTokenData(address, env = process.env) {
  const unavailable = [];
  const sources = [];
  const d = { address };
  const apiKey = env.COINGECKO_API_KEY?.trim();
  // PublicNode first: api.mainnet-beta.solana.com 403s browser-origin calls,
  // which would zero the authority factor in the live demo (verified 13 Dec 2026).
  const rpcUrl = env.SOLANA_RPC_URL?.trim()
    ? [env.SOLANA_RPC_URL.trim()]
    : ["https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"];
  d.usedApiKey = Boolean(apiKey);

  // --- CoinGecko onchain via GeckoTerminal public API (no key needed) ---
  const gt = "https://api.geckoterminal.com/api/v2/networks/solana";
  try {
    const tok = await getJson(`${gt}/tokens/${address}`);
    const a = tok.data.attributes;
    d.name = a.name; d.symbol = a.symbol; d.decimals = a.decimals;
    d.coingeckoCoinId = a.coingecko_coin_id ?? null;
    d.priceUsd = num(a.price_usd);
    d.marketCapUsd = num(a.market_cap_usd);
    d.fdvUsd = num(a.fdv_usd);
    d.totalReserveUsd = num(a.total_reserve_in_usd);
    d.volume24hUsd = num(a.volume_usd?.h24);
    sources.push("CoinGecko/GeckoTerminal GET /networks/solana/tokens/{address}");
  } catch (e) { unavailable.push(`CoinGecko/GeckoTerminal token info: ${e.message}`); }

  try {
    const pools = await getJson(`${gt}/tokens/${address}/pools?page=1`);
    // Spoof pools report absurd reserves (seen live: $5.9B "MONERO/USDC" pool
    // vs $296M total reserve). A single pool cannot hold more than ~the total
    // likuiditas of the token, so drop pools that claim >2x total, then rank by
    // real 24h volume instead of self-reported reserve.
    const raw = (pools.data ?? []).map((p) => p.attributes);
    const sane = raw.filter((p) =>
      d.totalReserveUsd == null || (num(p.reserve_in_usd) ?? 0) <= d.totalReserveUsd * 2 + 1000);
    d.spoofPoolsDropped = raw.length - sane.length;
    const list = sane.sort((x, y) => (num(y.volume_usd?.h24) ?? 0) - (num(x.volume_usd?.h24) ?? 0));
    d.poolCount = list.length;
    if (list.length) {
      const top = list[0];
      d.topPoolName = top.name;
      d.topPoolAddress = top.address;
      d.topPoolReserveUsd = num(top.reserve_in_usd);
      d.priceChange24hPct = num(top.price_change_percentage?.h24);
      const tx = top.transactions?.h24;
      d.txns24h = tx ? (tx.buys ?? 0) + (tx.sells ?? 0) : null;
      d.buys24h = tx?.buys ?? null; d.sells24h = tx?.sells ?? null;
      const ages = list.map((p) => Date.parse(p.pool_created_at)).filter(Number.isFinite);
      if (ages.length) d.oldestPoolAgeDays = (Date.now() - Math.min(...ages)) / 86400000;
      d.topPools = list.slice(0, 5).map((p) => ({
        name: p.name, address: p.address, reserveUsd: num(p.reserve_in_usd),
        volume24hUsd: num(p.volume_usd?.h24), createdAt: p.pool_created_at,
      }));
    }
    sources.push("CoinGecko/GeckoTerminal GET /networks/solana/tokens/{address}/pools");
  } catch (e) { unavailable.push(`CoinGecko/GeckoTerminal pools: ${e.message}`); }


  // --- Cadangan DexScreener: kalau GeckoTerminal menolak (jatah gratis
  // kecil), isi kolom pasar dari DexScreener biar memo tidak kosong.
  // Sumber dicatat jujur di memo; CoinGecko tetap sumber utama.
  if (d.priceUsd == null || d.poolCount == null || !d.totalReserveUsd) {
    try {
      const pairs = await getJson(`https://api.dexscreener.com/tokens/v1/solana/${address}`);
      const list = (pairs ?? []).filter((x) => x.chainId === "solana")
        .sort((x, y) => (y.volume?.h24 ?? 0) - (x.volume?.h24 ?? 0));
      if (list.length) {
        const top = list[0];
        d.name = d.name ?? top.baseToken?.name;
        d.symbol = d.symbol ?? top.baseToken?.symbol;
        d.priceUsd = d.priceUsd ?? num(top.priceUsd);
        d.marketCapUsd = d.marketCapUsd ?? num(top.marketCap);
        d.fdvUsd = d.fdvUsd ?? num(top.fdv);
        d.volume24hUsd = d.volume24hUsd ?? num(top.volume?.h24);
        if (!d.totalReserveUsd)
          d.totalReserveUsd = list.reduce((s, x) => s + (num(x.liquidity?.usd) ?? 0), 0);
        d.poolCount = d.poolCount ?? list.length;
        d.topPoolName = d.topPoolName ?? `${top.baseToken?.symbol} / ${top.quoteToken?.symbol}`;
        d.topPoolAddress = d.topPoolAddress ?? top.pairAddress;
        d.topPoolReserveUsd = d.topPoolReserveUsd ?? num(top.liquidity?.usd);
        d.priceChange24hPct = d.priceChange24hPct ?? num(top.priceChange?.h24);
        const tx = top.txns?.h24;
        if (tx) {
          d.txns24h = d.txns24h ?? (tx.buys ?? 0) + (tx.sells ?? 0);
          d.buys24h = d.buys24h ?? tx.buys ?? null;
          d.sells24h = d.sells24h ?? tx.sells ?? null;
        }
        const ages = list.map((x) => x.pairCreatedAt).filter(Number.isFinite);
        if (ages.length && d.oldestPoolAgeDays == null)
          d.oldestPoolAgeDays = (Date.now() - Math.min(...ages)) / 86400000;
        d.topPools = d.topPools ?? list.slice(0, 5).map((x) => ({
          name: `${x.baseToken?.symbol} / ${x.quoteToken?.symbol}`,
          address: x.pairAddress, reserveUsd: num(x.liquidity?.usd),
          volume24hUsd: num(x.volume?.h24),
          createdAt: x.pairCreatedAt ? new Date(x.pairCreatedAt).toISOString() : null,
        }));
        sources.push("DexScreener GET /tokens/v1/solana/{address} (cadangan, GeckoTerminal tidak menjawab)");
      }
    } catch (e) { unavailable.push(`DexScreener cadangan: ${e.message}`); }
  }

  // --- CoinGecko API proper ---
  // With a key (Analyst plan from the hackathon claim) the onchain endpoints
  // unlock token info/holders/security data. Without a key they return 401,
  // which we report honestly instead of faking the fields.
  if (apiKey) {
    const headers = { "x-cg-demo-api-key": apiKey };
    try {
      const info = await getJson(
        `https://api.coingecko.com/api/v3/onchain/networks/solana/tokens/${address}/info`, { headers });
      const a = info.data?.attributes ?? {};
      d.cgTokenInfo = {
        name: a.name ?? null, symbol: a.symbol ?? null,
        holders: a.holders ?? null, // {count, distribution_percentage:{top_10,...}} when present
        gtScore: a.gt_score ?? null,
      };
      const top10 = num(a.holders?.distribution_percentage?.top_10);
      if (top10 != null) d.cgTop10SharePct = top10;
      sources.push("CoinGecko API GET /onchain/networks/solana/tokens/{address}/info (API key)");
    } catch (e) { unavailable.push(`CoinGecko API onchain token info (dengan key): ${e.message}`); }
  } else {
    unavailable.push("CoinGecko API onchain token info/holders/security: butuh COINGECKO_API_KEY (endpoint membalas 401 tanpa kunci) — opsional, isi COINGECKO_API_KEY di .env untuk mengaktifkannya.");
  }
  try {
    const coin = await getJson(`https://api.coingecko.com/api/v3/coins/solana/contract/${address}`);
    d.coingeckoCoinId = d.coingeckoCoinId ?? coin.id ?? null;
    d.categories = coin.categories ?? null;
    if (d.marketCapUsd == null) d.marketCapUsd = num(coin.market_data?.market_cap?.usd);
    sources.push("CoinGecko API GET /coins/solana/contract/{address}");
  } catch (e) { unavailable.push(`CoinGecko API coin by contract: ${e.message} (token mungkin belum terdaftar / rate limit)`); }

  // --- Solana RPC read-only: mint/freeze authority, pasokan, concentration ---
  try {
    const acct = await solanaRpc(rpcUrl, "getAccountInfo", [address, { encoding: "jsonParsed" }]);
    const info = acct?.value?.data?.parsed?.info;
    if (!info) throw new Error("mint account tidak ditemukan / bukan SPL mint");
    d.mintAuthority = info.mintAuthority ?? null;
    d.freezeAuthority = info.freezeAuthority ?? null;
    d.decimals = d.decimals ?? info.decimals;
    d.supplyRaw = info.supply;
    d.tokenProgram = acct.value.owner;
    sources.push("Solana RPC getAccountInfo (mint account)");
  } catch (e) { unavailable.push(`Solana RPC mint account: ${e.message}`); }

  try {
    // Public RPC rate-limits getTokenLargestAccounts on hot mints; retry once
    // after a pause, then fall back to another public endpoint.
    let largest = null, pasokan = null, lastErr = null;
    for (let attempt = 0; attempt < 3 && !largest; attempt++) {
      try {
        pasokan = await solanaRpc(rpcUrl, "getTokenSupply", [address]);
        largest = await solanaRpc(rpcUrl, "getTokenLargestAccounts", [address]);
      } catch (e) {
        lastErr = e;
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      }
    }
    if (!largest) throw lastErr ?? new Error("largest accounts gagal di semua RPC publik");
    const total = num(supply?.value?.uiAmount);
    const amounts = (largest?.value ?? []).map((x) => num(x.uiAmount)).filter((x) => x != null);
    if (total > 0 && amounts.length) {
      d.top1SharePct = (amounts[0] / total) * 100;
      d.top10SharePct = (amounts.slice(0, 10).reduce((s, x) => s + x, 0) / total) * 100;
      d.supplyUi = total;
    }
    sources.push("Solana RPC getTokenLargestAccounts + getTokenSupply");
  } catch (e) { unavailable.push(`Solana RPC largest accounts: ${e.message}`); }

  if (!d.totalReserveUsd && d.topPoolReserveUsd) d.totalReserveUsd = d.topPoolReserveUsd;

  // Prefer CoinGecko holder distribution when the key unlocked it.
  if (d.cgTop10SharePct != null) d.top10SharePct = d.cgTop10SharePct;

  d.unavailable = unavailable;
  d.sources = sources;
  d.fetchedAt = new Date().toISOString();
  return d;
}
