import type { PublicCheck } from "./view";
import { shows } from "./present";
import { timingSafeEqual } from "node:crypto";

/** Constant-time compare of the webhook secret header (T-13). */
export function secretOk(got: string | null, want: string): boolean {
  if (!got || !want) return false;
  const a = Buffer.from(got), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const USAGE = "Reply to a promotion with /check, or send /check <token address> followed by the promotion text.\nOn-chain data powered by Coingecko API";
export const LIMIT_MSG = "Limit reached for this chat (10 checks per hour). Try again later.\nOn-chain data powered by Coingecko API";

const ICON = { supported: "✓", contradicted: "×", cant_verify: "?" } as const;
const WORD = { supported: "Supported", contradicted: "Contradicted", cant_verify: "Can’t verify" } as const;

const brief = (c: PublicCheck["claims"][number]) => shows(c);

/** Compact plain-text card: header, up to 8 claim lines, link, attribution (UI-04). Plain text so promotion text can't inject markup. */
export function renderCard(c: PublicCheck, baseUrl: string): string {
  const checkable = c.claims.filter((x) => x.type !== "other");
  const skipped = c.claims.length - checkable.length;
  const shown = checkable.slice(0, 8);
  const bad = checkable.filter((x) => x.verdict === "contradicted").length;
  const lines = checkable.length
    ? [`Vett: ${checkable.length} claim${checkable.length === 1 ? "" : "s"} checked, ${bad} contradicted`, ""]
    : [`Vett: no checkable onchain claims found in this text${skipped ? ` (${skipped} statement${skipped === 1 ? "" : "s"} about price, hype or news are not checkable)` : ""}.`, `Token case file (common promises tested against the data): ${baseUrl}/t/${c.tokenAddress}`];
  for (const x of shown) lines.push(`${ICON[x.verdict]} ${WORD[x.verdict]} · ${x.span.slice(0, 60)} · ${brief(x)}`);
  if (checkable.length > shown.length) lines.push(`+${checkable.length - shown.length} more claims on the web`);
  const at = c.checkedAt ?? c.createdAt;
  lines.push("", `Data read ${at ? new Date(at).toUTCString().slice(5, 22) + " UTC" : "at check time"} · rules v${c.rulesVersion}${c.provenance?.visibility === "unlisted" ? " · unlisted card (link only)" : ""}`);
  lines.push(`${baseUrl}/c/${c.id}`, "On-chain data powered by Coingecko API · Point-in-time data, not investment advice");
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
