import { after } from "next/server";
import { NextResponse } from "next/server";
import { newCheckId, runCheck } from "@/lib/check";
import { env } from "@/lib/env";
import { isQuoteToken } from "@/lib/evidence";
import { parseInput } from "@/lib/input";
import { WEB_LIMIT, hashIp, limited } from "@/lib/ratelimit";
import { deps, store } from "@/lib/services";

export const maxDuration = 60;

export async function POST(req: Request) {
  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "TEXT_LENGTH" }, { status: 400 }); }
  const p = parseInput(body);
  if (!p.ok) return NextResponse.json(p.error === "AMBIGUOUS_TOKEN" ? { error: p.error, candidates: p.candidates } : { error: p.error }, { status: 400 });
  if (isQuoteToken(p.token)) return NextResponse.json({ error: "UNSUPPORTED_TOKEN" }, { status: 400 });

  const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  if (await limited(store(), `ip:${hashIp(ip)}`, WEB_LIMIT)) {
    return NextResponse.json({ error: "RATE_LIMITED", retryAfterSec: 1200 }, { status: 429 });
  }
  const id = newCheckId();
  await store().createCheck({ id, source: "web", inputText: p.text, tokenAddress: p.token, rulesVersion: env.rulesVersion });
  after(() => runCheck(id, deps())); // keeps running after the response (function timeout 60s)
  return NextResponse.json({ id, status: "pending" }, { status: 201 });
}
