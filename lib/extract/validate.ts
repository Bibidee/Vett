import { z } from "zod";
import { CLAIM_TYPES, type Claim } from "../types";

export const MAX_CLAIMS = 12;

const rawClaim = z.object({
  type: z.string(),
  operator: z.enum([">", ">=", "<", "<=", "=", "~", "is"]).nullish(),
  value: z.number().finite().nullish(),
  unit: z.enum(["pct", "count", "bool", "days", "usd", "hours"]).nullish(),
  authority: z.enum(["mint", "freeze", "both"]).nullish(),
  span: z.string().min(1).max(400),
  start: z.number().int().nonnegative().optional(),
  end: z.number().int().nonnegative().optional(),
  negated: z.boolean().optional(),
  modality: z.enum(["asserted", "question", "future", "hypothetical", "reported"]).optional(),
  subject: z.enum(["dev_wallet", "team", "insiders"]).nullish(),
  tickers: z.array(z.string().max(16)).max(10).optional(),
  otherAddresses: z.array(z.string().max(44)).max(10).optional(),
  ambiguity: z.string().max(200).nullish(),
  proposition: z.string().max(200).optional(),
});
export const rawClaimsSchema = z.object({ claims: z.array(z.unknown()).max(64) });

/**
 * Schema-check, normalise unknown types to `other`, enforce verbatim spans with correct offsets, cap at 12.
 * Offsets are recomputed from the text when absent or wrong, so they always point at the exact span.
 */
export function validateClaims(raw: unknown, text: string): { claims: Claim[]; dropped: number } {
  const parsed = rawClaimsSchema.safeParse(raw);
  if (!parsed.success) throw new Error("SCHEMA_INVALID");
  const out: Claim[] = [];
  let dropped = 0;
  for (const item of parsed.data.claims) {
    const c = rawClaim.safeParse(item);
    if (!c.success) { dropped++; continue; }
    const d = c.data;
    let start = d.start;
    if (start === undefined || text.slice(start, start + d.span.length) !== d.span) start = text.indexOf(d.span);
    if (start < 0) { dropped++; continue; } // verbatim span rule (INV-01)
    const type = (CLAIM_TYPES as readonly string[]).includes(d.type) ? (d.type as Claim["type"]) : "other";
    if (type === "other" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(d.span.trim())) { dropped++; continue; } // a bare address is not a statement
    out.push({
      type, operator: d.operator ?? null, value: d.value ?? null, unit: d.unit ?? null, authority: d.authority ?? null,
      span: d.span, start, end: start + d.span.length,
      negated: d.negated ?? false, modality: d.modality ?? "asserted", subject: d.subject ?? null,
      tickers: d.tickers ?? [], otherAddresses: d.otherAddresses ?? [], ambiguity: d.ambiguity ?? null,
      ...(d.proposition ? { proposition: d.proposition } : {}),
    });
    if (out.length >= MAX_CLAIMS) break;
  }
  return { claims: out, dropped };
}
