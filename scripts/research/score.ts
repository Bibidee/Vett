// Scores the annotation sheet against Vett's sealed cards (METHODOLOGY.md §B6). Reads research/annotation-sheet.csv,
// fetches each card's canonical JSON from the API, and reports extraction precision/recall for the card's extractor and
// for the deterministic pattern extractor, plus verdict agreement on rows with a human_verdict. Nothing is estimated:
// if the sheet is empty, it says so.
//   npx tsx scripts/research/score.ts [research/annotation-sheet.csv] [--base URL] [--split heldout|dev|all]
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { parseCsv, scoreExtraction, scoreVerdicts, claimToPred, type Gold } from "../../lib/research.ts";
import { extractByPatterns } from "../../lib/extract/patterns.ts";

const args = process.argv.slice(2);
const sheet = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--base" && args[args.indexOf(a) - 1] !== "--split") ?? "research/annotation-sheet.csv";
const base = (args.includes("--base") ? args[args.indexOf("--base") + 1] : "https://vett-orcin.vercel.app").replace(/\/$/, "");
const split = args.includes("--split") ? args[args.indexOf("--split") + 1] : "heldout";

const rows = parseCsv(readFileSync(sheet, "utf8")).filter((r) => r.claim_span_exact || r.check_id_or_link);
if (!rows.length) { console.log(JSON.stringify({ sheet, rows: 0, result: "no annotations yet: nothing to score" })); process.exit(0); }

const idOf = (s: string) => (s.match(/[0-9A-HJKMNP-TV-Z]{26}/) ?? [null])[0];
const byCheck = new Map<string, Gold[]>();
for (const r of rows) {
  const id = idOf(r.check_id_or_link); if (!id) { console.error("skipping row without a check id:", r.check_id_or_link); continue; }
  const g: Gold = { checkId: id, span: r.claim_span_exact, type: r.type, operator: r.operator, value: r.value === "" ? null : Number(r.value),
    negated: /^y/i.test(r.negated), modality: r.modality || "asserted", humanVerdict: r.human_verdict || null };
  if (!byCheck.has(id)) byCheck.set(id, []);
  if (g.span) byCheck.get(id)!.push(g);
}

const cards: { id: string; token: string; text: string; extractor: string; heldout: boolean; claims: any[] }[] = [];
for (const id of byCheck.keys()) {
  const [c, pub] = await Promise.all([fetch(`${base}/api/checks/${id}?canonical=1`).then((r) => r.json()), fetch(`${base}/api/checks/${id}`).then((r) => r.json())]);
  if (!c.card) { console.error(`check ${id}: no sealed card (${c.error ?? "unknown"})`); continue; }
  const text: string = pub.text ?? "";
  const heldout = parseInt(createHash("sha256").update(c.card.token).digest("hex")[0], 16) % 2 === 0;
  cards.push({ id, token: c.card.token, text, extractor: c.card.extractor, heldout, claims: c.card.claims });
}
const use = cards.filter((c) => split === "all" || (split === "heldout") === c.heldout);

const vettSets = use.map((c) => ({ gold: byCheck.get(c.id)!, pred: c.claims.map(claimToPred) }));
const patSets = use.map((c) => ({ gold: byCheck.get(c.id)!, pred: c.text ? extractByPatterns(c.text, c.token).map(claimToPred) : [] }));
const verdictPairs = use.flatMap((c) => byCheck.get(c.id)!.filter((g) => g.humanVerdict).map((g) => {
  const m = c.claims.find((p: any) => p.type === g.type && (p.span.toLowerCase().includes(g.span.toLowerCase()) || g.span.toLowerCase().includes(p.span.toLowerCase())));
  return { human: g.humanVerdict!, vett: m?.verdict ?? "missed" };
}));

const out = {
  sheet, base, split, scoredAt: new Date().toISOString(), promotions: use.length,
  extractors: [...new Set(use.map((c) => c.extractor))],
  vettExtraction: scoreExtraction(vettSets), patternExtraction: scoreExtraction(patSets), verdicts: scoreVerdicts(verdictPairs),
  note: "First-pass annotation disclosure applies (METHODOLOGY §B6). Targets are acceptance targets, not expected outcomes.",
};
writeFileSync(`research/score-${split}-${out.scoredAt.slice(0, 10)}.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
