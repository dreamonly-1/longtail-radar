// Radar scoring for narrative discovery.
//
// Two different questions get two different scores:
// - ramai: is fresh attention arriving right now?
// - entry: is it still reasonable to enter now, or already extended /
//   distributing?
//
// The old explosion score used 24h volume / liquidity. That kept yesterday's
// churn at the top even after 15m momentum had died. This version uses 1h
// volume, fresh momentum, participation breadth, and explicit penalties for
// negative short-term momentum and extreme 24h extension.

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pct = (v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;

function metrics(a = {}) {
  const pc = a.price_change_percentage || {};
  const vol = a.volume_usd || {};
  const tx = a.transactions?.h1 || {};
  const reserve = num(a.reserve_in_usd);
  const volH1 = num(vol.h1);
  const buyers = num(tx.buyers);
  const sellers = num(tx.sellers);
  const buys = num(tx.buys);
  const sells = num(tx.sells);
  const traders = num(tx.unique_traders) ?? (
    buyers != null && sellers != null ? buyers + sellers : null
  );
  const created = a.pool_created_at ? Date.parse(a.pool_created_at) : NaN;
  return {
    m5: num(pc.m5),
    m15: num(pc.m15),
    h1: num(pc.h1),
    h6: num(pc.h6),
    h24: num(pc.h24),
    reserve,
    volH1,
    volH24: num(vol.h24),
    volRatio: reserve > 0 && volH1 != null ? volH1 / reserve : null,
    buyers,
    sellers,
    buys,
    sells,
    traders,
    buyerRatio: buyers != null && sellers > 0 ? buyers / sellers : null,
    txH1: buys != null && sells != null ? buys + sells : null,
    ageH: Number.isFinite(created) ? (Date.now() - created) / 3600000 : null,
  };
}

function liquidityPoints(reserve, max) {
  if (reserve == null) return 0;
  if (reserve >= 250000) return max;
  if (reserve >= 100000) return max * 0.8;
  if (reserve >= 50000) return max * 0.6;
  if (reserve >= 25000) return max * 0.4;
  if (reserve >= 10000) return max * 0.2;
  return max * 0.1;
}

function participationPoints(m, max) {
  // Breadth matters more than raw churn: many distinct traders is healthier
  // than the same wallets recycling volume.
  const breadth = m.traders == null ? 0 : clamp(Math.log10(1 + m.traders) / 3, 0, 1) * max * 0.65;
  const br = m.buyerRatio;
  const direction = br == null ? max * 0.15
    : br >= 1.25 ? max * 0.35
    : br >= 1.1 ? max * 0.3
    : br >= 1 ? max * 0.25
    : br >= 0.9 ? max * 0.2
    : br >= 0.75 ? max * 0.12
    : max * 0.05;
  return breadth + direction;
}

export function nilaiRadar(a) {
  const m = metrics(a);
  const missing = [m.m15, m.h1, m.h24, m.reserve, m.volH1].some((v) => v == null);
  const reasons = [];
  const flags = [];

  // --- Skor Ramai: fresh attention, 0-100 ---
  let ramai = 0;
  ramai += clamp(m.m15 ?? 0, 0, 35) / 35 * 18;
  ramai += clamp(m.h1 ?? 0, 0, 70) / 70 * 22;
  if (m.volRatio != null) {
    ramai += clamp(Math.log1p(m.volRatio * 4) / Math.log(7), 0, 1) * 15;
  }
  ramai += participationPoints(m, 20);
  if (m.txH1 != null) ramai += clamp(Math.log10(1 + m.txH1) / 3.3, 0, 1) * 10;
  ramai += liquidityPoints(m.reserve, 15);

  if ((m.m15 ?? 0) < -8) { ramai *= 0.4; flags.push(`15m ${pct(m.m15)} — momentum segar mati`); }
  else if ((m.m15 ?? 0) < 0) { ramai *= 0.55; flags.push(`15m ${pct(m.m15)} — mulai berbalik`); }
  if ((m.h1 ?? 0) < 0) { ramai *= 0.45; flags.push(`1j ${pct(m.h1)} — distribusi`); }
  if ((m.h24 ?? 0) > 500) { ramai *= 0.45; flags.push(`24j ${pct(m.h24)} — sudah sangat extended`); }
  else if ((m.h24 ?? 0) > 250) { ramai *= 0.65; flags.push(`24j ${pct(m.h24)} — extended`); }
  else if ((m.h24 ?? 0) > 100) { ramai *= 0.82; flags.push(`24j ${pct(m.h24)} — sudah panas`); }
  if (m.reserve != null && m.reserve < 10000) { ramai *= 0.65; flags.push("likuiditas di bawah $10k"); }
  else if (m.reserve != null && m.reserve < 25000) { ramai *= 0.8; flags.push("likuiditas tipis di bawah $25k"); }
  if ((m.volRatio ?? 0) > 1.5 && (m.m15 ?? 0) < 5) {
    ramai *= 0.7;
    flags.push(`volume 1j ${m.volRatio.toFixed(2)}x likuiditas tapi 15m lemah — churn`);
  }
  ramai = clamp(ramai, 0, 100);

  // --- Skor Entry: still reasonable to enter now, 0-100 ---
  let entry = 0;
  // Healthy momentum: rising, but not vertical.
  const m15 = m.m15 ?? -99;
  const h1 = m.h1 ?? -99;
  entry += m15 >= 3 && m15 <= 25 ? 15 : m15 > 25 && m15 <= 40 ? 10 : m15 > 0 && m15 < 3 ? 7 : m15 > 40 ? 4 : 0;
  entry += h1 >= 5 && h1 <= 40 ? 15 : h1 > 40 && h1 <= 70 ? 9 : h1 > 0 && h1 < 5 ? 7 : h1 > 70 ? 3 : 0;
  // Extension budget.
  const h24 = m.h24 ?? 999;
  entry += h24 <= 50 ? 25 : h24 <= 100 ? 20 : h24 <= 250 ? 12 : h24 <= 500 ? 5 : 0;
  if (h24 < 0 && (m.h6 ?? 0) > 0 && m15 > 0) entry = Math.min(entry + 3, 100); // recovery, not dead
  entry += participationPoints(m, 20);
  entry += liquidityPoints(m.reserve, 10);
  // Volume quality: active is good, extreme churn is not.
  const vr = m.volRatio;
  entry += vr == null ? 0 : vr >= 0.1 && vr <= 0.8 ? 5 : vr > 0.8 && vr <= 1.25 ? 3 : vr > 1.25 ? 1 : 2;
  // Pool age is a weak structure proxy only; holder/authority live in Cek.
  entry += m.ageH == null ? 0 : m.ageH >= 24 ? 5 : m.ageH >= 6 ? 4 : m.ageH >= 1 ? 2 : 0;

  let cap = 100;
  if (h24 > 500) cap = Math.min(cap, 15);
  else if (h24 > 250) cap = Math.min(cap, 35);
  if (m15 < 0 || h1 < 0) cap = Math.min(cap, 35);
  if (m.reserve != null && m.reserve < 10000) cap = Math.min(cap, 25);
  else if (m.reserve != null && m.reserve < 25000) cap = Math.min(cap, 45);
  if ((vr ?? 0) > 1.5 && m15 < 5) cap = Math.min(cap, 40);
  entry = clamp(Math.min(entry, cap), 0, 100);

  // --- Stage badge ---
  let tahap;
  if (missing) tahap = "Data kurang";
  else if ((m15 <= -5 && (m.buyerRatio ?? 1) < 0.9) || (h1 < 0 && m15 < 0) || (h24 > 250 && m15 < 0)) {
    tahap = "Distribusi — hindari";
  } else if (h24 > 250 || h1 > 70 || m15 > 40) {
    tahap = "Extended — jangan kejar";
  } else if (h24 > 100 || h1 > 40 || m15 > 25 || (vr ?? 0) > 1.25) {
    tahap = "Panas — tunggu pullback";
  } else if (m15 > 2 && h1 > 3 && (m.reserve ?? 0) >= 25000 && entry >= 55) {
    tahap = "Awal — pantau";
  } else {
    tahap = "Pantau — belum ada pemicu";
  }

  if (m15 > 2 && h1 > 3) reasons.push(`momentum segar 15m ${pct(m15)}, 1j ${pct(h1)}`);
  if ((m.traders ?? 0) >= 200) reasons.push(`${m.traders} trader unik 1j — partisipasi lebar`);
  else if ((m.traders ?? 0) >= 80) reasons.push(`${m.traders} trader unik 1j`);
  if ((m.reserve ?? 0) >= 100000) reasons.push("likuiditas kuat");
  if (h24 >= 0 && h24 <= 50 && m15 > 0) reasons.push("belum extended di 24j");
  if (h24 < 0 && (m.h6 ?? 0) > 0 && m15 > 0) reasons.push("pola pemulihan narasi");
  if ((m.buyerRatio ?? 0) >= 1.15) reasons.push(`pembeli unik dominan ${m.buyers}/${m.sellers}`);
  // Dry-run v2 lesson: thin participation + weak fresh momentum was the
  // pattern behind most early losses; broad participation (>=250 unique
  // traders) separated winners far better than Skor Entry did.
  if ((m.traders ?? 999) < 150 && m15 < 8 && m15 > 0) {
    flags.push(`partisipasi tipis ${m.traders} trader + 15m lemah — rawan gagal lanjut`);
  }
  if ((m.traders ?? 0) >= 250) reasons.push("partisipasi lebar — sinyal lebih sehat");
  if ((m.buyerRatio ?? 1) < 0.8 && m.buyers != null) {
    flags.push(`pembeli unik kalah ${m.buyers}/${m.sellers}`);
  }

  return {
    ramai: Math.round(ramai),
    entry: Math.round(entry),
    // Ranking blends fresh attention with entry quality so extended or
    // distributing coins do not sit on top just because they are loud.
    urut: Math.round(ramai * 0.45 + entry * 0.55),
    tahap,
    alasan: reasons.slice(0, 3),
    peringatan: [...new Set(flags)].slice(0, 3),
    metrik: m,
  };
}

// Backwards-compatible name for older callers: now returns Skor Ramai.
export function skorLedakan(a) {
  return nilaiRadar(a).ramai;
}
