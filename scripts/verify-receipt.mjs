#!/usr/bin/env node
// Independent receipt check: node scripts/verify-receipt.mjs <checkId> [--base https://vett-orcin.vercel.app]
// Fetches the public canonical card and receipt, recomputes SHA-256(JCS(card)) locally, then reads the transaction
// from the public Solana RPC and checks network, success, Memo program, memo, signer registry and commitment.
// Exit code 0 only for a verified receipt. Uses Node's built-in TypeScript type stripping (Node >= 22.18).
import { verifyReceipt } from "../lib/verify.ts";

const [id, ...rest] = process.argv.slice(2);
const base = (rest[rest.indexOf("--base") + 1] && rest.includes("--base")) ? rest[rest.indexOf("--base") + 1] : "https://vett-orcin.vercel.app";
if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(id ?? "")) { console.error("usage: node scripts/verify-receipt.mjs <checkId> [--base URL]"); process.exit(2); }

const get = async (p) => { const r = await fetch(base + p); if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`); return r.json(); };
const { card, cardHash } = await get(`/api/checks/${id}?canonical=1`);
const view = await get(`/api/checks/${id}`);
if (!view.receipt?.signature) { console.log(`No receipt signature yet (status: ${view.receipt?.status ?? "none"}).`); process.exit(1); }
const r = await verifyReceipt({ checkId: id, card, signature: view.receipt.signature, network: view.receipt.network, sealedAt: card.checkedAt });
for (const s of r.steps) console.log(`${s.ok ? "PASS" : "FAIL"}  ${s.name.padEnd(26)} ${s.detail}`);
console.log(`\nstored hash   ${cardHash}\nresult        ${r.status.toUpperCase()}  (${view.receipt.network}, tx ${view.receipt.signature})`);
console.log("A receipt proves the card was not changed after sealing; it does not prove the upstream evidence was correct.");
process.exit(r.status === "finalized" || r.status === "confirmed" ? 0 : 1);
