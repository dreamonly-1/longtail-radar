// LongTail Radar scoring model.
//
// Adapted from real mint-precheck experience (BSC free-mint screening):
// the questions that actually separated safe mints from drains were
//   1. Is there real exit liquidity, and how deep is it vs market cap?
//   2. Can one wallet dump / freeze / mint more supply on you?
//   3. How concentrated is supply in the largest accounts?
//   4. How old is the market, and is anyone actually trading it?
//   5. Is price/volume behaviour organic or a vertical pump with no base?
//
// Every factor returns {score, max, evidence[]} where evidence lines carry
// the exact figure and its source. Missing critical data scores 0 for that
// factor and caps the verdict at WASPADA (fail-closed, never assumed safe).

export const VERDICTS = ["AMAN", "WASPADA", "BAHAYA"];

const fmtUsd = (n) =>
  n == null || !Number.isFinite(n)
    ? "n/a"
    : n >= 1e9
      ? `$${(n / 1e9).toFixed(2)}B`
      : n >= 1e6
        ? `$${(n / 1e6).toFixed(2)}M`
        : n >= 1e3
          ? `$${(n / 1e3).toFixed(1)}k`
          : `$${n.toFixed(2)}`;
const fmtPct = (n) => (n == null || !Number.isFinite(n) ? "n/a" : `${n.toFixed(1)}%`);

function factorLiquidity(d) {
  const max = 25;
  const ev = [];
  const reserve = d.totalReserveUsd;
  if (reserve == null) {
    return { name: "Likuiditas (exit depth)", score: 0, max, missing: true,
      evidence: ["Total reserve pool tidak tersedia dari CoinGecko/GeckoTerminal — dianggap 0 (fail-closed)."] };
  }
  ev.push(`Total reserve sisi quote semua pool: ${fmtUsd(reserve)} (CoinGecko token.total_reserve_in_usd — sisi quote saja, jadi lebih kecil dari reserve pool dua sisi di bawah)`);
  if (d.topPoolReserveUsd != null)
    ev.push(`Pool terbesar: ${d.topPoolName ?? "?"} reserve ${fmtUsd(d.topPoolReserveUsd)} (GeckoTerminal pools)`);
  // Absolute depth tiers: below $5k you cannot exit a meaningful position;
  // above $1M slippage stops being the main risk for retail size.
  let score =
    reserve >= 1_000_000 ? 18 :
    reserve >= 250_000 ? 15 :
    reserve >= 50_000 ? 11 :
    reserve >= 10_000 ? 7 :
    reserve >= 2_000 ? 3 : 0;
  // Depth relative to market cap: thin float vs valuation = easy to move.
  if (d.marketCapUsd && d.marketCapUsd > 0) {
    const ratio = (reserve / d.marketCapUsd) * 100;
    ev.push(`Reserve / market cap: ${fmtPct(ratio)} (reserve ${fmtUsd(reserve)} vs mcap ${fmtUsd(d.marketCapUsd)})`);
    score += ratio >= 10 ? 7 : ratio >= 5 ? 5 : ratio >= 2 ? 3 : ratio >= 0.5 ? 1 : 0;
  } else {
    ev.push("Market cap tidak tersedia — rasio reserve/mcap tidak dinilai.");
    score += 2; // partial credit only; absolute depth already counted
  }
  return { name: "Likuiditas (exit depth)", score: Math.min(score, max), max, evidence: ev };
}

function factorHolders(d) {
  const max = 20;
  const ev = [];
  if (d.top10SharePct == null) {
    return { name: "Konsentrasi holder", score: 0, max, missing: true,
      evidence: ["Data largest accounts tidak tersedia dari Solana RPC — dianggap 0 (fail-closed)."] };
  }
  ev.push(`10 akun token terbesar pegang ${fmtPct(d.top10SharePct)} supply (Solana RPC getTokenLargestAccounts; termasuk vault pool/CEX, jadi ini batas atas konsentrasi)`);
  if (d.top1SharePct != null) ev.push(`Akun terbesar sendiri: ${fmtPct(d.top1SharePct)} supply`);
  const t = d.top10SharePct;
  const score = t <= 20 ? 20 : t <= 35 ? 16 : t <= 50 ? 11 : t <= 65 ? 6 : t <= 80 ? 3 : 0;
  return { name: "Konsentrasi holder", score, max, evidence: ev };
}

function factorAuthority(d) {
  const max = 20;
  const ev = [];
  if (d.mintAuthority === undefined && d.freezeAuthority === undefined) {
    return { name: "Mint/freeze authority", score: 0, max, missing: true,
      evidence: ["Mint account tidak terbaca dari Solana RPC — dianggap 0 (fail-closed)."] };
  }
  let score = max;
  if (d.mintAuthority) {
    score -= 12;
    ev.push(`Mint authority MASIH HIDUP: ${d.mintAuthority} — supply bisa ditambah kapan saja (Solana RPC mint account)`);
  } else ev.push("Mint authority sudah di-revoke (null) — supply tidak bisa ditambah (Solana RPC)");
  if (d.freezeAuthority) {
    score -= 8;
    ev.push(`Freeze authority MASIH HIDUP: ${d.freezeAuthority} — akun token bisa dibekukan (Solana RPC)`);
  } else ev.push("Freeze authority sudah di-revoke (null) (Solana RPC)");
  if ((d.mintAuthority || d.freezeAuthority) && d.coingeckoCoinId) {
    ev.push(`Catatan: token terdaftar di CoinGecko sebagai "${d.coingeckoCoinId}" — authority aktif pada issuer besar (mis. stablecoin) adalah model operasional, tetap dicatat sebagai risiko kontrol terpusat.`);
  }
  return { name: "Mint/freeze authority", score: Math.max(score, 0), max, evidence: ev };
}

