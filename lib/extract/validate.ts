import { z } from "zod";
import { CLAIM_TYPES, type Claim } from "../types";

export const MAX_CLAIMS = 12;

const rawClaim = z.object({
  type: z.string(),
  operator: z.enum([">=", "<=", "=", "is"]).nullish(),
  value: z.number().finite().nullish(),
  unit: z.enum(["pct", "count", "bool"]).nullish(),
  authority: z.enum(["mint", "freeze", "both"]).nullish(),
  span: z.string().min(1),
});
export const rawClaimsSchema = z.object({ claims: z.array(z.unknown()).max(64) });

/** Schema-check, normalise unknown types to `other`, enforce verbatim spans, cap at 12. */
export function validateClaims(raw: unknown, text: string): { claims: Claim[]; dropped: number } {
  const parsed = rawClaimsSchema.safeParse(raw);
  if (!parsed.success) throw new Error("SCHEMA_INVALID");
  const out: Claim[] = [];
  let dropped = 0;
  for (const item of parsed.data.claims) {
    const c = rawClaim.safeParse(item);
    if (!c.success) { dropped++; continue; }
    const d = c.data;
    if (!text.includes(d.span)) { dropped++; continue; } // verbatim span rule (INV-01)
    const type = (CLAIM_TYPES as readonly string[]).includes(d.type) ? (d.type as Claim["type"]) : "other";
    out.push({
      type,
      operator: d.operator ?? null,
      value: d.value ?? null,
      unit: d.unit ?? null,
      authority: d.authority ?? null,
      span: d.span,
    });
    if (out.length >= MAX_CLAIMS) break;
  }
  return { claims: out, dropped };
}
