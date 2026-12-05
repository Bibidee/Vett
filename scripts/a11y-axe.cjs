// Automated WCAG 2.2 A/AA checks (axe-core) on the main pages, desktop + mobile, reduced motion.
// Usage: npm i --no-save axe-core@4 (or set AXE_DIR to a folder that has it); node scripts/a11y-axe.cjs <baseUrl> <out.json>
// Automated checks catch a subset of WCAG issues; they are not a conformance claim.
const { chromium, devices } = require("playwright");
const fs = require("fs");
const src = fs.readFileSync(require.resolve("axe-core/axe.min.js", { paths: [process.env.AXE_DIR || process.cwd()] }), "utf8");
const base = process.argv[2];
const paths = ["/", "/c/01M91AHX976YQP6Z4ENYVV5HVZ", "/p/01M91A4BK1E052G4WBH3CCFEY5", "/ledger", "/method", "/t/DQp7BTxMSEXXfu1tWCWSVXJbXX44dnCT3zBUPL6JDsus", "/w/1tjoQzWg21ceMAhyLVs4s2Zc1Pm27mLTcJ9EfEFu7km"];
(async () => {
  const b = await chromium.launch(fs.existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {});
  const out = [];
  for (const [name, ctxOpts] of [["desktop", { viewport: { width: 1280, height: 900 } }], ["mobile", devices["Pixel 7"]]]) {
    const ctx = await b.newContext({ ...ctxOpts, reducedMotion: "reduce" });
    for (const p of paths) {
      const page = await ctx.newPage();
      await page.goto(base + p, { waitUntil: "networkidle" });
      await page.waitForTimeout(p.startsWith("/w/") || p.startsWith("/t/") ? 14000 : 1500);
      await page.addScriptTag({ content: src });
      const r = await page.evaluate(async () => await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } }));
      out.push({ viewport: name, path: p, violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, msg: v.nodes.slice(0,6).map((n) => n.target.join(" ") + " :: " + (n.any[0]?.message ?? "")), sample: v.nodes.slice(0, 3).map((n) => n.target.join(" ")), help: v.help })), passes: r.passes.length, incomplete: r.incomplete.length });
      await page.close();
    }
    await ctx.close();
  }
  await b.close();
  fs.writeFileSync(process.argv[3], JSON.stringify({ axe: require(require.resolve("axe-core/package.json", { paths: [process.env.AXE_DIR || process.cwd()] })).version, base, at: new Date().toISOString(), results: out }, null, 2));
  for (const o of out) console.log(o.viewport, o.path, "passes", o.passes, "violations", o.violations.map((v) => `${v.id}(${v.impact},${v.nodes}) ${v.sample.join(" | ")}`).join("; ") || "none");
})();
