// X1b: pre-registered retest of developer-holding coverage on graduated launchpad memecoins.
// Protocol (fixed before running; see VALIDATION.md "X1b protocol"):
//   cohort  = base tokens of Solana pools from trending_pools pages 1-3 then pools?sort=h24_volume_usd_desc pages 1-5,
//             in that order, where the pool dex is not a bonding curve ("pump-fun") AND
//             (dex == "pumpswap" OR the token address ends in "pump" or "bonk"),
//             excluding tokens sampled in the 3 Dec X1 run, deduplicated, first 40 taken.
//   measure = /tokens/{addr}/info returns developer_address AND developer_holding_percentage.
//   pass    = at least 32 of 40 (80%). One run only; result recorded whatever it is.
// Run: CG_PRO_API_KEY=... node scripts/x1b-dev-retest.mjs   (never commit the key)
import { readFileSync, writeFileSync } from "node:fs";

const KEY = process.env.CG_PRO_API_KEY;
if (!KEY) { console.error("Missing CG_PRO_API_KEY"); process.exit(1); }
const BASE = "https://pro-api.coingecko.com/api/v3";
const N = 40, PASS = 32;
const prior = new Set(JSON.parse(readFileSync(new URL("../validation/x1-results-2026-12-03.json", import.meta.url))).rows.map((r) => r.token));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let calls = 0;
async function cg(path) {
  await sleep(150); calls++;
  const res = await fetch(BASE + path, { headers: { "x-cg-pro-api-key": KEY, accept: "application/json" } });
  let body = null; try { body = await res.json(); } catch {}
  return { status: res.status, body };
}
const present = (v) => v !== undefined && v !== null && v !== "" && v !== "unknown";
const pages = [
  ...[1, 2, 3].map((p) => `/onchain/networks/solana/trending_pools?include=base_token,dex&page=${p}`),
  ...[1, 2, 3, 4, 5].map((p) => `/onchain/networks/solana/pools?include=base_token,dex&page=${p}&sort=h24_volume_usd_desc`),
];
const cohort = [], seen = new Set();
for (const path of pages) {
  if (cohort.length >= N) break;
  const r = await cg(path);
  if (r.status !== 200) { console.error(`page ${path}: HTTP ${r.status}`); continue; }
  for (const p of r.body.data ?? []) {
    const token = (p.relationships?.base_token?.data?.id ?? "").replace(/^solana_/, "");
    const dex = p.relationships?.dex?.data?.id ?? null;
    if (!token || seen.has(token) || prior.has(token) || dex === "pump-fun") continue;
    if (!(dex === "pumpswap" || token.endsWith("pump") || token.endsWith("bonk"))) continue;
    seen.add(token); cohort.push({ token, dex, name: p.attributes?.name ?? null });
    if (cohort.length >= N) break;
  }
}
for (const c of cohort) {
  const r = await cg(`/onchain/networks/solana/tokens/${c.token}/info`);
  const a = r.body?.data?.attributes ?? {};
  c.info_status = r.status;
  c.dev = present(a.developer_address) && present(a.developer_holding_percentage);
}
const hit = cohort.filter((c) => c.dev).length;
const verdict = cohort.length === N && hit >= PASS ? "PASS" : cohort.length < N ? `INCOMPLETE (${cohort.length}/${N} eligible)` : "FAIL";
console.table(cohort.map(({ token, dex, name, info_status, dev }) => ({ token: token.slice(0, 8), dex, name: (name ?? "").slice(0, 20), info_status, dev })));
console.log(`developer data present: ${hit}/${cohort.length}  (pass needs ${PASS}/${N})  -> ${verdict}`);
console.log(`calls: ${calls}`);
writeFileSync("validation/x1b-dev-retest-2026-12-03.json", JSON.stringify({ ranAt: new Date().toISOString(), N, PASS, hit, verdict, calls, cohort }, null, 2));
