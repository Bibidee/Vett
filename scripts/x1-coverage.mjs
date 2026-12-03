// Vett — Phase-zero experiments X1 + X2
// Measures how often the CoinGecko onchain fields Vett depends on are
// actually populated for real Solana tokens, across three cohorts:
//   new      = freshly created pools (often still on a bonding curve)
//   trending = currently trending pools (mostly graduated memecoins)
//   top      = highest 24h-volume pools (older, established)
//
// Run (Node 20.6+):   node --env-file=.env x1-coverage.mjs
// .env must contain:  CG_PRO_API_KEY=your_analyst_key
// Never commit .env. Data by Coingecko API.

import { writeFileSync } from "node:fs";

const KEY = process.env.CG_PRO_API_KEY;
if (!KEY) {
  console.error("Missing CG_PRO_API_KEY. Put it in .env and run: node --env-file=.env x1-coverage.mjs");
  process.exit(1);
}

const BASE = "https://pro-api.coingecko.com/api/v3";
const NET = "solana";
const PER_COHORT = 10;
const DELAY_MS = 200; // stays well under Analyst rate limits
const SKIP = new Set([
  "So11111111111111111111111111111111111111112", // wSOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let calls = 0;

async function cg(path) {
  await sleep(DELAY_MS);
  calls++;
  const url = `${BASE}${path}`;
  try {
    const res = await fetch(url, { headers: { "x-cg-pro-api-key": KEY, accept: "application/json" } });
    let body = null;
    try { body = await res.json(); } catch { /* non-JSON */ }
    return { status: res.status, body };
  } catch (e) {
    return { status: 0, body: null, error: String(e) };
  }
}

const stripNet = (id) => (id || "").replace(/^solana_/, "");
const present = (v) => v !== undefined && v !== null && v !== "" && v !== "unknown";

async function sampleCohort(name, path) {
  const r = await cg(path);
  if (r.status !== 200 || !Array.isArray(r.body?.data)) {
    console.error(`Cohort ${name}: HTTP ${r.status}`);
    return [];
  }
  const out = [];
  const seen = new Set();
  for (const p of r.body.data) {
    const token = stripNet(p.relationships?.base_token?.data?.id);
    if (!token || SKIP.has(token) || seen.has(token)) continue;
    seen.add(token);
    out.push({
      cohort: name,
      token,
      pool: p.attributes?.address,
      dex: p.relationships?.dex?.data?.id ?? null,
      name: p.attributes?.name ?? null,
    });
    if (out.length >= PER_COHORT) break;
  }
  return out;
}

async function probe(s) {
  const row = { ...s };

  // Token info: developer, holders, authorities, honeypot, launchpad
  const info = await cg(`/onchain/networks/${NET}/tokens/${s.token}/info`);
  const a = info.body?.data?.attributes ?? {};
  row.info_status = info.status;
  row.developer_address = present(a.developer_address);
  row.developer_holding_percentage = present(a.developer_holding_percentage);
  row.holders_count = present(a.holders?.count);
  row.holders_top10 = present(a.holders?.distribution_percentage?.top_10);
  row.mint_authority_key = "mint_authority" in a;   // null can mean "revoked", so record key presence
  row.freeze_authority_key = "freeze_authority" in a;
  row.mint_authority_value = a.mint_authority ?? null;
  row.freeze_authority_value = a.freeze_authority ?? null;
  row.is_honeypot = present(a.is_honeypot);
  row.gt_score = present(a.gt_score);

  // Pool: locked liquidity, reserve, launchpad state
  const pool = await cg(`/onchain/networks/${NET}/pools/${s.pool}`);
  const pa = pool.body?.data?.attributes ?? {};
  row.pool_status = pool.status;
  row.locked_liquidity_percentage = present(pa.locked_liquidity_percentage);
  row.locked_liquidity_value = pa.locked_liquidity_percentage ?? null;
  row.reserve_in_usd = present(pa.reserve_in_usd);
  row.market_cap_usd = present(pa.market_cap_usd);
  row.launchpad_details = present(pa.launchpad_details);

  // Top holders
  const th = await cg(`/onchain/networks/${NET}/tokens/${s.token}/top_holders?holders=10`);
  row.top_holders_status = th.status;
  row.top_holders = Array.isArray(th.body?.data?.attributes?.holders) && th.body.data.attributes.holders.length > 0;

  // Top traders (beta; tokens created after 1 Sep 2023 only)
  const tt = await cg(`/onchain/networks/${NET}/tokens/${s.token}/top_traders?traders=10`);
  row.top_traders_status = tt.status;
  const ttd = tt.body?.data?.attributes?.traders ?? tt.body?.data?.attributes ?? null;
  row.top_traders = Array.isArray(ttd) ? ttd.length > 0 : tt.status === 200;

  // X2a: trades with the anomalous flag
  const tr = await cg(`/onchain/networks/${NET}/pools/${s.pool}/trades?include_anomalous=true&trading_period=1d&per_page=300`);
  row.trades_status = tr.status;
  const trades = Array.isArray(tr.body?.data) ? tr.body.data : [];
  row.trades_count = trades.length;
  row.anomalous_count = trades.filter((t) => t.attributes?.is_anomalous === true).length;
  row.anomalous_flag_present = trades.some((t) => "is_anomalous" in (t.attributes ?? {}));

  // X2b: liquidity events (documented for PumpSwap + Meteora DAMM v2 only; others return 400)
  const le = await cg(`/onchain/networks/${NET}/pools/${s.pool}/liquidity_events?per_page=20`);
  row.liq_events_status = le.status;
  row.liq_events_count = Array.isArray(le.body?.data) ? le.body.data.length : 0;
  row.liq_events_removes = Array.isArray(le.body?.data)
    ? le.body.data.filter((e) => e.attributes?.kind === "remove").length
    : 0;

  return row;
}

const FIELDS = [
  "developer_address",
  "developer_holding_percentage",
  "holders_count",
  "holders_top10",
  "mint_authority_key",
  "freeze_authority_key",
  "is_honeypot",
  "locked_liquidity_percentage",
  "reserve_in_usd",
  "market_cap_usd",
  "top_holders",
  "top_traders",
  "anomalous_flag_present",
];

function pct(rows, f) {
  if (!rows.length) return "-";
  return `${Math.round((100 * rows.filter((r) => r[f]).length) / rows.length)}%`;
}

(async () => {
  console.log("Sampling Solana pools...");
  const samples = [
    ...(await sampleCohort("new", `/onchain/networks/${NET}/new_pools?include=base_token,dex&page=1`)),
    ...(await sampleCohort("trending", `/onchain/networks/${NET}/trending_pools?include=base_token,dex&page=1`)),
    ...(await sampleCohort("top", `/onchain/networks/${NET}/pools?include=base_token,dex&page=1&sort=h24_volume_usd_desc`)),
  ];
  console.log(`Probing ${samples.length} tokens (about ${samples.length * 6} calls)...`);

  const rows = [];
  for (const s of samples) {
    process.stdout.write(`  ${s.cohort.padEnd(8)} ${s.token.slice(0, 8)}… `);
    const r = await probe(s);
    rows.push(r);
    console.log(`info ${r.info_status} pool ${r.pool_status} liq_ev ${r.liq_events_status}`);
  }

  // Coverage table
  const cohorts = ["new", "trending", "top"];
  const table = FIELDS.map((f) => {
    const line = { field: f };
    for (const c of cohorts) line[c] = pct(rows.filter((r) => r.cohort === c), f);
    line.graduated = pct(rows.filter((r) => r.cohort !== "new"), f);
    return line;
  });
  console.log("\nField coverage (share of tokens where the field came back populated):");
  console.table(table);

  // Liquidity events by DEX
  const byDex = {};
  for (const r of rows) {
    const k = r.dex ?? "unknown";
    byDex[k] ??= { pools: 0, http200: 0, with_events: 0 };
    byDex[k].pools++;
    if (r.liq_events_status === 200) byDex[k].http200++;
    if (r.liq_events_count > 0) byDex[k].with_events++;
  }
  console.log("Liquidity events by DEX:");
  console.table(byDex);

  // Go / no-go
  const grad = rows.filter((r) => r.cohort !== "new");
  const share = (f) => (grad.length ? grad.filter((r) => r[f]).length / grad.length : 0);
  const critical = ["developer_holding_percentage", "holders_count", "locked_liquidity_percentage", "top_holders"];
  const results = critical.map((f) => ({ field: f, coverage: `${Math.round(share(f) * 100)}%`, pass: share(f) >= 0.8 }));
  console.log("X1 critical fields on graduated tokens (pass = at least 80%):");
  console.table(results);
  const anomalousOk = rows.some((r) => r.anomalous_flag_present);
  const liqOk = rows.some((r) => r.liq_events_status === 200);
  console.log(`X2 anomalous flag returned: ${anomalousOk ? "YES" : "NO"}`);
  console.log(`X2 liquidity events returned for at least one pool: ${liqOk ? "YES" : "NO"}`);
  const x1Pass = results.every((r) => r.pass);
  console.log(`\nX1 verdict: ${x1Pass ? "PASS" : "FAIL (see which fields; narrow the claim set)"}`);
  console.log(`Total API calls: ${calls}`);

  // Save raw results (no API key is written)
  writeFileSync("x1-results.json", JSON.stringify({ ranAt: new Date().toISOString(), calls, table, byDex, results, rows }, null, 2));
  const cols = Object.keys(rows[0] ?? {});
  const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => JSON.stringify(r[c] ?? "")).join(","))].join("\n");
  writeFileSync("x1-results.csv", csv);
  console.log("Saved x1-results.json and x1-results.csv. Send me x1-results.json.");
})();
