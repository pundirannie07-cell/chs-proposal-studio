// Builds the main deck + comparison / loan / opex decks with sample data (fictional society).
const fs = require("fs"), path = require("path"), PptxGenJS = require("pptxgenjs");
const APP = fs.existsSync(path.join(__dirname, "..", "app", "engine.js")) ? path.join(__dirname, "..", "app") : path.join(__dirname, "..");
const E = require(path.join(APP, "engine.js")), D = require(path.join(APP, "deck.js"));
const out = process.argv[2] || "out";
fs.mkdirSync(out, { recursive: true });
const s = E.defaults();
Object.assign(s, { society: "Sunrise Heights CHS", location: "Thane West, Maharashtra", capacity: 39.42, modules: 73, moduleWp: 540, seGen: 1420, strGen: 1400, ghi: 1850, shading: 3.12,
  seRate: 62, strRate: 58, tariff: 12, proposalDate: "2026-11-27", structure: "WindPro Mount – 8 ft & 6 ft elevated" });
s.vendors = E.EXAMPLE_VENDORS();
const R = E.compute(s);
const man = JSON.parse(fs.readFileSync(path.join(APP, "assets/deck/manifest.json")));
const b64 = (f) => fs.readFileSync(f).toString("base64");
const img = {};
for (const [k, [w, h]] of Object.entries(man)) { const f = fs.readdirSync(path.join(APP, "assets/deck")).find((n) => n.startsWith(k + ".")); img[k] = { data: `data:image/${f.endsWith("png") ? "png" : "jpeg"};base64,` + b64(path.join(APP, "assets/deck", f)), w, h }; }
const pm = JSON.parse(fs.readFileSync(path.join(APP, "assets/pitch/manifest.json")));
const pitch = ["p02", "p15", "p17"].map((k) => ({ data: "data:image/jpeg;base64," + b64(path.join(APP, "assets/pitch", k + ".jpg")), w: pm[k][0], h: pm[k][1] }));
const mm = JSON.parse(fs.readFileSync(path.join(APP, "assets/media/manifest.json")));
const map = { data: "data:image/png;base64," + b64(path.join(APP, "assets/collateral/SolarSquare_CHS_Installations_MMR.png")), w: 588, h: 625 };
const highrise = [["hr_omkar", "Omkar Altamonte", "G+52"], ["hr_puranic", "Puranic City", "G+38"], ["hr_runwal", "Runwal Greens", "G+40"]].map(([k, t, sub]) => ({ data: "data:image/jpeg;base64," + b64(path.join(APP, "assets/media", k + ".jpg")), w: mm[k][0], h: mm[k][1], title: t, sub }));
const pitchMap = {};
for (let n = 2; n <= 49; n++) { const k = "p" + String(n).padStart(2, "0"); pitchMap[k] = { data: "data:image/jpeg;base64," + b64(path.join(APP, "assets/pitch", k + ".jpg")), w: pm[k][0], h: pm[k][1] }; }
(async () => {
  const jobs = [["Main_Deck", D(PptxGenJS, s, R, { img, design: [], pitch, map, highrise }, {})], ["Comparison", D.buildComparisonDeck(PptxGenJS, s, R, { img })],
    ["Loan_Proposal", D.buildLoanProposalDeck(PptxGenJS, s, R, { img, design: [], pitch: pitchMap })], ["Opex_Plan", D.buildOpexDeck(PptxGenJS, s, R, { img, design: [] })]];
  for (const [n, p] of jobs) { fs.writeFileSync(path.join(out, n + ".pptx"), await p.write({ outputType: "nodebuffer" })); console.log("wrote", n); }
})().catch((e) => { console.error(e); process.exit(1); });
