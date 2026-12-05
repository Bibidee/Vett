"use client";
import type { CardContext } from "@/lib/card";
import { venueLine } from "@/lib/present";
import { DistributionBar, PriceChart } from "./Charts";

const money = (v: number | null) =>
  v === null ? "—" : v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${v.toFixed(2)}`;
const price = (v: number | null) => (v === null ? "—" : v >= 1 ? `$${v.toLocaleString("en-US", { maximumFractionDigits: 4 })}` : `$${v.toPrecision(4)}`);

/** Market snapshot at the moment of the check (Coingecko pool + token info + pool OHLCV). Context only; no verdict uses it. */
export function TokenSnapshot({ ctx, token, checkedAt }: { ctx: CardContext; token: string; checkedAt: string }) {
  const ch = ctx.priceChange24hPct;
  return (
    <section className="panel" aria-label="Market snapshot at check time" style={{ marginBottom: 14 }}>
      <div className="panel-head">
        <span className="eyebrow">Token snapshot at check time</span>
        <span className="small mono">{new Date(checkedAt).toUTCString().slice(5, 22)} UTC</span>
      </div>
      <div className="tok">
        <div className="tok-id">
          {ctx.imageUrl ? <img src={ctx.imageUrl} alt="" referrerPolicy="no-referrer" loading="lazy" /> : <span className="tok-ph" aria-hidden>{(ctx.symbol ?? "?").slice(0, 1)}</span>}
          <div>
            <div><span className="tok-name">{ctx.name ?? "Unknown token"}</span>{ctx.symbol && <span className="tok-sym">{"$" + ctx.symbol}</span>}</div>
            <div className="small mono" style={{ marginTop: 6 }}>{token}</div>
            {venueLine(ctx.venue) && <div className="venue">{venueLine(ctx.venue)}</div>}
          </div>
        </div>
        <div className="kpis">
          <div className="kpi"><span>Price</span><b>{price(ctx.priceUsd)} {ch !== null && <span className={ch >= 0 ? "up" : "down"} style={{ fontSize: 12 }}>{ch >= 0 ? "▲" : "▼"} {Math.abs(ch).toFixed(1)}%</span>}</b></div>
          <div className="kpi"><span>{ctx.marketCapUsd !== null ? "Market cap" : "FDV"}</span><b>{money(ctx.marketCapUsd ?? ctx.fdvUsd)}</b></div>
          <div className="kpi"><span>Liquidity</span><b>{money(ctx.liquidityUsd)}</b></div>
          <div className="kpi"><span>Volume 24h</span><b>{money(ctx.volume24hUsd)}</b></div>
          <div className="kpi"><span>Holders</span><b>{ctx.holders?.toLocaleString("en-US") ?? "—"}</b></div>
        </div>
        <div className="snap-grid">
          <div><span className="lbl">Price, last 7 days</span><PriceChart data={ctx.chart} change={ch} /></div>
          {ctx.distribution && (
            <div>
              <span className="lbl">Who holds the supply</span>
              <DistributionBar d={ctx.distribution} />
              <p className="small" style={{ margin: "12px 0 0" }}>Share of total supply by wallet rank, all wallet types included (pools, CEX, treasury).</p>
            </div>
          )}
        </div>
        <p className="small" style={{ margin: 0 }}>On-chain data powered by Coingecko API · snapshot from {ctx.sourcePaths.length} endpoints · context only, not used by any rule.</p>
      </div>
    </section>
  );
}
