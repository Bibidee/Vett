import { after, NextResponse } from "next/server";
import { newCheckId, runCheck } from "@/lib/check";
import { env } from "@/lib/env";
import { WEB_LIMIT, hashIp, limited } from "@/lib/ratelimit";
import { clientIp, overBudget } from "@/lib/security";
import { deps, store } from "@/lib/services";

export const maxDuration = 60;
const ID_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/** Claim History: a fresh, immutable check of an existing promotion. Earlier checks are never modified. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!ID_RE.test(id)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (await limited(store(), `ip:${hashIp(clientIp(req))}`, WEB_LIMIT)) return NextResponse.json({ error: "RATE_LIMITED", retryAfterSec: 1200 }, { status: 429 });
  if (await overBudget(store(), "checks")) return NextResponse.json({ error: "BUDGET", retryAfterSec: 3600 }, { status: 503 });
  const checkId = newCheckId();
  const r = await store().createRecheck(checkId, id, env.rulesVersion);
  if (!r) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  after(() => runCheck(checkId, deps()));
  return NextResponse.json({ id: checkId, promotionId: id, previousCheckId: r.previousCheckId, status: "pending" }, { status: 201 });
}
