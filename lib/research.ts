import { createHash } from "node:crypto";
import { isSolanaKey } from "./input";
import { extractByPatterns } from "./extract/patterns";
import { normFingerprint } from "./fingerprint";
import type { Claim } from "./types";

/**
 * Research corpus helpers (METHODOLOGY.md §B, amendment A2). Pure functions: parsing, validation, redaction,
 * eligibility, split and scoring. No network; the scripts in scripts/research/ do I/O.
 */

/** RFC 4180-ish CSV parser (quoted fields, escaped quotes, newlines inside quotes). Lines starting with # are comments. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []; let row: string[] = []; let f = ""; let q = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) { if (ch === '"' && src[i + 1] === '"') { f += '"'; i++; } else if (ch === '"') q = false; else f += ch; continue; }
    if (ch === '"') q = true; else if (ch === ",") { row.push(f); f = ""; } else if (ch === "\n" || ch === "\r") { if (ch === "\r" && src[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; } else f += ch;
  }
  if (f !== "" || row.length) { row.push(f); rows.push(row); }
  const clean = rows.filter((r) => r.some((c) => c.trim() !== "") && !r[0].trim().startsWith("#"));
  if (!clean.length) return [];
  const head = clean[0].map((h) => h.trim().toLowerCase());
  return clean.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}

export const CORPUS_COLUMNS = ["platform", "source_url", "published_at", "token_address", "text", "collector", "notes"] as const;

/** Redacts @handles and t.me/username links so no personal identifier is stored or published (§8). */
export const redact = (t: string) => t.replace(/(^|[^\w])@[A-Za-z0-9_]{3,32}/g, "$1@[user]").replace(/t\.me\/(?!s\/)[A-Za-z0-9_]{3,32}/gi, "t.me/[user]");

export interface CorpusItem {
  row: number; platform: string; sourceUrl: string; publishedAt: string | null; token: string; text: string; collector: string;
  eligible: boolean; reason: string; split: "heldout" | "dev"; fingerprint: string; candidateTypes: string[];
}

/** Validates and screens rows exactly as pre-registered (§B3–B4). Duplicates by URL and by normalised text+token. */
export function prepareCorpus(rows: Record<string, string>[]): { items: CorpusItem[]; rejected: { row: number; reason: string }[] } {
  const items: CorpusItem[] = []; const rejected: { row: number; reason: string }[] = [];
  const urls = new Set<string>(); const fps = new Set<string>();
  rows.forEach((r, i) => {
    const row = i + 2;
    const platform = (r.platform ?? "").toLowerCase();
    if (!["telegram", "x", "twitter", "discord", "web", "other"].includes(platform)) return void rejected.push({ row, reason: "platform must be telegram | x | discord | web | other" });
    let url: URL; try { url = new URL(r.source_url ?? ""); } catch { return void rejected.push({ row, reason: "source_url is not a URL" }); }
    if (url.protocol !== "https:") return void rejected.push({ row, reason: "source_url must be https" });
    const pub = r.published_at ? Date.parse(r.published_at) : NaN;
    if (r.published_at && (Number.isNaN(pub) || pub > Date.now() + 5 * 60_000)) return void rejected.push({ row, reason: "published_at is not a valid past ISO date" });
    if (!isSolanaKey(r.token_address ?? "")) return void rejected.push({ row, reason: "token_address is not a Solana public key" });
    const text = redact(r.text ?? "");
    if (text.length < 20 || text.length > 4000) return void rejected.push({ row, reason: "text must be 20–4,000 characters" });
    if (urls.has(url.href)) return void rejected.push({ row, reason: "duplicate source_url" });
    urls.add(url.href);
    const fp = normFingerprint(text, r.token_address);
    const candidates = extractByPatterns(text, r.token_address).filter((c) => c.type !== "other");
    const dup = fps.has(fp); fps.add(fp);
    const split = parseInt(createHash("sha256").update(r.token_address).digest("hex")[0], 16) % 2 === 0 ? "heldout" : "dev";
    items.push({ row, platform: platform === "twitter" ? "x" : platform, sourceUrl: url.href, publishedAt: r.published_at ? new Date(pub).toISOString() : null, token: r.token_address, text,
      collector: r.collector || "unknown", eligible: !dup && candidates.length > 0, reason: dup ? "repost_of_earlier_row" : candidates.length ? "eligible" : "no_claim_candidate",
      split, fingerprint: fp, candidateTypes: [...new Set(candidates.map((c) => c.type))] });
  });
  return { items, rejected };
}

