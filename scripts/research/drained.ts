// Reproduces RESEARCH.md Finding 3: for each pool, read Coingecko's pool + removal events, then confirm every removal
// transaction independently on Solana mainnet RPC (success, block time). Output: research/drained-pools-<date>.json
// Run: CG_PRO_API_KEY=... npx tsx scripts/research/drained.ts <pool> [<pool> ...]
import { writeFileSync } from "node:fs";

const KEY = process.env.CG_PRO_API_KEY ?? "";
const CG = "https://pro-api.coingecko.com/api/v3/onchain/networks/solana";
const RPC = "https://api.mainnet-beta.solana.com";
const cg = async (p: string) => (await fetch(CG + p, { headers: { "x-cg-pro-api-key": KEY } })).json();
async function rpc(method: string, params: unknown[]) {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await r.json()).result;
}

const out = [];
for (const pool of process.argv.slice(2)) {
  const p = (await cg(`/pools/${pool}`)).data;
  const ev = await cg(`/pools/${pool}/liquidity_events?kind=remove&per_page=50`);
  const removals = [];
  for (const e of ev.data ?? []) {
    const a = e.attributes;
    await new Promise((r) => setTimeout(r, 400));
    const tx = await rpc("getTransaction", [a.tx_hash, { encoding: "json", maxSupportedTransactionVersion: 0, commitment: "finalized" }]);
    removals.push({
      txHash: a.tx_hash, solscan: `https://solscan.io/tx/${a.tx_hash}`, cgBlockTime: a.block_timestamp, cgVolumeUsd: Number(a.volume_in_usd), cgFrom: a.tx_from_address,
      rpcFound: Boolean(tx), rpcSuccess: tx ? tx.meta?.err === null : null, rpcBlockTime: tx?.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null, rpcSlot: tx?.slot ?? null,
    });
  }
  out.push({
    pool, geckoterminal: `https://www.geckoterminal.com/solana/pools/${pool}`, readAt: new Date().toISOString(), name: p.attributes.name, dex: p.relationships?.dex?.data?.id,
    baseToken: String(p.relationships?.base_token?.data?.id ?? "").replace(/^solana_/, ""), poolCreatedAt: p.attributes.pool_created_at,
    reserveUsd: Number(p.attributes.reserve_in_usd), lockedLiquidityPct: p.attributes.locked_liquidity_percentage === null ? null : Number(p.attributes.locked_liquidity_percentage),
    removalEvents: removals.length, moreEvents: ev.meta?.next_cursor != null, removals,
  });
}
const f = `research/drained-pools-${new Date().toISOString().slice(0, 10)}.json`;
writeFileSync(f, JSON.stringify({ note: "Finding 3 reproduction. Coingecko values as read at readAt; removal transactions confirmed on Solana mainnet RPC. On-chain data powered by Coingecko API.", pools: out }, null, 2));
console.log(f);
for (const o of out) {
  const rs = o.removals.map((r) => `$${Math.round(r.cgVolumeUsd)} ${r.cgBlockTime} rpc:${r.rpcFound ? (r.rpcSuccess ? "success" : "FAILED") : "not found"} ${r.rpcBlockTime}`).join(" | ");
  console.log(o.name, `reserve $${o.reserveUsd}`, `locked ${o.lockedLiquidityPct}%`, `removals ${o.removalEvents}`, rs);
}
