// webapp-testing pass: every builder step at 375 / 768 / 1024 / 1440 px, dark + light; overflow, console and functional checks
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const URL = process.env.APP_URL || "http://127.0.0.1:8080/";
const OUT = path.join(process.cwd(), "qa_out"); fs.mkdirSync(OUT, { recursive: true });
const STEPS = ["project", "money", "compare", "deck", "docs", "media", "send", "subsidy"];
const results = []; const ok = (c, m) => { results.push([c, m]); console.log((c ? "PASS " : "FAIL ") + m); };
async function overflow(pg, w) {
  return pg.evaluate((w) => {
    const bad = [];
    for (const el of document.querySelectorAll("main *, aside *, header *, .substrip *")) {
      if (!el.offsetParent && getComputedStyle(el).position !== "fixed") continue;
      if (el.closest(".slide16, .vwrap, .chips.small, .side ol, dialog, .phone-dock, .toasts")) continue; // own scroll boxes / scaled previews
      const r = el.getBoundingClientRect(); if (!r.width) continue;
      if (r.right > w + 1 || r.left < -1) bad.push(`${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}.${[...el.classList].join(".")} ${Math.round(r.left)}→${Math.round(r.right)}`);
    }
    return { sw: document.documentElement.scrollWidth, bad: bad.slice(0, 8) };
  }, w);
}
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const [w, h] of [[1440, 900], [1024, 768], [768, 1024], [375, 812]]) {
    for (const theme of w === 1440 || w === 375 ? ["dark", "light"] : ["dark"]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w < 800, acceptDownloads: true });
      await ctx.addInitScript((t) => { try { localStorage.setItem("ps.theme2", JSON.stringify(t)); } catch (e) {} }, theme);
      const pg = await ctx.newPage();
      pg.on("pageerror", (e) => errs.push(`${w}/${theme} ${e.message}`)); pg.on("console", (m) => { if (m.type() === "error") errs.push(`${w}/${theme} ${m.text()}`); });
      await pg.goto(URL + "#step-project"); await pg.waitForLoadState("networkidle");
      await pg.waitForFunction(() => /Ready/.test(document.querySelector("#libState").textContent), null, { timeout: 60000 });
      for (const [i, st] of STEPS.entries()) {
        await pg.evaluate((s) => document.querySelector(`#stepNav [data-panel-link="${s}"]`).click(), st); await pg.waitForTimeout(450);
        const on = await pg.$eval(`#p-${st}`, (e) => e.classList.contains("on")); const kick = await pg.textContent("#bnKick");
        const o = await overflow(pg, w);
        ok(on && kick === `Step ${i + 1} of 8` && o.sw <= w && !o.bad.length, `${w}px ${theme} step ${i + 1} ${st}: shown, "${kick}", scrollWidth ${o.sw}${o.bad.length ? " OVERFLOW " + o.bad.join(" | ") : ""}`);
        await pg.screenshot({ path: path.join(OUT, `${w}_${theme}_${i + 1}_${st}.png`) });
      }
      if (w === 1440 && theme === "dark") {
        // functional click-through, one interaction per step
        await pg.evaluate(() => document.querySelector('[data-panel-link="project"]').click());
        await pg.fill("#f_tariff", "").catch(() => {});
        await pg.evaluate(() => document.querySelector('[data-panel-link="money"]').click());
        const net0 = await pg.textContent("#kNet"); await pg.fill("#f_tariff", "14"); await pg.waitForTimeout(700);
        ok((await pg.textContent("#kSav")) !== "–", "step 2: tariff edit recomputes KPIs (net " + net0.trim() + ", yr-1 " + (await pg.textContent("#kSav")).trim() + ")");
        await pg.click('#plans [data-plan="opex"]'); ok(!(await pg.$eval('[data-plan-fields="opex"]', (e) => e.hidden)) && await pg.$eval('[data-plan-fields="zip"]', (e) => e.hidden), "step 2: OPEX plan card opens its fields");
        await pg.click('#plans [data-plan="zip"]');
        await pg.evaluate(() => document.querySelector('[data-panel-link="compare"]').click());
        const nv = await pg.$$eval("#vScores .score:not(.ghost)", (x) => x.length); await pg.click("#vAdd"); await pg.waitForTimeout(300);
        ok((await pg.$$eval("#vTable thead th", (x) => x.length)) >= nv + 2, "step 3: Add competitor adds a column");
        await pg.click('#vTable [data-rm]:last-of-type').catch(() => {}); await pg.waitForTimeout(200);
        await pg.evaluate(() => document.querySelector('[data-panel-link="deck"]').click());
        await pg.click("#pvDeck figure:nth-child(1) .slide16"); ok(await pg.$eval("#viewer", (d) => d.open), "step 4: live cover preview opens large"); await pg.click("#viewerX");
        await pg.focus("#pvDeck figure:nth-child(2) .slide16"); await pg.keyboard.press("Enter"); ok(await pg.$eval("#viewer", (d) => d.open), "step 4: preview opens with the keyboard (Enter)"); await pg.keyboard.press("Escape");
        await pg.click('#library [data-preview^="imgs|assets/usp"]'); await pg.waitForTimeout(300); ok((await pg.$$eval("#viewerB img", (x) => x.length)) === 10, "step 4: USP preview shows 10 pages"); await pg.click("#viewerX");
        await pg.evaluate(() => document.querySelector('[data-panel-link="docs"]').click());
        ok((await pg.textContent("#momOut")).length > 200 && /MoM|Minutes|meeting/i.test(await pg.textContent("#momOut")), "step 5: MoM text is built");
        await pg.evaluate(() => document.querySelector('[data-panel-link="media"]').click());
        const [dl] = await Promise.all([pg.waitForEvent("download", { timeout: 30000 }), pg.click(`#dlGrid [data-dl="1"]`)]);
        ok(/Silver_Crest/.test(dl.suggestedFilename()), "step 6: library download works: " + dl.suggestedFilename());
        await pg.evaluate(() => document.querySelector('[data-panel-link="send"]').click());
        await pg.fill("#mailTo", "secretary@example.org"); await pg.waitForTimeout(300);
        ok(/secretary%40example\.org|secretary@example\.org/.test(await pg.getAttribute("#mailGmail", "href")), "step 7: Gmail link carries the recipient");
        await pg.evaluate(() => document.querySelector('[data-panel-link="subsidy"]').click());
        await pg.check('#subStages [data-sk="3"]'); await pg.waitForTimeout(300);
        ok(/Stage 3 of 7/.test(await pg.textContent("#bnSubTxt")), "step 8: ticking stage 3 updates the banner strip");
        await pg.uncheck('#subStages [data-sk="1"]'); await pg.waitForTimeout(300);
        ok(/Not started/.test(await pg.textContent("#bnSubTxt")), "step 8: unticking stage 1 resets the tracker");
        const pn = await pg.$eval("#pnav a.btn.primary", (a) => a.href).catch(() => ""); ok(/pmsuryaghar\.gov\.in/.test(pn), "step 8: last-step button links to pmsuryaghar.gov.in");
        // generate the full pack
        await pg.click('#presets [data-preset="all"]'); await pg.click("#btnAll");
        await pg.waitForSelector("#readyOut:not([hidden])", { timeout: 300000 }); await pg.waitForTimeout(500);
        const [z] = await Promise.all([pg.waitForEvent("download", { timeout: 60000 }), pg.click("#btnSaveZip")]);
        const zf = path.join(OUT, z.suggestedFilename()); await z.saveAs(zf);
        ok(fs.statSync(zf).size > 5e6, `pack generated and saved: ${z.suggestedFilename()} ${(fs.statSync(zf).size / 1048576).toFixed(1)} MB · ${await pg.textContent("#readySub")}`);
      }
      await ctx.close();
    }
  }
  ok(!errs.length, "console errors: " + (errs.length ? errs.join(" || ") : "none"));
  const f = results.filter((r) => !r[0]).length; console.log(`\n${results.length - f}/${results.length} checks passed`);
  await b.close(); process.exit(f ? 1 : 0);
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
