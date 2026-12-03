import type { PublicCheck } from "./view";
import { timingSafeEqual } from "node:crypto";

/** Constant-time compare of the webhook secret header (T-13). */
export function secretOk(got: string | null, want: string): boolean {
  if (!got || !want) return false;
  const a = Buffer.from(got), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const USAGE = "Reply to a promotion with /check, or send /check <token address> followed by the promotion text.\nData by Coingecko API";
export const LIMIT_MSG = "Limit reached for this chat (10 checks per hour). Try again later.\nData by Coingecko API";

const ICON = { supported: "✓", contradicted: "×", cant_verify: "?" } as const;
const WORD = { supported: "Supported", contradicted: "Contradicted", cant_verify: "Can’t verify" } as const;

function brief(c: PublicCheck["claims"][number]): string {
  const a = c.actual as Record<string, unknown> | null;
  const first = a ? Object.entries(a).find(([, v]) => v !== null && v !== undefined) : undefined;
  return first ? `${first[0]}: ${String(first[1])}` : c.reason === "OUT_OF_SCOPE" ? "not checkable onchain" : c.reason.toLowerCase().replace(/_/g, " ");
}

/** Compact plain-text card: header, up to 8 claim lines, link, attribution (UI-04). Plain text so promotion text can't inject markup. */
export function renderCard(c: PublicCheck, baseUrl: string): string {
  const shown = c.claims.slice(0, 8);
  const bad = c.claims.filter((x) => x.verdict === "contradicted").length;
  const lines = [`Vett: ${c.claims.length} claim${c.claims.length === 1 ? "" : "s"} checked, ${bad} contradicted`, ""];
  for (const x of shown) lines.push(`${ICON[x.verdict]} ${WORD[x.verdict]} · ${x.span.slice(0, 60)} · ${brief(x)}`);
  if (c.claims.length > shown.length) lines.push(`+${c.claims.length - shown.length} more claims on the web`);
  lines.push("", `${baseUrl}/c/${c.id}`, "Data by Coingecko API · Point-in-time data, not investment advice");
  return lines.join("\n");
}

/** Pulls promotion text and token address from a /check message and its reply target. */
export function parseCommand(msg: { text?: string; reply_to_message?: { text?: string; caption?: string } }): { text: string; token?: string } | null {
  const body = (msg.text ?? "").replace(/^\/check(@\w+)?/i, "").trim();
  const replied = msg.reply_to_message?.text ?? msg.reply_to_message?.caption ?? "";
  const addr = body.match(/^[1-9A-HJ-NP-Za-km-z]{32,44}\b/)?.[0];
  const rest = addr ? body.slice(addr.length).trim() : body;
  const text = replied || rest;
  if (!text) return null;
  return { text: replied || rest || "", token: addr };
}
