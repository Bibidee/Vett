import { z } from "zod";

export const BASE58_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const FIND = /[1-9A-HJ-NP-Za-km-z]{32,44}/;

export const checkInput = z.object({
  text: z.string().min(20, "TEXT_LENGTH").max(4000, "TEXT_LENGTH"),
  tokenAddress: z.string().trim().optional(),
  source: z.enum(["web", "telegram"]).default("web"),
});

export type ParsedInput = { ok: true; text: string; token: string } | { ok: false; error: "INVALID_ADDRESS" | "TEXT_LENGTH" };

/** P0-01: blank address -> first base58 match in the text. */
export function parseInput(raw: unknown): ParsedInput {
  const p = checkInput.safeParse(raw);
  if (!p.success) return { ok: false, error: "TEXT_LENGTH" };
  const addr = p.data.tokenAddress || p.data.text.match(FIND)?.[0] || "";
  if (!BASE58_ADDR.test(addr)) return { ok: false, error: "INVALID_ADDRESS" };
  return { ok: true, text: p.data.text, token: addr };
}
