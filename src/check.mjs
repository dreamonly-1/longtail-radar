#!/usr/bin/env node
// CLI: node src/check.mjs <solana-token-address> [--json]
import { readFileSync, existsSync } from "node:fs";
import { fetchTokenData, isValidSolanaAddress } from "./data.mjs";
import { scoreToken } from "./scoring.mjs";
import { buildMemo } from "./memo.mjs";

export function loadEnv(path = new URL("../.env", import.meta.url)) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

export async function checkToken(address) {
  if (!isValidSolanaAddress(address)) throw new Error(`Alamat token Solana tidak valid: ${address}`);
  const data = await fetchTokenData(address.trim());
  const scoring = scoreToken(data);
  return { data, scoring, memo: buildMemo(data, scoring) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  loadEnv();
  const address = process.argv[2];
  if (!address) { console.error("Usage: node src/check.mjs <solana-token-address> [--json]"); process.exit(2); }
  const r = await checkToken(address);
  console.log(process.argv.includes("--json") ? JSON.stringify(r, null, 2) : r.memo);
}
