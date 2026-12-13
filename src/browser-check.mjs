// Browser entry point for the static live demo: same data/scoring/memo
// modules as the CLI, running client-side (CoinGecko/GeckoTerminal and
// Solana RPC both send CORS headers). No API key in the browser build.
import { fetchTokenData, isValidSolanaAddress } from "./data.mjs?v=4";
import { scoreToken } from "./scoring.mjs";
import { buildMemo } from "./memo.mjs";

export async function checkTokenBrowser(address) {
  if (!isValidSolanaAddress(address)) throw new Error(`Alamat token Solana tidak valid: ${address}`);
  const data = await fetchTokenData(address.trim(), {});
  const scoring = scoreToken(data);
  return { data, scoring, memo: buildMemo(data, scoring) };
}
