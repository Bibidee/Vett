// Research step 1 (METHODOLOGY.md §B2–B4): build the sampling frame and apply the pre-registered eligibility screen.
// Records EVERY sampled token in research/frame.jsonl (denominator), eligible or not. Submits nothing.
// Run: CG_PRO_API_KEY=... npx tsx scripts/research/frame.ts
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { extractByPatterns } from "../../lib/extract/patterns";

const KEY = process.env.CG_PRO_API_KEY; if (!KEY) { console.error("CG_PRO_API_KEY missing"); process.exit(1); }
const BASE = "https://pro-api.coingecko.com/api/v3/onchain/networks/solana";
const EXCLUDE = new Set(["So11111111111111111111111111111111111111112", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);
const OUT = "research/frame.jsonl";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let calls = 0;
async function cg(path: string) { await sleep(130); calls++; const r = await fetch(BASE + path, { headers: { "x-cg-pro-api-key": KEY!, accept: "application/json" } }); return { status: r.status, body: r.ok ? await r.json() : null }; }

const pages = [
  ...Array.from({ length: 10 }, (_, i) => ["new_pools", `/new_pools?page=${i + 1}`]),
  ...Array.from({ length: 5 }, (_, i) => ["trending_pools", `/trending_pools?page=${i + 1}`]),
  ...Array.from({ length: 10 }, (_, i) => ["top_volume", `/pools?page=${i + 1}&sort=h24_volume_usd_desc`]),
];
const seen = new Set<string>(existsSync(OUT) ? readFileSync(OUT, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l).token) : []);
const latin = (s: string) => { const letters = s.match(/\p{L}/gu) ?? []; return letters.length ? letters.filter((c) => /[A-Za-z]/.test(c)).length / letters.length : 0; };
const sweep = new Date().toISOString();
let sampled = 0, eligible = 0;
for (const [frame, path] of pages) {
  const r = await cg(path);
  if (r.status !== 200) { console.error(`${path}: HTTP ${r.status}`); continue; }
  for (const p of r.body.data ?? []) {
    const token = String(p.relationships?.base_token?.data?.id ?? "").replace(/^solana_/, "");
    if (!token || seen.has(token) || EXCLUDE.has(token)) continue;
    seen.add(token); sampled++;
    const info = await cg(`/tokens/${token}/info`);
    const a = info.body?.data?.attributes ?? {};
    const desc: string = typeof a.description === "string" ? a.description.trim() : "";
    let reason = "eligible";
    const candidates = desc ? extractByPatterns(desc, token).filter((c) => c.type !== "other") : [];
    if (info.status !== 200) reason = `info_http_${info.status}`;
    else if (desc.length < 20) reason = "no_or_short_description";
    else if (latin(desc) < 0.8) reason = "not_latin_script";
    else if (!candidates.length) reason = "no_claim_candidate";
    if (reason === "eligible") eligible++;
    const split = parseInt(createHash("sha256").update(token).digest("hex")[0], 16) % 2 === 0 ? "heldout" : "dev";
    appendFileSync(OUT, JSON.stringify({ token, frame, pool: p.attributes?.address ?? null, name: a.name ?? null, symbol: a.symbol ?? null, sweep, sampledAt: new Date().toISOString(),
      descriptionLength: desc.length, eligible: reason === "eligible", reason, split, candidateTypes: [...new Set(candidates.map((c) => c.type))], gtVerified: a.gt_verified ?? null }) + "\n");
  }
  console.log(`${frame} ${path}: sampled so far ${sampled}, eligible ${eligible}, calls ${calls}`);
}
writeFileSync("research/frame-summary.json", JSON.stringify({ sweep, sampled, eligible, calls, note: "Every sampled token is in frame.jsonl; eligibility per METHODOLOGY.md §B3." }, null, 2));
console.log(`done: sampled ${sampled}, eligible ${eligible}, Coingecko calls ${calls}`);
