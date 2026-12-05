import type { PublicCheck } from "./view";
import { ICON as PICON, REASONS, WORD as PWORD, shows, short, venueLine } from "./present";
import { addressesIn } from "./input";
import type { CaseFacts, CaseLine } from "./casefile";
import { timingSafeEqual } from "node:crypto";

/** Constant-time compare of the webhook secret header (T-13). */
export function secretOk(got: string | null, want: string): boolean {
  if (!got || !want) return false;
  const a = Buffer.from(got), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const USAGE = "Reply to a promotion with /check, or send /check followed by the promotion text. Send /check <token address> on its own for the token's case file.\nOn-chain data powered by Coingecko API";
export const LIMIT_MSG = "Limit reached for this chat (10 checks per hour). Try again later.\nOn-chain data powered by Coingecko API";

const ICON = { supported: "✓", contradicted: "×", cant_verify: "?" } as const;
const WORD = { supported: "Supported", contradicted: "Contradicted", cant_verify: "Can’t verify" } as const;

/** A Can't verify line says why ("Between rule thresholds", "Pool list may be incomplete"…), so a number next to it is never a puzzle. */
const why = (verdict: string, reason: string) => (verdict === "cant_verify" ? ` (${REASONS[reason] ?? reason})` : "");
const brief = (c: PublicCheck["claims"][number]) => `${shows(c)}${why(c.verdict, c.reason)}`;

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

/**
 * Pulls promotion text and token address from a /check message and its reply target. When there is no promotion text, only
 * an address or a link (`/check <address>`, `/check <pump.fun link>`, or /check replying to a bare address), the result is
 * `addressOnly` with the addresses found: the bot answers with the token's case file instead of a usage line.
 */
export function parseCommand(msg: { text?: string; reply_to_message?: { text?: string; caption?: string } }): { text: string; token?: string; addressOnly?: boolean; addresses?: string[] } | null {
  const body = (msg.text ?? "").replace(/^\/check(@\w+)?/i, "").trim();
  const replied = msg.reply_to_message?.text ?? msg.reply_to_message?.caption ?? "";
  const addr = body.match(/^[1-9A-HJ-NP-Za-km-z]{32,44}\b/)?.[0];
  const rest = addr ? body.slice(addr.length).trim() : body;
  const text = replied || rest;
  const source = [body, replied].join(" ");
  const bare = (replied || rest).replace(/https?:\/\/\S+/g, " ").replace(/[1-9A-HJ-NP-Za-km-z]{32,44}/g, " ").replace(/[^\p{L}\p{N}$]+/gu, "");
  if (!text || bare.length < 4) {
    const addresses = addressesIn(source);
    return addresses.length ? { text: "", addressOnly: true, addresses, token: addr } : null;
  }
  return { text: replied || rest || "", token: addr };
}

const money = (n: number | null) => (n === null ? "—" : n > 0 && n < 0.01 ? "< $0.01" : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(2)}`);

/** Plain-text case file for `/check <address>`: the seven common promises tested against the data, with the facts and a link. */
export function renderCaseFile(token: string, f: CaseFacts, lines: CaseLine[], rulesVersion: string, baseUrl: string): string {
  const name = f.symbol ? `$${f.symbol}` : short(token, 6);
  const out = [
    `Vett case file: ${name}${f.name && f.name !== f.symbol ? ` (${f.name})` : ""}`,
    "No promotion text was given, so these are the seven promises most promotions make, tested against the token's data. They are not claims anyone made about it.",
    "",
  ];
  for (const l of lines) out.push(`${PICON[l.result.verdict]} ${PWORD[l.result.verdict]} · ${l.says} · ${shows({ actual: l.result.actual, reason: l.result.reason } as never)}${why(l.result.verdict, l.result.reason)}`);
  out.push("", `Market cap/FDV ${money(f.marketCapUsd ?? f.fdvUsd)} · Liquidity ${money(f.listedReserveUsd)} · Holders ${f.holders === null ? "—" : f.holders.toLocaleString("en-US")}`);
  const venue = venueLine(f.venue); if (venue) out.push(venue);
  out.push(`Data read ${new Date(f.readAt).toUTCString().slice(5, 22)} UTC · rules v${rulesVersion}`, `${baseUrl}/t/${token}`, "On-chain data powered by Coingecko API · Point-in-time data, not investment advice");
  return out.join("\n");
}
