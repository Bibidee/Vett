// Corpus import (METHODOLOGY.md §B, amendment A2). Reads a CSV of genuine public promotions collected by the owner,
// validates and screens it exactly as pre-registered, and (only with --submit) sends eligible rows to the production API
// as source_kind = collected_public. Nothing is invented: every row must come from a real public post.
//
//   Dry run (default; no network):  npx tsx scripts/research/import.ts research/corpus.csv
//   Submit:                         VETT_ADMIN=... npx tsx scripts/research/import.ts research/corpus.csv --submit [--base https://...]
//
// Output: research/runs/<runId>/prepared.jsonl, rejected.json, submitted.jsonl (check ids), run.json (summary).
import { mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { parseCsv, prepareCorpus } from "../../lib/research.ts";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const submit = args.includes("--submit");
const base = (args[args.indexOf("--base") + 1] && args.includes("--base") ? args[args.indexOf("--base") + 1] : "https://vett-orcin.vercel.app").replace(/\/$/, "");
if (!file) { console.error("usage: import.ts <corpus.csv> [--submit] [--base URL]"); process.exit(2); }

const { items, rejected } = prepareCorpus(parseCsv(readFileSync(file, "utf8")));
const runId = new Date().toISOString().replace(/[:.]/g, "-");
const dir = `research/runs/${runId}`;
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/prepared.jsonl`, items.map((i) => JSON.stringify(i)).join("\n") + "\n");
writeFileSync(`${dir}/rejected.json`, JSON.stringify(rejected, null, 2));

const eligible = items.filter((i) => i.eligible);
const summary = {
  runId, source: file, readAt: new Date().toISOString(), submit, base: submit ? base : null,
  rows: items.length + rejected.length, rejected: rejected.length, valid: items.length,
  eligible: eligible.length, heldout: eligible.filter((i) => i.split === "heldout").length, dev: eligible.filter((i) => i.split === "dev").length,
  ineligible: Object.fromEntries([...new Set(items.filter((i) => !i.eligible).map((i) => i.reason))].map((r) => [r, items.filter((i) => i.reason === r).length])),
  submitted: 0, failed: 0,
};

if (submit) {
  const admin = process.env.VETT_ADMIN;
  if (!admin) { console.error("VETT_ADMIN is not set"); process.exit(2); }
  for (const it of eligible) {
    const res = await fetch(`${base}/api/checks`, {
      method: "POST", headers: { "content-type": "application/json", "x-vett-admin": admin },
      body: JSON.stringify({
        text: it.text, token: it.token, visibility: "public", sourceKind: "collected_public", sourceUrl: it.sourceUrl,
        platform: it.platform, publishedAt: it.publishedAt ?? undefined, collectedAt: summary.readAt,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 201) summary.submitted++; else summary.failed++;
    appendFileSync(`${dir}/submitted.jsonl`, JSON.stringify({ row: it.row, split: it.split, sourceUrl: it.sourceUrl, status: res.status, id: body.id ?? null, kind: body.kind ?? null, error: body.error ?? null }) + "\n");
    await new Promise((r) => setTimeout(r, 1500)); // stay well under upstream rate limits
  }
}
writeFileSync(`${dir}/run.json`, JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
for (const r of rejected) console.log(`row ${r.row}: ${r.reason}`);
