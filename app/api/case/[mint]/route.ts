import { NextResponse } from "next/server";
import { caseFacts, caseLines } from "@/lib/casefile";
import { env } from "@/lib/env";
import { UnsupportedToken, collectEvidence, isQuoteToken } from "@/lib/evidence";
import { isSolanaKey } from "@/lib/input";
import { SCAN_LIMIT, hashIp, limited } from "@/lib/ratelimit";
import { RULESET_VERSION } from "@/lib/rules";
import { clientIp, overBudget } from "@/lib/security";
import { store } from "@/lib/services";

export const maxDuration = 30;

/** A token's case file: the common promises tested by the rules, plus the facts. Unsealed; not in the Ledger. */
export async function GET(req: Request, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  if (!isSolanaKey(mint)) return NextResponse.json({ error: "BAD_ADDRESS" }, { status: 400 });
  if (isQuoteToken(mint)) return NextResponse.json({ error: "UNSUPPORTED_TOKEN" }, { status: 400 });
  if (await limited(store(), `scan:${hashIp(clientIp(req))}`, SCAN_LIMIT)) return NextResponse.json({ error: "RATE_LIMITED", retryAfterSec: 1200 }, { status: 429 });
  if (await overBudget(store(), "scans")) return NextResponse.json({ error: "BUDGET", retryAfterSec: 3600 }, { status: 503 });
  try {
    const { evidence } = await collectEvidence(mint, { cg: { key: env.cgKey, timeoutMs: 6000 }, rpcUrl: env.dataRpcUrl });
    return NextResponse.json({ mint, rulesVersion: RULESET_VERSION, facts: caseFacts(evidence), lines: caseLines(evidence) }, { headers: { "cache-control": "public, s-maxage=120, stale-while-revalidate=300" } });
  } catch (e) {
    if (e instanceof UnsupportedToken) return NextResponse.json({ error: "UNSUPPORTED_TOKEN" }, { status: 400 });
    console.error(JSON.stringify({ stage: "case", level: "error", err: String(e) }));
    return NextResponse.json({ error: "UNAVAILABLE" }, { status: 502 });
  }
}
