import { createHash } from "node:crypto";

const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

/** Normalised text for repost detection: case, URLs, emoji/punctuation and whitespace removed; numbers and % kept. */
export function normalizeText(t: string): string {
  return t.toLowerCase().replace(/https?:\/\/\S+/g, " ").replace(/[^\p{L}\p{N}%$.\s]/gu, " ").replace(/\s+/g, " ").trim();
}
/** Exact fingerprint: identical text for the same token is the same promotion. */
export const exactFingerprint = (text: string, token: string) => sha(`${text.trim()}\n${token}`);
/** Normalised fingerprint: near-identical reposts share it, so the Ledger can count them once. */
export const normFingerprint = (text: string, token: string) => sha(`${normalizeText(text)}\n${token}`);
/** Unlisted submissions never merge with anything (their existence must not leak through deduplication). */
export const privateFingerprint = (checkId: string) => sha(`unlisted:${checkId}`);
