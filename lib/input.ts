import { PublicKey } from "@solana/web3.js";
import { z } from "zod";

export const BASE58_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const FIND = /[1-9A-HJ-NP-Za-km-z]{32,44}/g;

/** A real Solana public key: Base58 that decodes to exactly 32 bytes and re-encodes identically. */
export function isSolanaKey(s: string): boolean {
  if (!BASE58_ADDR.test(s)) return false;
  try { const k = new PublicKey(s); return k.toBase58() === s && k.toBytes().length === 32; } catch { return false; }
}
/** Distinct valid keys written in the text, in order of appearance. */
export const addressesIn = (text: string) => [...new Set([...text.matchAll(FIND)].map((m) => m[0]))].filter(isSolanaKey);

export const checkInput = z.object({
  text: z.string().min(20, "TEXT_LENGTH").max(4000, "TEXT_LENGTH"),
  /** A token address, or a pasted link that contains one (only the address is read; the site is never fetched). */
  tokenAddress: z.string().trim().max(400).optional(),
  /** Set after the user has confirmed the token despite other addresses in the text. */
  confirmToken: z.boolean().optional(),
  visibility: z.enum(["public", "unlisted"]).optional(),
  source: z.enum(["web", "telegram"]).default("web"),
});

export type ParsedInput =
  | { ok: true; text: string; token: string; visibility: "public" | "unlisted" }
  | { ok: false; error: "INVALID_ADDRESS" | "TEXT_LENGTH" }
  | { ok: false; error: "AMBIGUOUS_TOKEN"; candidates: string[] };

/**
 * P0-01 + A-14. Blank address → the only valid address in the text. Several different addresses, or an explicit
 * address that differs from one written in the text → AMBIGUOUS_TOKEN with candidates, unless confirmed.
 */
export function parseInput(raw: unknown): ParsedInput {
  const p = checkInput.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues.some((i) => i.path[0] === "tokenAddress") ? "INVALID_ADDRESS" : "TEXT_LENGTH" };
  const inText = addressesIn(p.data.text);
  const given = p.data.tokenAddress || "";
  const visibility = p.data.visibility ?? "public";
  const inGiven = given ? (isSolanaKey(given) ? [given] : addressesIn(given)) : [];
  if (given && inGiven.length > 1) return { ok: false, error: "AMBIGUOUS_TOKEN", candidates: inGiven };
  const explicit = inGiven[0] ?? "";
  if (given) {
    if (!explicit || !isSolanaKey(explicit)) return { ok: false, error: "INVALID_ADDRESS" };
    const others = inText.filter((a) => a !== explicit);
    if (others.length && !p.data.confirmToken) return { ok: false, error: "AMBIGUOUS_TOKEN", candidates: [explicit, ...others] };
    return { ok: true, text: p.data.text, token: explicit, visibility };
  }
  if (inText.length === 0) return { ok: false, error: "INVALID_ADDRESS" };
  if (inText.length > 1) return { ok: false, error: "AMBIGUOUS_TOKEN", candidates: inText };
  return { ok: true, text: p.data.text, token: inText[0], visibility };
}
