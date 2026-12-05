import { NextResponse } from "next/server";
import { SCAN_LIMIT, hashIp, limited } from "@/lib/ratelimit";
import { clientIp, readJson } from "@/lib/security";
import { store } from "@/lib/services";
import { PUBLIC_RPC } from "@/lib/signers";

/**
 * Read-only Solana RPC relay for in-browser receipt verification. Public mainnet RPC refuses browser requests (403),
 * so the browser verifier sends its three read calls here. Only these methods pass; nothing can be sent or signed.
 * The relay forwards bytes unchanged; the hashing and every check still run in the visitor's browser. For a check
 * that trusts no Vett infrastructure, run scripts/verify-receipt.mjs against any RPC.
 */
const ALLOWED = new Set(["getGenesisHash", "getTransaction", "getSignatureStatuses"]);

export async function POST(req: Request, ctx: { params: Promise<{ network: string }> }) {
  const { network } = await ctx.params;
  const upstream = PUBLIC_RPC[network];
  if (!upstream) return NextResponse.json({ error: "UNKNOWN_NETWORK" }, { status: 404 });
  const body = await readJson(req);
  if (!body.ok) return NextResponse.json({ error: "BAD_JSON" }, { status: body.status });
  const b = body.body as { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };
  if (b.jsonrpc !== "2.0" || typeof b.method !== "string" || !ALLOWED.has(b.method) || !Array.isArray(b.params)) return NextResponse.json({ error: "METHOD_NOT_ALLOWED" }, { status: 400 });
  if (await limited(store(), `rpc:${hashIp(clientIp(req))}`, SCAN_LIMIT * 3)) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  try {
    const r = await fetch(upstream, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: b.id ?? 1, method: b.method, params: b.params }), signal: AbortSignal.timeout(8000) });
    return new NextResponse(await r.text(), { status: r.status, headers: { "content-type": "application/json", "cache-control": "no-store", "x-vett-relay": upstream } });
  } catch {
    return NextResponse.json({ error: "UPSTREAM_UNAVAILABLE" }, { status: 502 });
  }
}
