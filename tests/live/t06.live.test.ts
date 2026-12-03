// T-06: live integration. Run: npm run test:live (needs network + CoinGecko key via env or proxy).
import { describe, expect, it } from "vitest";
import { collectEvidence } from "@/lib/evidence";
import { writeFileSync } from "node:fs";
import tokens from "./tokens.json";

describe("T-06 live evidence parse", () => {
  it("parses E1-E3 (+E6) and S1 for 5 known tokens", async () => {
    const out: unknown[] = [];
    for (const t of tokens as string[]) {
      const r = await collectEvidence(t, { cg: { key: process.env.CG_PRO_API_KEY ?? "" }, rpcUrl: "https://api.mainnet-beta.solana.com" });
      const e = r.evidence;
      out.push({ token: t, dex: r.dex, pool: r.pool, info: e.info.state, infoData: e.info.state === "ok" ? e.info.data : e.info,
        pool_: e.pool.state === "ok" ? e.pool.data : e.pool, liq: e.liq.state === "ok" ? { n: e.liq.data.events.length } : e.liq, authority: e.authority.state === "ok" ? e.authority.data : e.authority });
      expect(e.info.state).toBe("ok");
      expect(e.pool.state).toBe("ok");
      expect(e.authority.state).toBe("ok");
    }
    writeFileSync("validation/t06-live-2026-12-03.json", JSON.stringify(out, null, 2));
  }, 120_000);
});
