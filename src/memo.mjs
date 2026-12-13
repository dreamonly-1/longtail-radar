import { fmtUsd, fmtPct } from "./scoring.mjs";

export function buildMemo(d, s) {
  const title = d.name ? `${d.name} (${d.symbol ?? "?"})` : "Token tidak dikenal";
  const lines = [];
  lines.push(`# LongTail Radar — memo due-diligence`);
  lines.push(`Token: ${title}`);
  lines.push(`Alamat mint: ${d.address}`);
  lines.push(`Dicek: ${d.fetchedAt} · Mode: read-only (tanpa connect wallet, tanpa sign, tanpa spend)`);
  lines.push(`Harga: ${d.priceUsd != null ? "$" + d.priceUsd : "n/a"} · Market cap: ${fmtUsd(d.marketCapUsd)} · FDV: ${fmtUsd(d.fdvUsd)} · Volume 24j: ${fmtUsd(d.volume24hUsd)} (CoinGecko/GeckoTerminal)`);
  if (d.categories?.length) lines.push(`Kategori CoinGecko: ${d.categories.join(", ")}`);
  lines.push("");
  lines.push(`## Verdict: ${s.verdict} — skor ${s.total}/${s.maxTotal}`);
  if (s.killFlags.length) {
    lines.push(`Kill flag:`);
    for (const k of s.killFlags) lines.push(`- ⛔ ${k}`);
  }
  if (s.missingCritical && s.verdict !== "BAHAYA") lines.push(`Catatan: ada data kritis yang tidak tersedia — verdict dibatasi maksimal WASPADA (fail-closed, tidak pernah diasumsikan aman).`);
  else if (s.missingCritical) lines.push(`Catatan: sebagian data kritis tidak tersedia dan dinilai 0 (fail-closed).`);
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
      lines.push(`- ⚠️ ${d.spoofPoolsDropped} pool dibuang dari daftar: reserve yang diklaim >2x total reserve token (indikasi pool spoof/manipulasi data).`);
  }
  if (d.unavailable?.length) {
    lines.push("");
    lines.push(`### Data yang TIDAK tersedia (tidak dikarang)`);
    for (const u of d.unavailable) lines.push(`- ${u}`);
  }
  lines.push("");
  lines.push(`Sumber: ${d.sources.join(" · ")}`);
  lines.push(`Data market by CoinGecko. Memo ini alat bantu riset, bukan saran finansial.`);
  return lines.join("\n");
}
