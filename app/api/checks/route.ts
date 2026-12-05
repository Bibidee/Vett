import { after, NextResponse } from "next/server";
import { z } from "zod";
import { newCheckId, runCheck } from "@/lib/check";
import { env } from "@/lib/env";
import { isQuoteToken } from "@/lib/evidence";
import { parseAndResolve } from "@/lib/resolve";
import { WEB_LIMIT, hashIp, limited } from "@/lib/ratelimit";
import { clientIp, isAdmin, overBudget, readJson } from "@/lib/security";
import { deps, store } from "@/lib/services";
import type { SourceKind } from "@/lib/store";

export const maxDuration = 60;

/** Provenance fields only an operator may set (labelling founder tests, importing collected public promotions). */
const adminFields = z.object({
  sourceKind: z.enum(["collected_public", "founder_test", "synthetic", "demo"]).optional(),
  sourceUrl: z.string().url().max(500).optional(),
  platform: z.string().max(40).optional(),
  externalId: z.string().max(120).optional(),
  publishedAt: z.string().datetime().optional(),
  collectedAt: z.string().datetime().optional(),
});

export async function POST(req: Request) {
  const body = await readJson(req);
  if (!body.ok) return NextResponse.json({ error: body.status === 413 ? "TOO_LARGE" : "BAD_JSON" }, { status: body.status });
  const p = await parseAndResolve(body.body);
  if (!p.ok) return NextResponse.json(p.error === "AMBIGUOUS_TOKEN" ? { error: p.error, candidates: p.candidates } : { error: p.error }, { status: 400 });
  if (isQuoteToken(p.token)) return NextResponse.json({ error: "UNSUPPORTED_TOKEN" }, { status: 400 });

  const admin = isAdmin(req);
  const prov = admin ? adminFields.safeParse(body.body) : null;
  if (admin && !prov?.success) return NextResponse.json({ error: "BAD_PROVENANCE" }, { status: 400 });
  if (!admin && await limited(store(), `ip:${hashIp(clientIp(req))}`, WEB_LIMIT)) {
    return NextResponse.json({ error: "RATE_LIMITED", retryAfterSec: 1200 }, { status: 429 });
  }
  if (await overBudget(store(), "checks")) return NextResponse.json({ error: "BUDGET", retryAfterSec: 3600 }, { status: 503 });

  const a = prov?.success ? prov.data : {};
  const id = newCheckId();
  const created = await store().createCheck(id, {
    text: p.text, token: p.token, source: "web", visibility: p.visibility,
    sourceKind: (a.sourceKind ?? "user_web") as SourceKind,
    sourceUrl: a.sourceUrl ?? null, platform: a.platform ?? null, externalId: a.externalId ?? null, publishedAt: a.publishedAt ?? null, collectedAt: a.collectedAt ?? null,
  }, env.rulesVersion);
  after(() => runCheck(id, deps())); // keeps running after the response (function timeout 60s)
  return NextResponse.json({ id, status: "pending", promotionId: created.promotionId, kind: created.kind, token: p.token, resolvedFromPool: p.resolvedFrom ?? null }, { status: 201 });
}
