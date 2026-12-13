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
  lines.push(`⛓️ Solana · ⏱️ kolam ${ageText(d.oldestPoolAgeDays)} · ${d.mintAuthority || d.freezeAuthority ? "⚠️ otoritas HIDUP" : "otoritas dicabut"}`);
  lines.push(`💰 MC ${fmtUsd(d.marketCapUsd ?? d.fdvUsd)}${d.marketCapUsd == null && d.fdvUsd != null ? " (FDV)" : ""} · 💧 Likuiditas ${fmtUsd(d.totalReserveUsd)}`);
  lines.push(`📊 Volume 24 jam ${fmtUsd(d.volume24hUsd)} · 🟢 Beli ${d.buys24h ?? "n/a"} | 🔴 Jual ${d.sells24h ?? "n/a"}`);
  if (d.top10SharePct != null) lines.push(`🏆 10 pemegang terbesar ${fmtPct(d.top10SharePct)}`);
  else lines.push(`🏆 Pemegang: data tidak tersedia (dinilai 0, gagal aman)`);
  for (const k of s.killFlags) lines.push(`⛔ ${k}`);
  if (s.missingCritical && s.verdict !== "BAHAYA")
    lines.push(`⚠️ Data kritis belum lengkap — vonis mentok WASPADA, tidak pernah diasumsikan aman.`);
  lines.push(`CA: ${d.address}`);
  lines.push("");
  lines.push(`--- detail ---`);
  lines.push(`Dicek: ${d.fetchedAt} · hanya baca (tanpa menghubungkan dompet/tanda tangan/belanja) · Harga ${d.priceUsd != null ? "$" + d.priceUsd : "n/a"}`);
  if (d.categories?.length) lines.push(`Kategori CoinGecko: ${d.categories.join(", ")}`);
  lines.push("");
  for (const f of s.factors) {
    lines.push(`### ${f.name}: ${f.score}/${f.max}`);
    for (const e of f.evidence) lines.push(`- ${e}`);
  }
  if (d.topPools?.length) {
    lines.push("");
    lines.push(`### Kolam teratas (CoinGecko/GeckoTerminal)`);
    for (const p of d.topPools)
      lines.push(`- ${p.name} · likuiditas ${fmtUsd(p.reserveUsd)} · volume 24 jam ${fmtUsd(p.volume24hUsd)} · dibuat ${p.createdAt} · ${p.address}`);
    if (d.spoofPoolsDropped > 0)
      lines.push(`- ⚠️ ${d.spoofPoolsDropped} kolam dibuang: likuiditas diklaim >2x total likuiditas token (indikasi palsu).`);
  }
  if (d.unavailable?.length) {
    lines.push("");
    lines.push(`### Data yang TIDAK tersedia (tidak dikarang)`);
    for (const u of d.unavailable) lines.push(`- ${u}`);
  }
  lines.push("");
  lines.push(`Sumber: ${d.sources.join(" · ")}`);
  lines.push(`Data pasar oleh CoinGecko. Alat bantu riset, bukan saran finansial. Riset sendiri dulu.`);
  return lines.join("\n");
}
