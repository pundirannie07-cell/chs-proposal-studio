// Node harness: runs the same engine/deck code the browser uses and writes every deliverable.
// usage: node tools/run_test.js <outDir> [stateOverrides.json]
const fs = require("fs"), path = require("path");
const JSZip = require("jszip"), ExcelJS = require("exceljs"), PptxGenJS = require("pptxgenjs");
// works in both layouts: project (app/engine.js) and the GitHub Pages repo (engine.js at the root)
const APP = fs.existsSync(path.join(__dirname, "..", "app", "engine.js")) ? path.join(__dirname, "..", "app") : path.join(__dirname, "..");
const E = require(path.join(APP, "engine.js"));
const buildDeck = require(path.join(APP, "deck.js"));
const out = process.argv[2] || "/tmp/ps_out";
fs.mkdirSync(out, { recursive: true });

const s = E.defaults();
Object.assign(s, {
  society: "Sunrise Heights CHS", location: "Thane West, Maharashtra", capacity: 39.42, modules: 73, moduleWp: 540,
  seGen: 1420, strGen: 1400, ghi: 1850, shading: 3.12, seRate: 62, strRate: 58, tariff: 12, proposalDate: "2026-11-19",
  structure: "WindPro Mount – 8 ft & 6 ft elevated",
});
Object.assign(s.po, { customerName: "Sunrise Heights CHS", address: "Sample address, Ghodbunder Road, Thane West, Maharashtra 400615", date: "2026-11-19", expiry: "2026-12-04" });
if (process.argv[3]) Object.assign(s, JSON.parse(fs.readFileSync(process.argv[3], "utf8")));

(async () => {
  const R = E.compute(s);
  const name = E.safeName(s.society);
  // proposal
  let r = await E.fillDocx(JSZip, fs.readFileSync(path.join(__dirname, "raw_templates/proposal_template.docx")), E.proposalMap(s, R));
  fs.writeFileSync(path.join(out, `TC_Proposal_${name}.docx`), await r.zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  console.log("proposal leftover placeholders:", r.leftover);
  // PO
  const po = E.poMap(s, R);
  r = await E.fillDocx(JSZip, fs.readFileSync(path.join(__dirname, "raw_templates/po_template.docx")), po.map);
  fs.writeFileSync(path.join(out, `Purchase_Order_${name}.docx`), await r.zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  console.log("PO leftover placeholders:", r.leftover, "milestones:", JSON.stringify(po.ms.total));
  // ROI + CAPEX/ZIP
  let x = await E.patchXlsx(JSZip, fs.readFileSync(path.join(__dirname, "raw_templates/roi_template.xlsx")), E.roiPatch(s, R));
  fs.writeFileSync(path.join(out, `${name}_ROI_Calculations.xlsx`), await x.zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  console.log("ROI patch:", JSON.stringify(x.report));
  x = await E.patchXlsx(JSZip, fs.readFileSync(path.join(__dirname, "raw_templates/capex_zip_template.xlsx")), E.czPatch(s, R));
  fs.writeFileSync(path.join(out, `${name}_CAPEX_vs_ZIP.xlsx`), await x.zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  console.log("CAPEX patch:", JSON.stringify(x.report));
  // loan
  const wb = await E.buildLoanXlsx(ExcelJS, s, R);
  await wb.xlsx.writeFile(path.join(out, `${name}_Loan_Amortization.xlsx`));
  // MoM
  fs.writeFileSync(path.join(out, `${name}_MoM.txt`), E.buildMoM(s, R));
  // deck
  const man = JSON.parse(fs.readFileSync(path.join(APP, "assets/deck/manifest.json")));
  const img = {};
  for (const [k, [w, h]] of Object.entries(man)) {
    const f = fs.readdirSync(path.join(APP, "assets/deck")).find((n) => n.startsWith(k + "."));
    const mime = f.endsWith(".png") ? "image/png" : "image/jpeg";
    img[k] = { data: `data:${mime};base64,` + fs.readFileSync(path.join(APP, "assets/deck", f)).toString("base64"), w, h };
  }
  const design = [];
  if (process.env.DESIGN_PNG) design.push({ data: "data:image/png;base64," + fs.readFileSync(process.env.DESIGN_PNG).toString("base64"), w: 1600, h: 1131, page: 2 });
  const MED = path.join(APP, "assets/media"), mm = JSON.parse(fs.readFileSync(path.join(MED, "manifest.json")));
  const b64 = (f) => fs.readFileSync(path.join(MED, f)).toString("base64");
  const videos = {
    sve: { data: "video/mp4;base64," + b64("string_vs_solaredge.mp4"), cover: "data:image/png;base64," + b64("sve_poster.png"), w: 1200, h: 676 },
    mahi: { data: "video/mp4;base64," + b64("solar_school_mahicool.mp4"), cover: "data:image/png;base64," + b64("mahi_poster.png"), w: 576, h: 1024 },
  };
  const sops = ["sop_drill", "sop_clean", "sop_anchor"].map((k) => ({ data: "data:image/jpeg;base64," + b64(k + ".jpg"), w: mm[k][0], h: mm[k][1] }));
  const pptx = buildDeck(PptxGenJS, s, R, { img, design, videos, sops }, {});
  const buf = await pptx.write({ outputType: "nodebuffer" });
  fs.writeFileSync(path.join(out, `${name}_Society_Deck.pptx`), buf);
  const K = (v) => E.inr(v);
  console.log("KEY NUMBERS",
    JSON.stringify({ sePre: K(R.roi.se.pre), sePost: K(R.roi.se.post), seNet: K(R.roi.se.net), seXirr: R.roi.se.xirr, sePayM: R.roi.se.paybackMonths, seLife: K(R.roi.se.lifetime),
      stXirr: R.roi.st.xirr, stLife: K(R.roi.st.lifetime), zipEmi: K(R.cz.zip.monthlyEmi), capex25: K(R.cz.capex.sav25), zip25: K(R.cz.zip.sav25), loanEmi: K(R.loan.emi), loanInt: K(R.loan.totalInterest) }));
  console.log("done", out);
})().catch((e) => { console.error(e); process.exit(1); });
