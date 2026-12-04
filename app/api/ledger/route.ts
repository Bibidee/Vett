import { NextResponse } from "next/server";
import { COHORTS, LEDGER_SCAN_LIMIT, buildLedger, type Cohort } from "@/lib/ledger";
import { store } from "@/lib/services";
import { CLAIM_TYPES, type ClaimType } from "@/lib/types";

/**
 * API-04: Shill Ledger aggregate (public promotions only; unlisted never included). Filters: cohort, from, to, type,
 * rulesVersion, rechecks=1. format=csv exports one row per counted claim with its card link (no personal data).
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const cohort = (q.get("cohort") ?? "all") as Cohort;
  if (!(cohort in COHORTS)) return NextResponse.json({ error: "BAD_COHORT", cohorts: Object.keys(COHORTS) }, { status: 400 });
  const type = q.get("type") as ClaimType | null;
  if (type && !(CLAIM_TYPES as readonly string[]).includes(type)) return NextResponse.json({ error: "BAD_TYPE" }, { status: 400 });
  const rows = await store().ledgerRows(LEDGER_SCAN_LIMIT);
  const opts = { cohort, type: type ?? undefined, from: q.get("from") ?? undefined, to: q.get("to") ?? undefined, rulesVersion: q.get("rulesVersion") ?? undefined, includeRechecks: q.get("rechecks") === "1" };
  const l = buildLedger(rows, opts, rows.length);
  if (q.get("format") === "csv") {
    const kinds = new Set<string>(COHORTS[cohort].kinds);
    const lines = ["check_id,promotion_id,kind,source_kind,token,checked_at,rules_version,claim_type,verdict,reason,span"];
    for (const r of rows) {
      if (!kinds.has(r.sourceKind) || (!opts.includeRechecks && r.kind === "recheck")) continue;
      for (const x of r.card.claims) if (!type || x.type === type)
        lines.push([r.checkId, r.promotionId, r.kind, r.sourceKind, r.card.token, r.card.checkedAt, r.card.rulesVersion, x.type, x.verdict, x.reason, x.span].map((v) => JSON.stringify(String(v ?? ""))).join(","));
    }
    lines.push(`# On-chain data powered by Coingecko API. Point-in-time data, not investment advice. Reposts are NOT collapsed in this row-level export; see the JSON for deduplicated totals.`);
    return new NextResponse(lines.join("\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="vett-ledger-${cohort}.csv"` } });
  }
  return NextResponse.json({ ...l, attribution: "On-chain data powered by Coingecko API", method: "One unit = a promotion's first check; near-identical reposts count once; unlisted checks excluded. See /method and METHODOLOGY.md." }, { headers: { "cache-control": "public, max-age=60" } });
}
