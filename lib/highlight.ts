/** Splits text into plain / highlighted segments using index slicing (no HTML; React escapes everything, T-08). */
export interface Seg { text: string; claim: number | null }
export function segments(text: string, spans: string[]): Seg[] {
  const hits: { s: number; e: number; i: number }[] = [];
  spans.forEach((sp, i) => {
    if (!sp) return;
    let from = 0;
    for (;;) { // first non-overlapping occurrence
      const s = text.indexOf(sp, from);
      if (s < 0) return;
      const e = s + sp.length;
      if (!hits.some((h) => s < h.e && e > h.s)) { hits.push({ s, e, i }); return; }
      from = s + 1;
    }
  });
  hits.sort((a, b) => a.s - b.s);
  const out: Seg[] = []; let pos = 0;
  for (const h of hits) { if (h.s > pos) out.push({ text: text.slice(pos, h.s), claim: null }); out.push({ text: text.slice(h.s, h.e), claim: h.i }); pos = h.e; }
  if (pos < text.length) out.push({ text: text.slice(pos), claim: null });
  return out;
}
