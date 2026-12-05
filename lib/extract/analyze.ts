import type { Claim, ClaimType, Modality, Operator, Subject } from "../types";

/**
 * Deterministic claim analysis shared by both extractors. It never decides a verdict; it only reads the words around a
 * claim so that questions, promises, negations, scope words and operators are not mistaken for factual assertions.
 */

const BASE58 = /[1-9A-HJ-NP-Za-km-z]{32,44}/g;

/** The sentence containing [start, end), and where it sits in the text. */
export function sentenceOf(text: string, start: number, end: number) {
  let s = start; while (s > 0 && !/[.!?\n]/.test(text[s - 1])) s--;
  let e = end; while (e < text.length && !/[.!?\n]/.test(text[e])) e++;
  const terminator = text[e] ?? "";
  return { s, e, sentence: text.slice(s, e), terminator, before: text.slice(s, start), after: text.slice(end, e) };
}

const NEG = /\b(not|never|no longer|isn'?t|aren'?t|wasn'?t|weren'?t|hasn'?t|haven'?t|hadn'?t|didn'?t|doesn'?t|don'?t|won'?t|can'?t|cannot|without|nor|fake)\b/i;
const FUTURE = /\b(will|gonna|going to|soon|shortly|next|target(?:ing)?|aim(?:ing)?|plan(?:s|ned|ning)?|expect(?:ed|ing)?|projected|on (?:the|our) way|road ?to|by (?:tomorrow|tonight|eod|eow|friday|monday|next))\b/i;
const HYPO = /\b(if|would|could|might|imagine|suppose|what if|in case|assuming)\b/i;
const REPORTED = /\b(they say|they claim|claims? that|claimed|so-?called|supposedly|allegedly|rumou?red|apparently|fud says?)\b/i;
const INTERROGATIVE = /^\s*(is|are|was|were|did|does|do|has|have|can|could|will|should|any(?:one)?|who|what|why|how)\b/i;

export function modalityOf(text: string, start: number, end: number): Modality {
  const { sentence, terminator, before, after } = sentenceOf(text, start, end);
  if (terminator === "?" || INTERROGATIVE.test(sentence)) return "question";
  if (REPORTED.test(before)) return "reported";
  if (HYPO.test(before)) return "hypothetical";
  if (FUTURE.test(before) || FUTURE.test(text.slice(start, end)) || /^\s*(soon|next|incoming|loading)\b/i.test(after)) return "future";
  return "asserted";
}

/**
 * Negation that flips the predicate: a negator inside the span or within the three words before it.
 * "No mint authority" / "no dev tokens" are *positive* revocation/zero claims and are handled by the pattern itself,
 * so a span that starts with "no " is not treated as negated.
 */
export function negatedAt(text: string, start: number, end: number): boolean {
  const span = text.slice(start, end);
  if (/^\s*no\s/i.test(span)) return NEG.test(span.replace(/^\s*no\s/i, ""));
  const pre = text.slice(Math.max(0, start - 40), start).split(/\s+/).slice(-4).join(" ");
  const { s } = sentenceOf(text, start, end);
  const preInSentence = start - pre.length >= s ? pre : text.slice(s, start);
  return NEG.test(span) || NEG.test(preInSentence);
}

export function operatorFrom(words: string): Operator | null {
  if (/(>=|≥|\bat least\b|\bminimum\b|\bmin\.?\b|\bor more\b|\d\s*[kKmM]?\s*\+)/i.test(words)) return ">=";
  if (/(<=|≤|\bat most\b|\bmaximum\b|\bmax\.?\b|\bno more than\b|\bor less\b|\bup to\b|\bonly\b|\bjust\b)/i.test(words)) return "<=";
  if (/(>|\bmore than\b|\bover\b|\babove\b|\bexceed(?:s|ing)?\b|\bgreater than\b)/i.test(words)) return ">";
  if (/(<|\bless than\b|\bunder\b|\bbelow\b|\bfewer than\b|\bsub\b)/i.test(words)) return "<";
  if (/(~|≈|\babout\b|\baround\b|\bapprox(?:imately|\.)?\b|\broughly\b|\bnearly\b|\balmost\b)/i.test(words)) return "~";
  if (/(\bexactly\b|\bprecisely\b)/i.test(words)) return "=";
  return null;
}

export function subjectOf(span: string, before: string): Subject | null {
  const w = `${before.split(/\s+/).slice(-4).join(" ")} ${span}`;
  if (/\b(insiders?|whales?|snipers?|bundl\w*)\b/i.test(w)) return "insiders";
  if (/\b(team|devs|developers|founders?|core team|creators|we)\b/i.test(w)) return "team";
  if (/\b(dev|developer|deployer|creator)\b/i.test(w)) return "dev_wallet";
  return null;
}

