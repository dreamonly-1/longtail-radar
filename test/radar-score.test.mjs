import test from "node:test";
import assert from "node:assert/strict";
import { nilaiRadar } from "../src/radar-score.mjs";

const pool = ({ m15, h1, h24, reserve, volH1, buyers, sellers, ageH = 48 }) => ({
  reserve_in_usd: reserve,
  pool_created_at: new Date(Date.now() - ageH * 3600000).toISOString(),
  price_change_percentage: { m5: 1, m15, m30: m15, h1, h6: h1, h24 },
  volume_usd: { h1: volH1, h24: volH1 * 12 },
  transactions: {
    h1: {
      buys: buyers * 2,
      sells: sellers * 2,
      buyers,
      sellers,
      unique_traders: buyers + sellers,
    },
  },
});

test("fresh early momentum outranks loud but distributing coin", () => {
  const fresh = nilaiRadar(pool({
    m15: 14, h1: 22.4, h24: 101.8, reserve: 263700,
    volH1: 71000, buyers: 109, sellers: 91,
  }));
  const distributing = nilaiRadar(pool({
    m15: -9, h1: 0.6, h24: 172.8, reserve: 71100,
    volH1: 45500, buyers: 316, sellers: 456,
  }));
  assert.ok(fresh.urut > distributing.urut);
  assert.equal(distributing.tahap, "Distribusi — hindari");
  assert.ok(distributing.entry <= 35);
});

test("extreme 24h extension is capped and labelled", () => {
  const x = nilaiRadar(pool({
    m15: 2.1, h1: 17.3, h24: 1538.8, reserve: 136300,
    volH1: 40900, buyers: 109, sellers: 215,
  }));
  assert.equal(x.tahap, "Extended — jangan kejar");
  assert.ok(x.entry <= 15);
  assert.ok(x.peringatan.some((s) => s.includes("extended")));
});

test("healthy early setup gets Awal badge", () => {
  const x = nilaiRadar(pool({
    m15: 8, h1: 14, h24: 35, reserve: 180000,
    volH1: 45000, buyers: 260, sellers: 190,
  }));
  assert.equal(x.tahap, "Awal — pantau");
  assert.ok(x.entry >= 70);
  assert.ok(x.alasan.length > 0);
});

test("churn with weak momentum is penalised", () => {
  const churn = nilaiRadar(pool({
    m15: 2.2, h1: 8.5, h24: -65.2, reserve: 72874,
    volH1: 133282, buyers: 431, sellers: 400,
  }));
  assert.ok(churn.entry <= 40);
  assert.ok(churn.peringatan.some((s) => s.includes("churn")));
});

test('thin participation + weak momentum is flagged', () => {
  const a = pool({ m15: 4.2, h1: 7.2, h24: 1.6, buyers: 52, sellers: 88 });
  const n = nilaiRadar(a);
  assert.ok(n.peringatan.some(s => s.includes('partisipasi tipis')));
});
