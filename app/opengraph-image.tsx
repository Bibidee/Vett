import { ImageResponse } from "next/og";
import { Bars, OG, OG_SIZE, ogFont } from "@/lib/og";

export const alt = "Vett: the promo says, the chain shows";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: OG.bg, color: OG.text, fontFamily: "Serif" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 52 }}><Bars />Vett</div>
      <div style={{ display: "flex", flexDirection: "column", fontSize: 108, lineHeight: 1 }}>
        <span style={{ color: OG.mid }}>The promo says.</span>
        <span style={{ display: "flex" }}>The chain&nbsp;<span style={{ color: OG.signal, fontStyle: "italic" }}>shows.</span></span>
      </div>
      <div style={{ display: "flex", fontSize: 30, color: OG.mid }}>Solana token claims checked against Coingecko onchain data · sealed on Solana</div>
    </div>,
    { ...size, fonts: [{ name: "Serif", data: await ogFont(), style: "normal", weight: 400 }] },
  );
}