function factorPoolAge(d) {
  const max = 15;
  const ev = [];
  if (d.oldestPoolAgeDays == null) {
    return { name: "Umur pool & aktivitas", score: 0, max, missing: true,
      evidence: ["Umur pool tidak tersedia — dianggap 0 (fail-closed)."] };
  }
  const ageMin = d.oldestPoolAgeDays * 1440;
  ev.push(`Pool tertua berumur ${ageMin < 60 ? Math.max(1, Math.round(ageMin)) + " menit" : d.oldestPoolAgeDays < 2 ? (d.oldestPoolAgeDays * 24).toFixed(1) + " jam" : d.oldestPoolAgeDays.toFixed(1) + " hari"} (GeckoTerminal pool_created_at)`);
  let score =
    d.oldestPoolAgeDays >= 180 ? 10 :
    d.oldestPoolAgeDays >= 90 ? 8 :
    d.oldestPoolAgeDays >= 30 ? 6 :
    d.oldestPoolAgeDays >= 7 ? 4 :
    d.oldestPoolAgeDays >= 1 ? 2 : 0;
  if (d.txns24h != null) {
    ev.push(`Transaksi 24 jam di pool terbesar: ${d.txns24h} (GeckoTerminal transactions.h24)`);
    score += d.txns24h >= 1000 ? 5 : d.txns24h >= 200 ? 4 : d.txns24h >= 50 ? 3 : d.txns24h >= 10 ? 1 : 0;
  } else ev.push("Jumlah transaksi 24 jam tidak tersedia.");
  return { name: "Umur pool & aktivitas", score: Math.min(score, max), max, evidence: ev };
}

function factorMarket(d) {
  const max = 20;
  const ev = [];
  let score = 0, assessed = false;
  if (d.volume24hUsd != null) {
    assessed = true;
    ev.push(`Volume 24 jam: ${fmtUsd(d.volume24hUsd)} (CoinGecko/GeckoTerminal volume_usd.h24)`);
    score += d.volume24hUsd >= 1_000_000 ? 8 : d.volume24hUsd >= 100_000 ? 6 :
      d.volume24hUsd >= 10_000 ? 4 : d.volume24hUsd >= 1_000 ? 2 : 0;
    if (d.totalReserveUsd > 0) {
      const turn = d.volume24hUsd / d.totalReserveUsd;
      ev.push(`Turnover volume/reserve 24 jam: ${turn.toFixed(2)}x`);
      // Turnover > 3x reserve/day on a small pool usually means wash/pump churn.
      score += turn <= 1 ? 4 : turn <= 3 ? 2 : 0;
    }
  }
  if (d.priceChange24hPct != null) {
    assessed = true;
    ev.push(`Perubahan harga 24 jam (pool terbesar): ${fmtPct(d.priceChange24hPct)} (GeckoTerminal price_change_percentage.h24)`);
    const a = Math.abs(d.priceChange24hPct);
    score += a <= 10 ? 8 : a <= 30 ? 5 : a <= 75 ? 2 : 0;
  }
  if (!assessed)
    return { name: "Volume & stabilitas harga", score: 0, max, missing: true,
      evidence: ["Volume/perubahan harga tidak tersedia — dianggap 0 (fail-closed)."] };
  return { name: "Volume & stabilitas harga", score: Math.min(score, max), max, evidence: ev };
}

export function scoreToken(d) {
  const factors = [
    factorLiquidity(d), factorHolders(d), factorAuthority(d),
    factorPoolAge(d), factorMarket(d),
  ];
  const total = factors.reduce((s, f) => s + f.score, 0);
  const maxTotal = factors.reduce((s, f) => s + f.max, 0);
  const killFlags = [];
  if (d.totalReserveUsd != null && d.totalReserveUsd < 2_000)
    killFlags.push(`Reserve total ${fmtUsd(d.totalReserveUsd)} < $2k — praktis tidak ada exit.`);
  if (d.top1SharePct != null && d.top1SharePct > 60 && !d.coingeckoCoinId)
    killFlags.push(`Satu akun pegang ${fmtPct(d.top1SharePct)} supply dan token tidak terdaftar di CoinGecko.`);
  if (d.oldestPoolAgeDays != null && d.oldestPoolAgeDays < 1 && d.mintAuthority)
    killFlags.push("Pool < 1 hari DAN mint authority masih hidup — pola launch rug klasik.");
  const missingCritical = factors.some((f) => f.missing);
  let verdict = total >= 70 ? "AMAN" : total >= 45 ? "WASPADA" : "BAHAYA";
  if (killFlags.length) verdict = "BAHAYA";
  else if (missingCritical && verdict === "AMAN") verdict = "WASPADA";
  return { total, maxTotal, verdict, factors, killFlags, missingCritical };
}

export { fmtUsd, fmtPct };
