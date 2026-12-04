import type { Claim } from "../types";
import { MAX_CLAIMS, validateClaims } from "./validate";

/**
 * Deterministic claim extractor (no LLM, no network, no cost). Every span is the regex match itself,
 * so it is verbatim by construction; validateClaims still re-checks it.
 */
const N = String.raw`(\d{1,3}(?:[,.]\d{3})+|\d+(?:\.\d+)?)`; // 5,000 | 5.5 | 12
const num = (s: string) => Number(/^\d{1,3}([,.]\d{3})+$/.test(s) ? s.replace(/[,.]/g, "") : s);
const mult = (m?: string) => (!m ? 1 : /k/i.test(m) ? 1e3 : /m/i.test(m) ? 1e6 : 1);

type Raw = Omit<Claim, "type"> & { type: Claim["type"]; start: number };

type Made = Pick<Claim, "operator" | "value" | "unit" | "authority">;
const RULES: { type: Claim["type"]; re: RegExp; make: (m: RegExpExecArray) => Made | null }[] = [
  // liquidity locked / burned
  { type: "liquidity_locked", re: /\b(?:(?:LP|liquidity|liq)\s*(?:tokens?\s*)?(?:is\s*|are\s*|has been\s*|have been\s*|was\s*)?(?:100\s*%\s*)?(?:burn(?:ed|t)|lock(?:ed)?)|(?:burn(?:ed|t)|lock(?:ed)?)\s*(?:the\s*)?(?:LP|liquidity))\b(?:\s*(\d+(?:\.\d+)?)\s*%)?/gi,
    make: (m) => ({ operator: ">=", value: m[1] ? Number(m[1]) : 100, unit: "pct", authority: null }) },
  // developer holding: "dev holds 0%", "dev wallet 2%", "team owns <1%", "0% dev", "dev holds nothing"
  { type: "dev_holding", re: new RegExp(String.raw`\b(?:dev|developer|deployer|team|creator)(?:'s)?\s*(?:wallet\s*)?(?:only\s*)?(?:holds?|holding|has|owns?|bag|supply|allocation|tokens)?\s*(?:is\s*|of\s*)?(?:only\s*)?(?:<|under|below|less than|at most|max)?\s*${N}\s*%`, "gi"),
    make: (m) => ({ operator: "<=", value: num(m[1]), unit: "pct", authority: null }) },
  { type: "dev_holding", re: new RegExp(String.raw`(?<![\d.])${N}\s*%\s*(?:dev|developer|team)(?:\s*(?:wallet|holding|allocation|supply|tokens))?\b`, "gi"),
    make: (m) => ({ operator: "<=", value: num(m[1]), unit: "pct", authority: null }) },
  { type: "dev_holding", re: /\b(?:dev|developer|team)\s*(?:wallet\s*)?(?:holds?|has|owns?)\s*(?:nothing|no tokens|zero|none)\b|\bno\s+(?:dev|team)\s+(?:tokens|wallet|allocation|bag)\b/gi,
    make: () => ({ operator: "<=", value: 0, unit: "pct", authority: null }) },
  // authorities
  { type: "authority_revoked", re: /\b(?:mint\s*(?:and|&|\+|\/)\s*freeze|freeze\s*(?:and|&|\+|\/)\s*mint)\s*(?:authorit(?:y|ies)\s*)?(?:are\s*|is\s*)?(?:renounced|revoked|disabled|removed)\b/gi,
    make: () => ({ operator: "is", value: null, unit: "bool", authority: "both" }) },
  { type: "authority_revoked", re: /\b(mint|freeze)\s*(?:authority\s*)?(?:is\s*)?(?:renounced|revoked|disabled|removed)\b|\b(?:renounced|revoked)\s*(mint|freeze)\b|\bno\s+(mint|freeze)(?:\s*authority)?\b/gi,
    make: (m) => ({ operator: "is", value: null, unit: "bool", authority: ((m[1] || m[2] || m[3]).toLowerCase() as "mint" | "freeze") }) },
  { type: "authority_revoked", re: /\b(?:contract\s*|ownership\s*|CA\s*)?(?:renounced|revoked)\b/gi,
    make: () => ({ operator: "is", value: null, unit: "bool", authority: "both" }) },
  // holder count
  { type: "holder_count", re: new RegExp(String.raw`${N}\s*([kKmM])?\s*\+?\s*(?:holders|hodlers)\b`, "g"),
    make: (m) => ({ operator: ">=", value: Math.round(num(m[1]) * mult(m[2])), unit: "count", authority: null }) },
  { type: "holder_count", re: new RegExp(String.raw`\bholders\s*[:=]?\s*(?:over\s*|>\s*)?${N}\s*([kKmM])?\s*\+?`, "gi"),
    make: (m) => ({ operator: ">=", value: Math.round(num(m[1]) * mult(m[2])), unit: "count", authority: null }) },
  // top-10 share
  { type: "top10_share", re: new RegExp(String.raw`\btop\s*-?\s*10\s*(?:holders?\s*|wallets?\s*)?(?:only\s*)?(?:hold|own|have|=|:|at)?\s*(?:only\s*)?(?:<|under|below|less than)?\s*${N}\s*%`, "gi"),
    make: (m) => ({ operator: "<=", value: num(m[1]), unit: "pct", authority: null }) },
];

/** Hype or off-chain topics: listed as Can't verify ("not checkable onchain"). */
const OTHER = /\b(?:CEX|listing|listed|binance|coinbase|bybit|okx|partner(?:ship)?s?|audit(?:ed)?|kyc|doxx?ed|100x|1000x|moon|marketing|influencers?|whales?|team|roadmap|airdrop|staking|utility|presale|safu|safe|legit|gem|pump)\b/i;

export function extractByPatterns(text: string): Claim[] {
  const found: Raw[] = [];
  const taken: [number, number][] = [];
  const overlaps = (s: number, e: number) => taken.some(([a, b]) => s < b && e > a);
  for (const { type, re, make } of RULES) {
    re.lastIndex = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const span = m[0].trim();
      const start = m.index + m[0].indexOf(span);
      if (!span || overlaps(start, start + span.length)) continue;
      const c = make(m);
      if (!c) continue;
      found.push({ ...c, type, span, start });
      taken.push([start, start + span.length]);
    }
  }
  // remaining clauses that make an off-chain / hype claim
  const clause = /[^,.;!?\n]+/g;
  for (let m = clause.exec(text); m; m = clause.exec(text)) {
    const span = m[0].trim();
    const start = m.index + m[0].indexOf(span);
    if (span.length < 4 || !OTHER.test(span) || overlaps(start, start + span.length)) continue;
    found.push({ type: "other", operator: null, value: null, unit: null, authority: null, span, start });
  }
  found.sort((a, b) => a.start - b.start);
  const raw = found.slice(0, MAX_CLAIMS).map(({ start: _s, ...c }) => c);
  return validateClaims({ claims: raw }, text).claims;
}
