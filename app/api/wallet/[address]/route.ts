import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { isSolanaKey } from "@/lib/input";
import { SCAN_LIMIT, hashIp, limited } from "@/lib/ratelimit";
import { clientIp, overBudget } from "@/lib/security";
import { store } from "@/lib/services";
import { readWallet } from "@/lib/wallet";

export const maxDuration = 30;

/** Read-only holdings for a public address. No signature, no storage of the address. */
export async function GET(req: Request, ctx: { params: Promise<{ address: string }> }) {
  const { address } = await ctx.params;
  if (!isSolanaKey(address)) return NextResponse.json({ error: "BAD_ADDRESS" }, { status: 400 });
  if (await limited(store(), `scan:${hashIp(clientIp(req))}`, SCAN_LIMIT)) return NextResponse.json({ error: "RATE_LIMITED", retryAfterSec: 1200 }, { status: 429 });
  if (await overBudget(store(), "scans")) return NextResponse.json({ error: "BUDGET", retryAfterSec: 3600 }, { status: 503 });
  const r = await readWallet(address, { rpcUrl: env.dataRpcUrl, cg: { key: env.cgKey, timeoutMs: 6000 } });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 502 });
  return NextResponse.json(r.view, { headers: { "cache-control": "private, max-age=30" } });
}
