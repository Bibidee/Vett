import type { Claim, ClaimType } from "../types";
import { annotate } from "./analyze";
import { normalize } from "./normalize";
import { MAX_CLAIMS, validateClaims } from "./validate";

/**
 * Deterministic claim extractor (no LLM, no network). Spans are regex matches, so they are verbatim by construction.
 * Each match is then annotated (modality, negation, operator, scope) and normalised into an explicit proposition.
 */
const N = String.raw`(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)`;
const num = (s: string) => Number(s.replace(/,/g, ""));
const mult = (m?: string) => { const w = (m ?? "").toLowerCase(); return !w ? 1 : w === "k" || w === "thousand" ? 1e3 : w === "m" || w === "million" ? 1e6 : w === "b" || w === "billion" ? 1e9 : 1; };
const AGEU: Record<string, number> = { minute: 1 / 60, min: 1 / 60, hour: 1, hr: 1, day: 24, week: 168, month: 720 };
const LP = String.raw`(?:LP|liquidity|liq)`;
const BE = String.raw`(?:is\s+|are\s+|has\s+been\s+|have\s+been\s+|was\s+|were\s+|got\s+)?`;
const CMP = String.raw`(?:only\s+|just\s+)?(?:<|>|≤|≥|under|below|less\s+than|fewer\s+than|more\s+than|over|above|at\s+most|at\s+least|max|min|about|around|~|approx\.?|roughly|nearly)?\s*`;

type Made = Pick<Claim, "operator" | "value" | "unit" | "authority"> & { inherentNeg?: boolean };
interface Rule { type: ClaimType; re: RegExp; make: (m: RegExpExecArray) => Made | null }

