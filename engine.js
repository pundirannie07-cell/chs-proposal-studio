/* CHS Proposal Studio — engine
 * Pure logic shared by the browser app and the Node test harness:
 *  - design PDF field extraction
 *  - ROI (SolarEdge DCR / String) model  — exact port of ROI_Calculations template
 *  - CAPEX vs ZIP model                   — exact port of CAPEX_vs_ZIP template
 *  - reducing-balance loan schedule
 *  - proposal / PO placeholder maps, MoM text
 *  - DOCX + XLSX template patching (JSZip), loan workbook (ExcelJS), deck (PptxGenJS)
 */
(function (root) {
  "use strict";
  const E = {};

  /* ───────────── formatting ───────────── */
  E.inr = (n) => {
    if (n === null || n === undefined || isNaN(n)) return "–";
    const neg = n < 0;
    let s = String(Math.round(Math.abs(n)));
    if (s.length > 3) s = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + s.slice(-3);
    return (neg ? "-" : "") + s;
  };
  E.rs = (n) => "₹ " + E.inr(n);
  E.rsDash = (n) => "₹ " + E.inr(n) + "/-";
  E.lakh = (n) => "₹ " + (n / 1e5).toFixed(n >= 1e7 ? 1 : 2) + " L";
  E.fmtCap = (c) => (Math.round(c * 100) / 100).toFixed(2).replace(/\.?0+$/, "");
  E.pct = (x, d = 1) => (x * 100).toFixed(d) + "%";
  E.suffix = (d) => ([1, 21, 31].includes(d) ? "st" : [2, 22].includes(d) ? "nd" : [3, 23].includes(d) ? "rd" : "th");
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  E.MONTHS = MONTHS;
  E.parseDate = (iso) => {
    const [y, m, d] = String(iso).split("-").map(Number);
    return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  };
  E.isoDate = (dt) => dt.toISOString().slice(0, 10);
  E.addDays = (dt, n) => new Date(dt.getTime() + n * 864e5);
  E.longDate = (dt) => `${dt.getUTCDate()}${E.suffix(dt.getUTCDate())} ${MONTHS[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
  E.shortDate = (dt) => `${String(dt.getUTCDate()).padStart(2, "0")} ${MONTHS[dt.getUTCMonth()].slice(0, 3)} ${dt.getUTCFullYear()}`;
  E.excelSerial = (dt) => Math.round((dt.getTime() - Date.UTC(1899, 11, 30)) / 864e5);
  E.edate = (dt, months) => {
    const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + months, d = dt.getUTCDate();
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(d, last)));
  };
  E.safeName = (s) => String(s || "Project").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "");
  E.xmlEsc = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

  /* ───────────── constants (from the SolarSquare templates) ───────────── */
  E.GST = 0.089;
  E.RATES = { // Interest Rates sheet of CAPEX_vs_ZIP template
    tenures: [6, 12, 18, 24, 36, 60],
    CF: { flat: [0.101, 0.095, 0.094, 0.094, 0.095, 0.099], reducing: 0.17 }, // capacity < 50 kWp
    CS: { flat: [0.075, 0.075, 0.075, 0.075, 0.075, 0.075], reducing: 0.15 }, // capacity >= 50 kWp
  };
  E.flatRate = (cap, tenure) => {
    const i = E.RATES.tenures.indexOf(Number(tenure));
    if (i < 0) return NaN;
    return (cap < 50 ? E.RATES.CF : E.RATES.CS).flat[i];
  };
  E.reducingRate = (cap) => (cap < 50 ? E.RATES.CF : E.RATES.CS).reducing;
  E.PANEL_DEFAULT = "M-Perc Bifacial 540 Wp - Rayzon/Navitas";
  E.PROPOSAL_MILESTONES = [
    [0.15, "Advance with PO"], [0.15, "At the time of Design Approval"], [0.30, "Pre-dispatch of Solar Modules"],
    [0.30, "Pre-dispatch of Inverter & Structure"], [0.05, "At the time of Installation"], [0.05, "At the time of Commissioning"]];
  E.PO_MILESTONES = E.PROPOSAL_MILESTONES; // PO uses the same 15/15/30/30/5/5 schedule as the proposal
  E.TIMELINE = [ // Appendix A2 — [stage, description, base, start, end, dependency]
    ["Project handover", "Handover call between stakeholders", "OB", 1, 1, "Customer – documents"],
    ["Detailed engineering visit", "Layout mapping", "OB", 3, 5, "Customer – site access"],
    ["Design submission", "Module layout | SLD | 3-D model", "OB", 6, 10, ""],
    ["Design approval", "Module layout | SLD | 3-D model", "OB", 11, 14, "Customer – approval"],
    ["Material delivery", "Panels | Inverter | MMS | BOS", "OC", 10, 50, "Customer – payments"],
    ["Installation", "Earthing, structure, modules, inverter, cabling", "OC", 30, 70, "Customer – site access"],
    ["Net metering", "WCR submission, meter testing & installation", "OC", 70, 100, "DISCOM"],
    ["Meter merging", "If applicable", "OC", 100, 110, "DISCOM"],
    ["Solar bill", "Generation reflects in the actual bill", "OC", 130, 160, "DISCOM"],
    ["Bill correction – name", "Name change application (if applicable)", "OC", 0, 30, "DISCOM & customer"],
    ["Bill correction – load", "Load change application (if applicable)", "OC", 30, 70, "DISCOM & customer"],
  ];
  E.OC_OFFSET = 14; // order confirmed = design approval end (OB+14)

  /* ───────────── design PDF extraction ───────────── */
  E.extractDesign = (text, filename) => {
    const out = {}, src = {};
    const set = (k, v, how) => { if (v !== undefined && v !== null && v !== "" && !(typeof v === "number" && isNaN(v))) { out[k] = v; src[k] = how; } };
    let m;
    m = text.match(/(\d+(?:\.\d+)?)\s*kWp\b/i) || text.match(/DC\s*Capacity[^\d\n]{0,12}(\d+\.\d+)/i);
    if (m) set("capacity", parseFloat(m[1]), "pdf");
    m = text.match(/AC\s*Capacity[^\d\n]{0,30}(\d+(?:\.\d+)?)/i);
    if (m) set("acCapacity", parseFloat(m[1]), "pdf");
    m = text.match(/(\d+)\s*Nos\./i);
    if (m) set("modules", parseInt(m[1], 10), "pdf");
    m = text.match(/\((\d{3})\s*Wp\)/i) || text.match(/(\d{3})\s*Wp\b/i);
    if (m) set("moduleWp", parseInt(m[1], 10), "pdf");
    m = text.match(/Solar\s*edge[^\d\n]{0,40}?(\d{3,4})\s*kWh\s*\/\s*kWp/i);
    if (m) set("seGen", parseInt(m[1], 10), "pdf");
    m = text.match(/String\s*Inverter[^\d\n]{0,40}?(\d{3,4})\s*kWh\s*\/\s*kWp/i);
    if (m) set("strGen", parseInt(m[1], 10), "pdf");
    m = text.match(/GHI\s*\([^)]*\)[^\d\n]{0,20}(\d{3,4})/i);
    if (m) set("ghi", parseInt(m[1], 10), "pdf");
    m = text.match(/(\d+(?:\.\d+)?)\s*%\s*shading/i) || text.match(/shading\s*loss[^\d\n]{0,25}(\d+(?:\.\d+)?)\s*%/i);
    if (m) set("shading", parseFloat(m[1]), "pdf");
    m = text.match(/(\d+\.\d+),\s*(\d+\.\d+)\s*\(([^)]+)\)/);
    if (m) { set("location", m[3].trim(), "pdf"); set("latlng", `${m[1]}, ${m[2]}`, "pdf"); }
    m = text.match(/Name\s+Location[^\n]*\n\s*([A-Za-z][A-Za-z0-9 ,&.\-_']+?)\s+\d+\.\d+,\s*\d+\.\d+/);
    if (m) set("society", m[1].trim(), "pdf");
    if (!out.society && filename) {
      let stem = filename.replace(/\.[^.]+$/, "").replace(/^R\d+[_\- ]+/i, "").replace(/[_\- ]*\d+(?:\.\d+)?[_\- ]*kWp.*$/i, "");
      stem = stem.replace(/_+/g, " ").replace(/^[\s-]+|[\s-]+$/g, "");
      if (stem) set("society", stem, "filename");
    }
    if (!out.capacity && filename) {
      m = filename.match(/(\d+(?:\.\d+)?)[_\- ]*kWp/i);
      if (m) set("capacity", parseFloat(m[1]), "filename");
    }
    return { fields: out, source: src };
  };

  /* ───────────── XIRR (Excel convention, 365-day year) ───────────── */
  E.xirr = (cfs, serials) => {
    const d0 = serials[0];
    const npv = (r) => cfs.reduce((s, c, i) => s + c / Math.pow(1 + r, (serials[i] - d0) / 365), 0);
    const dnpv = (r) => cfs.reduce((s, c, i) => { const t = (serials[i] - d0) / 365; return s - t * c / Math.pow(1 + r, t + 1); }, 0);
    let r = 0.1;
    for (let k = 0; k < 100; k++) {
      const f = npv(r), df = dnpv(r);
      if (!isFinite(f) || !isFinite(df) || df === 0) break;
      const nr = r - f / df;
      if (Math.abs(nr - r) < 1e-12) { r = nr; return r; }
      r = nr;
      if (r <= -0.999) r = -0.99;
    }
    let lo = -0.99, hi = 10; // bisection fallback
    if (npv(lo) * npv(hi) > 0) return NaN;
    for (let k = 0; k < 300; k++) {
      const mid = (lo + hi) / 2;
      if (npv(lo) * npv(mid) <= 0) hi = mid; else lo = mid;
    }
    return (lo + hi) / 2;
  };

  /* ───────────── ROI model (SolarEdge DCR / String sheets) ───────────── */
  // one sheet; kind = "se" | "str"
  E.roiSheet = (p, kind) => {
    const c = {};
    const B4 = p.cap, B5 = B4 * 1000 * p.rate, B6 = B5 * 1.089, B7 = B4 * p.subsidyPerKw;
    const B8 = p.gen, B9 = p.deg1, B10 = p.deg2, B11 = B8 * B4, B12 = p.tariff, B13 = 0.03, B14 = 1889;
    const B15 = p.amc, B16 = 0.06, B17 = 0.002;
    Object.assign(c, { B4, B5, B6, B7, B8, B9, B10, B11, B12, B13, B14, B15, B16, B17, B19: B6 - B7 });
    const start = p.start; // Date
    const serial = [E.excelSerial(start), E.excelSerial(E.edate(start, 12))];
    for (let r = 6; r <= 29; r++) serial.push(serial[serial.length - 1] + ((r - 5) % 4 === 0 ? 366 : 365));
    const rows = [];
    let G5 = B11, H = B12, J = 0, K5 = B6 * B17;
    for (let r = 4; r <= 29; r++) {
      const n = r - 4;
      const row = { year: n, serial: serial[n] };
      if (r === 4) {
        Object.assign(row, { G: null, H: null, I: B7, J: 0, K: 0, L: 0 });
        row.M = row.I + 0 + 0 + 0 - B6;
      } else {
        row.G = r === 5 ? G5 : r === 6 ? G5 * (1 - B9) : G5 * (1 - B9 - (n - 2) * B10);
        if (r > 5) H = H * (1 + B13);
        row.H = H;
        row.I = row.G * row.H;
        if (n <= 5) J = 0; else if (n === 6) J = B15 * B4; else J = J * (1 + B16);
        row.J = J;
        row.K = K5;
        if (kind === "se") row.L = n === 13 ? 3500 * B4 : 0;
        else row.L = [6, 11, 16, 21].includes(n) ? 3000 * B4 : 0;
        row.M = row.I - (row.J + row.K + row.L);
      }
      rows.push(row);
      const R = r;
      c["E" + R] = n; c["F" + R] = serial[n];
      if (row.G !== null) { c["G" + R] = row.G; c["H" + R] = row.H; }
      c["I" + R] = row.I; c["J" + R] = row.J; c["K" + R] = row.K; c["L" + R] = row.L; c["M" + R] = row.M;
    }
    const xirr = E.xirr(rows.map((x) => x.M), rows.map((x) => x.serial));
    const lifetime = rows.slice(1).reduce((s, x) => s + x.M, 0);
    c.B22 = xirr; c.B26 = lifetime; c.B28 = 1 / xirr; c.C28 = 12 / xirr;
    c.N5 = rows[1].I / 12; c.G30 = rows[1].G / 12; c.I30 = rows[1].I / 12; c.O12 = rows[6].J / B6;
    c.O4 = 44 * 0.54; c.O5 = 111.24 - 44 * 0.54; c.S4 = 150000; c.S5 = 150000 / 219; c.S6 = 219 * 3400;
    // cumulative cash position for charts (year 0 = net investment outflow)
    let cum = 0;
    const cumulative = rows.map((x) => (cum += x.M));
    const breakevenYear = cumulative.findIndex((v) => v >= 0);
    return {
      cells: c, rows, xirr, lifetime, paybackYears: 1 / xirr, paybackMonths: 12 / xirr,
      pre: B5, post: B6, subsidy: B7, net: B6 - B7, y1Gen: B11, y1Savings: rows[1].I, cumulative, breakevenYear,
      lifetimeGen: rows.slice(1).reduce((s, x) => s + x.G, 0),
    };
  };

  E.roi = (p) => {
    const common = { cap: p.cap, tariff: p.tariff, amc: p.amc, deg1: p.deg1, deg2: p.deg2, subsidyPerKw: p.subsidyPerKw, start: p.start };
    const se = E.roiSheet({ ...common, rate: p.seRate, gen: p.seGen }, "se");
    const st = E.roiSheet({ ...common, rate: p.strRate, gen: p.strGen }, "str");
    const S = {
      B3: p.cap, C3: p.cap, B5: p.seRate, C5: p.strRate, B6: p.tariff, C6: p.tariff, B7: p.seGen, C7: p.strGen,
      B8: p.amc, C8: p.amc, B9: p.deg1, C9: p.deg1, B10: p.deg2, C10: p.deg2, B11: p.subsidyPerKw, C11: p.subsidyPerKw,
      B14: se.pre, C14: st.pre, B15: se.post, C15: st.post, B16: se.subsidy, C16: st.subsidy, B17: se.net, C17: st.net,
      B18: se.y1Savings, C18: st.y1Savings, B19: se.y1Savings / 12, C19: st.y1Savings / 12, B20: se.lifetime, C20: st.lifetime,
      B21: se.paybackMonths, C21: st.paybackMonths,
    };
    if (p.acSe) S.B4 = p.acSe;
    if (p.acStr) S.C4 = p.acStr;
    // String sheet pulls shared assumptions from the SolarEdge sheet (same constants)
    return { se, st, summary: S };
  };

  /* ───────────── CAPEX vs ZIP model ───────────── */
  E.cxSheet = (q, isZip) => {
    const c = {};
    const B2 = q.cap, B3 = q.acCap, D3 = q.rate, J1 = q.gen, J2 = q.tariff;
    const D1 = q.panelMake || E.PANEL_DEFAULT;
    const H2 = isZip ? q.dp : 1, H3 = isZip ? q.tenure : 0;
    const L1 = D1 === E.PANEL_DEFAULT ? 0.02 : 0.015;
    const L2 = isZip ? 0.0095 : 0.0055, L3 = 0.03;
    const F1 = D3 * B2 * 1.089 * 1000, H1 = q.subsidyPerKw * B2;
    const F2 = isZip ? F1 * (1 - H2) : 0, F3 = D3 * B2 * 1.089 * 1000 - H1, F4 = H2 * F1, J3 = J1 * J2 * B2;
    const D2 = D1 === E.PANEL_DEFAULT ? Math.floor(B2 / 0.54) : Math.floor(B2 / 0.56);
    const rate = E.flatRate(B2, H3);
    const C8 = isZip ? ((F2 * rate / 12 * H3 + F2) / H3) * 12 : 0;
    Object.assign(c, { B2, B3, D3, J1, J2, F1, H1, L1, D2, F2, F3, F4, J3, H2, H3, L2, L3, B4: C8 / 12 });
    const years = [];
    const rowOf = (y) => (y <= 10 ? 7 + y : 8 + y); // year 1 → row 8 … year 10 → row 17, year 11 → row 19
    let K = 0, L = 0, F = 0, C = C8;
    for (let y = 1; y <= 25; y++) {
      const r = rowOf(y);
      const B = y === 1 ? F4 : 0;
      if (y === 1) C = C8; else if (y <= 5) C = H3 > (y - 1) * 12 ? C : 0; else C = 0;
      const D = B + C;
      const Ev = y === 1 ? H1 : 0;
      if (y === 1) F = B2 * J2 * J1; else if (y === 2) F = F * (1 - L1) * (1 + L3); else F = F * (1 - L2) * (1 + L3);
      const G = Ev + F, Hn = D - G;
      K += D; L += G;
      const M = L - K;
      years.push({ year: y, B, C, D, E: Ev, F, G, H: Hn, K, L, M });
      Object.assign(c, { ["A" + r]: y, ["J" + r]: y, ["F" + r]: F, ["G" + r]: G, ["H" + r]: Hn, ["K" + r]: K, ["L" + r]: L, ["M" + r]: M });
      if (y <= 5) { c["C" + r] = C; c["D" + r] = D; }
      if (y === 1) { c.B8 = B; c.E8 = Ev; c.I8 = B - Ev; }
    }
    c.B5 = years[0].F / 12;
    c.D18 = years.slice(0, 5).reduce((s, x) => s + x.D, 0);
    c.G18 = 0;
    return {
      cells: c, years, cost: F1, subsidy: H1, net: F3, down: F4, loan: F2, annualEmi: C8, monthlyEmi: C8 / 12, flatRate: rate,
      tenure: H3, y1Savings: years[0].F, monthlySavings: years[0].F / 12, totalPaid5: c.D18,
      sav5: years[4].M, sav10: years[9].M, sav25: years[24].M, panels: D2,
    };
  };

  E.capexZip = (q) => {
    const zip = E.cxSheet(q, true), capex = E.cxSheet(q, false);
    const cmp = {
      B5: capex.cells.B2, B7: zip.cells.J1, B9: capex.cost, C9: zip.totalPaid5, B10: capex.subsidy, C10: zip.subsidy,
      B11: capex.net, C11: zip.totalPaid5 - zip.subsidy, D11: zip.totalPaid5 - zip.subsidy - capex.net,
      B12: capex.sav5, C12: zip.sav5, B13: capex.sav10, C13: zip.sav10, B14: capex.sav25, C14: zip.sav25, B15: capex.cost / 82,
    };
    return { zip, capex, cmp };
  };

  /* ───────────── reducing-balance loan ───────────── */
  E.loan = (o) => {
    // o: cost, dpPct, rate (annual, reducing), tenure (months), subsidy, subsidyMonth, savingsByYear[], start Date
    const down = o.cost * o.dpPct, P = o.cost - down, i = o.rate / 12, n = o.tenure;
    const emi = i === 0 ? P / n : (P * i * Math.pow(1 + i, n)) / (Math.pow(1 + i, n) - 1);
    const rows = [];
    let bal = P, cumInt = 0, cumNet = -down;
    rows.push({ m: 0, date: o.start, open: null, emi: 0, interest: 0, principal: 0, close: P, cumInt: 0, savings: 0, subsidy: 0, net: -down, cumNet });
    const months = Math.max(n, o.horizon || 0);
    for (let m = 1; m <= months; m++) {
      const inLoan = m <= n;
      const open = bal, interest = inLoan ? open * i : 0, pay = inLoan ? emi : 0, principal = pay - interest;
      bal = inLoan ? open - principal : 0;
      if (Math.abs(bal) < 1e-6) bal = 0;
      cumInt += interest;
      const y = Math.floor((m - 1) / 12);
      const savings = (o.savingsByYear[y] || 0) / 12;
      const subsidy = m === o.subsidyMonth ? o.subsidy : 0;
      const net = savings + subsidy - pay;
      cumNet += net;
      rows.push({ m, date: E.edate(o.start, m), open, emi: pay, interest, principal, close: bal, cumInt, savings, subsidy, net, cumNet });
    }
    const totalInterest = emi * n - P;
    return {
      down, principal: P, emi, rate: o.rate, tenure: n, totalInterest, totalPaid: down + emi * n, rows,
      netCost: down + emi * n - o.subsidy, coverY1: (o.savingsByYear[0] / 12) / emi,
    };
  };

  /* ───────────── master compute ───────────── */
  E.defaults = () => ({
    society: "", location: "", capacity: 0, acCapacity: 0, modules: 0, moduleWp: 540, seGen: 0, strGen: 0, ghi: 0, shading: 0,
    seRate: 0, strRate: 0, tariff: 0, proposalDate: E.isoDate(new Date()), structure: "WindPro Mount – 8 ft elevated",
    optimizerWarranty: 12, amc: 1000, subsidyPerKw: 18000, deg1: 0.02, deg2: 0.0095,
    variant: "se", dp: 0.10, zipTenure: 36, loanRate: 0, loanTenure: 36, loanDp: 0.20, loanFee: 0.01, loanStamp: 0.003, subsidyMonth: 5,
    wings: 0, wingNames: "",
    panelBrand: "Premier Energies", inverterBrand: "SolarEdge",
    sign: { name: "Ananya Pundir", designation: "Business Development Manager CHS", phone: "8657060764", email: "ananya.pundir@solarsquare.in" },
    po: {
      customerName: "", address: "", email: "", gstin: "", date: E.isoDate(new Date()), expiry: "", capacityLabel: "",
      custSignatory: "", custDesignation: "(Designation)", sseDesignation: "(Designation)", discom: "MSEDCL", timelineDays: 120,
      usdRate: 95, pr: "75%", expectedGen: 0, ghi: 0, moduleMake: "Premier / Navitas", moduleSpec: "", inverterMake: "",
      inverterSpec: "", inverterWarranty: "", structureHeight: "8 ft / 6 ft", acCableSpec: "As per approved design",
      amcYears: 5, milestones: E.PO_MILESTONES.map(([p, n]) => ({ pct: p, name: n })),
    },
    notes: "", pending: ["", "", "", ""],
    library: { sve: true, mahi: true, sops: true, map: true, highrise: true, usp: true, letter: true },
    both: false, sub: { stage: 0, dates: {}, appNo: "", consumerNo: "" },
    opex: { ppa: 0, ppaEsc: 0, term: 10, depositPct: 0.10 },
    vendors: [],
    mail: { to: "", cc: "", subject: "", body: "", edited: false },
  });

  E.compute = (s) => {
    const start = E.parseDate(s.proposalDate);
    const roi = E.roi({
      cap: s.capacity, seRate: s.seRate, strRate: s.strRate, seGen: s.seGen, strGen: s.strGen, tariff: s.tariff,
      amc: s.amc, deg1: s.deg1, deg2: s.deg2, subsidyPerKw: s.subsidyPerKw, start, acSe: s.acCapacity, acStr: s.acCapacity,
    });
    const v = s.variant === "str" ? "str" : "se";
    const rate = v === "se" ? s.seRate : s.strRate, gen = v === "se" ? s.seGen : s.strGen;
    const cz = E.capexZip({
      cap: s.capacity, acCap: s.acCapacity || Math.floor(s.capacity), rate, gen, tariff: s.tariff, dp: s.dp,
      tenure: s.zipTenure, subsidyPerKw: s.subsidyPerKw,
    });
    const loanRate = s.loanRate || E.reducingRate(s.capacity);
    const loan = E.loan({
      cost: cz.capex.cost, dpPct: s.loanDp, rate: loanRate, tenure: s.loanTenure, subsidy: cz.capex.subsidy,
      subsidyMonth: s.subsidyMonth, savingsByYear: cz.zip.years.map((y) => y.F), start, horizon: 0,
    });
    const chosen = v === "se" ? roi.se : roi.st;
    return { roi, cz, loan, v, chosen, rate, gen, start };
  };

  /* ───────────── validation ───────────── */
  E.missing = (s) => {
    const req = [["society", "Society name"], ["capacity", "DC capacity (kWp)"], ["seGen", "SolarEdge generation (kWh/kWp)"],
      ["strGen", "String generation (kWh/kWp)"], ["seRate", "SolarEdge rate (₹/Wp)"], ["strRate", "String rate (₹/Wp)"], ["tariff", "Tariff (₹/unit)"]];
    return req.filter(([k]) => !s[k]).map(([, l]) => l);
  };

  /* ───────────── proposal placeholders ───────────── */
  E.proposalMap = (s, R) => {
    const d = E.parseDate(s.proposalDate), se = R.roi.se, st = R.roi.st;
    return {
      "{{SOCIETY_NAME}}": s.society, "{{DATE_DAY}}": String(d.getUTCDate()), "{{DATE_SUFFIX}}": E.suffix(d.getUTCDate()),
      "{{DATE_MONTH_YEAR}}": ` ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`, "{{CAPACITY_KWP}}": (Math.round(s.capacity * 100) / 100).toFixed(2),
      "{{STRUCTURE_HEIGHTS}}": s.structure, "{{OPTIMIZER_WARRANTY_YEARS}}": String(s.optimizerWarranty),
      "{{EXPECTED_GEN_OPTIMIZER}}": String(s.seGen), "{{EXPECTED_GEN_STRING}}": String(s.strGen),
      "{{SHADING_LOSS_PCT}}": (s.shading ? Number(s.shading).toFixed(2) : "0.00") + "%",
      "{{OPTIMIZER_RATE_PER_WP}}": `Rs. ${s.seRate}/wp + GST`, "{{STRING_RATE_PER_WP}}": `Rs. ${s.strRate}/wp + GST`,
      "{{OPTIMIZER_PRICE_EXCL_GST}}": E.rsDash(se.pre), "{{STRING_PRICE_EXCL_GST}}": E.rsDash(st.pre),
      "{{OPTIMIZER_PRICE_INCL_GST}}": E.rsDash(se.post), "{{STRING_PRICE_INCL_GST}}": E.rsDash(st.post),
      "{{SUBSIDY}}": "(" + E.rs(se.subsidy), "{{NET_INVESTMENT_OPTIMIZER}}": E.rsDash(se.post - se.subsidy),
      "{{NET_INVESTMENT_STRING}}": E.rsDash(st.post - st.subsidy),
      "{{SIGN_NAME}}": s.sign.name, "{{SIGN_DESIGNATION}}": s.sign.designation, "{{SIGN_PHONE}}": s.sign.phone, "{{SIGN_EMAIL}}": s.sign.email,
    };
  };

  /* ───────────── PO placeholders ───────────── */
  E.poMilestones = (total, list) => {
    const rows = list.map((m) => ({ name: m.name, pct: Number(m.pct), pre: Math.round(total * Number(m.pct)) }));
    const drift = Math.round(total) - rows.reduce((a, r) => a + r.pre, 0);
    if (rows.length) rows[rows.length - 1].pre += drift; // keep the column summing to the order value
    rows.forEach((r) => { r.gst = Math.round(r.pre * E.GST); r.incl = r.pre + r.gst; });
    const t = rows.reduce((a, r) => ({ pre: a.pre + r.pre, gst: a.gst + r.gst, incl: a.incl + r.incl, pct: a.pct + r.pct }), { pre: 0, gst: 0, incl: 0, pct: 0 });
    return { rows, total: t };
  };

  E.poMap = (s, R) => {
    const po = s.po, v = R.v, cap = s.capacity;
    const total = cap * 1000 * R.rate;
    const ms = E.poMilestones(total, po.milestones);
    const subsidy = cap * s.subsidyPerKw;
    const ob = E.parseDate(po.date), oc = E.addDays(ob, E.OC_OFFSET);
    const map = {
      "{{PO_DATE}}": E.longDate(ob), "{{CUSTOMER_NAME}}": po.customerName || s.society, "{{CUSTOMER_ADDRESS}}": po.address || "",
      "{{CUSTOMER_EMAIL}}": po.email || "", "{{CUSTOMER_GSTIN}}": po.gstin || "",
      "{{CAPACITY_LABEL}}": po.capacityLabel || `${Math.round(cap)} (${(Math.round(cap * 100) / 100).toFixed(2)}) kWp`,
      "{{OFFER_EXPIRY}}": po.expiry ? E.longDate(E.parseDate(po.expiry)) : E.longDate(E.addDays(ob, 15)),
      "{{SSE_SIGNATORY}}": s.sign.name, "{{SSE_DESIGNATION}}": po.sseDesignation || s.sign.designation,
      "{{CUST_SIGNATORY}}": po.custSignatory || po.customerName || s.society, "{{CUST_DESIGNATION}}": po.custDesignation || "(Designation)",
      "{{TIMELINE_DAYS}}": String(po.timelineDays), "{{RATE_LABEL}}": `₹ ${R.rate} per Wp`,
      "{{TOTAL_PRE}}": E.rs(ms.total.pre), "{{TOTAL_INCL}}": E.rs(ms.total.incl), "{{SUBSIDY}}": E.rs(subsidy),
      "{{NET_COST}}": E.rs(ms.total.incl - subsidy), "{{GST_PCT}}": "8.9%", "{{USD_RATE}}": String(po.usdRate),
      "{{EXPECTED_GEN}}": String(po.expectedGen || R.gen), "{{GHI}}": String(po.ghi || s.ghi || 1850), "{{PR}}": po.pr,
      "{{SUBSIDY_PER_KWP}}": E.inr(s.subsidyPerKw), "{{DISCOM}}": po.discom,
      "{{MODULE_MAKE}}": po.moduleMake, "{{MODULE_SPEC}}": po.moduleSpec || `DCR Monoperc – ${s.moduleWp || 540} Wp`,
      "{{INVERTER_MAKE}}": po.inverterMake || (v === "se" ? "SolarEdge" : "Growatt / Sungrow / Equivalent"),
      "{{INVERTER_SPEC}}": po.inverterSpec || (v === "se" ? "SolarEdge inverter with power optimisers" : "On-grid string inverter"),
      "{{INVERTER_WARRANTY}}": po.inverterWarranty || (v === "se" ? "12 Years and 25 years on optimisers" : "As per OEM warranty"),
      "{{STRUCTURE_HEIGHT}}": po.structureHeight, "{{AC_CABLE_SPEC}}": po.acCableSpec,
      "{{AMC_YEARS}}": String(po.amcYears), "{{AMC_NEXT_YEAR}}": `${Number(po.amcYears) + 1}${E.suffix(Number(po.amcYears) + 1)}`,
      "{{OB_DATE}}": E.shortDate(ob), "{{OC_DATE}}": E.shortDate(oc),
      "{{MT_PRE}}": E.inr(ms.total.pre), "{{MT_GST}}": E.inr(ms.total.gst), "{{MT_INCL}}": E.inr(ms.total.incl),
    };
    for (let i = 0; i < 6; i++) {
      const r = ms.rows[i] || { name: "", pct: 0, pre: 0, gst: 0, incl: 0 };
      map[`{{M${i + 1}_NAME}}`] = r.name; map[`{{M${i + 1}_PCT}}`] = ms.rows[i] ? Math.round(r.pct * 1000) / 10 + "%" : "";
      map[`{{M${i + 1}_PRE}}`] = ms.rows[i] ? E.inr(r.pre) : ""; map[`{{M${i + 1}_GST}}`] = ms.rows[i] ? E.inr(r.gst) : "";
      map[`{{M${i + 1}_INCL}}`] = ms.rows[i] ? E.inr(r.incl) : "";
    }
    E.TIMELINE.forEach(([, , base, a, b], i) => {
      const o = base === "OB" ? ob : oc;
      map[`{{T${i + 1}_S}}`] = E.shortDate(E.addDays(o, a));
      map[`{{T${i + 1}_E}}`] = E.shortDate(E.addDays(o, b));
    });
    return { map, ms, subsidy, total, ob, oc };
  };

  /* ───────────── MoM (port of build_mom.py) ───────────── */
  E.buildMoM = (s, R) => {
    const D = "━━━━━━━━━━━━━━━━━━", cap = s.capacity, panel = s.panelBrand, inv = s.inverterBrand, L = [];
    L.push("☀️ *MINUTES OF MEETING* ☀️", `*${s.society}*`);
    if (s.location) L.push(`📍 ${s.location}`);
    L.push("📅 *Date:* __________", "🤝 *Agenda:* Rooftop Solar Discussion with SolarSquare Energy", "");
    L.push(D, "📊 *PROJECT SNAPSHOT*");
    let size = `• System size: *${E.fmtCap(cap)} kWp*`;
    if (s.modules && s.moduleWp) size += ` (${s.modules} panels × ${s.moduleWp} Wp)`;
    L.push(size);
    let annual = null;
    if (s.seGen) {
      annual = cap * s.seGen;
      L.push(`• Expected generation: *~${E.inr(annual)} units/year* (≈ ${E.inr(annual / 12)} units/month)`);
    }
    L.push(`• PM Surya Ghar subsidy (est.): *₹ ${E.inr(cap * s.subsidyPerKw)}*`);
    if (annual && s.tariff) L.push(`• Est. Year-1 savings: *₹ ${E.inr(annual * s.tariff)}* (@ ₹${s.tariff}/unit)`);
    L.push(D, "");
    const sec = [
      ["1. 🎯 Client Requirement", `The meeting opened with a review of the society's power requirement — a rooftop solar system of *${E.fmtCap(cap)} kWp*.`],
      ["2. 📐 System Design Overview", "We walked through the proposed design for the site — panel layout, system capacity and expected generation."],
      ["3. 🏢 Roof Feasibility & Panel Placement", "We discussed why accurate roof measurement and careful panel placement matter: they maximise generation and keep the installation structurally safe."],
      ["4. 🛡️ Safety Certifications", "SolarSquare outlined the complete set of safety certifications a solar plant should hold — and the compliance standards every SolarSquare installation meets."],
      [`5. 🔆 Solar Panels — ${panel}`, `${panel} panels were discussed. The *EL (electroluminescence) test report* was highlighted as a key quality checkpoint, backed by SolarSquare's added assurance on panel quality and performance.`],
      [`6. ⚡ Inverters — ${inv}`, `${inv} was discussed as the inverter brand under consideration. Three inverter technology options were presented and compared for the society's reference.`],
      ["7. 🏗️ Mounting Structure — WindPro Mount", "SolarSquare's proprietary *WindPro Mount* was introduced, along with its advantages over the standard/generic structures used by other vendors."],
      ["8. 🔧 Service & After-Sales", "We closed on long-term care: SolarSquare's *in-house service team* gives the society one accountable partner for maintenance — unlike vendors who outsource after-sales support."],
    ];
    sec.forEach(([t, b]) => L.push(`*${t}*`, b, ""));
    L.push(D, "📌 *9. PENDING FROM SOLARSQUARE*");
    const pend = (s.pending && s.pending.length ? s.pending : ["", "", "", ""]);
    pend.forEach((p, i) => L.push(`${i + 1}. ${p && p.trim() ? p.trim() : "__________"}`));
    L.push(D, "");
    L.push("🔗 *10. REFERENCE LINKS*",
      panel === "Premier Energies" ? `• ${panel} (panels): https://www.premierenergies.com/` : `• ${panel} (panels)`,
      inv === "SolarEdge" ? `• ${inv} India (inverters): https://www.solaredge.in/` : `• ${inv} (inverters)`,
      "• SolarSquare Energy — website: https://www.solarsquare.in",
      "• SolarSquare Energy — YouTube: https://www.youtube.com/@SolarSquareEnergy",
      "• SolarSquare Energy — Instagram: https://www.instagram.com/solarsquare.in",
      "• PM Surya Ghar — Registered Vendors (SolarSquare): https://pmsuryaghar.gov.in/#/registered-vendors", "");
    L.push("🚀 *NEXT STEPS*",
      "We'll share the pending items above at the earliest. We'd be glad to present to the full committee / AGM and answer any questions, so the society can move ahead with its solar decision.",
      "", "Thank you for your time! 🙏", `*${s.sign.name}*`, s.sign.designation.replace("Manager CHS", "Manager – CHS"),
      `SolarSquare Energy | 📞 ${s.sign.phone}`);
    return L.join("\n");
  };

  /* ───────────── society email (pre-filled, plain text) ───────────── */
  E.SOPS = [
    ["SOP-003_Drilling_into_Roof.pdf", "Drilling into the roof (SOP-003)"],
    ["SOP-005_Dust_Removal.pdf", "Dust removal from every hole (SOP-005)"],
    ["SOP-004_Chemical_Anchoring.pdf", "Hilti chemical anchoring (SOP-004)"],
  ];
  E.VIDEOS = {
    sve: ["String_vs_SolarEdge_explainer.mp4", "String vs SolarEdge explainer (1 min)"],
    mahi: ["Solar_School_with_MahiCool.mp4", "Solar School with MahiCool (20 sec)"],
  };
  E.parseEmails = (txt) => {
    const all = String(txt || "").split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
    const ok = all.filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
    return { ok: [...new Set(ok)], bad: all.filter((x) => !ok.includes(x)) };
  };
  E.buildEmail = (s, R) => {
    const c = R.chosen, v = R.v === "se" ? "SolarEdge (optimiser) option" : "String inverter option";
    const lib = s.library || {};
    const extras = [];
    if (lib.usp) extras.push("our USP document for housing societies");
    if (lib.letter) extras.push("a reference letter from Silver Crest CHS, Kamothe (135 kW)");
    if (lib.sve) extras.push(E.VIDEOS.sve[1]);
    if (lib.mahi) extras.push(E.VIDEOS.mahi[1]);
    if (lib.sops) extras.push("our installation SOPs: drilling, dust removal and chemical anchoring");
    const subject = `${s.society}: ${E.fmtCap(s.capacity)} kWp rooftop solar proposal from SolarSquare`;
    const L = [
      `Dear Committee Members of ${s.society},`, "",
      `Thank you for your time. Please find attached the complete rooftop solar pack for your ${E.fmtCap(s.capacity)} kWp system.`, "",
      `At a glance (${v}):`,
      `• Project cost: ${E.rs(c.post)} incl. GST`,
      `• PM Surya Ghar subsidy (est.): ${E.rs(c.subsidy)}`,
      `• Net investment: ${E.rs(c.net)}`,
      `• Year-1 generation: about ${E.inr(c.y1Gen)} units; Year-1 savings: about ${E.rs(c.y1Savings)} (at ₹${s.tariff}/unit)`,
      `• Payback: about ${Math.round(c.paybackMonths)} months; 25-year savings: about ${E.rs(c.lifetime)}`, "",
      "Attached in the ZIP:",
      "1. Techno-commercial proposal",
      "2. Society presentation and the loan proposal deck (3, 4 and 5-year EMI options)",
      `3. ROI calculations and the CAPEX vs ZIP plan${s.both ? ", for SolarEdge and for String" : ""}`,
      `4. Draft purchase order${s.both ? "s for both options" : ""}`,
      "5. Minutes of our meeting",
    ];
    if (extras.length) L.push(`6. Why SolarSquare: ${extras.join("; ")}`);
    L.push("", `PM Surya Ghar subsidy: SolarSquare files and tracks the society's application on ${E.PMSG_URL}${s.sub && s.sub.stage ? ` (status today: ${E.subsidyCells(s)[0].replace(/^\d+\. /, "").toLowerCase()}${s.sub.appNo ? ", application " + s.sub.appNo : ""})` : ""}.`);
    L.push("", "Next step: once the committee approves the design, we lock the price with the purchase order and start the engineering visit. We would be glad to present to the full committee or AGM.", "",
      "Warm regards,", s.sign.name, s.sign.designation, `SolarSquare Energy | ${s.sign.phone} | ${s.sign.email}`);
    return { subject, body: L.join("\n") };
  };
  E.gmailUrl = (to, cc, subject, body) => "https://mail.google.com/mail/?view=cm&fs=1" + (to.length ? "&to=" + encodeURIComponent(to.join(",")) : "") +
    (cc.length ? "&cc=" + encodeURIComponent(cc.join(",")) : "") + "&su=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  E.outlookUrl = (to, cc, subject, body) => "https://outlook.office.com/mail/deeplink/compose?" + (to.length ? "to=" + encodeURIComponent(to.join(",")) + "&" : "") +
    (cc.length ? "cc=" + encodeURIComponent(cc.join(",")) + "&" : "") + "subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);

  /* ───────────── DOCX fill (template placeholders) ───────────── */
  E.fillDocx = async (JSZip, buf, map) => {
    const zip = await JSZip.loadAsync(buf);
    const targets = Object.keys(zip.files).filter((n) => /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(n) || n === "word/_rels/document.xml.rels");
    for (const name of targets) {
      let xml = await zip.file(name).async("string");
      if (name.endsWith(".rels")) {
        const em = map["{{SIGN_EMAIL}}"];
        if (em) xml = xml.split("mailto:{{SIGN_EMAIL}}").join("mailto:" + E.xmlEsc(em));
      }
      for (const [k, v] of Object.entries(map)) if (xml.includes(k)) xml = xml.split(k).join(E.xmlEsc(v ?? ""));
      zip.file(name, xml);
    }
    const all = (await Promise.all(targets.map((n) => zip.file(n).async("string")))).join("");
    const left = all.match(/\{\{[A-Z0-9_]+\}\}/g);
    return { zip, leftover: left ? [...new Set(left)] : [] };
  };

  /* ───────────── XLSX patch (keeps template formatting; writes inputs + cached results) ───────────── */
  const colNum = (ref) => { const m = ref.match(/^([A-Z]+)(\d+)$/); let n = 0; for (const ch of m[1]) n = n * 26 + ch.charCodeAt(0) - 64; return [n, +m[2]]; };
  E.sheetPaths = async (zip) => {
    const wb = await zip.file("xl/workbook.xml").async("string");
    const rels = await zip.file("xl/_rels/workbook.xml.rels").async("string");
    const map = {};
    for (const m of wb.matchAll(/<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"[^>]*\/>/g)) {
      const name = m[1].replace(/&amp;/g, "&"), rid = m[2];
      const t = rels.match(new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"`)) || rels.match(new RegExp(`Target="([^"]+)"[^>]*Id="${rid}"`));
      if (t) map[name] = "xl/" + t[1].replace(/^\/?xl\//, "");
    }
    return map;
  };
  const cellRe = (ref) => new RegExp(`<c r="${ref}"(?=[\\s>/])([^>]*?)(\\/>|>([\\s\\S]*?)<\\/c>)`);
  // inputs: {ref: number|string|{f: formula}} written as values (created if missing)
  // results: {ref: number|string} written as cached <v> only where the cell already holds a formula
  E.patchSheetXml = (xml, inputs = {}, results = {}) => {
    const stats = { inputs: 0, results: 0, created: 0 };
    const buildVal = (attrs, val, keepF) => {
      attrs = attrs.replace(/\s+t="[^"]*"/, "");
      if (typeof val === "number") {
        if (!isFinite(val)) return `<c r="__R__"${attrs} t="e">${keepF || ""}<v>#NUM!</v></c>`;
        return `<c r="__R__"${attrs}>${keepF || ""}<v>${+val.toPrecision(15)}</v></c>`;
      }
      if (keepF) return `<c r="__R__"${attrs} t="str">${keepF}<v>${E.xmlEsc(val)}</v></c>`;
      return `<c r="__R__"${attrs} t="inlineStr"><is><t xml:space="preserve">${E.xmlEsc(val)}</t></is></c>`;
    };
    for (const [ref, val] of Object.entries(inputs)) {
      const re = cellRe(ref), m = xml.match(re);
      if (val && typeof val === "object" && "f" in val) {
        if (!m) continue;
        const attrs = m[1].replace(/\s+t="[^"]*"/, "");
        const nc = `<c r="${ref}"${attrs}><f>${E.xmlEsc(val.f)}</f></c>`;
        xml = xml.replace(re, () => nc);
        stats.inputs++;
        continue;
      }
      if (m) {
        const nc = buildVal(m[1], val, "").replace("__R__", () => ref);
        xml = xml.replace(re, () => nc);
      } else {
        const [col, row] = colNum(ref);
        const cell = buildVal("", val, "").replace("__R__", () => ref);
        const rowRe = new RegExp(`<row r="${row}"(?=[\\s>])([^>]*?)(\\/>|>([\\s\\S]*?)<\\/row>)`);
        const rm = xml.match(rowRe);
        if (rm) {
          const inner = rm[3] || "";
          const cells = [...inner.matchAll(/<c r="([A-Z]+\d+)"/g)];
          let pos = inner.length;
          for (const c of cells) if (colNum(c[1])[0] > col) { pos = c.index; break; }
          const ni = inner.slice(0, pos) + cell + inner.slice(pos);
          const nr = `<row r="${row}"${rm[1]}>${ni}</row>`;
          xml = xml.replace(rowRe, () => nr);
        } else {
          const rows = [...xml.matchAll(/<row r="(\d+)"/g)];
          const after = rows.find((r) => +r[1] > row);
          const newRow = `<row r="${row}">${cell}</row>`;
          if (after) xml = xml.slice(0, after.index) + newRow + xml.slice(after.index);
          else xml = xml.replace("</sheetData>", () => newRow + "</sheetData>");
        }
        stats.created++;
      }
      stats.inputs++;
    }
    for (const [ref, val] of Object.entries(results)) {
      const re = cellRe(ref), m = xml.match(re);
      if (!m || !m[3] || !/<f[\s>\/]/.test(m[3])) continue;
      const fm = m[3].match(/<f[^>]*\/>|<f[^>]*>[\s\S]*?<\/f>/);
      const nc = buildVal(m[1], val, fm[0]).replace("__R__", () => ref);
      xml = xml.replace(re, () => nc);
      stats.results++;
    }
    return { xml, stats };
  };
  E.patchXlsx = async (JSZip, buf, perSheet) => {
    const zip = await JSZip.loadAsync(buf);
    const paths = await E.sheetPaths(zip);
    const report = {};
    for (const [sheet, { inputs, results }] of Object.entries(perSheet)) {
      const p = paths[sheet];
      if (!p) throw new Error("Sheet not found in template: " + sheet);
      const xml = await zip.file(p).async("string");
      const r = E.patchSheetXml(xml, inputs, results);
      zip.file(p, r.xml);
      report[sheet] = r.stats;
    }
    let wb = await zip.file("xl/workbook.xml").async("string");
    if (/<calcPr[^>]*fullCalcOnLoad/.test(wb)) { /* already */ }
    else if (/<calcPr/.test(wb)) wb = wb.replace(/<calcPr/, '<calcPr fullCalcOnLoad="1"');
    else wb = wb.replace("</workbook>", '<calcPr fullCalcOnLoad="1"/></workbook>');
    zip.file("xl/workbook.xml", wb);
    return { zip, report };
  };

  E.roiPatch = (s, R) => {
    const inputs = { B3: s.capacity, B5: s.seRate, C5: s.strRate, B6: s.tariff, B7: s.seGen, C7: s.strGen, B8: s.amc, C8: s.amc,
      B9: s.deg1, C9: s.deg1, B10: s.deg2, C10: s.deg2, B11: s.subsidyPerKw, C11: s.subsidyPerKw };
    if (s.acCapacity) { inputs.B4 = s.acCapacity; inputs.C4 = s.acCapacity; }
    const serial = E.excelSerial(R.start);
    return {
      "Summary": { inputs, results: R.roi.summary },
      "SolarEdge DCR": { inputs: { F4: serial }, results: R.roi.se.cells },
      "String ": { inputs: { F4: serial }, results: R.roi.st.cells },
    };
  };
  E.czPatch = (s, R) => {
    const z = R.cz.zip.cells, c = R.cz.capex.cells;
    const tech = `${R.v === "se" ? "SolarEdge Inverters" : "String Inverters"} with MONO PERC ${s.moduleWp || 540} Wp bifacial ${s.panelBrand} panels`;
    const zipInputs = { B2: s.capacity, B3: s.acCapacity || Math.floor(s.capacity), D3: R.rate, J1: R.gen, J2: s.tariff, H2: s.dp, H3: s.zipTenure };
    const capexInputs = {};
    if (s.subsidyPerKw !== 18000) { zipInputs.H1 = { f: `${s.subsidyPerKw}*B2` }; capexInputs.H1 = { f: `${s.subsidyPerKw}*B2` }; }
    return {
      "ZIP": { inputs: zipInputs, results: z },
      "CAPEX": { inputs: capexInputs, results: c },
      "Comparison": { inputs: { B6: tech }, results: R.cz.cmp },
    };
  };

  /* ───────────── Loan workbook (ExcelJS, live formulas + cached results) ───────────── */
  E.buildLoanXlsx = async (ExcelJS, s, R) => {
    const L = R.loan, cz = R.cz;
    const wb = new ExcelJS.Workbook();
    wb.creator = s.sign.name; wb.created = new Date();
    wb.calcProperties = { fullCalcOnLoad: true };
    const NAVY = "FF131CA2", CYAN = "FF1ABDFC", SKY = "FFE6F1FB";
    const money = '"₹" #,##,##0', pct = "0.00%";
    const ws = wb.addWorksheet("Loan Summary", { views: [{ showGridLines: false }] });
    ws.columns = [{ width: 44 }, { width: 22 }, { width: 4 }, { width: 58 }];
    ws.mergeCells("A1:D1");
    ws.getCell("A1").value = `${s.society} — ${E.fmtCap(s.capacity)} kWp | Solar Loan (Reducing-Balance EMI)`;
    ws.getCell("A1").font = { bold: true, size: 14, color: { argb: "FFFFFFFF" } };
    ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    ws.getRow(1).height = 26;
    ws.getCell("A2").value = `${R.v === "se" ? "SolarEdge (optimiser)" : "String inverter"} option · rate ₹ ${R.rate}/Wp + GST · prepared ${E.longDate(R.start)}`;
    ws.getCell("A2").font = { italic: true, color: { argb: "FF6B6B76" } };
    const rows = [
      ["INPUTS (edit the blue cells)", null, null, true],
      ["Project cost incl. GST (₹)", cz.capex.cost, money, false, true],
      ["Down payment (%)", s.loanDp, pct, false, true],
      ["Down payment (₹)", { formula: "B5*B6", result: L.down }, money],
      ["Loan amount (₹)", { formula: "B5-B7", result: L.principal }, money],
      ["Interest rate — reducing balance (p.a.)", L.rate, pct, false, true],
      ["Tenure (months)", L.tenure, "0", false, true],
      ["Govt. subsidy (₹)", cz.capex.subsidy, money, false, true],
      ["Subsidy credited in month #", s.subsidyMonth, "0", false, true],
      ["Year-1 solar savings (₹)", cz.zip.years[0].F, money, false, true],
      ["Year-1 degradation", 0.02, pct, false, true],
      ["Degradation year 2 onwards", 0.0095, pct, false, true],
      ["Tariff escalation p.a.", 0.03, pct, false, true],
      ["OUTPUTS", null, null, true],
      ["Monthly EMI (₹)", { formula: "PMT(B9/12,B10,-B8)", result: L.emi }, money],
      ["Total interest over tenure (₹)", { formula: "B18*B10-B8", result: L.totalInterest }, money],
      ["Total paid incl. down payment (₹)", { formula: "B7+B18*B10", result: L.totalPaid }, money],
      ["Net cost after subsidy (₹)", { formula: "B20-B11", result: L.netCost }, money],
      ["Year-1 savings cover of EMI", { formula: "(B13/12)/B18", result: L.coverY1 }, "0%"],
    ];
    rows.forEach((r, i) => {
      const rr = 4 + i, a = ws.getCell("A" + rr), b = ws.getCell("B" + rr);
      a.value = r[0];
      if (r[3]) { a.font = { bold: true, color: { argb: NAVY } }; a.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SKY } }; b.fill = a.fill; return; }
      b.value = r[1];
      if (r[2]) b.numFmt = r[2];
      b.font = r[4] ? { color: { argb: "FF0000FF" } } : { bold: true };
      a.border = b.border = { bottom: { style: "hair", color: { argb: "FFCCCCCC" } } };
    });
    const notes = [
      "How to read this sheet",
      "• EMI uses the reducing-balance method: interest each month is charged only on the outstanding loan.",
      `• Default rate is the reducing-interest rate from the SolarSquare Interest Rates table (${s.capacity < 50 ? "CF, < 50 kWp: 17%" : "CS, ≥ 50 kWp: 15%"}). Change it to the lender's sanctioned rate.`,
      "• Solar savings follow the ZIP-plan assumptions (2% Y1 degradation, 0.95% thereafter, 3% tariff escalation).",
      "• The subsidy month is an estimate (credited after net metering); edit it to the expected disbursement month.",
      "• Net cash flow = solar savings + subsidy − EMI. A positive cumulative figure means the plant has paid for itself.",
    ];
    notes.forEach((t, i) => { const c = ws.getCell("D" + (4 + i)); c.value = t; c.alignment = { wrapText: true, vertical: "top" }; if (!i) c.font = { bold: true, color: { argb: NAVY } }; });

    const sh = wb.addWorksheet("Amortization", { views: [{ state: "frozen", ySplit: 3, showGridLines: false }] });
    const hdr = ["Month #", "Date", "Opening balance", "EMI", "Interest", "Principal", "Closing balance", "Cumulative interest", "Est. solar savings", "Subsidy credit", "Net cash flow", "Cumulative net cash"];
    sh.columns = hdr.map((h, i) => ({ width: i < 2 ? 11 : 17 }));
    sh.mergeCells("A1:L1");
    sh.getCell("A1").value = `Amortization schedule — loan ${E.rs(L.principal)} @ ${E.pct(L.rate, 2)} for ${L.tenure} months`;
    sh.getCell("A1").font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
    sh.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    sh.getRow(3).values = hdr;
    sh.getRow(3).eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A1A6E" } }; c.alignment = { wrapText: true, horizontal: "center", vertical: "middle" }; });
    sh.getRow(3).height = 32;
    const S = "'Loan Summary'!";
    L.rows.forEach((r, i) => {
      const n = 4 + i, row = sh.getRow(n);
      if (i === 0) {
        row.values = [0, r.date, null, 0, 0, 0, { formula: `${S}B8`, result: L.principal }, 0, 0, 0,
          { formula: `-${S}B7`, result: r.net }, { formula: `K${n}`, result: r.cumNet }];
      } else {
        const p = n - 1;
        row.values = [
          r.m, { formula: `EDATE($B$4,A${n})`, result: r.date },
          { formula: `G${p}`, result: r.open },
          { formula: `IF(A${n}<=${S}$B$10,${S}$B$18,0)`, result: r.emi },
          { formula: `C${n}*${S}$B$9/12`, result: r.interest },
          { formula: `D${n}-E${n}`, result: r.principal },
          { formula: `C${n}-F${n}`, result: r.close },
          { formula: `H${p}+E${n}`, result: r.cumInt },
          { formula: `IF(INT((A${n}-1)/12)=0,${S}$B$13,${S}$B$13*(1-${S}$B$14)*(1-${S}$B$15)^(INT((A${n}-1)/12)-1)*(1+${S}$B$16)^INT((A${n}-1)/12))/12`, result: r.savings },
          { formula: `IF(A${n}=${S}$B$12,${S}$B$11,0)`, result: r.subsidy },
          { formula: `I${n}+J${n}-D${n}`, result: r.net },
          { formula: `L${p}+K${n}`, result: r.cumNet },
        ];
      }
      row.getCell(2).numFmt = "dd-mmm-yy";
      for (let k = 3; k <= 12; k++) row.getCell(k).numFmt = '"₹" #,##,##0;[Red]-"₹" #,##,##0';
      if (i % 2 === 0) row.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF6F8FD" } }; });
    });
    const last = 4 + L.rows.length - 1, tr = sh.getRow(last + 1);
    tr.values = ["Total", null, null, { formula: `SUM(D5:D${last})`, result: L.emi * L.tenure }, { formula: `SUM(E5:E${last})`, result: L.totalInterest },
      { formula: `SUM(F5:F${last})`, result: L.principal }, null, null,
      { formula: `SUM(I5:I${last})`, result: L.rows.reduce((a, r) => a + r.savings, 0) },
      { formula: `SUM(J5:J${last})`, result: L.rows.reduce((a, r) => a + r.subsidy, 0) },
      { formula: `SUM(K5:K${last})`, result: L.rows.slice(1).reduce((a, r) => a + r.net, 0) }, null];
    tr.eachCell((c, k) => { c.font = { bold: true }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SKY } }; if (k > 2) c.numFmt = '"₹" #,##,##0'; });

    // yearly roll-up for the committee
    const yr = wb.addWorksheet("Yearly View", { views: [{ showGridLines: false }] });
    yr.columns = [{ width: 8 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }];
    yr.getRow(1).values = ["Year", "EMI paid", "Interest paid", "Solar savings", "Net cash flow", "Closing balance"];
    yr.getRow(1).eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } }; });
    const nYears = Math.ceil(L.tenure / 12);
    for (let y = 1; y <= nYears; y++) {
      const a = 4 + (y - 1) * 12 + 1, b = Math.min(4 + y * 12, last);
      const sl = L.rows.slice((y - 1) * 12 + 1, y * 12 + 1);
      const sum = (k) => sl.reduce((t, r) => t + r[k], 0);
      yr.getRow(y + 1).values = [y,
        { formula: `SUM(Amortization!D${a}:D${b})`, result: sum("emi") }, { formula: `SUM(Amortization!E${a}:E${b})`, result: sum("interest") },
        { formula: `SUM(Amortization!I${a}:I${b})`, result: sum("savings") }, { formula: `SUM(Amortization!K${a}:K${b})`, result: sum("net") },
        { formula: `Amortization!G${b}`, result: sl[sl.length - 1].close }];
      for (let k = 2; k <= 6; k++) yr.getRow(y + 1).getCell(k).numFmt = '"₹" #,##,##0;[Red]-"₹" #,##,##0';
    }
    return wb;
  };

  /* ───────────── OPEX (zero-capex, pay-per-unit) model ─────────────
   * Based on the OPEX sheet of the SolarSquare CAPEX vs ZIP template: the investor funds the plant,
   * the society pays a deposit (template: 10%) and a fixed ₹/unit for the PPA term (template: 120 months),
   * then the plant transfers and the society keeps the full savings. No subsidy under OPEX. */
  E.opex = (o) => {
    // o: cap, gen, tariff, ppa (₹/unit), ppaEsc, term (yrs), depositPct, cost (project cost incl. GST), deg1, deg2, tariffEsc
    const years = [];
    let cumPay = o.cost * o.depositPct, cumSav = 0, cumNet = -o.cost * o.depositPct;
    for (let y = 1; y <= 25; y++) {
      const units = o.cap * o.gen * (y === 1 ? 1 : y === 2 ? (1 - o.deg1) : (1 - o.deg1 - (y - 2) * o.deg2));
      const grid = o.tariff * Math.pow(1 + o.tariffEsc, y - 1);
      const ppa = y <= o.term ? o.ppa * Math.pow(1 + o.ppaEsc, y - 1) : 0;
      const pay = units * ppa, gross = units * grid, save = gross - pay;
      cumPay += pay; cumSav += save; cumNet += save;
      years.push({ year: y, units, grid, ppa, pay, gross, save, cumPay, cumNet });
    }
    return { years, deposit: o.cost * o.depositPct, y1Save: years[0].save, y1Pay: years[0].pay, sav5: years[4].cumNet, sav10: years[9].cumNet,
      sav25: years[24].cumNet, payTotal: years.reduce((a, y) => a + y.pay, 0), ppaRate: o.ppa, term: o.term,
      discountPct: o.tariff ? 1 - o.ppa / o.tariff : 0 };
  };
  E.opexFor = (s, R) => { const o = s.opex || {}; return E.opex({ cap: s.capacity, gen: R.gen, tariff: s.tariff, ppa: o.ppa || Math.round(s.tariff * 0.5 * 2) / 2,
    ppaEsc: o.ppaEsc || 0, term: Math.min(25, Math.max(1, Math.round(o.term || 10))), depositPct: o.depositPct || 0, cost: R.cz.capex.cost, deg1: s.deg1, deg2: s.deg2, tariffEsc: 0.03 }); };
  // bank loan run over 25 years (300 months) so it lines up with the CAPEX / ZIP / OPEX year series
  E.loan25 = (s, R) => E.loan({ cost: R.cz.capex.cost, dpPct: s.loanDp, rate: R.loan.rate, tenure: R.loan.tenure, subsidy: R.cz.capex.subsidy, subsidyMonth: s.subsidyMonth,
    savingsByYear: R.cz.zip.years.map((y) => y.F), start: R.start, horizon: 300 });

  /* ───────────── vendor comparison (solar-proposal-analyzer rubric) ───────────── */
  E.RUBRIC = [
    ["tech", "System design & tech specs", 0.25], ["price", "Pricing & commercial terms", 0.20], ["warranty", "Warranty & guarantees", 0.20],
    ["sla", "Service level agreements", 0.15], ["vendor", "Vendor profile & credibility", 0.10], ["exec", "Project execution", 0.05], ["value", "Value-adds", 0.05]];
  // field: [key, label, category, type, options|unit]
  E.VENDOR_FIELDS = [
    ["name", "Vendor", "", "text"],
    ["rate", "Rate (pre-GST)", "price", "num", "₹/Wp"],
    ["panelBrand", "Panel brand & model", "tech", "text"],
    ["panelTech", "Panel technology", "tech", "sel", ["", "TOPCon / HJT / N-type bifacial", "Mono-PERC", "Polycrystalline"]],
    ["panelTier", "Panel brand tier", "tech", "sel", ["", "Tier-1", "Tier-2", "Unknown"]],
    ["inverter", "Inverter brand & type", "tech", "text"],
    ["inverterTier", "Inverter tier", "tech", "sel", ["", "Premium", "Standard", "Budget / unknown"]],
    ["structure", "Mounting structure", "tech", "sel", ["", "Hot-dip GI, wind-rated design", "Standard GI", "MS without coating"]],
    ["monitoring", "Monitoring", "tech", "sel", ["", "App + remote + alerts", "Basic portal", "None"]],
    ["gen", "Generation claimed", "tech", "num", "kWh/kWp/yr"],
    ["genBasis", "Generation basis", "tech", "sel", ["", "Design simulation (PVsyst / 3-D)", "Estimate only"]],
    ["bos", "BOS / cabling / earthing detail", "tech", "sel", ["", "Fully specified", "Partially specified", "Not mentioned"]],
    ["breakdown", "Cost breakdown", "price", "sel", ["", "Line-item breakdown", "Major items listed", "Lump sum only"]],
    ["advance", "Advance with PO", "price", "num", "%"],
    ["subsidy", "Subsidy handling", "price", "sel", ["", "Full filing support", "Mentioned, vague", "Not addressed"]],
    ["financing", "Financing options", "price", "sel", ["", "Multiple (EMI / loan / OPEX)", "One option", "Cash only"]],
    ["panelWarranty", "Panel product warranty", "warranty", "num", "yrs"],
    ["perfY25", "Power guarantee at year 25", "warranty", "num", "%"],
    ["inverterWarranty", "Inverter warranty", "warranty", "num", "yrs"],
    ["workmanship", "Workmanship / BOS warranty", "warranty", "num", "yrs"],
    ["structureWarranty", "Structure warranty", "warranty", "num", "yrs"],
    ["genGuarantee", "Generation guarantee", "warranty", "sel", ["", "kWh guarantee with penalty", "kWh estimate only", "None"]],
    ["amcYears", "Free AMC / CMC", "sla", "num", "yrs"],
    ["response", "Breakdown response time", "sla", "num", "hours"],
    ["pmVisits", "Preventive visits", "sla", "num", "/yr"],
    ["remote", "Remote monitoring", "sla", "sel", ["", "24/7 with proactive alerts", "Reactive", "None"]],
    ["cleanings", "Panel cleanings", "sla", "num", "/yr"],
    ["years", "Years in solar", "vendor", "num", "yrs"],
    ["mw", "Portfolio installed", "vendor", "num", "MW"],
    ["certs", "Certifications", "vendor", "sel", ["", "MNRE + ISO / BIS + more", "One certification", "None stated"]],
    ["refs", "Client references", "vendor", "sel", ["", "Named clients / case studies", "Generic", "None"]],
    ["timeline", "PO to commissioning", "exec", "num", "days"],
    ["netMetering", "Net-metering support", "exec", "sel", ["", "End-to-end DISCOM handling", "Partial", "Not offered"]],
    ["survey", "Site survey", "exec", "sel", ["", "Structural + shadow analysis", "Basic visual", "None"]],
    ["safety", "Safety compliance", "exec", "sel", ["", "Full PPE, SOPs, insurance", "Partial", "Not mentioned"]],
    ["leak", "Leakage guarantee", "value", "sel", ["", "Written guarantee", "Verbal / not stated"]],
    ["app", "Customer app", "value", "sel", ["", "Own app with analytics", "Third-party app", "None"]],
    ["postWarranty", "Post-warranty AMC plan", "value", "sel", ["", "Offered with pricing", "On request", "Not mentioned"]],
    ["discount", "Society / bulk pricing", "value", "sel", ["", "Explicit discount", "Negotiable", "None"]],
  ];
  const optsOf = (k) => E.VENDOR_FIELDS.find((f) => f[0] === k)[4];
  // One rules table drives the app's scores, the Excel formulas and the "how it's scored" text.
  const SEL = (k, w) => ({ k, w, kind: "sel" });
  const BAND = (k, w, hi, mid, lo, dir = 1) => ({ k, w, kind: "band", hi, mid, lo, dir });
  E.SCORE_RULES = {
    tech: [SEL("panelTech", .20), SEL("panelTier", .15), SEL("inverterTier", .15), SEL("structure", .10), SEL("monitoring", .10), { k: "gen", w: .15, kind: "gen" }, SEL("bos", .15)],
    price: [{ k: "rate", w: .30, kind: "price" }, SEL("breakdown", .20), { k: "advance", w: .20, kind: "advance" }, SEL("subsidy", .15), SEL("financing", .15)],
    warranty: [BAND("panelWarranty", .20, 15, 10, 8), BAND("perfY25", .25, 90, 80, 75), BAND("inverterWarranty", .20, 10, 5, 3), BAND("workmanship", .15, 5, 2, 1),
      BAND("structureWarranty", .10, 15, 10, 5), SEL("genGuarantee", .10)],
    sla: [BAND("amcYears", .25, 5, 1, 1), BAND("response", .25, 24, 48, 72, -1), BAND("pmVisits", .20, 4, 2, 1), SEL("remote", .15), BAND("cleanings", .15, 12, 4, 1)],
    vendor: [BAND("years", .25, 10, 3, 2), BAND("mw", .25, 100, 10, 5), SEL("certs", .25), SEL("refs", .25)],
    exec: [BAND("timeline", .30, 15, 30, 45, -1), SEL("netMetering", .30), SEL("survey", .20), SEL("safety", .20)],
    value: [{ k: "leak", w: .25, kind: "leak" }, SEL("app", .25), SEL("postWarranty", .25), SEL("discount", .25)],
  };
  const numOf = (v, k) => (v[k] === "" || v[k] === undefined || v[k] === null ? null : Number(v[k]));
  const netWpOf = (rate, ctx) => rate * 1.089 - (ctx.subsidyPerKw || 18000) / 1000;
  E.scoreRule = (r, v, ctx) => {
    const x = numOf(v, r.k);
    if (r.kind === "sel") { const val = v[r.k]; if (!val) return 0; const i = optsOf(r.k).indexOf(val); return i === 1 ? 5 : i === 2 ? 3 : i === 3 ? 1 : 0; }
    if (r.kind === "band") { if (x === null || isNaN(x)) return 0; return r.dir > 0 ? (x >= r.hi ? 5 : x >= r.mid ? 3 : x >= r.lo ? 2 : 1) : (x <= r.hi ? 5 : x <= r.mid ? 3 : x <= r.lo ? 2 : 1); }
    if (r.kind === "gen") return x === null ? 0 : x > 2000 ? 1 : x > 1825 ? 2 : v.genBasis === optsOf("genBasis")[1] ? 5 : 3;
    if (r.kind === "price") { if (x === null) return 0; const n = netWpOf(x, ctx); return n < 38 ? 5 : n <= 45 ? 3 : n <= 50 ? 2 : 1; }
    if (r.kind === "advance") return x === null ? 0 : x < 30 ? 5 : x <= 50 ? 3 : 1;
    if (r.kind === "leak") return v.leak === optsOf("leak")[1] ? 5 : v.leak ? 1 : 0;
    return 0;
  };
  const fmtN = (n) => Number(n).toLocaleString("en-IN");
  E.ruleText = (r) => {
    if (r.kind === "sel") { const o = optsOf(r.k); return `${o[1]} = 5 · ${o[2]} = 3${o[3] ? ` · ${o[3]} = 1` : ""} · not stated = 0`; }
    if (r.kind === "band") return r.dir > 0 ? `≥ ${fmtN(r.hi)} = 5 · ≥ ${fmtN(r.mid)} = 3 · ≥ ${fmtN(r.lo)} = 2 · lower = 1 · not stated = 0`
      : `≤ ${fmtN(r.hi)} = 5 · ≤ ${fmtN(r.mid)} = 3 · ≤ ${fmtN(r.lo)} = 2 · higher = 1 · not stated = 0`;
    if (r.kind === "gen") return "Above 2,000 = 1 (unrealistic) · above 1,825 = 2 · backed by a design simulation = 5 · estimate = 3 · not stated = 0";
    if (r.kind === "price") return "Net ₹/Wp after 8.9% GST and subsidy: below 38 = 5 · up to 45 = 3 · up to 50 = 2 · higher = 1 · not stated = 0";
    if (r.kind === "advance") return "Below 30% = 5 · up to 50% = 3 · higher = 1 · not stated = 0";
    if (r.kind === "leak") return "Written guarantee = 5 · anything less = 1 · not stated = 0";
    return "";
  };
  // Excel formula for one rule. X = the vendor's cell for this term; ref(k) = that vendor's cell for another term; gst/sub = assumption cells.
  E.ruleFormula = (r, X, ref, gst, sub) => {
    const q = (t) => `"${String(t).replace(/"/g, '""')}"`;
    if (r.kind === "sel") { const o = optsOf(r.k); return `IF(${X}="",0,IF(${X}=${q(o[1])},5,IF(${X}=${q(o[2])},3,${o[3] ? `IF(${X}=${q(o[3])},1,0)` : "0"})))`; }
    if (r.kind === "band") { const c = r.dir > 0 ? ">=" : "<="; return `IF(${X}="",0,IF(${X}${c}${r.hi},5,IF(${X}${c}${r.mid},3,IF(${X}${c}${r.lo},2,1))))`; }
    if (r.kind === "gen") return `IF(${X}="",0,IF(${X}>2000,1,IF(${X}>1825,2,IF(${ref("genBasis")}=${q(optsOf("genBasis")[1])},5,3))))`;
    if (r.kind === "price") { const n = `(${X}*${gst}-${sub}/1000)`; return `IF(${X}="",0,IF(${n}<38,5,IF(${n}<=45,3,IF(${n}<=50,2,1))))`; }
    if (r.kind === "advance") return `IF(${X}="",0,IF(${X}<30,5,IF(${X}<=50,3,1)))`;
    if (r.kind === "leak") return `IF(${X}="",0,IF(${X}=${q(optsOf("leak")[1])},5,1))`;
    return "0";
  };
  E.scoreVendor = (v, ctx) => {
    const n = (k) => numOf(v, k);
    const gen = n("gen"), rate = n("rate"), netWp = rate === null ? null : netWpOf(rate, ctx), adv = n("advance");
    const cats = {}, detail = {};
    let total = 0;
    for (const [k, , w] of E.RUBRIC) {
      const c = E.SCORE_RULES[k].reduce((a, r) => { const sc = E.scoreRule(r, v, ctx); detail[r.k] = sc; return a + sc * r.w; }, 0) / 5 * 100;
      cats[k] = c; total += c * w;
    }
    const flags = [];
    if (gen !== null && gen > 1825) flags.push(`Generation claim of ${gen} kWh/kWp/yr is above 5 kWh/kWp/day: ask for the simulation report`);
    if (adv !== null && adv > 50) flags.push(`${adv}% advance before work starts`);
    if (!v.amcYears) flags.push("No free AMC stated");
    if (v.breakdown === optsOf("breakdown")[3]) flags.push("Lump-sum price with no breakdown");
    if (v.structure === optsOf("structure")[3]) flags.push("Uncoated MS structure: rust risk on a 25-year asset");
    if (!v.structureWarranty) flags.push("No structure warranty stated");
    if (v.netMetering === optsOf("netMetering")[3]) flags.push("No net-metering / DISCOM support");
    if (v.panelTier === optsOf("panelTier")[3]) flags.push("Panels from an unrated manufacturer");
    const missing = E.VENDOR_FIELDS.filter(([k]) => k !== "name" && (v[k] === "" || v[k] === undefined)).map((f) => f[1]);
    if (missing.length > 8) flags.push(`${missing.length} terms not stated in the quote`);
    const verdict = E.verdictOf(total);
    return { total, cats, detail, flags, verdict, netWp, missing, post: rate === null ? null : rate * 1.089 * ctx.cap * 1000 };
  };
  E.verdictOf = (t) => (t >= 85 ? "Highly recommended" : t >= 70 ? "Recommended" : t >= 55 ? "Conditional" : t >= 40 ? "Caution" : "Not recommended");
  // SolarSquare column: only terms written in the SolarSquare PO / proposal / company deck
  E.solarSquareVendor = (s) => ({
    name: "SolarSquare", rate: s.variant === "str" ? s.strRate : s.seRate, panelBrand: "Premier / Navitas DCR 540 Wp",
    panelTech: "Mono-PERC", panelTier: "Tier-1", inverter: s.variant === "str" ? "String inverter (Growatt / Sungrow)" : "SolarEdge + power optimisers",
    inverterTier: s.variant === "str" ? "Standard" : "Premium", structure: "Hot-dip GI, wind-rated design", monitoring: "App + remote + alerts",
    gen: s.variant === "str" ? s.strGen : s.seGen, genBasis: "Design simulation (PVsyst / 3-D)", bos: "Fully specified",
    breakdown: "Major items listed", advance: 15, subsidy: "Full filing support", financing: "Multiple (EMI / loan / OPEX)",
    panelWarranty: 12, perfY25: 75, inverterWarranty: s.variant === "str" ? "" : 12, workmanship: 5, structureWarranty: 5, genGuarantee: "kWh estimate only",
    amcYears: 5, response: "", pmVisits: 4, remote: "24/7 with proactive alerts", cleanings: 18,
    years: 11, mw: 90, certs: "MNRE + ISO / BIS + more", refs: "Named clients / case studies",
    timeline: 120, netMetering: "End-to-end DISCOM handling", survey: "Structural + shadow analysis", safety: "Full PPE, SOPs, insurance",
    leak: "Written guarantee", app: "", postWarranty: "On request", discount: "",
  });


  /* ───────────── sample competitors (clearly fictional) + pitch slide labels ───────────── */
  E.EXAMPLE_VENDORS = () => [
    { name: "Vendor B (example)", rate: 52, panelBrand: "Unbranded 545 Wp", panelTech: "Mono-PERC", panelTier: "Tier-2", inverter: "Budget string", inverterTier: "Budget / unknown", structure: "Standard GI", monitoring: "Basic portal", gen: 1600, genBasis: "Estimate only", bos: "Partially specified", breakdown: "Lump sum only", advance: 40, subsidy: "Mentioned, vague", financing: "One option", panelWarranty: 12, perfY25: 80, inverterWarranty: 5, workmanship: 1, amcYears: 1, pmVisits: 2, cleanings: 4, years: 4, mw: 15, certs: "One certification", refs: "Generic", timeline: 60, netMetering: "Partial" },
    { name: "Vendor C (example)", rate: 56, panelTech: "TOPCon / HJT / N-type bifacial", panelTier: "Tier-1", inverterTier: "Standard", structure: "Standard GI", monitoring: "App + remote + alerts", gen: 1450, genBasis: "Estimate only", bos: "Fully specified", breakdown: "Major items listed", advance: 30, subsidy: "Full filing support", financing: "One option", panelWarranty: 15, perfY25: 87, inverterWarranty: 10, workmanship: 2, structureWarranty: 10, amcYears: 2, response: 48, pmVisits: 2, cleanings: 12, years: 8, mw: 60, certs: "MNRE + ISO / BIS + more", refs: "Generic", timeline: 90, netMetering: "End-to-end DISCOM handling" },
  ];
  // [key, label, default-on]  p = 51-slide CHS pitch, e = 4-page company overview
  E.PITCH = [["p01", "Cover"], ["p02", "#1 home solar company", 1], ["p03", "Us vs others: reviews"], ["p04", "Recognised by the best"], ["p05", "Awards & recognition"],
    ["p06", "UL certified"], ["p07", "TÜV certified"], ["p08", "Media coverage"], ["p09", "Leadership"], ["p10", "Investors"], ["p11", "The journey so far"],
    ["p12", "Marquee clients", 1], ["p13", "Full-stack B2C solar, 20+ states"], ["p14", "₹800+ crore of projects"], ["p15", "Our footprint", 1], ["p16", "80 lakh kW diagnosed"],
    ["p17", "Projects: Mumbai", 1], ["p18", "Projects: Pune"], ["p19", "Projects: Bengaluru"], ["p20", "Subsidies won for CHS"], ["p21", "Picking your solar plant"],
    ["p22", "Safety standards"], ["p23", "What decides the cost"], ["p24", "Cost parameters in detail"], ["p25", "SolarSquare × Premier Energies"], ["p26", "Right panel for a society"],
    ["p27", "EL testing"], ["p28", "Panels decide generation"], ["p29", "Transit quality"], ["p30", "Quality checks"], ["p31", "Why TOPCon DCR needs time"],
    ["p32", "Right inverter for a society"], ["p33", "Inverter partnerships"], ["p34", "What's more with SolarEdge"], ["p35", "Hidden risks in mounts"], ["p36", "Reliable structure"],
    ["p37", "WindPro Mount"], ["p38", "Certified structure"], ["p39", "The Nord solution"], ["p40", "IIT Bombay 170+ km/h"], ["p41", "Nord lock washers"],
    ["p42", "AMC gaps in other quotes"], ["p43", "Real maintenance"], ["p44", "Cleaning that works"], ["p45", "Inspection protocol"], ["p46", "Inspection protocol 1/2"],
    ["p47", "Inspection protocol 2/2"], ["p48", "Non-penetrative safety"], ["p49", "Non-penetrative structure"], ["p50", "Why go solar now"], ["p51", "Subsidy window closing"],
    ["e01", "Company overview"], ["e02", "Recognition & certifications"], ["e03", "Structures vs competitors"], ["e04", "EL testing & inverters"]];


  /* ───────────── read a competitor quote (PDF / DOCX / TXT text) into the comparison template ───────────── */
  const PANEL_BRANDS = ["Canadian Solar", "JA Solar", "Adani", "Waaree", "Vikram", "Premier", "Navitas", "Tata Power Solar", "Tata", "Goldi", "RenewSys", "Rayzon", "Saatvik", "Emmvee",
    "Jakson", "Jinko", "LONGi", "Trina", "Avaada", "ReNew", "Pahal", "Insolation", "Websol", "Gautam", "Solex", "Loom", "Havells", "Luminous", "UTL", "Microtek"];
  const TIER1 = /^(canadian solar|ja solar|adani|waaree|vikram|premier|navitas|tata|goldi|renewsys|rayzon|saatvik|emmvee|jinko|longi|trina|avaada|renew)/i;
  const INVERTERS = [["SolarEdge", 1], ["Enphase", 1], ["Fronius", 1], ["SMA", 1, true], ["Huawei", 1], ["Sungrow", 2], ["Growatt", 2], ["GoodWe", 2], ["Solis", 2], ["Delta", 2, true],
    ["Polycab", 2], ["Havells", 2], ["Sofar", 2], ["Deye", 3], ["K-Solare", 3], ["Luminous", 3], ["UTL", 3], ["Microtek", 3]];
  E.extractQuote = (raw, fileName = "") => {
    const t = String(raw || "").replace(/ /g, " ").replace(/[ \t]+/g, " ");
    const L = t.toLowerCase(), f = {};
    const has = (re) => re.test(L);
    const num = (x) => Number(String(x).replace(/,/g, ""));
    const first = (res) => { for (const re of res) { const m = L.match(re); if (m) return m; } return null; };
    const pick = (res, lo, hi, mul = 1) => { for (const re of res) { const m = L.match(re); if (m) { const v = num(m[1]) * mul; if (v >= lo && v <= hi) return v; } } return null; };
    const o = (k, i) => optsOf(k)[i];
    const set = (k, v) => { if (v !== null && v !== undefined && v !== "") f[k] = v; };
    // vendor name: a company line (Pvt / Ltd / LLP) that isn't the society or SolarSquare, else the file name
    const line = t.split(/\n/).map((x) => x.trim()).find((x) => x.length < 90 && /\b(pvt\.?|private|ltd\.?|limited|llp)\b/i.test(x) && !/solar ?square|\bchs\b|co-?op|society/i.test(x));
    const base = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/\b(quote|quotation|proposal|offer|final|techno ?commercial|rev\s*\d*|r\d|v\d)\b/gi, "").replace(/\s+/g, " ").trim();
    set("name", line ? line.replace(/^(m\/s\.?|from\s*:?|by\s*:?)\s*/i, "").replace(/\s*[,|:].*$/, "").trim() : base);
    // price: ₹/Wp, ₹/kW, or total ÷ capacity
    let rate = pick([/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)\s*(?:\/-)?\s*(?:\/|per)\s*(?:wp|watt)\b/, /([\d,]+(?:\.\d+)?)\s*(?:₹|rs\.?|inr)?\s*(?:\/-)?\s*(?:\/|per)\s*(?:wp|watt)\b/], 15, 200)
      ?? pick([/(?:₹|rs\.?|inr)\s*([\d,]{5,7})\s*(?:\/-)?\s*(?:\/|per)\s*kwp?\b/, /([\d,]{5,7})\s*(?:\/-)?\s*(?:\/|per)\s*kwp?\b/], 15, 200, 1 / 1000);
    const capM = L.match(/([\d]+(?:\.\d+)?)\s*kwp\b/), cap = capM ? num(capM[1]) : null;
    if (rate === null && cap) {
      const tot = L.match(/(?:grand total|total (?:project )?(?:cost|price|amount|value)|project cost|total)[^\n\d₹]{0,40}(?:₹|rs\.?|inr)?\s*([\d,]{6,})/);
      if (tot) { const amt = num(tot[1]); const incl = /incl|inclusive|including gst|with gst/.test(L.slice(Math.max(0, tot.index - 60), tot.index + 120)); const r = amt / (incl ? 1.089 : 1) / (cap * 1000); if (r >= 15 && r <= 200) rate = Math.round(r * 10) / 10; }
    }
    set("rate", rate);
    // panels
    const pb = PANEL_BRANDS.find((b) => new RegExp("\\b" + b.replace(/ /g, "\\s*") + "\\b", "i").test(t));
    const wp = L.match(/\b([45]\d{2}|6[0-9]{2})\s*w(?:p|att)?\b/);
    if (pb) set("panelBrand", `${pb}${wp ? " " + wp[1] + " Wp" : ""}`);
    set("panelTech", has(/topcon|hjt|heterojunction|n[- ]?type|bifacial/) ? o("panelTech", 1) : has(/mono ?perc|monoperc|\bperc\b|monocrystalline/) ? o("panelTech", 2) : has(/polycrystalline|\bpoly\b/) ? o("panelTech", 3) : null);
    set("panelTier", has(/tier[- ]?1\b|tier[- ]?i\b/) || (pb && TIER1.test(pb)) ? o("panelTier", 1) : pb ? o("panelTier", 2) : null);
    // inverter
    const inv = INVERTERS.find(([b, , cs]) => new RegExp("\\b" + b + "\\b", cs ? "" : "i").test(t));
    if (inv) { set("inverter", `${inv[0]}${has(/optimi[sz]er/) ? " + optimisers" : has(/micro[- ]?inverter/) ? " micro-inverter" : " string inverter"}`); set("inverterTier", o("inverterTier", inv[1])); }
    set("structure", has(/hot[- ]dip|\bhdg\b|galvani[sz]ed|\bgi\b/) ? (has(/wind|km\/?h|kmph|is ?875|cyclone/) ? o("structure", 1) : o("structure", 2)) : has(/\bms\b|mild steel/) ? o("structure", 3) : has(/alumini?um/) ? o("structure", 2) : null);
    set("monitoring", has(/\bapp\b|alert|real[- ]time|remote monitoring|wi-?fi|scada/) ? (has(/\bapp\b|alert/) ? o("monitoring", 1) : o("monitoring", 2)) : has(/monitor/) ? o("monitoring", 2) : null);
    // generation
    let gen = pick([/([\d,]{3,5}(?:\.\d+)?)\s*(?:kwh|units)\s*(?:\/|per)\s*kwp?\s*(?:\/|per)?\s*(?:year|annum|yr)?/, /(?:generation|yield)[^\n]{0,40}?([\d,]{3,5})\s*(?:kwh|units)\s*(?:\/|per)\s*kw/], 700, 2600)
      ?? pick([/([\d.]+)\s*(?:kwh|units)\s*(?:\/|per)\s*kwp?\s*(?:\/|per)\s*day/], 700, 2600, 365);
    if (gen === null && cap) { const u = L.match(/([\d,]{4,8})\s*(?:kwh|units)\s*(?:\/|per|a|in)\s*(?:the\s*)?(?:first\s*)?(?:year|annum)/); if (u) { const g = num(u[1]) / cap; if (g >= 700 && g <= 2600) gen = Math.round(g); } }
    set("gen", gen);
    set("genBasis", has(/pvsyst|helioscope|simulation|\b3-?d\b|shadow analysis/) ? o("genBasis", 1) : gen !== null ? o("genBasis", 2) : null);
    const bos = ["acdb", "dcdb", "earthing", "lightning", "\\bla\\b", "cable", "mc4", "junction box", "\\bspd\\b"].filter((w) => new RegExp(w).test(L)).length;
    set("bos", bos >= 3 ? o("bos", 1) : bos >= 1 ? o("bos", 2) : null);
    const amounts = (t.match(/(?:₹|rs\.?|inr)\s*[\d,]{4,}/gi) || []).length;
    set("breakdown", has(/bill of material|\bbom\b|breakdown|item ?wise|itemi[sz]ed/) && amounts >= 4 ? o("breakdown", 1) : amounts >= 3 ? o("breakdown", 2) : amounts >= 1 ? o("breakdown", 3) : null);
    set("advance", pick([/(\d{1,2}(?:\.\d+)?)\s*%\s*(?:advance|with (?:the )?(?:po|purchase order|order)|along with (?:the )?(?:po|order)|on (?:po|order|booking|confirmation)|at (?:the )?time of (?:order|booking))/,
      /advance[^\n%]{0,40}?(\d{1,2}(?:\.\d+)?)\s*%/, /(?:booking|order confirmation|signing)[^\n%]{0,30}?(\d{1,2})\s*%/], 0, 100));
    set("subsidy", has(/subsid/) ? (has(/subsid[^.]{0,80}(?:documentation|filing|apply|application|portal|registration|support|assist|handl|process)|(?:documentation|filing|portal|support|assist|handl|process)[^.]{0,80}subsid/) ? o("subsidy", 1) : o("subsidy", 2)) : null);
    const fin = [/\bemi\b/, /\bloan|bank financ/, /zero[- ]investment|\bopex\b|\bppa\b|resco/].filter((re) => re.test(L)).length;
    set("financing", fin >= 2 ? o("financing", 1) : fin === 1 ? o("financing", 2) : null);
    // warranties
    set("panelWarranty", pick([/(\d{1,2})\s*(?:years?|yrs?)\s*(?:of\s*)?(?:product|manufactur\w*|material)\s*warranty/, /(?:product|manufactur\w*)\s*warranty[^\n]{0,30}?(\d{1,2})\s*(?:years?|yrs?)/,
      /(?:module|panel)s?\s*(?:product\s*)?warranty[^\n]{0,30}?(\d{1,2})\s*(?:years?|yrs?)/], 5, 30));
    set("perfY25", pick([/(\d{2}(?:\.\d+)?)\s*%[^\n]{0,60}?(?:25|twenty[- ]five)(?:th)?\s*(?:years?|yrs?)/, /(?:25|twenty[- ]five)(?:th)?\s*(?:years?|yrs?)[^\n]{0,60}?(\d{2}(?:\.\d+)?)\s*%/], 60, 100));
    set("inverterWarranty", pick([/inverter[^\n]{0,50}?(\d{1,2})\s*(?:years?|yrs?)/, /(\d{1,2})\s*(?:years?|yrs?)[^\n]{0,30}inverter/], 1, 30));
    set("workmanship", pick([/(?:workmanship|installation|system|bos|balance of system)\s*warranty[^\n]{0,30}?(\d{1,2})\s*(?:years?|yrs?)/, /(\d{1,2})\s*(?:years?|yrs?)[^\n]{0,20}(?:workmanship|installation warranty|system warranty)/], 1, 30));
    set("structureWarranty", pick([/(?:structure|mounting)[^\n]{0,50}?warranty[^\n]{0,30}?(\d{1,2})\s*(?:years?|yrs?)/, /(?:structure|mounting)[^\n]{0,30}?(\d{1,2})\s*(?:years?|yrs?)[^\n]{0,20}warranty/,
      /(\d{1,2})\s*(?:years?|yrs?)[^\n]{0,20}(?:structure|mounting)\s*warranty/], 1, 30));
    set("genGuarantee", has(/(?:generation|energy|output)\s*guarantee|guaranteed\s*(?:generation|units|output)/) ? (has(/compensat|penalt|shortfall|make good|refund/) ? o("genGuarantee", 1) : o("genGuarantee", 2)) : null);
    // service
    set("amcYears", pick([/(\d{1,2})\s*(?:years?|yrs?)\s*(?:of\s*)?(?:free\s*|comprehensive\s*)?(?:amc|cmc|o\s*&\s*m|maintenance)/, /(?:free\s*)?(?:amc|cmc|o\s*&\s*m)[^\n]{0,40}?(\d{1,2})\s*(?:years?|yrs?)/], 0, 25));
    set("response", pick([/(\d{1,3})\s*(?:hours?|hrs?)[^\n]{0,40}(?:response|resolution|attend|breakdown|complaint)/, /(?:response|resolution|attend|breakdown|complaint)[^\n]{0,40}?(\d{1,3})\s*(?:hours?|hrs?)/], 1, 240));
    set("pmVisits", pick([/(\d{1,2})\s*(?:preventive|preventative|pm|scheduled|maintenance)\s*(?:maintenance\s*)?visits?/, /(?:preventive|preventative|scheduled)\s*(?:maintenance\s*)?visits?[^\n]{0,30}?(\d{1,2})/, /(\d{1,2})\s*visits?\s*(?:per|a|\/|every)\s*year/], 1, 24)
      ?? (has(/quarterly[^.]{0,30}(?:visit|maintenance)|(?:visit|maintenance)[^.]{0,30}quarterly/) ? 4 : has(/half[- ]yearly[^.]{0,30}(?:visit|maintenance)|bi-?annual[^.]{0,30}(?:visit|maintenance)/) ? 2 : null));
    set("remote", has(/monitor/) ? (has(/24\s*[x×\/]\s*7|real[- ]time|proactive/) ? o("remote", 1) : o("remote", 2)) : null);
    set("cleanings", pick([/(\d{1,2})\s*(?:panel\s*|module\s*)?(?:cleanings?|cleaning visits?|washes|washing)/, /cleaning[^\n]{0,40}?(\d{1,2})\s*(?:times|visits?)/], 1, 60)
      ?? (has(/monthly[^.]{0,20}clean|clean[^.]{0,20}monthly/) ? 12 : has(/fortnightly[^.]{0,20}clean/) ? 24 : has(/quarterly[^.]{0,20}clean|clean[^.]{0,20}quarterly/) ? 4 : null));
    // vendor
    const est = L.match(/(?:since|established in|founded in|incorporated in|est\.?)\s*(19[6-9]\d|20[0-2]\d)/);
    set("years", est ? new Date().getFullYear() - Number(est[1]) : pick([/(\d{1,2})\+?\s*years?\s*(?:of\s*)?(?:experience|in (?:the )?(?:solar|industry|business))/], 0, 60));
    const mws = [...L.matchAll(/([\d][\d,.]*)\s*\+?\s*(mw|gw)p?\b/g)].map((m) => num(m[1]) * (m[2] === "gw" ? 1000 : 1)).filter((v) => v >= 0.1 && v <= 100000);
    set("mw", mws.length ? Math.max(...mws) : null);
    const certs = [/\bmnre\b/, /\biso\b/, /\bbis\b/, /\biec\b/, /\bul\b/, /t[uü]v/, /\balmm\b/, /\bnabl\b/].filter((re) => re.test(L)).length;
    set("certs", certs >= 2 ? o("certs", 1) : certs === 1 ? o("certs", 2) : null);
    set("refs", has(/case stud|reference|installed at|testimonial/) ? o("refs", 1) : has(/our clients|client list|satisfied (?:customers|clients)|clients include/) ? o("refs", 2) : null);
    // execution
    set("timeline", pick([/(\d{2,3})\s*(?:working\s*)?days[^\n]{0,60}(?:complet|commission|install|deliver|execut)/, /(?:complet|commission|install|deliver|execut|timeline)[^\n]{0,60}?(\d{2,3})\s*(?:working\s*)?days/], 7, 365)
      ?? pick([/(\d{1,2})\s*weeks?[^\n]{0,40}(?:complet|commission|install)/], 7, 365, 7));
    set("netMetering", has(/net[- ]?meter/) ? (has(/liaison|liasion|discom|msedcl|adani electricity|tata power|\bbest\b|approval|end[- ]to[- ]end/) ? o("netMetering", 1) : o("netMetering", 2)) : null);
    set("survey", has(/shadow analysis|shading analysis|structural (?:analysis|audit|stability|assessment)|load (?:bearing|analysis)/) ? o("survey", 1) : has(/site (?:survey|visit|inspection)/) ? o("survey", 2) : null);
    const safe = [/\bppe\b/, /safety/, /insurance/, /harness|lifeline/].filter((re) => re.test(L)).length;
    set("safety", safe >= 2 ? o("safety", 1) : safe === 1 ? o("safety", 2) : null);
    // value-adds
    set("leak", has(/leak/) ? (has(/leak[^.]{0,60}(?:guarantee|warranty|proof)|(?:guarantee|warranty)[^.]{0,60}leak/) ? o("leak", 1) : o("leak", 2)) : null);
    set("app", has(/our (?:own )?(?:mobile )?app|proprietary app/) ? o("app", 1) : has(/(?:mobile|android|ios|customer)\s*app|fusionsolar|isolarcloud|shinephone|solarman|mysolaredge/) ? o("app", 2) : null);
    set("postWarranty", has(/(?:after|post)[- ](?:the\s*)?(?:warranty|amc|free)|extended amc|amc charges/) ? (has(/(?:₹|rs\.?)\s*[\d,]+\s*(?:\/-)?\s*(?:\/|per)\s*kw/) ? o("postWarranty", 1) : o("postWarranty", 2)) : null);
    set("discount", has(/discount|special (?:price|offer)|society offer|bulk/) ? (has(/\d+\s*%\s*(?:discount|off)|discount of/) ? o("discount", 1) : o("discount", 2)) : null);
    return { fields: f, found: Object.keys(f).filter((k) => k !== "name") };
  };

  /* ───────────── vendor comparison workbook (live formulas, same rubric as the app) ───────────── */
  E.buildComparisonXlsx = (ExcelJS, s, R) => {
    const vs = [E.solarSquareVendor(s), ...(s.vendors || []).filter((v) => v && String(v.name || "").trim())].slice(0, 4);
    const ctx = { cap: s.capacity, subsidyPerKw: s.subsidyPerKw }, sc = vs.map((v) => E.scoreVendor(v, ctx)), n = vs.length;
    const wb = new ExcelJS.Workbook();
    wb.creator = (s.sign && s.sign.name) || "CHS Proposal Studio"; wb.created = new Date();
    wb.calcProperties.fullCalcOnLoad = true;
    const BLUE = "FF131CA2", SOFT = "FFEEF0FB", LINE = "FFDDE1EE", INPUT = "FF0000FF", MUTED = "FF6B7280", WHITE = "FFFFFFFF";
    const INR = '[>=10000000]"₹ "##\\,##\\,##\\,##0;[>=100000]"₹ "##\\,##\\,##0;"₹ "#,##0';
    const font = (o = {}) => ({ name: "Calibri", size: 11, ...o });
    const thin = { style: "thin", color: { argb: LINE } }, box = { top: thin, left: thin, bottom: thin, right: thin };
    const head = (row) => row.eachCell((c) => { c.font = font({ bold: true, color: { argb: WHITE } }); c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BLUE } }; c.alignment = { vertical: "middle", wrapText: true }; c.border = box; });
    const title = (ws, t, sub) => { ws.getCell("A1").value = t; ws.getCell("A1").font = font({ size: 16, bold: true, color: { argb: BLUE } }); if (sub) { ws.getCell("A2").value = sub; ws.getCell("A2").font = font({ size: 10, color: { argb: MUTED } }); } };
    const L = (c) => String.fromCharCode(64 + c); // 1 -> A
    const sum = wb.addWorksheet("Summary", { views: [{ showGridLines: false }] });
    const scw = wb.addWorksheet("Scoring", { views: [{ state: "frozen", xSplit: 4, ySplit: 9 }] });
    const qt = wb.addWorksheet("Quote terms", { views: [{ state: "frozen", xSplit: 3, ySplit: 4 }] });
    const pr = wb.addWorksheet("Pricing", { views: [{ state: "frozen", xSplit: 2, ySplit: 4 }] });
    const rf = wb.addWorksheet("Red flags & questions");
    const me = wb.addWorksheet("Method");
    const ls = wb.addWorksheet("Lists", { state: "hidden" });
    const dateTxt = E.longDate(E.parseDate(s.proposalDate));

    // Lists (dropdown options)
    const listRef = {};
    E.VENDOR_FIELDS.filter((f) => f[3] === "sel").forEach((f, i) => {
      const c = L(i + 1), opts = f[4].filter(Boolean);
      ls.getCell(`${c}1`).value = f[0]; opts.forEach((x, j) => (ls.getCell(`${c}${j + 2}`).value = x));
      listRef[f[0]] = `Lists!$${c}$2:$${c}$${opts.length + 1}`;
    });

    // Quote terms: inputs (blue)
    title(qt, "Quote terms, side by side", "Blue cells are what each quote says. Change any of them and every score updates. Blank = not stated (scores 0).");
    const qCol = (i) => L(4 + i), row = {};
    const qh = qt.getRow(4); qh.values = ["Category", "Term", "Unit", ...vs.map((v) => v.name)]; head(qh);
    let r = 5;
    for (const [cat, catLabel] of E.RUBRIC) {
      for (const f of E.VENDOR_FIELDS.filter((x) => x[2] === cat)) {
        row[f[0]] = r;
        qt.getCell(`A${r}`).value = catLabel; qt.getCell(`B${r}`).value = f[1]; qt.getCell(`C${r}`).value = f[3] === "num" ? f[4] || "" : f[3] === "sel" ? "pick from list" : "";
        qt.getCell(`A${r}`).font = font({ color: { argb: MUTED }, size: 10 }); qt.getCell(`C${r}`).font = font({ color: { argb: MUTED }, size: 10 });
        vs.forEach((v, i) => {
          const c = qt.getCell(`${qCol(i)}${r}`), val = v[f[0]];
          if (val !== "" && val !== undefined && val !== null) c.value = f[3] === "num" ? Number(val) : String(val);
          c.font = font({ color: { argb: INPUT } }); c.border = box;
          if (f[3] === "sel") c.dataValidation = { type: "list", allowBlank: true, formulae: [listRef[f[0]]], showErrorMessage: true, errorTitle: "Pick from the list", error: "Choose one of the listed options, or leave it blank." };
          if (f[3] === "num") c.numFmt = "#,##0.##";
        });
        r++;
      }
    }
    qt.columns.forEach((c, i) => (c.width = i === 0 ? 24 : i === 1 ? 32 : i === 2 ? 14 : 26));
    const Q = (i, k) => `'Quote terms'!$${qCol(i)}$${row[k]}`;

    // Scoring: formulas
    title(scw, "How each quote is scored", "Every parameter is scored 0–5 from the Quote terms sheet, weighted inside its category, then the 7 categories are weighted into a score out of 100.");
    scw.getCell("A4").value = "Assumptions"; scw.getCell("A4").font = font({ bold: true });
    [["GST factor (8.9% blended)", 1.089, "0.000"], ["Govt. subsidy (₹ per kWp)", s.subsidyPerKw, INR], ["System size (kWp)", s.capacity, "0.00"]].forEach(([t, v, fmt], i) => {
      scw.getCell(`B${5 + i}`).value = t; const c = scw.getCell(`C${5 + i}`); c.value = v; c.numFmt = fmt; c.font = font({ color: { argb: INPUT } }); c.border = box;
    });
    const sCol = (i) => L(5 + i);
    const sh = scw.getRow(9); sh.values = ["Category", "Parameter", "Weight", "How it's scored", ...vs.map((_, i) => ({ formula: `'Quote terms'!${qCol(i)}4`, result: vs[i].name }))]; head(sh);
    r = 10;
    const catRow = {};
    for (const [cat, catLabel, cw] of E.RUBRIC) {
      const rules = E.SCORE_RULES[cat], r1 = r + 1, r2 = r + rules.length;
      catRow[cat] = r;
      const cr = scw.getRow(r);
      cr.getCell(1).value = catLabel; cr.getCell(3).value = cw; cr.getCell(3).numFmt = "0%"; cr.getCell(4).value = "Category score out of 100";
      vs.forEach((_, i) => { const c = cr.getCell(5 + i); c.value = { formula: `SUMPRODUCT(${sCol(i)}${r1}:${sCol(i)}${r2},$C$${r1}:$C$${r2})/5*100`, result: sc[i].cats[cat] }; c.numFmt = "0.0"; });
      cr.eachCell({ includeEmpty: true }, (c, ci) => { if (ci <= 4 + n) { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SOFT } }; c.font = font({ bold: true, color: { argb: BLUE } }); c.border = box; } });
      rules.forEach((rule, j) => {
        const rr = scw.getRow(r1 + j), f = E.VENDOR_FIELDS.find((x) => x[0] === rule.k);
        rr.getCell(2).value = rule.kind === "price" ? "Price (net ₹/Wp after GST & subsidy)" : f[1]; rr.getCell(3).value = rule.w; rr.getCell(3).numFmt = "0%";
        rr.getCell(4).value = E.ruleText(rule); rr.getCell(4).alignment = { wrapText: true, vertical: "top" }; rr.getCell(4).font = font({ size: 9, color: { argb: MUTED } });
        vs.forEach((_, i) => { const c = rr.getCell(5 + i); c.value = { formula: E.ruleFormula(rule, Q(i, rule.k), (k) => Q(i, k), "$C$5", "$C$6"), result: sc[i].detail[rule.k] }; c.alignment = { horizontal: "center" }; c.border = box; });
      });
      r = r2 + 1;
    }
    const totR = r + 1, verR = r + 2, rankR = r + 3, last = sCol(n - 1);
    scw.getCell(`B${totR}`).value = "Weighted total (out of 100)"; scw.getCell(`B${verR}`).value = "Verdict"; scw.getCell(`B${rankR}`).value = "Rank";
    vs.forEach((_, i) => {
      const c = sCol(i);
      scw.getCell(`${c}${totR}`).value = { formula: E.RUBRIC.map(([k]) => `${c}${catRow[k]}*$C$${catRow[k]}`).join("+"), result: sc[i].total };
      scw.getCell(`${c}${totR}`).numFmt = "0.0";
      scw.getCell(`${c}${verR}`).value = { formula: `IF(${c}${totR}>=85,"Highly recommended",IF(${c}${totR}>=70,"Recommended",IF(${c}${totR}>=55,"Conditional",IF(${c}${totR}>=40,"Caution","Not recommended"))))`, result: sc[i].verdict };
      scw.getCell(`${c}${rankR}`).value = { formula: `RANK(${c}${totR},$E$${totR}:$${last}$${totR})`, result: 1 + sc.filter((x) => x.total > sc[i].total).length };
    });
    [totR, verR, rankR].forEach((rr) => scw.getRow(rr).eachCell({ includeEmpty: true }, (c, ci) => { if (ci >= 2 && ci <= 4 + n) { c.font = font({ bold: true }); c.border = box; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SOFT } }; } }));
    scw.columns.forEach((c, i) => (c.width = i === 0 ? 26 : i === 1 ? 34 : i === 2 ? 9 : i === 3 ? 58 : 20));

    // Pricing: formulas
    title(pr, "Price and value, side by side", "Same capacity and subsidy for every quote, so the net cost compares like with like.");
    const pCol = (i) => L(3 + i);
    const ph = pr.getRow(4); ph.values = ["Item", "Note", ...vs.map((v) => v.name)]; head(ph);
    const P = {};
    const lines = [
      ["rate", "Rate (pre-GST)", "₹ per Wp, from the quote", (c, i) => `IF(${Q(i, "rate")}="","",${Q(i, "rate")})`, "0.00"],
      ["cap", "System size", "kWp", () => "Scoring!$C$7", "0.00"],
      ["pre", "Cost before GST", "rate × size × 1,000", (c) => `IF(${c}${P.rate}="","",${c}${P.rate}*${c}${P.cap}*1000)`, INR],
      ["gst", "GST", "8.9% blended", (c) => `IF(${c}${P.pre}="","",${c}${P.pre}*(Scoring!$C$5-1))`, INR],
      ["post", "Cost incl. GST", "", (c) => `IF(${c}${P.pre}="","",${c}${P.pre}+${c}${P.gst})`, INR],
      ["sub", "Govt. subsidy", "same for every vendor", (c) => `${c}${P.cap}*Scoring!$C$6`, INR],
      ["net", "Net cost after subsidy", "what the society really pays", (c) => `IF(${c}${P.post}="","",${c}${P.post}-${c}${P.sub})`, INR],
      ["netWp", "Net ₹ per Wp", "after GST and subsidy", (c) => `IF(${c}${P.net}="","",${c}${P.net}/(${c}${P.cap}*1000))`, "0.00"],
      ["gen", "Generation claimed", "kWh per kWp per year", (c, i) => `IF(${Q(i, "gen")}="","",${Q(i, "gen")})`, "#,##0"],
      ["units", "Year-1 units claimed", "kWh", (c) => `IF(${c}${P.gen}="","",${c}${P.gen}*${c}${P.cap})`, "#,##0"],
      ["lcoe", "Simple cost per unit, 25 yrs", "₹/kWh = net cost ÷ (25 × year-1 units)", (c) => `IF(OR(${c}${P.net}="",${c}${P.units}=""),"",${c}${P.net}/(25*${c}${P.units}))`, '"₹ "0.00'],
      ["adv", "Advance with PO", "% of the order", (c, i) => `IF(${Q(i, "advance")}="","",${Q(i, "advance")}/100)`, "0%"],
      ["advAmt", "Advance amount", "paid before work starts", (c) => `IF(OR(${c}${P.post}="",${c}${P.adv}=""),"",${c}${P.post}*${c}${P.adv})`, INR],
      ["gap", "Net cost vs SolarSquare", "+ = costs more than SolarSquare", (c) => `IF(OR(${c}${P.net}="",$C$${P.net}=""),"",${c}${P.net}-$C$${P.net})`, INR],
    ];
    lines.forEach(([k], j) => (P[k] = 5 + j));
    const jsP = vs.map((v) => {
      const rate = v.rate === "" || v.rate === undefined ? null : Number(v.rate), cap = s.capacity, pre = rate === null ? null : rate * cap * 1000, post = pre === null ? null : pre * 1.089;
      const sub = cap * s.subsidyPerKw, net = post === null ? null : post - sub, gen = v.gen === "" || v.gen === undefined ? null : Number(v.gen), units = gen === null ? null : gen * cap;
      const adv = v.advance === "" || v.advance === undefined ? null : Number(v.advance) / 100;
      return { rate, cap, pre, gst: pre === null ? null : pre * 0.089, post, sub, net, netWp: net === null ? null : net / (cap * 1000), gen, units, lcoe: net === null || !units ? null : net / (25 * units), adv, advAmt: post === null || adv === null ? null : post * adv };
    });
    jsP.forEach((p, i) => (p.gap = p.net === null || jsP[0].net === null ? null : p.net - jsP[0].net));
    lines.forEach(([k, label, note, fx, fmt]) => {
      const rr = pr.getRow(P[k]); rr.getCell(1).value = label; rr.getCell(2).value = note; rr.getCell(2).font = font({ size: 9, color: { argb: MUTED } });
      vs.forEach((_, i) => { const c = pCol(i), cell = rr.getCell(3 + i); const res = jsP[i][k]; cell.value = { formula: fx(c, i), result: res === null || res === undefined ? "" : res }; cell.numFmt = fmt; cell.border = box; });
      if (k === "net" || k === "netWp") rr.eachCell({ includeEmpty: true }, (c, ci) => { if (ci <= 2 + n) { c.font = font({ bold: true }); c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SOFT } }; } });
    });
    pr.columns.forEach((c, i) => (c.width = i === 0 ? 30 : i === 1 ? 38 : 22));

    // Summary dashboard
    title(sum, `Vendor comparison · ${s.society}`, `${E.fmtCap(s.capacity)} kWp rooftop solar · ${dateTxt} · prepared by ${(s.sign && s.sign.name) || ""} · 100-point rubric (tech 25, pricing 20, warranty 20, service 15, vendor 10, execution 5, value-adds 5)`);
    sum.mergeCells("A1:H1"); sum.mergeCells("A2:H2");
    const best = sc.reduce((b, x, i) => (x.total > sc[b].total ? i : b), 0);
    const totRange = `Scoring!$E$${totR}:$${last}$${totR}`, nameRange = `'Quote terms'!$D$4:$${qCol(n - 1)}$4`;
    [["A", "RECOMMENDED", { formula: `INDEX(${nameRange},MATCH(MAX(${totRange}),${totRange},0))`, result: vs[best].name }, null],
      ["D", "SCORE", { formula: `MAX(${totRange})`, result: sc[best].total }, "0.0"],
      ["F", "VERDICT", { formula: `IF(D5>=85,"Highly recommended",IF(D5>=70,"Recommended",IF(D5>=55,"Conditional",IF(D5>=40,"Caution","Not recommended"))))`, result: sc[best].verdict }, null]].forEach(([c, lab, val, fmt]) => {
      sum.getCell(`${c}4`).value = lab; sum.getCell(`${c}4`).font = font({ size: 9, bold: true, color: { argb: MUTED } });
      const v = sum.getCell(`${c}5`); v.value = val; v.font = font({ size: 18, bold: true, color: { argb: BLUE } }); if (fmt) v.numFmt = fmt;
    });
    const rh = sum.getRow(7); rh.values = ["Rank", "Vendor", "Score / 100", "Verdict", "Rate ₹/Wp", "Net ₹/Wp", "Net cost after subsidy", "Red flags"]; head(rh);
    vs.forEach((v, i) => {
      const rr = sum.getRow(8 + i), c = sCol(i), pc = pCol(i);
      rr.values = [{ formula: `Scoring!${c}${rankR}`, result: 1 + sc.filter((x) => x.total > sc[i].total).length }, { formula: `'Quote terms'!${qCol(i)}4`, result: v.name },
        { formula: `Scoring!${c}${totR}`, result: sc[i].total }, { formula: `Scoring!${c}${verR}`, result: sc[i].verdict }, { formula: `Pricing!${pc}${P.rate}`, result: jsP[i].rate ?? "" },
        { formula: `Pricing!${pc}${P.netWp}`, result: jsP[i].netWp ?? "" }, { formula: `Pricing!${pc}${P.net}`, result: jsP[i].net ?? "" }, sc[i].flags.length];
      rr.getCell(3).numFmt = "0.0"; rr.getCell(5).numFmt = "0.00"; rr.getCell(6).numFmt = "0.00"; rr.getCell(7).numFmt = INR;
      rr.eachCell({ includeEmpty: true }, (cell, ci) => { if (ci <= 8) cell.border = box; });
      if (i === best) rr.getCell(2).font = font({ bold: true, color: { argb: BLUE } });
    });
    sum.addConditionalFormatting({ ref: `C8:C${7 + n}`, rules: [{ type: "colorScale", priority: 1, cfvo: [{ type: "num", value: 0 }, { type: "num", value: 55 }, { type: "num", value: 100 }], color: [{ argb: "FFF8D7DA" }, { argb: "FFFFF3CD" }, { argb: "FFD1E7DD" }] }] });
    const mr = 9 + n, mh = sum.getRow(mr); mh.values = ["Category", "Weight", ...vs.map((v, i) => ({ formula: `'Quote terms'!${qCol(i)}4`, result: v.name }))]; head(mh);
    E.RUBRIC.forEach(([k, label, w], j) => {
      const rr = sum.getRow(mr + 1 + j); rr.getCell(1).value = label; rr.getCell(2).value = w; rr.getCell(2).numFmt = "0%";
      vs.forEach((_, i) => { const c = rr.getCell(3 + i); c.value = { formula: `Scoring!${sCol(i)}${catRow[k]}`, result: sc[i].cats[k] }; c.numFmt = "0"; c.border = box; c.alignment = { horizontal: "center" }; });
    });
    sum.addConditionalFormatting({ ref: `C${mr + 1}:${L(2 + n)}${mr + 7}`, rules: [{ type: "colorScale", priority: 2, cfvo: [{ type: "num", value: 0 }, { type: "num", value: 55 }, { type: "num", value: 100 }], color: [{ argb: "FFF8D7DA" }, { argb: "FFFFF3CD" }, { argb: "FFD1E7DD" }] }] });
    // key findings (as generated)
    const fr = mr + 9;
    sum.getCell(`A${fr}`).value = "KEY FINDINGS (as generated)"; sum.getCell(`A${fr}`).font = font({ size: 9, bold: true, color: { argb: MUTED } });
    const named = vs.map((v, i) => ({ v, s: sc[i], p: jsP[i] }));
    const cheapest = named.filter((x) => x.p.netWp !== null).sort((a, b) => a.p.netWp - b.p.netWp)[0];
    const topBy = (k) => named.slice().sort((a, b) => b.s.cats[k] - a.s.cats[k])[0];
    const notes = [
      `${vs[best].name} leads at ${sc[best].total.toFixed(1)} / 100 (${sc[best].verdict}).`,
      cheapest ? `Lowest net price: ${cheapest.v.name} at ₹ ${cheapest.p.netWp.toFixed(2)}/Wp after GST and subsidy. Check what that price leaves out (see Red flags).` : null,
      `Best warranty package: ${topBy("warranty").v.name} (${Math.round(topBy("warranty").s.cats.warranty)} / 100). Best service terms: ${topBy("sla").v.name} (${Math.round(topBy("sla").s.cats.sla)} / 100).`,
      ...named.filter((x) => x.s.flags.length).map((x) => `${x.v.name}: ${x.s.flags.length} red flag${x.s.flags.length > 1 ? "s" : ""}, ${x.s.missing.length} terms not stated.`),
      "Every number here is a live formula: edit the Quote terms sheet and the scores, ranking and verdicts update.",
    ].filter(Boolean);
    notes.forEach((t, j) => { const c = sum.getCell(`A${fr + 1 + j}`); c.value = "• " + t; sum.mergeCells(`A${fr + 1 + j}:H${fr + 1 + j}`); c.alignment = { wrapText: true, vertical: "top" }; sum.getRow(fr + 1 + j).height = 30; });
    sum.columns.forEach((c, i) => (c.width = [28, 40, 13, 20, 12, 12, 22, 11][i] || 14));
    for (let i = 0; i < n; i++) sum.getCell(`A${8 + i}`).alignment = { horizontal: "center" };

    // Red flags & questions
    title(rf, "Red flags and questions to ask", "Raised from what each quote says, or leaves out. Get every answer in writing before the PO.");
    const fh = rf.getRow(4); fh.values = ["Vendor", "Type", "Detail"]; head(fh);
    let fr2 = 5;
    vs.forEach((v, i) => {
      const items = [...sc[i].flags.map((x) => ["Red flag", x]), ...(sc[i].missing.length ? [["Ask in writing", "Not stated: " + sc[i].missing.join(", ")]] : [])];
      if (!items.length) items.push(["Clear", "No red flags in the quoted terms"]);
      items.forEach(([t, d]) => { const rr = rf.getRow(fr2++); rr.values = [v.name, t, d]; rr.getCell(3).alignment = { wrapText: true, vertical: "top" }; rr.getCell(2).font = font({ bold: true, color: { argb: t === "Red flag" ? "FFB91C1C" : t === "Clear" ? "FF15803D" : "FFB45309" } }); rr.eachCell((c) => (c.border = box)); });
    });
    rf.columns = [{ width: 24 }, { width: 16 }, { width: 110 }];

    // Method
    title(me, "Method", "How to read and use this workbook");
    const mt = [
      ["How to use", "1. Type or correct each quote's terms on the Quote terms sheet (blue cells; dropdowns where there is a fixed list)."],
      ["", "2. Scoring recalculates every parameter (0–5), category (0–100) and the weighted total. Summary shows the ranking and verdicts."],
      ["", "3. Pricing compares the net cost after GST and subsidy, the advance and a simple 25-year cost per unit."],
      ["Blank cells", "A term the quote doesn't state scores 0. Vague quotes rank lower until the vendor confirms the term in writing."],
      ["Verdict bands", "85+ Highly recommended · 70–84 Recommended · 55–69 Conditional · 40–54 Caution · below 40 Not recommended."],
      ["SolarSquare column", "Only terms written in SolarSquare's PO, proposal or company deck. A blank there is listed under Red flags & questions."],
      ["Colours", "Blue text = inputs. Black = formulas. Green / amber / red shading = strong / middling / weak."],
    ];
    mt.forEach(([a, b], j) => { me.getCell(`A${4 + j}`).value = a; me.getCell(`A${4 + j}`).font = font({ bold: true }); me.getCell(`B${4 + j}`).value = b; me.getCell(`B${4 + j}`).alignment = { wrapText: true }; });
    const wr = 13, wh = me.getRow(wr); wh.values = ["Category", "Weight", "What it covers"]; head(wh);
    const covers = { tech: "Panels, inverter, structure, monitoring, generation claim, BOS detail", price: "Net price after GST & subsidy, breakdown, advance, subsidy help, financing",
      warranty: "Panel, power, inverter, workmanship and structure warranties, generation guarantee", sla: "Free AMC, response time, preventive visits, remote monitoring, cleanings",
      vendor: "Years in solar, MW installed, certifications, references", exec: "Timeline, net metering, site survey, safety", value: "Leak guarantee, customer app, post-warranty AMC, society pricing" };
    E.RUBRIC.forEach(([k, label, w], j) => { const rr = me.getRow(wr + 1 + j); rr.values = [label, w, covers[k]]; rr.getCell(2).numFmt = "0%"; rr.eachCell((c) => (c.border = box)); });
    me.columns = [{ width: 28 }, { width: 12 }, { width: 100 }];

    [sum, scw, qt, pr, rf, me].forEach((ws) => { ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }; });
    return wb;
  };

  /* ───────────── loan options for the loan proposal deck ─────────────
     Down payment + processing fee (with 18% GST) + stamp duty up front; the rest is a reducing-balance loan.
     25-yr net gain = 25 years of savings (after AMC, insurance, inverter replacement) + subsidy − upfront − all EMIs. */
  E.LOAN_TENORS = [60, 48, 36];
  E.loanOptions = (s, R) => {
    const rate = R.loan.rate, dp = s.loanDp === undefined ? 0.2 : s.loanDp, fee = s.loanFee === undefined ? 0.01 : s.loanFee, stamp = s.loanStamp === undefined ? 0.003 : s.loanStamp;
    const subYear = Math.max(1, Math.ceil((s.subsidyMonth || 5) / 12)), out = {};
    for (const k of ["se", "st"]) {
      const r = R.roi[k], cost = r.post, down = cost * dp, principal = cost - down, procFee = principal * fee * 1.18, stampDuty = principal * stamp;
      const upfront = down + procFee + stampDuty, monthlySave = r.y1Savings / 12, i = rate / 12;
      const tenors = E.LOAN_TENORS.map((n) => {
        const emi = principal > 0 ? (i ? principal * i * Math.pow(1 + i, n) / (Math.pow(1 + i, n) - 1) : principal / n) : 0, paid = emi * n;
        return { n, years: n / 12, emi, paid, totalInterest: paid - principal, left: monthlySave - emi, gain25: r.lifetime + r.subsidy - upfront - paid };
      });
      const cash = (n) => {
        const t = tenors.find((x) => x.n === n) || tenors[0]; let bal = -upfront; const pts = [bal];
        for (let y = 1; y <= 25; y++) { const months = Math.max(0, Math.min(12, t.n - (y - 1) * 12)); bal += r.rows[y].M - t.emi * months + (y === subYear ? r.subsidy : 0); pts.push(bal); }
        return pts;
      };
      out[k] = { cost, down, principal, procFee, stampDuty, upfront, rate, dp, fee, stamp, monthlySave, tenors, cash, dayOne: r.subsidy - upfront };
    }
    return out;
  };

  /* ───────────── Google Sheet database rows (same columns for the app sync and the Composio sync) ───────────── */
  E.projectId = (s) => `${E.safeName(s.society || "Project")}_${E.fmtCap(s.capacity || 0)}kWp`;
  E.SHEET_HEADERS = {
    projects: ["Project ID", "Updated", "Society", "Location", "DC capacity (kWp)", "Modules", "Panel (Wp)", "Wings", "SolarEdge gen (kWh/kWp)", "String gen (kWh/kWp)",
      "Shading loss (%)", "Tariff (₹/unit)", "SolarEdge rate (₹/Wp)", "String rate (₹/Wp)", "Subsidy (₹)", "SolarEdge cost incl. GST (₹)", "String cost incl. GST (₹)",
      "SolarEdge net investment (₹)", "String net investment (₹)", "SolarEdge year-1 savings (₹)", "String year-1 savings (₹)", "SolarEdge payback (months)", "String payback (months)",
      "SolarEdge XIRR", "String XIRR", "SolarEdge 25-yr net (₹)", "String 25-yr net (₹)", "Option in PO", "Loan rate", "Loan down payment", "SolarEdge 5-yr EMI (₹)",
      "String 5-yr EMI (₹)", "Competitors scored", "SolarSquare score", "Best competitor score", "Prepared by", "Status", "Subsidy stage", "Subsidy application no.",
      "Consumer no.", "Stage date"],
    loans: ["Project ID", "Society", "Option", "Tenor (years)", "Down payment (₹)", "Loan amount (₹)", "Processing fee (₹)", "Stamp duty (₹)", "Total upfront (₹)", "Interest rate",
      "EMI (₹)", "Monthly saving yr 1 (₹)", "Left with society (₹)", "Total interest (₹)", "25-yr net gain (₹)", "Updated"],
    vendors: ["Project ID", "Society", "Vendor", "Rate (₹/Wp)", "Net ₹/Wp after subsidy", "Score / 100", "Verdict", "Tech", "Pricing", "Warranty", "Service", "Vendor profile", "Execution",
      "Value-adds", "Red flags", "Terms not stated", "Updated"],
    log: ["Timestamp", "Project ID", "Society", "Event", "Documents", "By"],
  };
  E.sheetRows = (s, R, when) => {
    const id = E.projectId(s), ts = when || new Date().toISOString().replace("T", " ").slice(0, 16), r2 = (v) => Math.round(v * 100) / 100, n0 = (v) => Math.round(v);
    const se = R.roi.se, st = R.roi.st, LO = E.loanOptions(s, R), ctx = { cap: s.capacity, subsidyPerKw: s.subsidyPerKw };
    const vs = [E.solarSquareVendor(s), ...(s.vendors || []).filter((v) => v && String(v.name || "").trim())], sc = vs.map((v) => E.scoreVendor(v, ctx));
    const best = sc.slice(1).reduce((m, x) => Math.max(m, x.total), 0);
    const projects = [[id, ts, s.society, s.location || "", r2(s.capacity), s.modules || "", s.moduleWp || "", s.wings || "", s.seGen, s.strGen, s.shading || "", s.tariff, s.seRate, s.strRate,
      n0(se.subsidy), n0(se.post), n0(st.post), n0(se.net), n0(st.net), n0(se.y1Savings), n0(st.y1Savings), r2(se.paybackMonths), r2(st.paybackMonths), Number(se.xirr.toFixed(4)),
      Number(st.xirr.toFixed(4)), n0(se.lifetime - se.net), n0(st.lifetime - st.net), s.both ? "SolarEdge + String" : s.variant === "str" ? "String" : "SolarEdge", R.loan.rate, LO.se.dp, n0(LO.se.tenors[0].emi),
      n0(LO.st.tenors[0].emi), vs.length - 1, r2(sc[0].total), vs.length > 1 ? r2(best) : "", (s.sign && s.sign.name) || "", (s.sub && s.sub.stage) >= 7 ? "Subsidy credited" : (s.sub && s.sub.stage) >= 4 ? "Installed" : (s.sub && s.sub.stage) >= 1 ? "Subsidy applied" : "Proposal",
      ...E.subsidyCells(s)]];
    const loans = [];
    for (const [k, lab] of [["se", "SolarEdge"], ["st", "String"]]) {
      const o = LO[k];
      o.tenors.forEach((t) => loans.push([id, s.society, lab, t.years, n0(o.down), n0(o.principal), n0(o.procFee), n0(o.stampDuty), n0(o.upfront), o.rate, n0(t.emi), n0(o.monthlySave), n0(t.left),
        n0(t.totalInterest), n0(t.gain25), ts]));
    }
    const vendors = vs.map((v, i) => { const x = sc[i]; return [id, s.society, v.name, v.rate === "" || v.rate === undefined ? "" : Number(v.rate), x.netWp === null ? "" : r2(x.netWp), r2(x.total), x.verdict,
      ...E.RUBRIC.map(([c]) => Math.round(x.cats[c])), x.flags.join("; "), x.missing.join(", "), ts]; });
    return { id, projects, loans, vendors };
  };

  /* ───────────── PM Surya Ghar subsidy tracking ───────────── */
  E.PMSG_URL = "https://pmsuryaghar.gov.in/#/";
  E.SUBSIDY_STAGES = [
    ["registered", "Registered", "Society registered on the PM Surya Ghar portal with its consumer number"],
    ["applied", "Applied", "Rooftop solar application submitted, with SolarSquare as the vendor"],
    ["feasibility", "Feasibility approved", "DISCOM technical feasibility approved"],
    ["installed", "Installed", "Plant installed and handed over by SolarSquare"],
    ["netmeter", "Net meter & inspection", "Net meter fitted and DISCOM inspection done"],
    ["commissioned", "Commissioning certificate", "Certificate generated on the portal and bank details submitted"],
    ["credited", "Subsidy credited", "Subsidy credited to the society's bank account"]];
  E.subDate = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x || "")) ? E.longDate(E.parseDate(x)) : String(x || ""));
  E.subsidyCells = (s) => {
    const sub = s.sub || {}, n = Math.max(0, Math.min(7, Number(sub.stage) || 0));
    return [n ? `${n}. ${E.SUBSIDY_STAGES[n - 1][1]}` : "Not started", sub.appNo || "", sub.consumerNo || "", n ? E.subDate(sub.dates && sub.dates[n]) : ""];
  };

  /* ───────────── loan proposal deck "at a glance" tiles (shared by the deck and the live preview) ───────────── */
  E.deckFacts = (s, R) => {
    const se = R.roi.se, st = R.roi.st, LO = E.loanOptions(s, R);
    const RS = (v) => (v < 0 ? "−₹" : "₹") + E.inr(Math.abs(v)), LK = (v) => `₹${(v / 1e5).toFixed(2)} L`, LM = (v) => (Math.abs(v) >= 1e5 ? LK(v) : RS(v)), CR = (v) => `₹${(v / 1e7).toFixed(2)} Cr`;
    const net25 = { se: se.lifetime - se.net, st: st.lifetime - st.net }, rec = net25.se >= net25.st ? "se" : "st", RR = R.roi[rec];
    const save = { se: se.y1Savings / 12, st: st.y1Savings / 12 }, months = (r) => Math.round(r.paybackMonths), cap = E.fmtCap(s.capacity);
    const wings = Number(s.wings) || 0, wingNames = String(s.wingNames || "").trim();
    const structShort = String(s.structure || "WindPro Mount").replace(/\s*Mount\b/i, "").replace(/\s*[–-]\s*/, " ").replace(/\s*elevated\s*/i, " ").replace(/\s+/g, " ").trim();
    const allCover = ["se", "st"].every((k) => LO[k].tenors.every((t) => t.left >= 0));
    const minEmi = Math.min(LO.se.tenors[0].emi, LO.st.tenors[0].emi), yrs = Math.max(1, Math.round(RR.paybackMonths / 12));
    const tiles = [
      ["System size", `${cap} kWp`, s.modules ? `${s.modules} ${s.panelBrand || ""} panels × ${s.moduleWp} Wp`.replace(/\s+/g, " ") : "", "plain"],
      wings ? ["Rooftops", `${wings} wings`, `${wingNames ? wingNames + ", " : ""}SolarSquare ${structShort} structure`, "plain"] : ["Mounting", "SolarSquare WindPro", structShort, "plain"],
      ["Year-1 generation", `${E.inr(se.y1Gen)} units`, `SolarEdge · String: ${E.inr(st.y1Gen)} units`, "plain"],
      ["PM Surya Ghar subsidy", RS(se.subsidy), `₹${E.inr(s.subsidyPerKw)} per kWp, credited to the society`, "plain"],
      ["Year-1 savings", `${LM(save.se)} / month`, `SolarEdge · String: ${LM(save.st)} / month`, "plain"],
      ["Payback", `About ${yrs} year${yrs > 1 ? "s" : ""}`, `SolarEdge ${months(se)} months · String ${months(st)} months`, "plain"],
      [`SolarEdge @ ₹${s.seRate}/Wp`, RS(se.post), `incl. GST · ${RS(se.net)} after subsidy`, "navy"],
      [`String @ ₹${s.strRate}/Wp`, RS(st.post), `incl. GST · ${RS(st.net)} after subsidy`, "cyan"],
      ["Loan option", `EMI from ${RS(minEmi)}`, `5-yr loan · ${allCover ? "savings exceed the EMI in every option" : LO.st.tenors[0].left >= 0 ? "savings exceed this EMI" : `savings cover ${Math.round(save.st / LO.st.tenors[0].emi * 100)}% of the EMI`}`, "light"],
    ];
    return { se, st, LO, net25, rec, RR, save, cap, wings, wingNames, structShort, allCover, tiles, RS, LK, LM, CR, months, soc: s.society || "Your society",
      bar: [`25-year net savings after paying for the plant: `, CR(net25.se), ` with SolarEdge and `, CR(net25.st), ` with String.`] };
  };

  root.Engine = E;
  if (typeof module !== "undefined" && module.exports) module.exports = E;
})(typeof globalThis !== "undefined" ? globalThis : this);