/** Every number written in the span, with k/m multipliers applied, so a claimed value can be checked against it. */
export function numbersIn(span: string): number[] {
  const out: number[] = [];
  for (const m of span.matchAll(/(\d{1,3}(?:[,]\d{3})+|\d+(?:\.\d+)?)\s*(thousand|million|billion|[kKmMbB](?![a-z]))?/gi)) {
    const raw = m[1].includes(",") ? Number(m[1].replace(/,/g, "")) : Number(m[1]);
    const w = (m[2] ?? "").toLowerCase();
    const mult = !w ? 1 : w === "k" || w === "thousand" ? 1e3 : w === "m" || w === "million" ? 1e6 : 1e9;
    if (Number.isFinite(raw)) out.push(Math.round(raw * mult * 1e6) / 1e6);
  }
  return out;
}

/** Ages written in the span, in hours ("2 hours", "3 days", "an hour", "a week"). */
export function agesIn(span: string): number[] {
  const U: Record<string, number> = { minute: 1 / 60, min: 1 / 60, hour: 1, hr: 1, day: 24, week: 168, month: 720, year: 8760 };
  const out: number[] = [];
  for (const m of span.matchAll(/(\d+(?:\.\d+)?|an?)\s*(minute|min|hour|hr|day|week|month|year)s?\b/gi)) {
    const n = /^an?$/i.test(m[1]) ? 1 : Number(m[1]);
    if (Number.isFinite(n)) out.push(Math.round(n * U[m[2].toLowerCase()] * 1e6) / 1e6);
  }
  return out;
}

/** Wording that points at some *other* token ("the other variant", "the original", "a copy"): never decided for this token. */
const OTHER_TOKEN_WORDS = /\b(?:other|another|different|original|previous|older|sister|twin|clone|copy|fork|rival|competitor)\b[^.!?\n]{0,24}\b(?:variant|version|token|coin|one|copy|fork|ca|contract|project)\b|\bvariants?\b/i;

/** Types whose value is a number that must literally appear in the span. */
const NUMERIC: ClaimType[] = ["holder_count", "top10_share", "dev_holding", "liquidity_lock_duration", "market_cap"];

/**
 * Annotates a claim with what the surrounding words say, and flags it ambiguous when the extracted value is not
 * written in the span or when an operator conflicts with the words.
 */
export function annotate(text: string, c: Claim, token: string | null = null): Claim {
  const start = c.start ?? text.indexOf(c.span);
  const end = start + c.span.length;
  const { sentence, before } = sentenceOf(text, start, end);
  const modality = modalityOf(text, start, end);
  const negated = c.type === "other" ? false : negatedAt(text, start, end);
  const tickers = [...sentence.matchAll(/\$([A-Za-z][A-Za-z0-9]{1,14})\b/g)].map((m) => m[1].toUpperCase());
  const otherAddresses = [...new Set([...sentence.matchAll(BASE58)].map((m) => m[0]))].filter((a) => a !== token);
  let ambiguity: string | null = c.ambiguity ?? null;

  const wordZero = c.value === 0 && /\b(nothing|none|zero|no tokens|any(?:thing)?)\b/i.test(c.span);
  if (c.type !== "other" && NUMERIC.includes(c.type) && c.value !== null && !wordZero) {
    const nums = numbersIn(c.span);
    if (!nums.some((n) => Math.abs(n - (c.value as number)) < 1e-6)) ambiguity ??= `value ${c.value} is not written in “${c.span}”`;
  }
  if (c.type === "token_age" && c.value !== null && !agesIn(c.span).some((h) => Math.abs(h - (c.value as number)) < 1e-3)) ambiguity ??= `age ${c.value} h is not written in “${c.span}”`;
  if (c.type !== "other" && OTHER_TOKEN_WORDS.test(sentence)) ambiguity ??= "the sentence may be about a different token (“other variant”, “original”, “copy”…)";
  const wordOp = operatorFrom(`${before.split(/\s+/).slice(-3).join(" ")} ${c.span}`);
  let operator = c.operator;
  if (wordOp && operator && wordOp !== operator && !(wordOp === "=" && operator === "~")) {
    // The words win when they are explicit (e.g. "more than 2%" can never be an upper bound).
    if ((wordOp === ">" || wordOp === ">=") !== (operator === ">" || operator === ">=")) ambiguity ??= `operator ${operator} conflicts with the wording`;
    operator = wordOp;
  } else if (wordOp && !operator) operator = wordOp;

  const subject = c.type === "dev_holding" ? subjectOf(c.span, before) ?? "dev_wallet" : c.subject ?? null;
  return { ...c, start, end, operator, modality, negated, subject, tickers, otherAddresses, ambiguity };
}