/** A gold claim from the annotation sheet. */
export interface Gold { checkId: string; span: string; type: string; operator: string; value: number | null; negated: boolean; modality: string; humanVerdict: string | null }
export interface PredClaim { span: string; type: string; operator: string | null; value: number | null; negated?: boolean; modality?: string; verdict?: string }

const overlap = (a: string, b: string) => a.includes(b) || b.includes(a);
/** Match predicted to gold claims within one promotion: same type and overlapping span text, greedy one-to-one. */
export function matchClaims(gold: Gold[], pred: PredClaim[]) {
  const used = new Set<number>(); const pairs: [Gold, PredClaim][] = [];
  for (const g of gold) {
    const j = pred.findIndex((p, k) => !used.has(k) && p.type === g.type && overlap(p.span.toLowerCase(), g.span.toLowerCase()));
    if (j >= 0) { used.add(j); pairs.push([g, pred[j]]); }
  }
  return { pairs, fp: pred.length - used.size, fn: gold.length - pairs.length };
}

export interface Scores { tp: number; fp: number; fn: number; precision: number | null; recall: number | null; operatorAcc: number | null; valueAcc: number | null; modalityAcc: number | null; negationAcc: number | null; n: number }
const ratio = (a: number, b: number) => (b ? a / b : null);
/** Extraction scores over factual (non-"other") claims. */
export function scoreExtraction(byCheck: { gold: Gold[]; pred: PredClaim[] }[]): Scores {
  let tp = 0, fp = 0, fn = 0, op = 0, val = 0, mod = 0, neg = 0;
  for (const { gold, pred } of byCheck) {
    const g = gold.filter((x) => x.type !== "other"), p = pred.filter((x) => x.type !== "other");
    const m = matchClaims(g, p); tp += m.pairs.length; fp += m.fp; fn += m.fn;
    for (const [a, b] of m.pairs) {
      if ((a.operator || null) === (b.operator || null)) op++;
      if (a.value === b.value) val++;
      if ((a.modality || "asserted") === (b.modality || "asserted")) mod++;
      if (a.negated === Boolean(b.negated)) neg++;
    }
  }
  return { tp, fp, fn, precision: ratio(tp, tp + fp), recall: ratio(tp, tp + fn), operatorAcc: ratio(op, tp), valueAcc: ratio(val, tp), modalityAcc: ratio(mod, tp), negationAcc: ratio(neg, tp), n: tp + fn };
}

/** Verdict agreement on claims a human re-checked by hand: false Supported / false Contradicted counted separately. */
export function scoreVerdicts(pairs: { human: string; vett: string }[]) {
  const decidedHuman = pairs.filter((p) => p.human === "supported" || p.human === "contradicted");
  const agree = pairs.filter((p) => p.human === p.vett).length;
  return {
    n: pairs.length, agree, agreement: ratio(agree, pairs.length),
    falseSupported: pairs.filter((p) => p.vett === "supported" && p.human !== "supported").length,
    falseContradicted: pairs.filter((p) => p.vett === "contradicted" && p.human !== "contradicted").length,
    abstainedOnHumanDecided: decidedHuman.filter((p) => p.vett === "cant_verify").length,
  };
}

export const claimToPred = (c: Pick<Claim, "span" | "type" | "operator" | "value" | "negated" | "modality">): PredClaim => ({ span: c.span, type: c.type, operator: c.operator, value: c.value, negated: c.negated, modality: c.modality });
