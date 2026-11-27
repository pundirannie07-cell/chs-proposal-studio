/* CHS Proposal Studio — society pitch deck (PptxGenJS)
 * buildDeck(PptxGenJS, s, R, assets, opts) -> pptx instance
 *   assets: { img: {key: {data, w, h}}, design: [{data, w, h, page}] }
 *   opts.brand: which brand slides to include (keys of assets.img)
 */
(function (root) {
  "use strict";
  const E = root.Engine || (typeof require !== "undefined" ? require("./engine.js") : null);
  const C = { blue: "131CA2", cyan: "1ABDFC", navy: "0A1A6E", sky: "E6F1FB", bg: "FAFAFA", ink: "2C2C2A", muted: "6B6B76", line: "D9DCEB", white: "FFFFFF", green: "1E8E5A", warm: "F4F6FB" };
  const F = "Poppins";
  const W = 13.333, H = 7.5;

  function buildDeck(PptxGenJS, s, R, assets, opts = {}) {
    const pptx = new PptxGenJS();
    pptx.layout = "LAYOUT_WIDE";
    pptx.author = s.sign.name;
    pptx.company = "SolarSquare Energy";
    pptx.title = `${s.society} – ${E.fmtCap(s.capacity)} kWp Rooftop Solar Proposal`;
    const img = assets.img || {};
    const brand = new Set(opts.brand || ["panels", "inverters", "structure", "windpro", "nord", "cleaning", "reports", "certifications"]);
    const se = R.roi.se, st = R.roi.st, ch = R.chosen, cz = R.cz, ln = R.loan;
    const vName = R.v === "se" ? "SolarEdge (optimiser)" : "String inverter";
    let page = 0;
    const footer = `${s.society} · ${E.fmtCap(s.capacity)} kWp rooftop solar`;

    const frame = (title, sub) => {
      const sl = pptx.addSlide();
      page++;
      sl.background = { color: C.bg };
      sl.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: W, h: 0.07, fill: { color: C.cyan }, line: { color: C.cyan, width: 0 } });
      sl.addText(title, { x: 0.5, y: 0.3, w: 10.6, h: 0.62, fontFace: F, fontSize: 26, bold: true, color: C.blue, margin: 0 });
      if (sub) sl.addText(sub, { x: 0.5, y: 0.9, w: 10.8, h: 0.4, fontFace: F, fontSize: 13, italic: true, color: C.muted, margin: 0 });
      if (img.logo) sl.addImage({ data: img.logo.data, x: W - 1.55, y: 0.28, w: 1.05, h: 1.05 * img.logo.h / img.logo.w });
      sl.addText(footer, { x: 0.5, y: H - 0.42, w: 8, h: 0.28, fontFace: F, fontSize: 9, color: C.muted, margin: 0 });
      sl.addText(String(page), { x: W - 1.0, y: H - 0.42, w: 0.5, h: 0.28, fontFace: F, fontSize: 9, color: C.muted, align: "right", margin: 0 });
      return sl;
    };
    const tile = (sl, x, y, w, h, label, value, note, accent) => {
      sl.addShape(pptx.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.08, fill: { color: C.white }, line: { color: C.line, width: 0.75 } });
      sl.addShape(pptx.ShapeType.rect, { x, y: y + 0.18, w: 0.06, h: h - 0.36, fill: { color: accent || C.cyan }, line: { color: accent || C.cyan, width: 0 } });
      sl.addText(label.toUpperCase(), { x: x + 0.25, y: y + 0.14, w: w - 0.4, h: 0.3, fontFace: F, fontSize: 9, bold: true, color: C.muted, charSpacing: 1, margin: 0 });
      sl.addText(value, { x: x + 0.25, y: y + 0.42, w: w - 0.4, h: h * 0.42, fontFace: F, fontSize: h > 1.3 ? 26 : 21, bold: true, color: C.blue, margin: 0, valign: "middle", fit: "shrink" });
      if (note) sl.addText(note, { x: x + 0.25, y: y + h - 0.45, w: w - 0.4, h: 0.32, fontFace: F, fontSize: 9.5, color: C.ink, margin: 0, fit: "shrink" });
    };
    const fullImage = (key, caption) => {
      const im = key === null ? caption : img[key];
      if (key === null) caption = null;
      if (!im) return;
      const sl = pptx.addSlide();
      page++;
      sl.background = { color: C.white };
      const r = im.w / im.h, boxW = W, boxH = H;
      let w = boxW, h = w / r;
      if (h > boxH) { h = boxH; w = h * r; }
      sl.addImage({ data: im.data, x: (W - w) / 2, y: (H - h) / 2, w, h });
      if (caption) sl.addNotes(caption);
    };
    const lakhAxis = { valAxisLabelFormatCode: "#,##0.0", valAxisLabelFontSize: 9, catAxisLabelFontSize: 9, valAxisLabelFontFace: F, catAxisLabelFontFace: F, catAxisLabelPos: "low" };
    const lk = (v) => Math.round(v / 1e3) / 100; // rupees -> lakh, 2 dp

    /* 1 ─ Cover */
    {
      const sl = pptx.addSlide();
      page++;
      sl.background = { color: C.blue };
      sl.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: W, h: 0.12, fill: { color: C.cyan }, line: { color: C.cyan, width: 0 } });
      if (img.logo_white) sl.addImage({ data: img.logo_white.data, x: 0.7, y: 0.55, w: 1.5, h: 1.5 * img.logo_white.h / img.logo_white.w });
      sl.addText("ROOFTOP SOLAR PROPOSAL", { x: 0.7, y: 2.15, w: 8, h: 0.4, fontFace: F, fontSize: 13, bold: true, color: C.cyan, charSpacing: 3, margin: 0 });
      sl.addText(s.society, { x: 0.7, y: 2.6, w: 8.4, h: 1.5, fontFace: F, fontSize: 44, bold: true, color: C.white, margin: 0, valign: "top", fit: "shrink" });
      sl.addText(`${E.fmtCap(s.capacity)} kWp solar power plant${s.location ? " · " + s.location : ""}`, { x: 0.7, y: 4.15, w: 8.4, h: 0.5, fontFace: F, fontSize: 18, color: "DDE3FF", margin: 0 });
      sl.addText(E.longDate(E.parseDate(s.proposalDate)), { x: 0.7, y: 4.7, w: 6, h: 0.4, fontFace: F, fontSize: 13, color: "B9C2F5", margin: 0 });
      sl.addShape(pptx.ShapeType.roundRect, { x: 9.15, y: 1.7, w: 3.5, h: 3.6, rectRadius: 0.12, fill: { color: "0F1785" }, line: { color: C.cyan, width: 1 } });
      const big = [["Generation / year", E.inr(ch.y1Gen) + " units"], ["Govt. subsidy", E.lakh(ch.subsidy)], ["25-year savings", E.lakh(ch.lifetime)]];
      big.forEach(([k, v], i) => {
        sl.addText(k.toUpperCase(), { x: 9.45, y: 1.95 + i * 1.08, w: 3, h: 0.3, fontFace: F, fontSize: 9, bold: true, color: C.cyan, charSpacing: 1, margin: 0 });
        sl.addText(v, { x: 9.45, y: 2.22 + i * 1.08, w: 3, h: 0.5, fontFace: F, fontSize: 22, bold: true, color: C.white, margin: 0 });
      });
      sl.addText([{ text: "Prepared by  ", options: { color: "B9C2F5" } }, { text: `${s.sign.name} · ${s.sign.designation}`, options: { color: C.white, bold: true } },
        { text: `   |   ${s.sign.phone} · ${s.sign.email}`, options: { color: "B9C2F5" } }],
        { x: 0.7, y: H - 1.0, w: 12, h: 0.4, fontFace: F, fontSize: 11, margin: 0 });
    }

    /* 2 ─ Project at a glance */
    {
      const sl = frame("Your project at a glance", `${vName} option shown · all figures from the approved design and SolarSquare ROI model`);
      const t = [
        ["System size", `${E.fmtCap(s.capacity)} kWp`, s.modules ? `${s.modules} panels × ${s.moduleWp} Wp` : "DC capacity"],
        ["Year-1 generation", `${E.inr(ch.y1Gen)} units`, `≈ ${E.inr(ch.y1Gen / 12)} units / month`],
        ["Govt. subsidy (est.)", E.rs(ch.subsidy), `PM Surya Ghar · ₹ ${E.inr(s.subsidyPerKw)}/kWp`],
        ["Net investment", E.rs(ch.net), `after subsidy · incl. 8.9% GST`],
        ["Year-1 savings", E.rs(ch.y1Savings), `@ ₹ ${s.tariff}/unit · ≈ ${E.rs(ch.y1Savings / 12)}/month`],
        ["Payback", `${Math.round(ch.paybackMonths)} months`, `XIRR ${E.pct(ch.xirr)} · 25-yr savings ${E.lakh(ch.lifetime)}`],
      ];
      t.forEach((x, i) => tile(sl, 0.5 + (i % 3) * 4.15, 1.55 + Math.floor(i / 3) * 2.2, 3.95, 1.95, x[0], x[1], x[2], i === 3 || i === 5 ? C.blue : C.cyan));
      const facts = [s.location && `📍 ${s.location}`, s.shading ? `Shading loss ${Number(s.shading).toFixed(2)}%` : null, s.ghi ? `GHI ${s.ghi} kWh/m²/yr` : null, `Structure: ${s.structure}`].filter(Boolean).join("   ·   ");
      sl.addText(facts, { x: 0.5, y: 6.1, w: 12.3, h: 0.4, fontFace: F, fontSize: 11, color: C.ink, margin: 0 });
    }

    /* 2b ─ Selected SolarSquare pitch / company slides */
    (assets.pitch || []).forEach((p) => fullImage(null, p));

    /* 2c ─ Societies map */
    if (assets.map) {
      const sl = frame("Societies we've solarised near you", "SolarSquare housing-society installations across Mumbai, Thane and Navi Mumbai");
      const boxH = 5.3, w = boxH * assets.map.w / assets.map.h;
      sl.addImage({ data: assets.map.data, x: 0.5, y: 1.45, w, h: boxH });
      const facts = [["350+", "housing societies solarised"], ["20,000+", "solar installations under PM Surya Ghar"], ["25+", "cities across India"], ["4.8 ★", "Google rating"]];
      facts.forEach(([k, d], i) => tile(sl, 0.9 + w, 1.45 + i * 1.36, W - 1.4 - w, 1.22, d, k, null, i % 2 ? C.cyan : C.blue));
    }

    /* 3 ─ Design pages from the uploaded PDF */
    (assets.design || []).forEach((d, i, arr) => {
      const sl = frame(arr.length > 1 ? `Your solar design (${i + 1}/${arr.length})` : "Your solar design", `From the SolarSquare design file · page ${d.page}`);
      const boxX = 0.5, boxY = 1.45, boxW = W - 1.0, boxH = H - 2.05;
      const r = d.w / d.h;
      let w = boxW, h = w / r;
      if (h > boxH) { h = boxH; w = h * r; }
      sl.addShape(pptx.ShapeType.rect, { x: boxX + (boxW - w) / 2 - 0.04, y: boxY + (boxH - h) / 2 - 0.04, w: w + 0.08, h: h + 0.08, fill: { color: C.white }, line: { color: C.line, width: 0.75 } });
      sl.addImage({ data: d.data, x: boxX + (boxW - w) / 2, y: boxY + (boxH - h) / 2, w, h });
    });

    /* 4 ─ Generation over 25 years */
    {
      const sl = frame("25 years of clean generation", "Year-wise units, SolarEdge vs String — 2% first-year and 0.95% yearly degradation");
      const labels = se.rows.slice(1).map((r) => "Y" + r.year);
      sl.addChart(pptx.ChartType.bar, [
        { name: "SolarEdge", labels, values: se.rows.slice(1).map((r) => Math.round(r.G)) },
        { name: "String", labels, values: st.rows.slice(1).map((r) => Math.round(r.G)) }],
        { x: 0.5, y: 1.45, w: 8.6, h: 5.4, barGrouping: "clustered", chartColors: [C.blue, C.cyan], showLegend: true, legendPos: "t", legendFontFace: F, legendFontSize: 10,
          valAxisLabelFormatCode: "#,##0", valAxisLabelFontSize: 9, catAxisLabelFontSize: 8, valGridLine: { color: "E5E7F0", size: 0.5 }, catGridLine: { style: "none" }, barGapWidthPct: 40 });
      tile(sl, 9.45, 1.55, 3.4, 1.6, "SolarEdge · year 1", `${E.inr(se.y1Gen)} units`, `${s.seGen} kWh/kWp`, C.blue);
      tile(sl, 9.45, 3.3, 3.4, 1.6, "String · year 1", `${E.inr(st.y1Gen)} units`, `${s.strGen} kWh/kWp`, C.cyan);
      tile(sl, 9.45, 5.05, 3.4, 1.6, "Extra with SolarEdge", `+${E.inr(se.lifetimeGen - st.lifetimeGen)} units`, "over 25 years", C.blue);
    }

    if (brand.has("panels")) fullImage("panels");
    if (brand.has("inverters")) fullImage("inverters");

    /* 5 ─ Structures leave-behind (in-deck adaptation: no eyebrow, no QR) */
    {
      const sl = pptx.addSlide();
      page++;
      sl.background = { color: C.bg };
      sl.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: W, h: 0.07, fill: { color: C.cyan }, line: { color: C.cyan, width: 0 } });
      sl.addText("The structure decides whether your solar lasts 25 years", { x: 0.4, y: 0.32, w: 10.2, h: 0.6, fontFace: F, fontSize: 26, bold: true, color: C.navy, margin: 0 });
      sl.addText("Two engineered options for your society + three questions every vendor must answer", { x: 0.4, y: 0.88, w: 10.2, h: 0.38, fontFace: F, fontSize: 13, italic: true, color: C.muted, margin: 0 });
      if (img.logo) sl.addImage({ data: img.logo.data, x: W - 1.75, y: 0.3, w: 1.2, h: 1.2 * img.logo.h / img.logo.w });
      sl.addShape(pptx.ShapeType.rect, { x: 0.4, y: 1.4, w: 12.53, h: 0.62, fill: { color: C.navy }, line: { color: C.navy, width: 0 } });
      sl.addText([
        { text: "Cheaper quotes save ", options: { color: C.white } }, { text: "15-20%", options: { color: C.white, bold: true } },
        { text: " upfront → they cost ", options: { color: C.white } }, { text: "30-40% more", options: { color: C.white, bold: true } },
        { text: " over 25 years   ", options: { color: C.white } },
        { text: "(in re-tightening, rust, leakage, and replacement)", options: { color: "B3B8D6", italic: true, fontSize: 11 } }],
        { x: 0.6, y: 1.4, w: 12.2, h: 0.62, fontFace: F, fontSize: 15, valign: "middle", margin: 0 });
      sl.addText("YOUR 2 STRUCTURE OPTIONS", { x: 0.4, y: 2.12, w: 5, h: 0.26, fontFace: F, fontSize: 9, bold: true, color: C.navy, charSpacing: 1.2, margin: 0 });
      const cards = [
        ["Default for 95% of societies", "WindPro Mount™ Penetrative", "Chemical-anchored to RCC · adds only 18-37 kg/m² · 8-ft elevated"],
        ["For older / heritage buildings", "Advanced Non-Penetrative", "Zero drilling · uniform load distribution · same IS 875 engineering, different anchoring"]];
      cards.forEach(([u, t, d], i) => {
        const y = 2.42 + i * 1.92;
        sl.addShape(pptx.ShapeType.roundRect, { x: 0.4, y, w: 5.0, h: 1.77, rectRadius: 0.06, fill: { color: C.white }, line: { color: C.line, width: 0.75 } });
        sl.addText(u, { x: 0.65, y: y + 0.18, w: 4.5, h: 0.3, fontFace: F, fontSize: 10, italic: true, color: C.muted, margin: 0 });
        sl.addText(t, { x: 0.65, y: y + 0.5, w: 4.5, h: 0.42, fontFace: F, fontSize: 14, bold: true, color: C.navy, margin: 0 });
        sl.addText(d, { x: 0.65, y: y + 0.95, w: 4.5, h: 0.7, fontFace: F, fontSize: 11, color: C.ink, margin: 0, valign: "top" });
      });
      sl.addText("3 QUESTIONS ANY QUOTE MUST ANSWER", { x: 5.75, y: 2.12, w: 7, h: 0.26, fontFace: F, fontSize: 9, bold: true, color: C.navy, charSpacing: 1.2, margin: 0 });
      const qs = [
        ["Q1", "Will it survive a cyclone?", [["IIT Bombay tested for ", 0], ["170+ km/h", 1], [" · IS 875 wind-load code · Industry failure 10%, ours ", 0], ["0.09%", 1], [" (less than 1 in 1,000)", 0]]],
        ["Q2", "Will it leak into the flats below?", [["Hilti chemical anchor — the epoxy ", 0], ["is", 2], [" the seal · ", 0], ["₹1 lakh written leakage-free guarantee", 1], [" (ask any other vendor for theirs)", 0]]],
        ["Q3", "Will our terrace still be usable?", [["Standard ", 0], ["8-ft elevated", 3], [" design — walk under, dry clothes, host events · Cleaning-access gaps engineered in", 0]]]];
      qs.forEach(([q, t, runs], i) => {
        const y = 2.42 + i * 1.27;
        sl.addShape(pptx.ShapeType.rect, { x: 5.75, y, w: 7.18, h: 1.14, fill: { color: C.sky }, line: { color: C.sky, width: 0 } });
        sl.addShape(pptx.ShapeType.rect, { x: 5.75, y, w: 0.05, h: 1.14, fill: { color: C.cyan }, line: { color: C.cyan, width: 0 } });
        sl.addText(q, { x: 5.95, y: y + 0.1, w: 0.6, h: 0.3, fontFace: F, fontSize: 11, bold: true, color: C.cyan, margin: 0 });
        sl.addText(t, { x: 6.5, y: y + 0.1, w: 6.3, h: 0.32, fontFace: F, fontSize: 13, bold: true, color: C.navy, margin: 0 });
        sl.addText(runs.map(([tx, k]) => ({ text: tx, options: k === 1 ? { color: "0091D5", bold: true } : k === 2 ? { italic: true } : k === 3 ? { bold: true, color: C.navy } : {} })),
          { x: 6.5, y: y + 0.44, w: 6.3, h: 0.62, fontFace: F, fontSize: 10.5, color: C.ink, margin: 0, valign: "top" });
      });
      sl.addShape(pptx.ShapeType.rect, { x: 0.4, y: 6.27, w: 7.45, h: 0.83, fill: { color: C.navy }, line: { color: C.navy, width: 0 } });
      sl.addText([{ text: "250+", options: { color: C.cyan, bold: true } }, { text: " societies · IIT Bombay certified · India's only " }, { text: "UL-certified", options: { color: C.cyan, bold: true } },
        { text: " solar co. · Tata Steel · JSW · Hilti · " }, { text: "10-year", options: { color: C.cyan, bold: true } }, { text: " structural warranty" }],
        { x: 0.6, y: 6.27, w: 7.1, h: 0.83, fontFace: F, fontSize: 10, color: C.white, valign: "middle", margin: 0, fit: "shrink" });
      sl.addShape(pptx.ShapeType.rect, { x: 7.95, y: 6.27, w: 4.98, h: 0.83, fill: { color: C.white }, line: { color: C.cyan, width: 0.75 } });
      sl.addText([{ text: "Run every quote past these 3 questions\n", options: { bold: true, color: C.navy, fontSize: 12 } },
        { text: "98-3000-3000", options: { bold: true, color: C.ink, fontSize: 10.5 } }, { text: " · solarsquare.in", options: { color: C.ink, fontSize: 10.5 } }],
        { x: 8.15, y: 6.27, w: 4.6, h: 0.83, fontFace: F, valign: "middle", margin: 0 });
      sl.addNotes("Hook 1 (handing over): Before you compare prices, compare these. Run each quote past the three questions on the right.\nHook 3 (price push-back): Ask the cheaper vendor four things in writing — galvanisation microns, chemical vs mechanical anchors, torque-wrenched vs hand-tightened, factory vs site fabrication.");
    }

    if (brand.has("structure")) fullImage("structure");
    if (brand.has("windpro")) fullImage("windpro");

    /* 5b ─ High-rise proof */
    if (assets.highrise && assets.highrise.length) {
      const sl = frame("Built for high-rise wind loads", "WindPro Mount on some of the tallest society rooftops in MMR");
      assets.highrise.forEach((h, i) => {
        const x = 0.5 + i * 4.15, w = 3.95, hh = w * h.h / h.w;
        sl.addImage({ data: h.data, x, y: 1.5, w, h: hh });
        sl.addText([{ text: h.title, options: { bold: true, color: C.navy, fontSize: 15 } }, { text: "\n" + h.sub, options: { color: C.muted, fontSize: 11 } }], { x, y: 1.6 + hh, w, h: 0.75, fontFace: F, margin: 0, valign: "top" });
      });
      sl.addText("Same IS 875 wind-load engineering and IIT Bombay-tested design as your society's structure.", { x: 0.5, y: 6.55, w: 12.3, h: 0.35, fontFace: F, fontSize: 11, color: C.ink, margin: 0 });
    }
    if (brand.has("iitb_letter")) fullImage("iitb_letter");
    if (brand.has("nord")) fullImage("nord");

    /* 8b ─ Leak-proof anchoring process from the SOPs */
    if (assets.sops && assets.sops.length === 3) {
      const sl = frame("How we make every anchor leak-proof", "Three written SOPs our crews follow at every column · copies attached with this proposal");
      const steps = [
        ["1", "Drill", "SOP-003", "Check waterproofing & slab depth first · 12 mm bit (M10) up to 6 ft, 14 mm bit (M12) above · drill held vertical from two sides · exactly 60 mm into RCC"],
        ["2", "Clean", "SOP-005", "Hilti brush, 3-4 turns · air-pump blow-out to the bottom · final brush pass, so no dust weakens the bond"],
        ["3", "Anchor", "SOP-004", "Hilti chemical filled to 90% of depth · rod turned in clockwise · 1-3 h curing by weather · every anchor checked before the structure goes up"],
      ];
      steps.forEach(([n, t, code, d], i) => {
        const x = 0.5 + i * 4.15, img = assets.sops[i];
        sl.addShape(pptx.ShapeType.roundRect, { x, y: 1.45, w: 3.95, h: 5.05, rectRadius: 0.08, fill: { color: C.white }, line: { color: C.line, width: 0.75 } });
        sl.addShape(pptx.ShapeType.ellipse, { x: x + 0.22, y: 1.62, w: 0.5, h: 0.5, fill: { color: i === 2 ? C.cyan : C.blue }, line: { color: C.white, width: 0 } });
        sl.addText(n, { x: x + 0.22, y: 1.62, w: 0.5, h: 0.5, fontFace: F, fontSize: 14, bold: true, color: C.white, align: "center", valign: "middle", margin: 0 });
        sl.addText([{ text: t, options: { bold: true, color: C.navy, fontSize: 17 } }, { text: "   " + code, options: { color: C.muted, fontSize: 10 } }], { x: x + 0.85, y: 1.62, w: 3, h: 0.5, fontFace: F, margin: 0, valign: "middle" });
        sl.addText(d, { x: x + 0.22, y: 2.22, w: 3.55, h: 1.25, fontFace: F, fontSize: 10.5, color: C.ink, margin: 0, valign: "top" });
        sl.addImage({ data: img.data, x: x + 0.2, y: 3.55, w: 3.55, h: 2.66, rounding: false });
      });
      sl.addText([{ text: "Result: ", options: { bold: true, color: C.navy } }, { text: "the epoxy itself seals each hole, backed by a ₹1 lakh written leakage guarantee for a year." }],
        { x: 0.5, y: 6.6, w: 12.3, h: 0.35, fontFace: F, fontSize: 11, color: C.ink, margin: 0 });
    }

    /* 6 ─ SolarEdge vs String */
    {
      const sl = frame("SolarEdge vs String — what each option returns", "Same roof, same subsidy; the optimiser option generates more and pays back on a higher base");
      const hd = (t) => ({ text: t, options: { bold: true, color: C.white, fill: { color: C.blue }, align: "center" } });
      const rowsT = [
        ["Rate (pre-GST)", `₹ ${s.seRate}/Wp`, `₹ ${s.strRate}/Wp`],
        ["Project cost incl. 8.9% GST", E.rs(se.post), E.rs(st.post)],
        ["Govt. subsidy", E.rs(se.subsidy), E.rs(st.subsidy)],
        ["Net investment", E.rs(se.net), E.rs(st.net)],
        ["Generation (kWh/kWp, yr 1)", String(s.seGen), String(s.strGen)],
        ["Year-1 savings", E.rs(se.y1Savings), E.rs(st.y1Savings)],
        ["25-year savings", E.rs(se.lifetime), E.rs(st.lifetime)],
        ["Payback", `${Math.round(se.paybackMonths)} months`, `${Math.round(st.paybackMonths)} months`],
        ["XIRR", E.pct(se.xirr), E.pct(st.xirr)]];
      const pick = R.v === "se" ? 1 : 2;
      const data = [[hd("Parameter"), hd("SolarEdge"), hd("String")]].concat(rowsT.map((r, i) => r.map((c, j) => ({
        text: c, options: { align: j ? "right" : "left", bold: j === pick || i === 3 || i === 6, color: j === pick ? C.blue : C.ink, fill: { color: i % 2 ? C.white : C.warm } } }))));
      sl.addTable(data, { x: 0.5, y: 1.5, w: 6.6, colW: [2.9, 1.85, 1.85], fontFace: F, fontSize: 11, rowH: 0.47, border: { type: "solid", pt: 0.5, color: C.line }, margin: 0.08, valign: "middle" });
      const yrs = se.rows.map((r) => "Y" + r.year);
      sl.addChart(pptx.ChartType.line, [
        { name: "SolarEdge", labels: yrs, values: se.cumulative.map(lk) },
        { name: "String", labels: yrs, values: st.cumulative.map(lk) }],
        { x: 7.35, y: 1.4, w: 5.6, h: 4.6, chartColors: [C.blue, C.cyan], lineSize: 2.5, lineDataSymbol: "none", showLegend: true, legendPos: "t", legendFontFace: F, legendFontSize: 10,
          showTitle: true, title: "Cumulative cash position (₹ lakh)", titleFontFace: F, titleFontSize: 11, titleColor: C.ink, valGridLine: { color: "E5E7F0", size: 0.5 }, catGridLine: { style: "none" }, ...lakhAxis });
      sl.addText(`Breakeven: SolarEdge in year ${se.breakevenYear}, String in year ${st.breakevenYear}. Inverter replacement costs are included (String every 5 years, SolarEdge once in year 13).`,
        { x: 7.35, y: 6.05, w: 5.6, h: 0.6, fontFace: F, fontSize: 9.5, color: C.muted, margin: 0 });
    }

    /* 6b ─ String vs SolarEdge explainer video (plays inside PowerPoint) */
    const vids = assets.videos || {};
    if (vids.sve) {
      const sl = frame("See the difference in 60 seconds", "When one panel is shaded: String drops the whole row, SolarEdge loses only that panel (press play)");
      const boxW = 9.6, boxH = boxW * vids.sve.h / vids.sve.w;
      sl.addMedia({ type: "video", data: vids.sve.data, cover: vids.sve.cover, x: (W - boxW) / 2, y: 1.4, w: boxW, h: boxH });
      sl.addText("SolarSquare tech explainer · String inverter vs SolarEdge with power optimisers", { x: 0.5, y: 1.5 + boxH, w: W - 1, h: 0.3, fontFace: F, fontSize: 10, color: C.muted, align: "center", margin: 0 });
    }

    /* 7 ─ CAPEX plan */
    {
      const c = cz.capex;
      const sl = frame("CAPEX plan — pay upfront, keep 100% of the savings", `${vName} · ₹ ${R.rate}/Wp + GST · details in the attached CAPEX vs ZIP workbook`);
      tile(sl, 0.5, 1.5, 3.0, 1.45, "Project cost incl. GST", E.rs(c.cost), null, C.blue);
      tile(sl, 0.5, 3.1, 3.0, 1.45, "Govt. subsidy", "− " + E.rs(c.subsidy), "credited after commissioning");
      tile(sl, 0.5, 4.7, 3.0, 1.45, "Net project cost", E.rs(c.net), null, C.blue);
      const labels = c.years.map((y) => "Y" + y.year);
      sl.addChart(pptx.ChartType.bar, [{ name: "Annual savings", labels, values: c.years.map((y) => lk(y.F)) }],
        { x: 3.75, y: 1.4, w: 5.6, h: 4.9, chartColors: [C.cyan], showLegend: false, showTitle: true, title: "Annual savings (₹ lakh)", titleFontFace: F, titleFontSize: 11, titleColor: C.ink,
          valGridLine: { color: "E5E7F0", size: 0.5 }, catGridLine: { style: "none" }, barGapWidthPct: 35, ...lakhAxis });
      tile(sl, 9.6, 1.5, 3.25, 1.45, "5-year net savings", E.rs(c.sav5), null);
      tile(sl, 9.6, 3.1, 3.25, 1.45, "10-year net savings", E.rs(c.sav10), null);
      tile(sl, 9.6, 4.7, 3.25, 1.45, "25-year net savings", E.rs(c.sav25), "cumulative, after cost", C.blue);
    }

    /* 8 ─ ZIP plan */
    {
      const z = cz.zip, c = cz.capex;
      const sl = frame(`ZIP plan — ${Math.round(s.dp * 100)}% down, solar pays the EMI`, `${z.tenure}-month EMI at ${E.pct(z.flatRate)} flat (SolarSquare finance table) · details in the attached workbook`);
      tile(sl, 0.5, 1.5, 3.0, 1.2, "Down payment", E.rs(z.down), null, C.blue);
      tile(sl, 0.5, 2.85, 3.0, 1.2, "Monthly EMI", E.rs(z.monthlyEmi), `for ${z.tenure} months`);
      tile(sl, 0.5, 4.2, 3.0, 1.2, "Monthly savings (yr 1)", E.rs(z.monthlySavings), `covers ${Math.round(z.monthlySavings / z.monthlyEmi * 100)}% of the EMI`);
      tile(sl, 0.5, 5.55, 3.0, 1.2, "Total paid (incl. EMI)", E.rs(z.totalPaid5), `net ${E.rs(z.totalPaid5 - z.subsidy)} after subsidy`, C.blue);
      const labels = z.years.map((y) => "Y" + y.year);
      sl.addChart(pptx.ChartType.line, [
        { name: "CAPEX (upfront)", labels, values: c.years.map((y) => lk(y.M)) },
        { name: "ZIP (EMI)", labels, values: z.years.map((y) => lk(y.M)) }],
        { x: 3.75, y: 1.4, w: 9.1, h: 5.4, chartColors: [C.blue, C.cyan], lineSize: 2.5, lineDataSymbol: "none", showLegend: true, legendPos: "t", legendFontFace: F, legendFontSize: 10,
          showTitle: true, title: "Cumulative net savings — CAPEX vs ZIP (₹ lakh)", titleFontFace: F, titleFontSize: 11, titleColor: C.ink, valGridLine: { color: "E5E7F0", size: 0.5 }, catGridLine: { style: "none" }, ...lakhAxis });
    }

    /* 9 ─ Bank loan (reducing balance) */
    {
      const sl = frame("Bank loan option — reducing-balance EMI", `${E.pct(ln.rate, 1)} p.a. for ${ln.tenure} months on ${E.rs(ln.principal)} · full schedule in the attached Loan & Amortization workbook`);
      const t = [["Down payment", E.rs(ln.down)], ["Loan amount", E.rs(ln.principal)], ["Monthly EMI", E.rs(ln.emi)], ["Total interest", E.rs(ln.totalInterest)]];
      t.forEach(([k, v], i) => tile(sl, 0.5 + i * 3.13, 1.45, 2.95, 1.2, k, v, null, i === 2 ? C.blue : C.cyan));
      const rows = ln.rows.slice(1);
      const labels = rows.map((r) => "M" + r.m);
      sl.addChart(pptx.ChartType.line, [
        { name: "EMI", labels, values: rows.map((r) => Math.round(r.emi)) },
        { name: "Solar savings", labels, values: rows.map((r) => Math.round(r.savings)) }],
        { x: 0.5, y: 2.85, w: 6.3, h: 3.9, chartColors: [C.blue, C.cyan], lineSize: 2.5, lineDataSymbol: "none", showLegend: true, legendPos: "t", legendFontFace: F, legendFontSize: 10,
          showTitle: true, title: "Monthly EMI vs solar savings (₹)", titleFontFace: F, titleFontSize: 11, titleColor: C.ink, valGridLine: { color: "E5E7F0", size: 0.5 }, catGridLine: { style: "none" },
          valAxisLabelFormatCode: "#,##0", valAxisLabelFontSize: 9, catAxisLabelFontSize: 8, valAxisMinVal: 0 });
      sl.addChart(pptx.ChartType.area, [{ name: "Outstanding loan", labels, values: rows.map((r) => lk(r.close)) }],
        { x: 7.0, y: 2.85, w: 5.85, h: 3.9, chartColors: ["9EDDF9"], showLegend: false, showTitle: true, title: "Outstanding loan balance (₹ lakh)", titleFontFace: F, titleFontSize: 11, titleColor: C.ink,
          valGridLine: { color: "E5E7F0", size: 0.5 }, catGridLine: { style: "none" }, catAxisLabelFontSize: 8, ...lakhAxis });
    }

    /* 10 ─ Payment milestones (proposal schedule) */
    {
      const sl = frame("Payment milestones", `${vName} · ${E.rs(ch.post)} incl. GST · subsidy is credited to the society after commissioning`);
      const hd = (t, al) => ({ text: t, options: { bold: true, color: C.white, fill: { color: C.blue }, align: al || "center" } });
      const data = [[hd("#"), hd("Milestone", "left"), hd("%"), hd("Amount incl. GST", "right")]];
      E.PROPOSAL_MILESTONES.forEach(([p, n], i) => data.push([
        { text: String(i + 1), options: { align: "center" } }, { text: n }, { text: Math.round(p * 100) + "%", options: { align: "center", bold: true, color: C.blue } },
        { text: E.rs(ch.post * p), options: { align: "right" } }].map((c) => ({ ...c, options: { ...(c.options || {}), fill: { color: i % 2 ? C.white : C.warm } } }))));
      data.push([{ text: "" }, { text: "Total", options: { bold: true } }, { text: "100%", options: { bold: true, align: "center" } }, { text: E.rs(ch.post), options: { bold: true, align: "right" } }]
        .map((c) => ({ ...c, options: { ...(c.options || {}), fill: { color: C.sky } } })));
      sl.addTable(data, { x: 0.5, y: 1.55, w: 8.4, colW: [0.6, 4.8, 1.0, 2.0], fontFace: F, fontSize: 12, rowH: 0.55, border: { type: "solid", pt: 0.5, color: C.line }, margin: 0.1, valign: "middle" });
      sl.addChart(pptx.ChartType.doughnut, [{ name: "Milestones", labels: E.PROPOSAL_MILESTONES.map(([, n]) => n), values: E.PROPOSAL_MILESTONES.map(([p]) => p * 100) }],
        { x: 9.2, y: 1.45, w: 3.7, h: 4.6, holeSize: 58, chartColors: [C.blue, "3A44C4", C.cyan, "76D3FD", "A9B0E8", "C9E9FB"], showLegend: false, showPercent: true, dataLabelColor: C.white, dataLabelFontSize: 9 });
    }

    /* 11 ─ Execution timeline (Appendix A2) */
    {
      const ob = E.parseDate(s.po.date || s.proposalDate), oc = E.addDays(ob, E.OC_OFFSET);
      const sl = frame("From order to your first solar bill", `Indicative plan from order booking on ${E.shortDate(ob)} · OC = design approved (≈ ${E.shortDate(oc)})`);
      const rows = E.TIMELINE.slice(0, 9);
      const x0 = 3.9, wAxis = 8.9, maxD = E.OC_OFFSET + 165, sc = wAxis / maxD, y0 = 1.85, rh = 0.5;
      for (let d = 0; d <= maxD; d += 30) {
        sl.addShape(pptx.ShapeType.line, { x: x0 + d * sc, y: y0 - 0.15, w: 0, h: rows.length * rh + 0.1, line: { color: "E1E4EF", width: 0.5, dashType: "dash" } });
        sl.addText(E.shortDate(E.addDays(ob, d)).slice(0, 6), { x: x0 + d * sc - 0.45, y: y0 - 0.45, w: 0.9, h: 0.25, fontFace: F, fontSize: 8, color: C.muted, align: "center", margin: 0 });
      }
      rows.forEach(([stage, desc, base, a, b, dep], i) => {
        const y = y0 + i * rh, off = base === "OB" ? 0 : E.OC_OFFSET;
        sl.addText([{ text: stage, options: { bold: true, color: C.navy, fontSize: 10.5 } }, { text: `\n${desc}`, options: { color: C.muted, fontSize: 8 } }],
          { x: 0.5, y: y - 0.02, w: 3.3, h: rh, fontFace: F, margin: 0, valign: "middle" });
        const col = dep === "DISCOM" ? "7C83D9" : base === "OB" ? C.cyan : C.blue;
        sl.addShape(pptx.ShapeType.roundRect, { x: x0 + (off + a) * sc, y: y + 0.1, w: Math.max((b - a) * sc, 0.12), h: rh - 0.2, rectRadius: 0.05, fill: { color: col }, line: { color: col, width: 0 } });
        sl.addText(`${base}+${a}${b !== a ? "–" + b : ""}`, { x: x0 + (off + b) * sc + 0.06, y: y + 0.08, w: 1.2, h: rh - 0.16, fontFace: F, fontSize: 8, color: C.muted, margin: 0, valign: "middle" });
      });
      sl.addText([{ text: "■ ", options: { color: C.cyan } }, { text: "Before order confirmation    " }, { text: "■ ", options: { color: C.blue } }, { text: "SolarSquare execution    " },
        { text: "■ ", options: { color: "7C83D9" } }, { text: `DISCOM-dependent    ·    ${s.po.timelineDays || 120}-day project timeline from the later of design approval, signed PO, advance and loan sanction` }],
        { x: 0.5, y: 6.45, w: 12.3, h: 0.35, fontFace: F, fontSize: 9, color: C.ink, margin: 0 });
    }

    if (brand.has("cleaning")) fullImage("cleaning");
    if (brand.has("reports")) fullImage("reports");
    if (brand.has("certifications")) fullImage("certifications");
    if (brand.has("inspection")) fullImage("inspection");

    /* 11b ─ Brand film */
    if (vids.mahi) {
      const sl = frame("Solar is more than panels", "Solar School with MahiCool · SolarSquare brand film (press play)");
      const h = 5.6, w = h * vids.mahi.w / vids.mahi.h;
      sl.addMedia({ type: "video", data: vids.mahi.data, cover: vids.mahi.cover, x: 0.9, y: 1.4, w, h });
      const pts = [["Solar ≠ just panels", "Savings depend on design, installation and servicing working together."],
        ["Sahi solar = pura system", "One company designs, installs and services your plant, so one team is accountable."],
        ["Design ✓  Installation ✓  Servicing ✓", "In-house engineers and service team, no outsourced after-sales."],
        ["Trusted by 50,000+ families", "As featured in the SolarSquare campaign."]];
      pts.forEach(([t, d], i) => {
        const y = 1.55 + i * 1.32;
        sl.addShape(pptx.ShapeType.rect, { x: 5.2, y, w: 0.06, h: 1.05, fill: { color: i === 3 ? C.cyan : C.blue }, line: { color: C.blue, width: 0 } });
        sl.addText([{ text: t + "\n", options: { bold: true, color: C.navy, fontSize: 17 } }, { text: d, options: { color: C.ink, fontSize: 12 } }], { x: 5.45, y, w: 7.3, h: 1.1, fontFace: F, margin: 0, valign: "middle" });
      });
    }

    /* 12 ─ Warranty & service */
    {
      const sl = frame("Warranties and 5 years of care, included", "OEM warranties transfer to the society on the final milestone; CMC starts at commissioning");
      const w = [["Modules", "12 yrs", "product · 25 yrs for 75% output"], ["Inverter", R.v === "se" ? `${s.optimizerWarranty} yrs` : "OEM", R.v === "se" ? "25 yrs on optimisers" : "as per OEM warranty"],
        ["Structure", "5 yrs", "25-year design life"], ["Balance of system", "5 yrs", "with SolarSquare O&M"]];
      w.forEach(([k, v, n], i) => tile(sl, 0.5 + i * 3.13, 1.5, 2.95, 1.55, k, v, n, i % 2 ? C.cyan : C.blue));
      const amc = [["Daily", "remote monitoring by the Mumbai analytics team"], ["4×", "preventive maintenance visits every year"], ["18–20", "module cleaning cycles every year"],
        ["₹1 lakh", "water-leakage guarantee on roof anchoring points (1 year)"], ["Annual", "O&M report to the committee"]];
      amc.forEach(([k, v], i) => {
        const y = 3.35 + i * 0.6;
        sl.addText(k, { x: 0.5, y, w: 1.6, h: 0.5, fontFace: F, fontSize: 17, bold: true, color: C.cyan, margin: 0, valign: "middle" });
        sl.addText(v, { x: 2.15, y, w: 6.4, h: 0.5, fontFace: F, fontSize: 12.5, color: C.ink, margin: 0, valign: "middle" });
      });
      sl.addShape(pptx.ShapeType.roundRect, { x: 8.9, y: 3.4, w: 3.95, h: 2.85, rectRadius: 0.08, fill: { color: C.sky }, line: { color: C.sky, width: 0 } });
      sl.addText([{ text: `${s.po.amcYears || 5}-year CMC`, options: { bold: true, color: C.blue, fontSize: 20 } }, { text: "\nincluded in the project price, cleaning included. From year " + ((Number(s.po.amcYears) || 5) + 1) + " the AMC is renewed at about ₹ " + E.inr(s.amc) + "/kWp/yr (as modelled in the ROI).", options: { color: C.ink, fontSize: 11.5 } }],
        { x: 9.15, y: 3.55, w: 3.5, h: 2.55, fontFace: F, margin: 0, valign: "top" });
    }

    /* 13 ─ Next steps */
    {
      const sl = frame("Next steps", "What the committee needs to do to get the plant running");
      const steps = [["Approve the design", "Review the layout, SLD and 3-D model — within 7 days keeps the timeline on track."],
        ["Choose the option & finance route", `SolarEdge or String; CAPEX, ZIP (${Math.round(s.dp * 100)}% down) or bank loan.`],
        ["Release the PO with 15% advance", "Locks pricing and module availability; the 120-day clock starts."],
        ["Share society documents", "Electricity bills, registration, board resolution and site access for the engineering visit."],
        ["Installation → net metering → subsidy", "SolarSquare handles DISCOM and PM Surya Ghar paperwork end-to-end."]];
      steps.forEach(([t, d], i) => {
        const y = 1.5 + i * 0.98;
        sl.addShape(pptx.ShapeType.ellipse, { x: 0.5, y: y + 0.05, w: 0.62, h: 0.62, fill: { color: i === 0 ? C.cyan : C.blue }, line: { color: C.white, width: 0 } });
        sl.addText(String(i + 1), { x: 0.5, y: y + 0.05, w: 0.62, h: 0.62, fontFace: F, fontSize: 16, bold: true, color: C.white, align: "center", valign: "middle", margin: 0 });
        sl.addText([{ text: t, options: { bold: true, color: C.navy, fontSize: 15 } }, { text: "\n" + d, options: { color: C.ink, fontSize: 11 } }], { x: 1.35, y, w: 6.9, h: 0.85, fontFace: F, margin: 0, valign: "middle" });
      });
      sl.addShape(pptx.ShapeType.roundRect, { x: 8.7, y: 1.5, w: 4.15, h: 2.45, rectRadius: 0.08, fill: { color: C.blue }, line: { color: C.blue, width: 0 } });
      sl.addText([{ text: "YOUR SOLARSQUARE CONTACT\n", options: { color: C.cyan, bold: true, fontSize: 9, charSpacing: 1 } }, { text: s.sign.name + "\n", options: { color: C.white, bold: true, fontSize: 18 } },
        { text: s.sign.designation + "\n", options: { color: "DDE3FF", fontSize: 11 } }, { text: `📞 ${s.sign.phone}\n✉ ${s.sign.email}`, options: { color: C.white, fontSize: 11.5 } }],
        { x: 8.95, y: 1.65, w: 3.7, h: 2.2, fontFace: F, margin: 0, valign: "top" });
      sl.addShape(pptx.ShapeType.roundRect, { x: 8.7, y: 4.15, w: 4.15, h: 2.45, rectRadius: 0.08, fill: { color: C.white }, line: { color: C.line, width: 0.75 } });
      sl.addText([{ text: "ATTACHED FOR REFERENCE\n", options: { color: C.muted, bold: true, fontSize: 9, charSpacing: 1 } },
        { text: "• Techno-commercial proposal (.docx)\n• ROI, CAPEX vs ZIP and loan workbooks\n• Draft purchase order\n• Installation SOPs: drilling, dust removal, chemical anchoring\n• Explainer videos", options: { color: C.ink, fontSize: 11 } }],
        { x: 8.95, y: 4.3, w: 3.7, h: 2.2, fontFace: F, margin: 0, valign: "top" });
    }
    return pptx;
  }

  /* ───────────── shared kit for the add-on decks ───────────── */
  function kit(pptx, s, img, footer) {
    pptx.layout = "LAYOUT_WIDE"; pptx.author = s.sign.name; pptx.company = "SolarSquare Energy";
    let page = 0;
    const frame = (title, sub) => {
      const sl = pptx.addSlide(); page++;
      sl.background = { color: C.bg };
      sl.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: W, h: 0.07, fill: { color: C.cyan }, line: { color: C.cyan, width: 0 } });
      sl.addText(title, { x: 0.5, y: 0.3, w: 10.6, h: 0.62, fontFace: F, fontSize: 26, bold: true, color: C.blue, margin: 0, fit: "shrink" });
      if (sub) sl.addText(sub, { x: 0.5, y: 0.9, w: 10.8, h: 0.4, fontFace: F, fontSize: 13, italic: true, color: C.muted, margin: 0 });
      if (img.logo) sl.addImage({ data: img.logo.data, x: W - 1.55, y: 0.28, w: 1.05, h: 1.05 * img.logo.h / img.logo.w });
      sl.addText(footer, { x: 0.5, y: H - 0.42, w: 9, h: 0.28, fontFace: F, fontSize: 9, color: C.muted, margin: 0 });
      sl.addText(String(page), { x: W - 1.0, y: H - 0.42, w: 0.5, h: 0.28, fontFace: F, fontSize: 9, color: C.muted, align: "right", margin: 0 });
      return sl;
    };
    const tile = (sl, x, y, w, h, label, value, note, accent) => {
      sl.addShape(pptx.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.08, fill: { color: C.white }, line: { color: C.line, width: 0.75 } });
      sl.addShape(pptx.ShapeType.rect, { x, y: y + 0.18, w: 0.06, h: h - 0.36, fill: { color: accent || C.cyan }, line: { color: accent || C.cyan, width: 0 } });
      sl.addText(String(label).toUpperCase(), { x: x + 0.25, y: y + 0.12, w: w - 0.4, h: 0.3, fontFace: F, fontSize: 9, bold: true, color: C.muted, charSpacing: 1, margin: 0 });
      sl.addText(value, { x: x + 0.25, y: y + 0.4, w: w - 0.4, h: h * 0.42, fontFace: F, fontSize: h > 1.3 ? 24 : 19, bold: true, color: C.blue, margin: 0, valign: "middle", fit: "shrink" });
      if (note) sl.addText(note, { x: x + 0.25, y: y + h - 0.42, w: w - 0.4, h: 0.3, fontFace: F, fontSize: 9.5, color: C.ink, margin: 0, fit: "shrink" });
    };
    const cover = (eyebrow, title, sub, stats) => {
      const sl = pptx.addSlide(); page++;
      sl.background = { color: C.blue };
      sl.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: W, h: 0.12, fill: { color: C.cyan }, line: { color: C.cyan, width: 0 } });
      if (img.logo_white) sl.addImage({ data: img.logo_white.data, x: 0.7, y: 0.55, w: 1.5, h: 1.5 * img.logo_white.h / img.logo_white.w });
      sl.addText(eyebrow, { x: 0.7, y: 2.15, w: 8, h: 0.4, fontFace: F, fontSize: 13, bold: true, color: C.cyan, charSpacing: 3, margin: 0 });
      sl.addText(title, { x: 0.7, y: 2.6, w: 8.3, h: 1.5, fontFace: F, fontSize: 40, bold: true, color: C.white, margin: 0, valign: "top", fit: "shrink" });
      sl.addText(sub, { x: 0.7, y: 4.15, w: 8.3, h: 0.9, fontFace: F, fontSize: 16, color: "DDE3FF", margin: 0, valign: "top" });
      sl.addShape(pptx.ShapeType.roundRect, { x: 9.15, y: 1.7, w: 3.5, h: 3.6, rectRadius: 0.12, fill: { color: "0F1785" }, line: { color: C.cyan, width: 1 } });
      stats.slice(0, 3).forEach(([k, v], i) => {
        sl.addText(k.toUpperCase(), { x: 9.45, y: 1.95 + i * 1.08, w: 3, h: 0.3, fontFace: F, fontSize: 9, bold: true, color: C.cyan, charSpacing: 1, margin: 0 });
        sl.addText(v, { x: 9.45, y: 2.22 + i * 1.08, w: 3, h: 0.5, fontFace: F, fontSize: 21, bold: true, color: C.white, margin: 0, fit: "shrink" });
      });
      sl.addText([{ text: "Prepared by  ", options: { color: "B9C2F5" } }, { text: `${s.sign.name} · ${s.sign.designation}`, options: { color: C.white, bold: true } },
        { text: `   |   ${s.sign.phone} · ${s.sign.email}`, options: { color: "B9C2F5" } }], { x: 0.7, y: H - 1.0, w: 12, h: 0.4, fontFace: F, fontSize: 11, margin: 0 });
      return sl;
    };
    const hd = (t, al) => ({ text: t, options: { bold: true, color: C.white, fill: { color: C.blue }, align: al || "center" } });
    const table = (sl, head, body, o) => {
      const data = [head.map((h, i) => hd(h, i ? "center" : "left"))].concat(body.map((r, ri) => r.map((c, ci) => {
        const cell = typeof c === "object" && c !== null && "text" in c ? c : { text: c === null || c === undefined || c === "" ? "–" : String(c) };
        return { text: cell.text, options: { align: ci ? "center" : "left", fill: { color: ri % 2 ? C.white : C.warm }, color: C.ink, ...(cell.options || {}) } };
      })));
      sl.addTable(data, { x: 0.5, y: 1.45, w: W - 1, fontFace: F, fontSize: 10.5, border: { type: "solid", pt: 0.5, color: C.line }, margin: 0.06, valign: "middle", ...o });
    };
    const designSlides = (design, label) => (design || []).forEach((d, i, arr) => {
      const sl = frame(arr.length > 1 ? `${label} (${i + 1}/${arr.length})` : label, `From the SolarSquare design file · page ${d.page}`);
      const boxW = W - 1.0, boxH = H - 2.05; let w = boxW, h = w * d.h / d.w; if (h > boxH) { h = boxH; w = h * d.w / d.h; }
      sl.addImage({ data: d.data, x: 0.5 + (boxW - w) / 2, y: 1.45 + (boxH - h) / 2, w, h });
    });
    const contact = (attached) => {
      const sl = frame("Next steps", "Your SolarSquare contact and what is attached");
      sl.addShape(pptx.ShapeType.roundRect, { x: 0.5, y: 1.5, w: 6.0, h: 2.45, rectRadius: 0.08, fill: { color: C.blue }, line: { color: C.blue, width: 0 } });
      sl.addText([{ text: "YOUR SOLARSQUARE CONTACT\n", options: { color: C.cyan, bold: true, fontSize: 9, charSpacing: 1 } }, { text: s.sign.name + "\n", options: { color: C.white, bold: true, fontSize: 20 } },
        { text: s.sign.designation + "\n", options: { color: "DDE3FF", fontSize: 12 } }, { text: `📞 ${s.sign.phone}\n✉ ${s.sign.email}`, options: { color: C.white, fontSize: 12 } }], { x: 0.8, y: 1.65, w: 5.5, h: 2.2, fontFace: F, margin: 0, valign: "top" });
      sl.addShape(pptx.ShapeType.roundRect, { x: 6.8, y: 1.5, w: 6.05, h: 2.45, rectRadius: 0.08, fill: { color: C.white }, line: { color: C.line, width: 0.75 } });
      sl.addText([{ text: "ATTACHED FOR REFERENCE\n", options: { color: C.muted, bold: true, fontSize: 9, charSpacing: 1 } }, { text: attached.map((a) => "• " + a).join("\n"), options: { color: C.ink, fontSize: 12 } }],
        { x: 7.05, y: 1.65, w: 5.6, h: 2.2, fontFace: F, margin: 0, valign: "top" });
      return sl;
    };
    return { frame, tile, cover, table, designSlides, contact, hd };
  }
  const lk = (v) => Math.round(v / 1e3) / 100;

  /* ───────────── Vendor comparison deck (solar-proposal-analyzer flow) ───────────── */
  function buildComparisonDeck(PptxGenJS, s, R, assets) {
    const pptx = new PptxGenJS(), img = (assets && assets.img) || {};
    const K = kit(pptx, s, img, `${s.society} · solar proposal comparison · confidential, for the committee`);
    pptx.title = `${s.society} – Solar Proposal Comparison`;
    const ctx = { cap: s.capacity, subsidyPerKw: s.subsidyPerKw };
    const vs = [E.solarSquareVendor(s), ...(s.vendors || []).filter((v) => v && v.name)].slice(0, 4);
    const sc = vs.map((v) => E.scoreVendor(v, ctx));
    const order = vs.map((v, i) => i).sort((a, b) => sc[b].total - sc[a].total);
    const win = order[0], run = order[1];
    const names = vs.map((v) => v.name);
    const colors = [C.blue, C.cyan, "7C83D9", "F5A623"];
    const field = (k) => E.VENDOR_FIELDS.find((f) => f[0] === k);
    const fmt = (v, k) => { const f = field(k); const x = v[k]; if (x === "" || x === undefined || x === null) return "Not stated"; return f[3] === "num" ? `${x}${f[4] ? " " + f[4] : ""}` : String(x); };
    const lowerBetter = new Set(["rate", "advance", "response", "timeline"]);
    const edge = (k) => {
      const f = field(k); let best = null, bestV = null;
      if (f[3] === "text" || k === "gen") return "–";
      vs.forEach((v, i) => {
        const x = v[k]; if (x === "" || x === undefined || x === null) return;
        const val = f[3] === "num" ? Number(x) : -(f[4].indexOf(x));
        const cmp = f[3] === "num" && lowerBetter.has(k) ? -val : val;
        if (k === "gen") return;
        if (bestV === null || cmp > bestV) { bestV = cmp; best = i; } else if (cmp === bestV) best = -1;
      });
      return best === null || best === -1 ? "Even" : names[best];
    };
    const rowsFor = (keys) => keys.map((k) => [field(k)[1], ...vs.map((v) => fmt(v, k)), { text: edge(k), options: { bold: true, color: C.blue } }]);
    const head = ["Parameter", ...names, "Edge"];

    K.cover("SOLAR PROPOSAL COMPARISON", `${s.society}`, `${E.fmtCap(s.capacity)} kWp rooftop solar · ${vs.length} proposals scored on one 100-point rubric · ${E.longDate(E.parseDate(s.proposalDate))}`,
      [["Recommended", names[win]], ["Score", `${sc[win].total.toFixed(1)} / 100`], ["Verdict", sc[win].verdict]]);

    { const sl = K.frame("Executive summary", "Lead with the verdict, then the evidence");
      const lead = E.RUBRIC.map(([k, l]) => [l, sc[win].cats[k] - Math.max(...sc.filter((x, i) => i !== win).map((x) => x.cats[k]), 0)]).sort((a, b) => b[1] - a[1]).slice(0, 3);
      sl.addShape(pptx.ShapeType.roundRect, { x: 0.5, y: 1.5, w: 6.1, h: 4.9, rectRadius: 0.08, fill: { color: C.blue }, line: { color: C.blue, width: 0 } });
      sl.addText([{ text: "RECOMMENDED\n", options: { color: C.cyan, bold: true, fontSize: 10, charSpacing: 1 } }, { text: names[win] + "\n", options: { color: C.white, bold: true, fontSize: 30 } },
        { text: `${sc[win].total.toFixed(1)} / 100 · ${sc[win].verdict}\n\n`, options: { color: "DDE3FF", fontSize: 15 } },
        ...(run !== undefined ? [{ text: "RUNNER-UP\n", options: { color: C.cyan, bold: true, fontSize: 10, charSpacing: 1 } }, { text: `${names[run]} · ${sc[run].total.toFixed(1)} / 100 (${sc[run].verdict})`, options: { color: C.white, fontSize: 14 } }] : [])],
        { x: 0.8, y: 1.7, w: 5.6, h: 4.5, fontFace: F, margin: 0, valign: "top" });
      sl.addText("WHERE THE RECOMMENDED VENDOR LEADS", { x: 6.95, y: 1.55, w: 5.9, h: 0.3, fontFace: F, fontSize: 9, bold: true, color: C.muted, charSpacing: 1, margin: 0 });
      lead.forEach(([l, d], i) => K.tile(sl, 6.95, 1.95 + i * 1.5, 5.9, 1.35, l, d > 0 ? `+${d.toFixed(0)} points` : "Level", d > 0 ? "ahead of the next best proposal in this category" : "no proposal leads here", i ? C.cyan : C.blue));
    }
    { const sl = K.frame("Vendors at a glance", "Same capacity, same subsidy; what each proposal actually offers");
      const body = [["Rate (pre-GST)", ...vs.map((v) => v.rate ? `₹ ${v.rate}/Wp` : "Not stated")], ["Cost incl. 8.9% GST", ...sc.map((x) => x.post ? E.rs(x.post) : "–")],
        ["Net after subsidy", ...sc.map((x) => x.post ? E.rs(x.post - s.subsidyPerKw * s.capacity) : "–")], ["Panels", ...vs.map((v) => v.panelBrand || v.panelTech || "Not stated")],
        ["Inverter", ...vs.map((v) => v.inverter || v.inverterTier || "Not stated")], ["Structure", ...vs.map((v) => v.structure || "Not stated")],
        ["Free AMC", ...vs.map((v) => v.amcYears ? v.amcYears + " yrs" : "Not stated")], ["Score / 100", ...sc.map((x) => ({ text: x.total.toFixed(1), options: { bold: true, color: C.blue } }))]];
      K.table(sl, ["", ...names], body, { fontSize: 11 }); }
    { const sl = K.frame("Overall scorecard", "Weighted score out of 100 · solar-proposal-analyzer rubric");
      const ord = order.slice().reverse();
      sl.addChart(pptx.ChartType.bar, [{ name: "Score", labels: ord.map((i) => names[i]), values: ord.map((i) => Math.round(sc[i].total * 10) / 10) }],
        { x: 0.5, y: 1.4, w: 8.4, h: 5.3, barDir: "bar", chartColors: ord.map((i) => (i === win ? C.cyan : C.blue)), showValue: true, dataLabelFontSize: 12, dataLabelColor: C.ink,
          valAxisMaxVal: 100, valAxisMinVal: 0, catAxisLabelFontSize: 12, valAxisLabelFontSize: 9, valGridLine: { color: "E5E7F0", size: 0.5 }, showLegend: false });
      const bands = [["85–100", "Highly recommended"], ["70–84", "Recommended"], ["55–69", "Conditional"], ["40–54", "Caution"], ["0–39", "Not recommended"]];
      K.table(sl, ["Score", "Verdict"], bands, { x: 9.2, w: 3.65, colW: [1.2, 2.45], fontSize: 10.5 }); }
    { const sl = K.frame("Category breakdown", "Score out of 100 in each of the seven categories (category weight in brackets)");
      const labels = E.RUBRIC.map(([, l, w]) => `${l.split(" ")[0]} (${Math.round(w * 100)}%)`);
      sl.addChart(pptx.ChartType.bar, vs.map((v, i) => ({ name: names[i], labels, values: E.RUBRIC.map(([k]) => Math.round(sc[i].cats[k])) })),
        { x: 0.5, y: 1.4, w: 12.3, h: 5.4, barGrouping: "clustered", chartColors: colors.slice(0, vs.length), showLegend: true, legendPos: "t", legendFontFace: F, valAxisMaxVal: 100,
          valGridLine: { color: "E5E7F0", size: 0.5 }, catAxisLabelFontSize: 10, valAxisLabelFontSize: 9, barGapWidthPct: 50 }); }
    { const sl = K.frame("Pricing & commercial terms", "Cheapest is not the same as best value: compare what each rupee buys");
      K.table(sl, head, [
        ["Rate (pre-GST)", ...vs.map((v) => v.rate ? `₹ ${v.rate}/Wp` : "Not stated"), { text: edge("rate"), options: { bold: true, color: C.blue } }],
        ["Cost incl. GST", ...sc.map((x) => x.post ? E.rs(x.post) : "–"), ""], ["Net ₹/Wp after subsidy", ...sc.map((x) => x.netWp ? `₹ ${x.netWp.toFixed(1)}` : "–"), ""],
        ...rowsFor(["breakdown", "advance", "subsidy", "financing"])], { fontSize: 10.5 }); }
    { const sl = K.frame("Technical specifications", "Panels, inverters and the structure decide 25 years of output");
      K.table(sl, head, rowsFor(["panelBrand", "panelTech", "panelTier", "inverter", "inverterTier", "structure", "monitoring", "gen", "genBasis", "bos"]), { fontSize: 10 }); }
    { const sl = K.frame("Warranties & guarantees", "Who carries the risk over a 25-year asset");
      K.table(sl, head, rowsFor(["panelWarranty", "perfY25", "inverterWarranty", "workmanship", "structureWarranty", "genGuarantee", "leak"]), { fontSize: 11 }); }
    { const sl = K.frame("Service, execution & support", "What happens after the cheque clears");
      K.table(sl, head, rowsFor(["amcYears", "response", "pmVisits", "remote", "cleanings", "timeline", "netMetering", "survey", "safety", "years", "mw", "certs", "refs"]), { fontSize: 9.5 }); }
    { const sl = K.frame("Red flags & risks", "Raised automatically from what each quote says, or leaves out");
      const cw = (W - 1 - (vs.length - 1) * 0.2) / vs.length;
      vs.forEach((v, i) => {
        const x = 0.5 + i * (cw + 0.2), f = sc[i].flags;
        sl.addShape(pptx.ShapeType.roundRect, { x, y: 1.5, w: cw, h: 5.0, rectRadius: 0.08, fill: { color: f.length ? "FFF4F1" : "EEF9F3" }, line: { color: f.length ? "E3A08F" : "8BCFAE", width: 0.75 } });
        sl.addText([{ text: names[i] + "\n", options: { bold: true, color: C.navy, fontSize: 15 } }, { text: f.length ? f.map((t) => "⚠ " + t).join("\n\n") : "✓ No red flags found in the quoted terms", options: { color: C.ink, fontSize: 10.5 } }],
          { x: x + 0.2, y: 1.65, w: cw - 0.4, h: 4.7, fontFace: F, margin: 0, valign: "top" });
      }); }
    { const sl = K.frame("Strengths & weaknesses", "Best and weakest categories for each proposal");
      const cw = (W - 1 - (vs.length - 1) * 0.2) / vs.length;
      vs.forEach((v, i) => {
        const cats = E.RUBRIC.map(([k, l]) => [l, sc[i].cats[k]]).sort((a, b) => b[1] - a[1]);
        const x = 0.5 + i * (cw + 0.2);
        sl.addShape(pptx.ShapeType.roundRect, { x, y: 1.5, w: cw, h: 5.0, rectRadius: 0.08, fill: { color: C.white }, line: { color: C.line, width: 0.75 } });
        sl.addText([{ text: names[i] + "\n\n", options: { bold: true, color: C.navy, fontSize: 15 } },
          ...cats.slice(0, 3).map(([l, x2]) => ({ text: `✓ ${l} (${Math.round(x2)})\n`, options: { color: "1E8E5A", fontSize: 11 } })), { text: "\n" },
          ...cats.slice(-2).map(([l, x2]) => ({ text: `✗ ${l} (${Math.round(x2)})\n`, options: { color: "B8402C", fontSize: 11 } }))],
          { x: x + 0.2, y: 1.65, w: cw - 0.4, h: 4.7, fontFace: F, margin: 0, valign: "top" });
      }); }
    { const sl = K.frame("Our recommendation", `${names[win]} · ${sc[win].total.toFixed(1)} / 100 · ${sc[win].verdict}`);
      const weak = E.VENDOR_FIELDS.filter(([k, , cat]) => cat && (vs[win][k] === "" || vs[win][k] === undefined)).map(([, l]) => l).slice(0, 4);
      const pts = [...weak.map((l) => `Get "${l}" in writing in the PO`), "Ask for the generation simulation report behind the kWh claim", "Lock the payment milestones and the free AMC period in the PO"].slice(0, 5);
      sl.addText([{ text: "WHY\n", options: { bold: true, color: C.cyan, fontSize: 10, charSpacing: 1 } },
        ...E.RUBRIC.map(([k, l]) => [l, sc[win].cats[k]]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([l, x]) => ({ text: `• Strongest in ${l.toLowerCase()} (${Math.round(x)}/100)\n`, options: { color: C.ink, fontSize: 13 } })),
        { text: "\nBEFORE YOU SIGN\n", options: { bold: true, color: C.cyan, fontSize: 10, charSpacing: 1 } }, ...pts.map((t, i) => ({ text: `${i + 1}. ${t}\n`, options: { color: C.ink, fontSize: 13 } }))],
        { x: 0.5, y: 1.5, w: 7.6, h: 5.0, fontFace: F, margin: 0, valign: "top" });
      sl.addShape(pptx.ShapeType.roundRect, { x: 8.5, y: 1.5, w: 4.35, h: 5.0, rectRadius: 0.08, fill: { color: C.sky }, line: { color: C.sky, width: 0 } });
      sl.addText([{ text: "3 QUESTIONS EVERY VENDOR MUST ANSWER\n\n", options: { bold: true, color: C.navy, fontSize: 11 } },
        { text: "Q1 Will it survive a cyclone?\n", options: { bold: true, color: C.blue, fontSize: 12 } }, { text: "Wind-load design and test certificate\n\n", options: { color: C.ink, fontSize: 11 } },
        { text: "Q2 Will it leak into the flats below?\n", options: { bold: true, color: C.blue, fontSize: 12 } }, { text: "Anchoring method and a written leakage guarantee\n\n", options: { color: C.ink, fontSize: 11 } },
        { text: "Q3 Will our terrace stay usable?\n", options: { bold: true, color: C.blue, fontSize: 12 } }, { text: "Structure height and cleaning access", options: { color: C.ink, fontSize: 11 } }],
        { x: 8.75, y: 1.7, w: 3.9, h: 4.6, fontFace: F, margin: 0, valign: "top" }); }
    { const sl = K.frame("Method: how the scores are built", "solar-proposal-analyzer rubric · 7 categories · 0–5 per parameter · blanks score 0 for lack of transparency");
      K.table(sl, ["Category", "Weight", ...names], E.RUBRIC.map(([k, l, w]) => [l, Math.round(w * 100) + "%", ...sc.map((x) => Math.round(x.cats[k]))]).concat([["Weighted total", "100%", ...sc.map((x) => ({ text: x.total.toFixed(1), options: { bold: true, color: C.blue } }))]]), { fontSize: 11 }); }
    return pptx;
  }

  /* ───────────── Loan plan deck ───────────── */
  function buildLoanDeck(PptxGenJS, s, R, assets) {
    const pptx = new PptxGenJS(), img = (assets && assets.img) || {}, L = R.loan, cz = R.cz;
    const K = kit(pptx, s, img, `${s.society} · ${E.fmtCap(s.capacity)} kWp · solar loan plan`);
    pptx.title = `${s.society} – Solar Loan Plan`;
    const L25 = E.loan({ cost: cz.capex.cost, dpPct: s.loanDp, rate: L.rate, tenure: L.tenure, subsidy: cz.capex.subsidy, subsidyMonth: s.subsidyMonth, savingsByYear: cz.zip.years.map((y) => y.F), start: R.start, horizon: 300 });
    const vName = R.v === "se" ? "SolarEdge (optimiser)" : "String inverter";
    K.cover("SOLAR LOAN PLAN", s.society, `${E.fmtCap(s.capacity)} kWp · ${vName}${s.location ? " · " + s.location : ""}\n${E.longDate(E.parseDate(s.proposalDate))}`,
      [["Monthly EMI", E.rs(L.emi)], ["Loan amount", E.rs(L.principal)], ["Savings cover (yr 1)", Math.round(L.coverY1 * 100) + "% of EMI"]]);
    { const sl = K.frame("Your design at a glance", "From the approved SolarSquare design");
      const t = [["System size", `${E.fmtCap(s.capacity)} kWp`, s.modules ? `${s.modules} panels × ${s.moduleWp} Wp` : ""], ["Year-1 generation", `${E.inr(R.chosen.y1Gen)} units`, `${R.gen} kWh/kWp`],
        ["Project cost incl. GST", E.rs(cz.capex.cost), `₹ ${R.rate}/Wp + 8.9% GST`], ["Govt. subsidy (est.)", E.rs(cz.capex.subsidy), `₹ ${E.inr(s.subsidyPerKw)}/kWp`],
        ["Shading loss", s.shading ? `${Number(s.shading).toFixed(2)}%` : "–", "from the design"], ["Structure", s.structure.split("–")[0].trim(), s.structure.split("–")[1] || ""]];
      t.forEach((x, i) => K.tile(sl, 0.5 + (i % 3) * 4.15, 1.55 + Math.floor(i / 3) * 2.2, 3.95, 1.95, x[0], x[1], x[2], i % 2 ? C.cyan : C.blue)); }
    K.designSlides(assets.design, "Your solar design");
    { const sl = K.frame("Loan structure", `Reducing-balance EMI at ${E.pct(L.rate, 1)} p.a. for ${L.tenure} months`);
      K.table(sl, ["Item", "Amount"], [["Project cost incl. GST", E.rs(cz.capex.cost)], [`Down payment (${Math.round(s.loanDp * 100)}%)`, E.rs(L.down)], ["Loan amount", E.rs(L.principal)],
        ["Interest rate (reducing)", E.pct(L.rate, 2) + " p.a."], ["Tenure", `${L.tenure} months`], ["Monthly EMI", { text: E.rs(L.emi), options: { bold: true, color: C.blue } }],
        ["Total interest", E.rs(L.totalInterest)], ["Total paid incl. down payment", E.rs(L.totalPaid)], ["Govt. subsidy (credited after commissioning)", "− " + E.rs(cz.capex.subsidy)],
        ["Net cost after subsidy", { text: E.rs(L.netCost), options: { bold: true, color: C.blue } }]], { w: 7.4, colW: [4.4, 3.0], fontSize: 12 });
      sl.addChart(pptx.ChartType.doughnut, [{ name: "Cost", labels: ["Down payment", "Principal (loan)", "Interest"], values: [Math.round(L.down), Math.round(L.principal), Math.round(L.totalInterest)] }],
        { x: 8.2, y: 1.45, w: 4.6, h: 4.9, holeSize: 55, chartColors: [C.cyan, C.blue, "A9B0E8"], showLegend: true, legendPos: "b", legendFontFace: F, showPercent: true, dataLabelColor: C.white, dataLabelFontSize: 10 }); }
    { const sl = K.frame("EMI vs solar savings", `Savings cover ${Math.round(L.coverY1 * 100)}% of the EMI in year 1, and all of it once the loan closes`);
      const rows = L.rows.slice(1), labels = rows.map((r) => "M" + r.m);
      sl.addChart(pptx.ChartType.line, [{ name: "EMI", labels, values: rows.map((r) => Math.round(r.emi)) }, { name: "Solar savings", labels, values: rows.map((r) => Math.round(r.savings)) }],
        { x: 0.5, y: 1.4, w: 6.3, h: 5.2, chartColors: [C.blue, C.cyan], lineSize: 2.5, lineDataSymbol: "none", showLegend: true, legendPos: "t", legendFontFace: F, valAxisLabelFormatCode: "#,##0", valAxisMinVal: 0,
          valGridLine: { color: "E5E7F0", size: 0.5 }, catGridLine: { style: "none" }, catAxisLabelFontSize: 8, valAxisLabelFontSize: 9, showTitle: true, title: "Monthly (₹)", titleFontSize: 11, titleFontFace: F });
      const yl = L25.rows.filter((r) => r.m % 12 === 0).map((r) => "Y" + r.m / 12);
      sl.addChart(pptx.ChartType.line, [{ name: "Cumulative net cash", labels: yl, values: L25.rows.filter((r) => r.m % 12 === 0).map((r) => lk(r.cumNet)) }],
        { x: 7.0, y: 1.4, w: 5.85, h: 5.2, chartColors: [C.blue], lineSize: 2.5, lineDataSymbol: "none", showLegend: false, valAxisLabelFormatCode: "#,##0.0", catAxisLabelPos: "low",
          valGridLine: { color: "E5E7F0", size: 0.5 }, catGridLine: { style: "none" }, catAxisLabelFontSize: 8, valAxisLabelFontSize: 9, showTitle: true, title: "Cumulative net cash, 25 years (₹ lakh)", titleFontSize: 11, titleFontFace: F }); }
    { const sl = K.frame("Year by year", "During the loan, after the loan, and what the society keeps");
      const ny = Math.ceil(L.tenure / 12), body = [];
      for (let y = 1; y <= Math.max(ny + 2, 5); y++) {
        const sl2 = L25.rows.slice((y - 1) * 12 + 1, y * 12 + 1), sum = (k) => sl2.reduce((t, r) => t + r[k], 0);
        body.push([`Year ${y}`, E.rs(sum("emi")), E.rs(sum("interest")), E.rs(sum("savings")), E.rs(sum("subsidy")), { text: E.rs(sum("net")), options: { bold: true, color: sum("net") >= 0 ? "1E8E5A" : "B8402C" } }, E.rs(sl2[sl2.length - 1].close)]);
      }
      K.table(sl, ["Year", "EMI paid", "Interest", "Solar savings", "Subsidy", "Net cash", "Loan left"], body, { fontSize: 11 }); }
    { const sl = K.frame("Loan vs paying upfront vs ZIP", "Cumulative net savings over 25 years (₹ lakh)");
      const yrs = cz.capex.years.map((y) => "Y" + y.year);
      sl.addChart(pptx.ChartType.line, [{ name: "CAPEX (upfront)", labels: yrs, values: cz.capex.years.map((y) => lk(y.M)) }, { name: "ZIP (flat EMI)", labels: yrs, values: cz.zip.years.map((y) => lk(y.M)) },
        { name: "Bank loan", labels: yrs, values: L25.rows.filter((r) => r.m > 0 && r.m % 12 === 0).map((r) => lk(r.cumNet)) }],
        { x: 0.5, y: 1.4, w: 8.2, h: 5.3, chartColors: [C.blue, C.cyan, "7C83D9"], lineSize: 2.5, lineDataSymbol: "none", showLegend: true, legendPos: "t", legendFontFace: F, catAxisLabelPos: "low",
          valAxisLabelFormatCode: "#,##0.0", valGridLine: { color: "E5E7F0", size: 0.5 }, catGridLine: { style: "none" }, catAxisLabelFontSize: 8, valAxisLabelFontSize: 9 });
      const at = (rows, m) => rows.filter((r) => r.m === m)[0].cumNet;
      K.table(sl, ["", "Upfront", "Loan"], [["Paid on day 1", E.rs(cz.capex.cost), E.rs(L.down)], ["10-year net savings", E.rs(cz.capex.sav10), E.rs(at(L25.rows, 120))], ["25-year net savings", E.rs(cz.capex.sav25), E.rs(at(L25.rows, 300))]],
        { x: 8.95, w: 3.9, colW: [1.5, 1.2, 1.2], fontSize: 10 }); }
    { const sl = K.frame("Documents & process for the loan", "The 120-day project clock starts from the later of design approval, signed PO, advance and the loan sanction letter");
      const docs = ["Society registration certificate & PAN", "Board / committee resolution for the loan and the solar project", "Last 12 months of electricity bills", "Bank statements of the society (as the lender asks)",
        "Approved SolarSquare design and the PO / proforma invoice", "Term-loan application details (for the PO and subsidy file)"];
      sl.addText([{ text: "WHAT THE BANK USUALLY ASKS FOR\n\n", options: { bold: true, color: C.cyan, fontSize: 10, charSpacing: 1 } }, ...docs.map((d) => ({ text: "• " + d + "\n", options: { color: C.ink, fontSize: 13 } }))],
        { x: 0.5, y: 1.5, w: 7.2, h: 5.0, fontFace: F, margin: 0, valign: "top" });
      const steps = ["Approve the design", "Apply for the loan with the PO", "Sanction letter → advance", "Installation & net metering", "Subsidy credited to the society"];
      steps.forEach((t, i) => { const y = 1.5 + i * 0.98;
        sl.addShape(pptx.ShapeType.ellipse, { x: 8.1, y, w: 0.6, h: 0.6, fill: { color: i === 4 ? C.cyan : C.blue }, line: { color: C.white, width: 0 } });
        sl.addText(String(i + 1), { x: 8.1, y, w: 0.6, h: 0.6, fontFace: F, fontSize: 15, bold: true, color: C.white, align: "center", valign: "middle", margin: 0 });
        sl.addText(t, { x: 8.9, y, w: 4, h: 0.6, fontFace: F, fontSize: 14, bold: true, color: C.navy, margin: 0, valign: "middle" }); }); }
    K.contact(["Techno-commercial proposal", "Loan & amortization schedule (Excel)", "ROI and CAPEX vs ZIP workbooks", "Draft purchase order"]);
    return pptx;
  }

  /* ───────────── OPEX plan deck ───────────── */
  function buildOpexDeck(PptxGenJS, s, R, assets) {
    const pptx = new PptxGenJS(), img = (assets && assets.img) || {}, cz = R.cz, O = E.opexFor(s, R);
    const K = kit(pptx, s, img, `${s.society} · ${E.fmtCap(s.capacity)} kWp · zero-investment OPEX plan`);
    pptx.title = `${s.society} – OPEX Plan`;
    K.cover("ZERO-INVESTMENT OPEX PLAN", s.society, `${E.fmtCap(s.capacity)} kWp rooftop solar · pay only for the units you use\n${E.longDate(E.parseDate(s.proposalDate))}`,
      [["OPEX tariff", `₹ ${O.ppaRate}/unit`], ["vs grid tariff", `₹ ${s.tariff}/unit (${Math.round(O.discountPct * 100)}% lower)`], ["Year-1 savings", E.rs(O.y1Save)]]);
    { const sl = K.frame("How the OPEX plan works", "No capital outlay: the society buys solar power, not the plant");
      const cards = [["1", "Investor funds the plant", "The full project cost is paid by the investor. No subsidy is claimed under OPEX."],
        ["2", `Society pays ₹ ${O.ppaRate}/unit`, `Only for units generated, for ${O.term} years, instead of the grid's ₹ ${s.tariff}/unit.`],
        ["3", "SolarSquare runs it", "Design, installation, monitoring, cleaning and maintenance through the term."],
        ["4", "Plant transfers to you", `After year ${O.term} the society owns the plant and keeps every rupee of savings.`]];
      cards.forEach(([n, t, d], i) => { const x = 0.5 + i * 3.13;
        sl.addShape(pptx.ShapeType.roundRect, { x, y: 1.55, w: 2.95, h: 4.6, rectRadius: 0.08, fill: { color: C.white }, line: { color: C.line, width: 0.75 } });
        sl.addShape(pptx.ShapeType.ellipse, { x: x + 0.25, y: 1.8, w: 0.65, h: 0.65, fill: { color: i === 3 ? C.cyan : C.blue }, line: { color: C.white, width: 0 } });
        sl.addText(n, { x: x + 0.25, y: 1.8, w: 0.65, h: 0.65, fontFace: F, fontSize: 16, bold: true, color: C.white, align: "center", valign: "middle", margin: 0 });
        sl.addText([{ text: t + "\n\n", options: { bold: true, color: C.navy, fontSize: 15 } }, { text: d, options: { color: C.ink, fontSize: 12 } }], { x: x + 0.25, y: 2.65, w: 2.5, h: 3.3, fontFace: F, margin: 0, valign: "top" }); });
      sl.addText(`Security deposit: ${Math.round(s.opex.depositPct * 100)}% of the project value (${E.rs(O.deposit)}), per the SolarSquare OPEX model.`, { x: 0.5, y: 6.35, w: 12.3, h: 0.35, fontFace: F, fontSize: 11, color: C.muted, margin: 0 }); }
    { const sl = K.frame("Your design at a glance", "From the approved SolarSquare design");
      const t = [["System size", `${E.fmtCap(s.capacity)} kWp`, s.modules ? `${s.modules} panels × ${s.moduleWp} Wp` : ""], ["Year-1 generation", `${E.inr(O.years[0].units)} units`, `${R.gen} kWh/kWp`],
        ["Project value", E.rs(cz.capex.cost), "funded by the investor"], ["Shading loss", s.shading ? `${Number(s.shading).toFixed(2)}%` : "–", "from the design"],
        ["Location", s.location || "–", ""], ["Structure", s.structure.split("–")[0].trim(), s.structure.split("–")[1] || ""]];
      t.forEach((x, i) => K.tile(sl, 0.5 + (i % 3) * 4.15, 1.55 + Math.floor(i / 3) * 2.2, 3.95, 1.95, x[0], x[1], x[2], i % 2 ? C.cyan : C.blue)); }
    K.designSlides(assets.design, "Your solar design");
    { const sl = K.frame("Commercial terms", "The numbers the committee signs up for");
      K.table(sl, ["Term", "OPEX plan"], [["Upfront investment by society", `${E.rs(O.deposit)} deposit (${Math.round(s.opex.depositPct * 100)}%)`], ["OPEX tariff", `₹ ${O.ppaRate}/unit` + (s.opex.ppaEsc ? `, +${E.pct(s.opex.ppaEsc)} a year` : ", fixed")],
        ["Current grid tariff", `₹ ${s.tariff}/unit, assumed +3% a year`], ["Term", `${O.term} years, then the plant transfers to the society`], ["Year-1 units", E.inr(O.years[0].units)],
        ["Year-1 payment to investor", E.rs(O.y1Pay)], ["Year-1 savings vs grid", { text: E.rs(O.y1Save), options: { bold: true, color: C.blue } }], ["25-year net savings", { text: E.rs(O.sav25), options: { bold: true, color: C.blue } }]],
        { w: 8.0, colW: [3.6, 4.4], fontSize: 12 });
      K.tile(sl, 8.8, 1.5, 4.05, 1.6, "You pay per unit", `₹ ${O.ppaRate}`, `instead of ₹ ${s.tariff} to the DISCOM`, C.blue);
      K.tile(sl, 8.8, 3.3, 4.05, 1.6, "Savings, year 1", E.rs(O.y1Save), `${Math.round(O.discountPct * 100)}% off every solar unit`, C.cyan);
      K.tile(sl, 8.8, 5.1, 4.05, 1.4, "From year " + (O.term + 1), "100% savings", "plant owned by the society", C.blue); }
    { const sl = K.frame("Where the money goes, year by year", "Grid bill avoided = payment to the investor + the society's savings (₹ lakh)");
      const yl = O.years.map((y) => "Y" + y.year);
      sl.addChart(pptx.ChartType.bar, [{ name: "Payment to investor", labels: yl, values: O.years.map((y) => lk(y.pay)) }, { name: "Society savings", labels: yl, values: O.years.map((y) => lk(y.save)) }],
        { x: 0.5, y: 1.4, w: 12.3, h: 5.3, barGrouping: "stacked", chartColors: ["A9B0E8", C.blue], showLegend: true, legendPos: "t", legendFontFace: F, valAxisLabelFormatCode: "#,##0.0",
          valGridLine: { color: "E5E7F0", size: 0.5 }, catGridLine: { style: "none" }, catAxisLabelFontSize: 9, valAxisLabelFontSize: 9, barGapWidthPct: 35 }); }
    { const sl = K.frame("OPEX vs CAPEX vs ZIP vs loan", "Cumulative net savings over 25 years (₹ lakh)");
      const L25 = E.loan({ cost: cz.capex.cost, dpPct: s.loanDp, rate: R.loan.rate, tenure: R.loan.tenure, subsidy: cz.capex.subsidy, subsidyMonth: s.subsidyMonth, savingsByYear: cz.zip.years.map((y) => y.F), start: R.start, horizon: 300 });
      const lyr = L25.rows.filter((r) => r.m > 0 && r.m % 12 === 0), yrs = O.years.map((y) => "Y" + y.year);
      sl.addChart(pptx.ChartType.line, [{ name: "OPEX", labels: yrs, values: O.years.map((y) => lk(y.cumNet)) }, { name: "CAPEX", labels: yrs, values: cz.capex.years.map((y) => lk(y.M)) },
        { name: "ZIP", labels: yrs, values: cz.zip.years.map((y) => lk(y.M)) }, { name: "Bank loan", labels: yrs, values: lyr.map((r) => lk(r.cumNet)) }],
        { x: 0.5, y: 1.4, w: 7.6, h: 5.3, chartColors: ["F5A623", C.blue, C.cyan, "7C83D9"], lineSize: 2.5, lineDataSymbol: "none", showLegend: true, legendPos: "t", legendFontFace: F, catAxisLabelPos: "low",
          valAxisLabelFormatCode: "#,##0.0", valGridLine: { color: "E5E7F0", size: 0.5 }, catGridLine: { style: "none" }, catAxisLabelFontSize: 8, valAxisLabelFontSize: 9 });
      K.table(sl, ["", "Day 1", "10 yrs", "25 yrs"], [["OPEX", E.lakh(O.deposit), E.lakh(O.sav10), E.lakh(O.sav25)], ["CAPEX", E.lakh(cz.capex.cost), E.lakh(cz.capex.sav10), E.lakh(cz.capex.sav25)],
        ["ZIP", E.lakh(cz.zip.down), E.lakh(cz.zip.sav10), E.lakh(cz.zip.sav25)], ["Loan", E.lakh(L25.down), E.lakh(lyr[9].cumNet), E.lakh(lyr[24].cumNet)]],
        { x: 8.35, w: 4.5, colW: [1.05, 1.15, 1.15, 1.15], fontSize: 10 }); }
    { const sl = K.frame("Is OPEX right for your society?", "Choose by what the committee values most");
      const pro = ["No capital outlay beyond the deposit", "Savings from the first bill", "Maintenance is the operator's job during the term", "Plant transfers to the society after the term"];
      const con = ["Lower 25-year savings than buying the plant", "No PM Surya Ghar subsidy under OPEX", `A ${O.term}-year contract with the operator`, "Needs a long-term roof-use agreement"];
      [[pro, "WHY SOCIETIES CHOOSE OPEX", "1E8E5A", "EEF9F3", "✓"], [con, "WHAT TO WEIGH", "B8402C", "FFF4F1", "•"]].forEach(([arr, t, col, fill, m], i) => { const x = 0.5 + i * 6.25;
        sl.addShape(pptx.ShapeType.roundRect, { x, y: 1.5, w: 6.0, h: 4.9, rectRadius: 0.08, fill: { color: fill }, line: { color: fill, width: 0 } });
        sl.addText([{ text: t + "\n\n", options: { bold: true, color: col, fontSize: 11, charSpacing: 1 } }, ...arr.map((a) => ({ text: `${m} ${a}\n\n`, options: { color: C.ink, fontSize: 14 } }))], { x: x + 0.3, y: 1.7, w: 5.4, h: 4.5, fontFace: F, margin: 0, valign: "top" }); }); }
    K.contact(["Techno-commercial proposal (CAPEX)", "CAPEX vs ZIP workbook", "Loan & amortization schedule", "This OPEX plan"]);
    return pptx;
  }

  root.buildComparisonDeck = buildComparisonDeck; root.buildLoanDeck = buildLoanDeck; root.buildOpexDeck = buildOpexDeck;
  root.buildDeck = buildDeck;
  if (typeof module !== "undefined" && module.exports) { module.exports = buildDeck; module.exports.buildComparisonDeck = buildComparisonDeck; module.exports.buildLoanDeck = buildLoanDeck; module.exports.buildOpexDeck = buildOpexDeck; }
})(typeof globalThis !== "undefined" ? globalThis : this);
