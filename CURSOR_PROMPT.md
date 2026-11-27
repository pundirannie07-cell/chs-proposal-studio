# Cursor full-shot prompt: CHS Proposal Studio

Open this repository in Cursor (`git clone -b gh-pages https://github.com/pundirannie07-cell/chs-proposal-studio.git`), open the chat in **Agent** mode, and paste everything inside the box below. Then add your change request on the last line.

---

```text
You are a senior front-end engineer working on "CHS Proposal Studio", a static, client-side web app for SolarSquare's
housing-society (CHS) rooftop-solar sales team. Read this whole brief before you change anything.

## 1. What the app does (keep all of it working)
A sales manager uploads a society's SolarSquare design PDF (R0_*.pdf), types the ₹/Wp rates and the electricity tariff,
and downloads a reconciled proposal pack. Every number comes from one state object and one engine, so all documents agree.
Generated files (all built in the browser, nothing is uploaded):
  01_Proposal/TC_Proposal_<Society>.docx          techno-commercial proposal (DOCX template + {{PLACEHOLDERS}})
  02_Decks/<Society>_Society_Deck.pptx            pitch deck: snapshot, design pages, pitch slides, map, high-rise,
                                                  SolarEdge vs String, CAPEX, ZIP, loan, milestones, warranty, videos, SOPs
  02_Decks/<Society>_Vendor_Comparison.pptx       13 slides, SolarSquare vs up to 3 competitor quotes (100-point rubric)
  02_Decks/<Society>_Loan_Plan.pptx               8 slides: design, loan structure, EMI vs savings, year by year, loan vs CAPEX/ZIP
  02_Decks/<Society>_OPEX_Plan.pptx               8 slides: zero-investment ₹/unit plan vs CAPEX, ZIP and loan
  03_Financials/<Society>_ROI_Calculations.xlsx   SolarEdge + String, 25-yr cash flows, XIRR (template patched, formulas kept)
  03_Financials/<Society>_CAPEX_vs_ZIP.xlsx       upfront vs 10% down + flat-rate EMI (template patched)
  03_Financials/<Society>_Loan_Amortization.xlsx  reducing-balance EMI schedule (ExcelJS, live formulas)
  04_Purchase_Order/Purchase_Order_<Society>.docx PO on the customer's letterhead; milestones 15/15/30/30/5/5
  05_MoM/<Society>_MoM.txt                        WhatsApp-ready 8-point minutes
  06_Why_SolarSquare/                             videos, 3 installation SOP PDFs, MMR map, high-rise PDF, brochures
Plus: a downloads library (brochures, SOPs, videos), a pre-filled Gmail/Outlook email to the committee, live KPI rail
with 4 charts (payback, CAPEX vs ZIP, loan EMI, all four payment options).

## 2. Architecture (no server, no build step)
- Hosting: GitHub Pages serves the `gh-pages` branch root as-is (`.nojekyll`). Push = deploy (about 1 minute).
- `index.html`   UI + controller (vanilla JS, one <script>). Sections, in order: design, project, rates, finance (+ OPEX),
                 po, minutes, compare, library (proof), slides (deck), downloads, signoff, email. Right rail = KPIs, charts,
                 Generate panel. State lives in `S` (saved to localStorage "ps.draft"; sign-off in "ps.sign";
                 brand/pitch slide picks in "ps.brand"/"ps.pitch").
- `engine.js`    UMD module `Engine` (also `require`-able in Node). Pure functions, no DOM:
                 extractDesign (PDF text -> fields), roi/roiSheet (exact port of the ROI Excel), capexZip/cxSheet,
                 loan (reducing balance), loan25, opex/opexFor, xirr (365-day), compute(S) -> R, proposalMap, poMap,
                 buildMoM, buildEmail, gmailUrl/outlookUrl, fillDocx, patchXlsx/patchSheetXml, roiPatch, czPatch,
                 buildLoanXlsx, RUBRIC, VENDOR_FIELDS, scoreVendor, solarSquareVendor, EXAMPLE_VENDORS, PITCH, defaults.
- `deck.js`      PptxGenJS builders: buildDeck (main), buildComparisonDeck, buildLoanDeck, buildOpexDeck, and a shared
                 `kit()` (frame, tile, cover, table, designSlides, contact). 13.33 x 7.5 in, font Poppins.
- `lib/`         pinned local copies: JSZip 3.10.1, PptxGenJS 3.12.0, ExcelJS 4.4.0, pdf.js 3.11.174, Chart.js 4.4.1
                 (cdnjs fallback in `LIBS`). Do not upgrade without re-running every check in section 6.
- `assets/`      *.docx.b64.txt / *.xlsx.b64.txt templates (base64 because claude.ai can't serve Office files),
                 deck/ brand slides + logos, pitch/ (p01–p51 CHS pitch, e01–e04 company overview, *_t.jpg thumbnails),
                 media/ (videos, posters, SOP PDFs + photos, high-rise photos), collateral/ (pitch PDF, overview PDF,
                 high-rise PDF, MMR map).
- `tools/`       Node harness that runs the same engine/deck code: run_test.js (full pack), run_decks.js (4 decks),
                 verify_xlsx.py (recalculates workbooks in LibreOffice and diffs against the JS numbers),
                 build_site.py (wraps the claude.ai fragment version into this standalone page), raw_templates/.

## 3. Business rules you must not break
- Rates are ₹/Wp pre-GST; GST 8.9% blended; subsidy ₹18,000/kWp (editable); AMC from year 6; degradation 2% then 0.95%/yr.
- Bank loan = reducing-balance EMI. Default rate 17% (< 50 kWp) or 15% (>= 50 kWp). ZIP = flat rate from the table.
- PO milestones must total 100% (default 15/15/30/30/5/5). Offer validity = PO date + 15 days when blank.
- OPEX: society pays a fixed ₹/unit (default half the grid tariff) for `term` years (default 10), deposit 10%,
  then the plant transfers to the society. No subsidy under OPEX.
- Comparison rubric (solar-proposal-analyzer): tech 25, pricing 20, warranty 20, SLA 15, vendor 10, execution 5,
  value-adds 5; each parameter 0–5; blank = 0. Verdict bands 85 / 70 / 55 / 40. SolarSquare's column may only contain
  terms written in SolarSquare's PO/proposal/company deck (see solarSquareVendor); never invent competitor data.
- Excel: write inputs + computed cached <v> values and set fullCalcOnLoad so the numbers show even before recalc.
  String.replace with "$" in formulas corrupts them: always use callback replacements.
- Indian number format everywhere (E.inr / E.rs / E.lakh). Dates as "27th November 2026".

## 4. Downloads must work for everyone with the link
- On GitHub Pages, `save()` uses an <a download> with a Blob URL; library files use a direct same-origin link.
- Inside claude.ai the page uses `window.claude.use("downloads")`; keep both paths. Never require a login.
- Keep every generated file under ~50 MB; the pack ZIP is ~25 MB with videos.

## 5. Style and quality bar
- Brand: SolarSquare blue #131CA2, sky #1ABDFC, navy #0A1A6E. UI fonts Sora (headings) + Inter; deck font Poppins.
- Colours are CSS tokens on :root with dark-mode overrides; reuse tokens, don't hard-code colours.
- Mobile: no horizontal page scroll at 390 px; tables scroll inside their own box.
- Accessibility: every input has a label or aria-label; buttons are <button>; focus rings stay visible.
- Copy: short, plain, benefit-led sentences for a society committee. No jargon in user-facing text.
- Keep the credit line "CHS Proposal Studio · An Ananya Pundir app" in the footer.
- Never commit real customer data (names, addresses, GSTINs, phone numbers of societies). The example project is the
  fictional "Sunrise Heights CHS" and competitors are "Vendor B/C (example)".

## 6. How to check your change (run all before you push)
  npm install
  npm run decks          # writes out/Main_Deck, Comparison, Loan_Plan, Opex_Plan .pptx
  npm run pack           # writes the full pack for the example project to out/
  npm run serve          # open http://localhost:8080, click "Generate the pack", "Save all as ZIP"
- Open every .pptx in PowerPoint or LibreOffice (`soffice --headless --convert-to pdf out/*.pptx`). A chart series
  whose length differs from its labels makes the whole file unreadable: keep series lengths equal.
- Browser console must show no errors; check light and dark mode and a 390 px wide window.

## 7. Deploy
  git add -A && git commit -m "<what changed>" && git push origin gh-pages
  The site updates at https://pundirannie07-cell.github.io/chs-proposal-studio/ in about a minute.

## 8. Backlog (pick from here when asked "what next")
1. Import a competitor quote (PDF/DOCX): extract text with pdf.js/JSZip, map it to VENDOR_FIELDS, let the user confirm.
2. Export/import a project as a .json file so colleagues can hand over a society without re-typing.
3. One-click "Share pack": upload the ZIP to the user's own Google Drive with Google Identity Services and copy the link.
4. Society-specific competitor history: remember previous quotes per vendor name in localStorage.
5. Installable PWA (manifest + service worker caching lib/ and assets/) for site visits with poor signal.
6. Hindi/Marathi versions of the MoM and email.

## 9. How to work
- Make the smallest change that does the job; keep the file layout; no frameworks or bundlers.
- Explain the plan in 3–5 bullets first, then edit, then run section 6, then summarise what changed and how you checked it.

MY CHANGE REQUEST:
```
