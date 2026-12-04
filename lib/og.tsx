import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const OG_SIZE = { width: 1200, height: 630 };
export const ogFont = () => readFile(join(process.cwd(), "app/fonts/instrument-serif-latin-400-normal.woff"));
export const OG = { bg: "#07080a", text: "#eeede8", mid: "#a3a7af", signal: "#d4ff3a", ok: "#45d991", bad: "#ff6b5e", cv: "#a3a7af" };

export function Bars() {
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 6 }}>
      <div style={{ width: 12, height: 40, background: OG.ok, borderRadius: 3 }} />
      <div style={{ width: 12, height: 28, background: OG.bad, borderRadius: 3 }} />
      <div style={{ width: 12, height: 18, background: OG.cv, borderRadius: 3 }} />
    </div>
  );
}
