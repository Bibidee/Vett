import { ImageResponse } from "next/og";
import { Bars, OG, OG_SIZE, ogFont } from "@/lib/og";
import { store } from "@/lib/services";

export const alt = "Vett check card";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = /^[0-9A-HJKMNP-TV-Z]{26}$/.test(id) ? await store().getCheck(id).catch(() => null) : null;
  const claims = (c?.card?.claims ?? []).filter((x) => x.type !== "other");
  const n = { supported: 0, contradicted: 0, cant_verify: 0 };
  claims.forEach((x) => n[x.verdict]++);
  const rows = claims.slice(0, 4);
  const col = { supported: OG.ok, contradicted: OG.bad, cant_verify: OG.cv } as const;
  const word = { supported: "SUPPORTED", contradicted: "CONTRADICTED", cant_verify: "CAN’T VERIFY" } as const;
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: 60, background: OG.bg, color: OG.text, fontFamily: "Serif" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 40 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}><Bars />Vett</div>
        <div style={{ display: "flex", gap: 22, fontSize: 28 }}>
          <span style={{ color: OG.ok }}>{n.supported} supported</span><span style={{ color: OG.bad }}>{n.contradicted} contradicted</span><span style={{ color: OG.cv }}>{n.cant_verify} can’t verify</span>
        </div>
      </div>
      <div style={{ display: "flex", fontSize: 62, lineHeight: 1.05, marginTop: 34 }}>
        {claims.length ? `${n.contradicted} of ${claims.length} claims contradicted by onchain data` : "Vett check"}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 34 }}>
        {rows.map((r, i) => (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 30, borderTop: "1px solid #22252b", paddingTop: 12 }}>
            <span style={{ display: "flex" }}>“{r.span.slice(0, 44)}”</span>
            <span style={{ display: "flex", color: col[r.verdict], fontSize: 22, border: `2px solid ${col[r.verdict]}`, padding: "6px 10px", borderRadius: 6 }}>{word[r.verdict]}</span>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", marginTop: "auto", fontSize: 22, color: OG.mid }}>On-chain data powered by Coingecko API · point-in-time data, not investment advice</div>
    </div>,
    { ...size, fonts: [{ name: "Serif", data: await ogFont(), style: "normal", weight: 400 }] },
  );
}
