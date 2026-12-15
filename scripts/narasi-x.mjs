// Isi data/narasi-x.json dari X Search via Grok Build CLI (sesi mas ain).
// Web statis tidak bisa memegang sesi Grok, jadi asisten menjalankan ini
// berkala lalu push hasilnya; web tinggal membaca JSON-nya.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
const grok = process.env.HOME + "/.grok/bin/grok";
const r = await fetch("https://api.geckoterminal.com/api/v2/networks/solana/trending_pools", { headers: { accept: "application/json" } });
const j = await r.json();
const nama = [...new Set((j.data || []).map((p) => p.attributes.name.split("/")[0].trim()))].slice(0, 3);
const koin = {};
for (const n of nama) {
  const prompt = `Use your built-in X Search (x_search) only, no web search. Read-only: do not post, reply, like, repost, or follow. The Solana memecoin ${n} is trending. Find up to 3 recent public X posts from the last 3 days about $${n} Solana. Reply ONLY with JSON, no markdown: {"ringkasan":"one sentence in Indonesian why it gets attention","post":[{"akun":"@handle","waktu":"...","isi":"short Indonesian summary","url":"https://x.com/..."}]}. If nothing found reply {"ringkasan":"","post":[]}.`;
  try {
    const out = execFileSync(grok, ["--no-subagents", "--max-turns", "6", "--reasoning-effort", "low", "-p", prompt], { encoding: "utf8", timeout: 180000 });
    const m = out.match(/\{[\s\S]*\}/);
    if (m) koin[n] = JSON.parse(m[0]);
  } catch (e) { console.error(n, e.message); }
}
writeFileSync(new URL("../data/narasi-x.json", import.meta.url),
  JSON.stringify({ diperbarui: new Date().toISOString(), sumber: "X Search via Grok (akun mas ain)", koin }, null, 1));
console.log("narasi-x:", Object.keys(koin).join(", "));
