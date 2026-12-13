import { fmtUsd, fmtPct } from "./scoring.mjs";

const ICON = { AMAN: "🟢", WASPADA: "🟡", BAHAYA: "🔴" };

function ageText(days) {
  if (days == null) return "n/a";
  const min = days * 1440;
  if (min < 60) return `${Math.max(1, Math.round(min))} mnt`;
  if (days < 2) return `${(days * 24).toFixed(1)} jam`;
  return `${days.toFixed(1)} hari`;
}

export function buildMemo(d, s) {
  const title = d.name ? `${d.name} (${d.symbol ?? "?"})` : "Token tidak dikenal";
  const lines = [];
  // --- Kartu ringkas: baca 5 detik, gaya bot sinyal ---
  lines.push(`${ICON[s.verdict] ?? ""} ${title} — ${s.verdict} ${s.total}/${s.maxTotal}`);
  lines.push(`⛓️ Solana · ⏱️ pool ${ageText(d.oldestPoolAgeDays)} · ${d.mintAuthority || d.freezeAuthority ? "⚠️ authority HIDUP" : "authority revoked"}`);
  lines.push(`💰 MC ${fmtUsd(d.marketCapUsd ?? d.fdvUsd)}${d.marketCapUsd == null && d.fdvUsd != null ? " (FDV)" : ""} · 💧 Reserve ${fmtUsd(d.totalReserveUsd)}`);
  lines.push(`📊 Vol 24j ${fmtUsd(d.volume24hUsd)} · 🟢 Buy ${d.buys24h ?? "n/a"} | 🔴 Sell ${d.sells24h ?? "n/a"}`);
  if (d.top10SharePct != null) lines.push(`🏆 Top 10 holder ${fmtPct(d.top10SharePct)}`);
  else lines.push(`🏆 Holder: data tidak tersedia (dinilai 0, fail-closed)`);
  for (const k of s.killFlags) lines.push(`⛔ ${k}`);
  if (s.missingCritical && s.verdict !== "BAHAYA")
    lines.push(`⚠️ Data kritis belum lengkap — verdict mentok WASPADA, tidak pernah diasumsikan aman.`);
  lines.push(`CA: ${d.address}`);
  lines.push("");
  lines.push(`--- detail ---`);
  lines.push(`Dicek: ${d.fetchedAt} · read-only (tanpa connect wallet/sign/spend) · Harga ${d.priceUsd != null ? "$" + d.priceUsd : "n/a"}`);
  if (d.categories?.length) lines.push(`Kategori CoinGecko: ${d.categories.join(", ")}`);
  lines.push("");
  for (const f of s.factors) {
    lines.push(`### ${f.name}: ${f.score}/${f.max}`);
    for (const e of f.evidence) lines.push(`- ${e}`);
  }
  if (d.topPools?.length) {
    lines.push("");
    lines.push(`### Pool teratas (CoinGecko/GeckoTerminal)`);
    for (const p of d.topPools)
      lines.push(`- ${p.name} · reserve ${fmtUsd(p.reserveUsd)} · volume 24j ${fmtUsd(p.volume24hUsd)} · dibuat ${p.createdAt} · ${p.address}`);
    if (d.spoofPoolsDropped > 0)
      lines.push(`- ⚠️ ${d.spoofPoolsDropped} pool dibuang: reserve diklaim >2x total reserve token (indikasi spoof).`);
  }
  if (d.unavailable?.length) {
    lines.push("");
    lines.push(`### Data yang TIDAK tersedia (tidak dikarang)`);
    for (const u of d.unavailable) lines.push(`- ${u}`);
  }
  lines.push("");
  lines.push(`Sumber: ${d.sources.join(" · ")}`);
  lines.push(`Data market by CoinGecko. Alat bantu riset, bukan saran finansial. DYOR.`);
  return lines.join("\n");
}
