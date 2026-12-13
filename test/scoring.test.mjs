import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreToken } from "../src/scoring.mjs";
import { isValidSolanaAddress } from "../src/data.mjs";

const healthy = {
  totalReserveUsd: 5_000_000, topPoolReserveUsd: 3_000_000, topPoolName: "X/SOL",
  marketCapUsd: 50_000_000, top10SharePct: 25, top1SharePct: 8,
  mintAuthority: null, freezeAuthority: null, oldestPoolAgeDays: 400,
  txns24h: 5000, volume24hUsd: 2_000_000, priceChange24hPct: 3,
  coingeckoCoinId: "example",
};
test("healthy token -> AMAN", () => {
  const s = scoreToken(healthy);
  assert.equal(s.verdict, "AMAN");
  assert.ok(s.total >= 70);
});
test("fresh rug pattern -> BAHAYA kill flag", () => {
  const s = scoreToken({ ...healthy, totalReserveUsd: 800, oldestPoolAgeDays: 0.2,
    mintAuthority: "SomeWallet1111111111111111111111111111111", coingeckoCoinId: null,
    top10SharePct: 92, top1SharePct: 70, volume24hUsd: 500, priceChange24hPct: 400 });
  assert.equal(s.verdict, "BAHAYA");
  assert.ok(s.killFlags.length >= 2);
});
test("missing critical data caps at WASPADA", () => {
  const s = scoreToken({ ...healthy, top10SharePct: null, top1SharePct: null });
  assert.notEqual(s.verdict, "AMAN");
  assert.equal(s.missingCritical, true);
});
test("address validation", () => {
  assert.ok(isValidSolanaAddress("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"));
  assert.ok(!isValidSolanaAddress("0x1234"));
  assert.ok(!isValidSolanaAddress(""));
});