const RULES: Rule[] = [
  // liquidity: burned (not the same as locked)
  { type: "liquidity_burned", re: new RegExp(String.raw`\b${LP}\s*(?:tokens?\s+)?${BE}(?:not\s+)?(?:100\s*%\s*)?burn(?:ed|t)\b|\b(?:100\s*%\s*)?burn(?:ed|t)\s+(?:the\s+|all\s+)?${LP}\b`, "gi"),
    make: () => ({ operator: "is", value: null, unit: "bool", authority: null }) },
  { type: "liquidity_permanent", re: new RegExp(String.raw`\b${LP}\s*${BE}(?:locked\s+)?(?:forever|permanently|for\s+life)\b|\bpermanent(?:ly)?\s+locked(?:\s+${LP})?\b`, "gi"),
    make: () => ({ operator: "is", value: null, unit: "bool", authority: null }) },
  { type: "liquidity_lock_duration", re: new RegExp(String.raw`\b${LP}\s*${BE}locked\s+(?:for\s+)?${N}\s*(days?|weeks?|months?|years?)\b`, "gi"),
    make: (m) => { const k = /week/i.test(m[2]) ? 7 : /month/i.test(m[2]) ? 30 : /year/i.test(m[2]) ? 365 : 1; return { operator: ">=", value: num(m[1]) * k, unit: "days", authority: null }; } },
  { type: "liquidity_no_removal", re: new RegExp(String.raw`\b(?:no|zero|never\s+any)\s+${LP}\s+(?:removed|pulled|removals?|withdrawn|withdrawals?)\b|\b${LP}\s+(?:was\s+|has\s+)?never\s+(?:been\s+)?(?:removed|pulled|touched)\b`, "gi"),
    make: () => ({ operator: "is", value: null, unit: "bool", authority: null, inherentNeg: true }) },
  // liquidity: locked percentage
  { type: "liquidity_locked", re: new RegExp(String.raw`(?<![\d.])${N}\s*%\s*(?:of\s+)?(?:the\s+)?${LP}\s+${BE}locked\b`, "gi"),
    make: (m) => ({ operator: null, value: num(m[1]), unit: "pct", authority: null }) },
  { type: "liquidity_locked", re: new RegExp(String.raw`\b${LP}\s*(?:tokens?\s+)?${BE}(?:not\s+)?locked\b(?:\s*(?:at\s+)?${N}\s*%)?|\blocked\s+(?:the\s+)?${LP}\b`, "gi"),
    make: (m) => ({ operator: null, value: m[1] ? num(m[1]) : null, unit: "pct", authority: null }) },
  // developer / team holding
  { type: "dev_holding", re: new RegExp(String.raw`\b(?:dev|developer|deployer|creator|team|devs|insiders?)(?:'s)?\s*(?:wallet\s*)?(?:only\s+)?(?:holds?|holding|has|owns?|bag|supply|allocation|tokens)?\s*(?:is\s*|of\s*)?${CMP}${N}\s*%`, "gi"),
    make: (m) => ({ operator: null, value: num(m[1]), unit: "pct", authority: null }) },
  { type: "dev_holding", re: new RegExp(String.raw`(?<![\d.])${N}\s*%\s*(?:dev|developer|team)(?:\s*(?:wallet|holding|allocation|supply|tokens))?\b`, "gi"),
    make: (m) => ({ operator: null, value: num(m[1]), unit: "pct", authority: null }) },
  { type: "dev_holding", re: /\b(?:dev|developer|team)\s*(?:wallet\s*)?(?:holds?|has|owns?)\s*(?:nothing|no tokens|zero|none)\b|\b(?:dev|developer|team)\s+(?:does\s*n[o']t|doesn'?t|do\s*n[o']t|don'?t)\s+(?:hold|own)\s+any(?:thing)?\b|\bno\s+(?:dev|team)\s+(?:tokens|wallet|allocation|bag)\b/gi,
    make: () => ({ operator: "<=", value: 0, unit: "pct", authority: null, inherentNeg: true }) },
  // authorities
  { type: "authority_revoked", re: /\b(?:mint\s*(?:and|&|\+|\/)\s*freeze|freeze\s*(?:and|&|\+|\/)\s*mint)\s*(?:authorit(?:y|ies)\s*)?(?:are\s*|is\s*|have\s+been\s*|has\s+been\s*)?(?:not\s+)?(?:renounced|revoked|disabled|removed)\b/gi,
    make: () => ({ operator: "is", value: null, unit: "bool", authority: "both" }) },
  { type: "authority_revoked", re: /\b(mint|freeze)\s*(?:authority\s*)?(?:is\s*|has\s+been\s*)?(?:not\s+)?(?:renounced|revoked|disabled|removed)\b|\b(?:renounced|revoked)\s*(mint|freeze)\b|\bno\s+(mint|freeze)(?:\s*authority)?\b/gi,
    make: (m) => ({ operator: "is", value: null, unit: "bool", authority: (m[1] || m[2] || m[3]).toLowerCase() as "mint" | "freeze" }) },
  { type: "authority_revoked", re: /\b(?:contract\s+|ownership\s+|CA\s+|fully\s+)?(?:renounced|revoked)\b/gi,
    make: () => ({ operator: "is", value: null, unit: "bool", authority: "both" }) },
  // holder count
  { type: "holder_count", re: new RegExp(String.raw`${CMP}${N}\s*([kKmM](?![a-z]))?\s*\+?\s*(?:holders|hodlers)\b`, "gi"),
    make: (m) => ({ operator: null, value: Math.round(num(m[1]) * mult(m[2])), unit: "count", authority: null }) },
  { type: "holder_count", re: new RegExp(String.raw`\bholders\s*[:=]?\s*${CMP}${N}\s*([kKmM](?![a-z]))?\s*\+?`, "gi"),
    make: (m) => ({ operator: null, value: Math.round(num(m[1]) * mult(m[2])), unit: "count", authority: null }) },
  // market cap / FDV (a bare amount without one of these words is not a market-cap claim)
  { type: "market_cap", re: new RegExp(String.raw`\b(?:market\s*cap(?:italization)?|m\.?cap|mc|fdv|valuation)\b\s*(?:is\s+|of\s+|at\s+|hit\s+|hits\s+|reached\s+|reaches\s+|now\s+|just\s+|already\s+|=\s*|:\s*)*${CMP}\$?\s*${N}\s*(thousand|million|billion|[kKmMbB](?![a-z]))?`, "gi"),
    make: (m) => ({ operator: null, value: Math.round(num(m[1]) * mult(m[2])), unit: "usd", authority: null }) },
  { type: "market_cap", re: new RegExp(String.raw`${CMP}\$\s*${N}\s*(thousand|million|billion|[kKmMbB](?![a-z]))?\s*(?:market\s*cap(?:italization)?|m\.?cap|mc|fdv)\b`, "gi"),
    make: (m) => ({ operator: null, value: Math.round(num(m[1]) * mult(m[2])), unit: "usd", authority: null }) },
  // token age
  { type: "token_age", re: new RegExp(String.raw`\b(?:launched|created|deployed|started|born|went\s+live)\s+(?:just\s+|only\s+)?(?:about\s+|around\s+|roughly\s+)?${N}\s*(minutes?|mins?|hours?|hrs?|days?|weeks?|months?)\s+ago\b`, "gi"),
    make: (m) => ({ operator: "~", value: Math.round(num(m[1]) * AGEU[m[2].toLowerCase().replace(/s$/, "")] * 1e4) / 1e4, unit: "hours", authority: null }) },
  { type: "token_age", re: new RegExp(String.raw`${CMP}${N}\s*(minutes?|mins?|hours?|hrs?|days?|weeks?|months?)\s+old\b`, "gi"),
    make: (m) => ({ operator: null, value: Math.round(num(m[1]) * AGEU[m[2].toLowerCase().replace(/s$/, "")] * 1e4) / 1e4, unit: "hours", authority: null }) },
  // launchpad graduation
  { type: "graduated", re: /\b(?:graduat(?:ed|es|ing)|migrat(?:ed|es|ing)|bonded|bonding\s+curve\s+(?:is\s+)?(?:complete(?:d)?|filled|done))\b/gi,
    make: () => ({ operator: "is", value: null, unit: "bool", authority: null }) },
  // top-10 share
  { type: "top10_share", re: new RegExp(String.raw`\btop\s*-?\s*10\s*(?:holders?\s*|wallets?\s*)?(?:only\s+)?(?:hold|own|have|=|:|at)?\s*${CMP}${N}\s*%`, "gi"),
    make: (m) => ({ operator: null, value: num(m[1]), unit: "pct", authority: null }) },
];

/** Hype or off-chain topics: listed as Can't verify ("not checkable onchain"). */
const OTHER = /\b(?:CEX|listing|listed|binance|coinbase|bybit|okx|partner(?:ship)?s?|audit(?:ed)?|kyc|doxx?ed|100x|1000x|moon|marketing|influencers?|whales?|team|roadmap|airdrop|staking|utility|presale|safu|safe|legit|gem|pump)\b/i;

export function extractByPatterns(text: string, token: string | null = null): Claim[] {
  const found: (Claim & { start: number })[] = [];
  const taken: [number, number][] = [];
  const overlaps = (s: number, e: number) => taken.some(([a, b]) => s < b && e > a);
  for (const { type, re, make } of RULES) {
    re.lastIndex = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const span = m[0].trim();
      const start = m.index + m[0].indexOf(span);
      if (!span || overlaps(start, start + span.length)) continue;
      const made = make(m);
      if (!made) continue;
      const { inherentNeg, ...c } = made;
      let claim = annotate(text, { ...c, type, span, start, end: start + span.length }, token);
      if (inherentNeg) claim = { ...claim, negated: false }; // "no LP removed", "dev holds nothing": negative by construction
      found.push({ ...claim, start });
      taken.push([start, start + span.length]);
    }
  }
  const clause = /[^,.;!?\n]+/g;
  for (let m = clause.exec(text); m; m = clause.exec(text)) {
    const span = m[0].trim();
    const start = m.index + m[0].indexOf(span);
    if (span.length < 4 || !OTHER.test(span) || overlaps(start, start + span.length)) continue;
    found.push({ type: "other", operator: null, value: null, unit: null, authority: null, span, start, end: start + span.length, modality: "asserted", negated: false });
  }
  found.sort((a, b) => a.start - b.start);
  return validateClaims({ claims: found.slice(0, MAX_CLAIMS) }, text).claims.map(normalize);
}
