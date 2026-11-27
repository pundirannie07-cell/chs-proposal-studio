// axe-core audit of every builder step, dark + light theme
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const AXE = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const STEPS = ["project", "money", "compare", "deck", "docs", "media", "send", "subsidy"];
const tag = process.argv[2] || "run";
(async () => {
  const b = await chromium.launch(); const all = {};
  for (const theme of ["dark", "light"]) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript((t) => { try { localStorage.setItem("ps.theme2", JSON.stringify(t)); } catch (e) {} }, theme);
    const pg = await ctx.newPage();
    await pg.goto((process.env.APP_URL || "http://127.0.0.1:8080/") + "#step-project"); await pg.waitForFunction(() => /Ready/.test(document.querySelector("#libState").textContent), null, { timeout: 60000 });
    for (const st of STEPS) {
      await pg.evaluate((s) => document.querySelector(`[data-panel-link="${s}"]`).click(), st); await pg.waitForTimeout(500);
      await pg.addScriptTag({ content: AXE });
      const r = await pg.evaluate(async () => { const res = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"] }, resultTypes: ["violations"] });
        return res.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, nodes: v.nodes.slice(0, 40).map((x) => ({ t: x.target.join(" "), d: (x.any[0] || x.all[0] || x.none[0] || {}).data })) })); });
      for (const v of r) for (const nd of v.nodes) { const k = `${v.id} | ${nd.t}`; if (!all[k]) all[k] = { id: v.id, impact: v.impact, t: nd.t, d: nd.d, where: [] }; all[k].where.push(`${theme}:${st}`); }
    }
    await ctx.close();
  }
  const list = Object.values(all); fs.writeFileSync(path.join(process.cwd(), `axe_${tag}.json`), JSON.stringify(list, null, 1));
  const byId = {}; list.forEach((x) => (byId[x.id] = (byId[x.id] || 0) + 1));
  console.log("unique violations by rule:", byId, "total", list.length);
  for (const x of list.filter((x) => x.id === "color-contrast").slice(0, 60)) console.log(`  ${x.t.slice(0, 70).padEnd(70)} fg ${x.d && x.d.fgColor} bg ${x.d && x.d.bgColor} ${x.d && x.d.contrastRatio}:1 need ${x.d && x.d.expectedContrastRatio} [${x.where.slice(0, 3).join(",")}${x.where.length > 3 ? "…" : ""}]`);
  for (const x of list.filter((x) => x.id !== "color-contrast").slice(0, 40)) console.log(`  [${x.id}] ${x.t.slice(0, 90)} [${x.where.slice(0, 2).join(",")}]`);
  await b.close();
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
