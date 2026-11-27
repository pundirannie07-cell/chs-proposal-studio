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
  02_Decks/<Society>_Solar_Proposal_SE<r>_String<r>.pptx  loan proposal deck (~95 slides): cover, at a glance, USP pages,
                                                  "What societies say" (Silver Crest letter), pitch, design, 3/4/5-yr EMIs for
                                                  both options, "Your subsidy, step by step" (live stage + pmsuryaghar.gov.in link)
  02_Decks/<Society>_OPEX_Plan.pptx               8 slides: zero-investment ₹/unit plan vs CAPEX, ZIP and loan
  03_Financials/<Society>_ROI_Calculations.xlsx   SolarEdge + String, 25-yr cash flows, XIRR (template patched, formulas kept)
  03_Financials/<Society>_CAPEX_vs_ZIP[_SolarEdge|_String].xlsx  upfront vs 10% down + flat-rate EMI (template patched)
  04_Purchase_Order/Purchase_Order_<Society>[_SolarEdge|_String].docx  PO on the letterhead; milestones 15/15/30/30/5/5
                                                  (S.both = true builds one PO and one CAPEX vs ZIP per option: ids po/poStr, capex/capexStr)
  05_MoM/<Society>_MoM.txt                        WhatsApp-ready 8-point minutes
  06_Why_SolarSquare/                             USP document, Silver Crest reference letter, videos, 3 SOP PDFs, MMR map, high-rise PDF
  07_Vendor_Comparison/<Society>_Vendor_Comparison.pptx  13 slides, SolarSquare vs up to 3 competitor quotes (100-point rubric)
  07_Vendor_Comparison/<Society>_Vendor_Comparison.xlsx  live-formula analysis: Summary, Scoring, Quote terms (dropdowns),
                                                  Pricing, Red flags & questions, Method
Plus: drop competitor quotes (PDF/DOCX/TXT or pasted text) and they are read into the comparison template
(E.extractQuote; optional "Fill the gaps with Claude" inside claude.ai), a downloads library, a pre-filled Gmail/Outlook
email, save/open project as .json, pack presets with per-document on/off, light/dark/auto theme, a "What if" tariff/rate
simulator, a live KPI rail with 3 chart tabs (payback, CAPEX vs ZIP, all four payment options), a PM Surya Ghar subsidy
tracker (step 8 + a strip in the banner on every step, S.sub = {stage 0-7, dates, appNo, consumerNo}, E.SUBSIDY_STAGES,
E.PMSG_URL) and a live HTML preview of the loan deck's cover, at-a-glance and subsidy slides (container-query units, E.deckFacts).

## 2. Architecture (no server, no build step)
- Hosting: GitHub Pages serves the `gh-pages` branch root as-is (`.nojekyll`). Push = deploy (about 1 minute).
- `index.html`   UI + controller (vanilla JS, one <script>). Layout: top bar · step sidebar · ONE step panel at a time ·
                 summary rail. PANELS (8 steps, URL #step-<id>): project (design+project), money (rates+finance+OPEX),
                 compare, deck (slides+proof), docs (po+minutes), media (downloads library), send (signoff+email+sheet), subsidy (PM Surya Ghar tracker).
                 A photo banner + KPI strip sit above the active step. Rail = net investment, Generate (presets,
                 per-document checkboxes), chart tabs, What-if sliders. "How the society pays" shows one plan's
                 fields at a time (ZIP / loan / OPEX; UI only, all plans stay in the pack). Header: phone view.
                 State lives in `S` (localStorage "ps.draft"); sign-off "ps.sign"; slide picks "ps.brand"/"ps.pitch";
                 excluded documents "ps.docsOff"; theme "ps.theme". Helpers: go(panel), toast(msg), animNum(), save().
- `engine.js`    UMD module `Engine` (also `require`-able in Node). Pure functions, no DOM:
                 extractDesign (PDF text -> fields), roi/roiSheet (exact port of the ROI Excel), capexZip/cxSheet,
                 loan (reducing balance), loan25, opex/opexFor, xirr (365-day), compute(S) -> R, proposalMap, poMap,
                 buildMoM, buildEmail, gmailUrl/outlookUrl, fillDocx, patchXlsx/patchSheetXml, roiPatch, czPatch,
                 buildLoanXlsx, RUBRIC, VENDOR_FIELDS, SCORE_RULES (one table that drives scoreRule, ruleText and
                 ruleFormula, so the app and the Excel can never disagree), scoreVendor, extractQuote,
                 buildComparisonXlsx, solarSquareVendor, EXAMPLE_VENDORS, PITCH, defaults.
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
- Loans run on fixed terms (no bank-loan inputs): 3, 4, 5 years, 20% down, 1% processing fee + 18% GST, 0.3% stamp duty,
  reducing-balance rate from the table 17% (< 50 kWp) or 15% (>= 50 kWp) (E.loanOptions). ZIP = flat rate from the table.
- Inverter options: S.variant is the lead option; S.both = true adds the other (SolarEdge leads when both are on). At least one
  option is always on.
- PO milestones must total 100% (default 15/15/30/30/5/5). Offer validity = PO date + 15 days when blank.
- OPEX: society pays a fixed ₹/unit (default half the grid tariff) for `term` years (default 10), deposit 10%,
  then the plant transfers to the society. No subsidy under OPEX.
- Comparison rubric (solar-proposal-analyzer): tech 25, pricing 20, warranty 20, SLA 15, vendor 10, execution 5,
  value-adds 5; each parameter 0–5; blank = 0. Verdict bands 85 / 70 / 55 / 40. SolarSquare's column may only contain
  terms written in SolarSquare's PO/proposal/company deck (see solarSquareVendor); never invent competitor data.
- Excel: write inputs + computed cached <v> values and set fullCalcOnLoad so the numbers show even before recalc.
  String.replace with "$" in formulas corrupts them: always use callback replacements.
- Indian number format everywhere (E.inr / E.rs / E.lakh). Dates as "27th November 2026".

## 3b. Google Sheet database (backend)
- A Google Sheet is the database: tabs Projects, Loan options, Vendor quotes, Pack log, Read me.
- Rows come from E.sheetRows(s, R) with columns E.SHEET_HEADERS (Project ID = society + kWp). Keep the two in sync.
- The page POSTs JSON (Content-Type text/plain, no preflight) to an Apps Script web app attached to the sheet:
  assets/sheet_sync.gs.txt (same as gas/SheetSync.gs). It upserts Projects, replaces the project's Loan options
  and Vendor quotes rows, appends Pack log, and checks the optional SYNC_KEY script property.
- Settings (sync URL, key, sheet link, auto-sync) live in localStorage "ps.sync"; never hard-code a private sheet URL.
- Sync runs after "Generate the pack" when auto-sync is on, or from "Sync this project" in step 7.
- Claude can also read and write the same sheet through the Composio Google Sheets connector.

## 4. Downloads must work for everyone with the link
- On GitHub Pages, `save()` uses an <a download> with a Blob URL; library files use a direct same-origin link.
- Inside claude.ai the page uses `window.claude.use("downloads")`; keep both paths. Never require a login.
- Keep every generated file under ~50 MB; the pack ZIP is ~25 MB with videos.

## 4b. Skills in this repo (.claude/skills, declared in .claude/settings.json)
- ui-ux-pro-max: the locked design system is design-system/chs-proposal-studio/MASTER.md. Read it before any UI change.
- docx / xlsx / pptx / pdf: every generated file must pass before shipping:
  python .claude/skills/pptx/scripts/office/validate.py <deck>.pptx   (also for .docx with the docx skill's validate.py)
  python .claude/skills/xlsx/scripts/recalc.py <book>.xlsx             (status success, 0 errors)
  then render to images (soffice --convert-to pdf, pdftoppm) and look at every generated page/slide.
  Office files leave the app without ZIP folder entries (build() rewrites them); keep it that way.
- webapp-testing: npm run serve, then APP_URL=http://127.0.0.1:8080/ npm run qa:click (8 steps x 375/768/1024/1440, dark +
  light, overflow, console errors, one interaction per step, full pack) and npm run qa:axe (WCAG 2.2 AA audit).
- superpowers verification-before-completion: no "done" without fresh output from the checks above.

## 5. Style and quality bar (SolarSquare blue design system)
- Deep SolarSquare blue by default (theme toggle: dark blue, light, auto; stored in localStorage "ps.theme2"). All colours
  are CSS tokens on :root with light overrides under :root[data-theme="light"] and the auto media query; reuse tokens.
- Palette (no yellow, no black): night #0A1157, glass panels rgba(22,34,150,.5), ink #F5F8FF, mute #A9B6EA, sky blue
  --hi #3FD0FF (money figures and the single primary action, Generate), periwinkle --sel #8FB0FF (selection, active
  step, focus), mint #3EE0A2 (savings, complete), rose for errors, --info light blue for "read from a quote, check it".
  Light theme: white panels, SolarSquare blue #131CA2 for figures and the Generate button.
- Type: Instrument Serif for step titles and rupee figures; Outfit for everything else. Sentence case labels, no tracked
  ALL-CAPS eyebrows, no arrow characters in button text (use the #i-left / #i-right icons).
- One loud element: the step banner (real SolarSquare rooftop photo from assets/banner/<step>.jpg under a blue overlay,
  serif title, live "Net after subsidy"). Keep everything else quiet: glass cards, hairline borders.
- The SolarSquare logo stays in the header (logo_white.png on dark, logo.png on light). Documents keep the SolarSquare
  brand (blue #131CA2, cyan #1ABDFC, Poppins in decks); the UI theme never changes the generated files.
- Mobile: no horizontal page scroll at 375 px; tables scroll inside their own box. Respect prefers-reduced-motion.
- Type scale 12/13/14/15/16/18 px for UI text (nothing under 12 px except file badges); spacing 4/8/16/24/32/48/64;
  targets >= 24 px on desktop and >= 44 px on touch (pointer: coarse). Text contrast >= 4.5:1 in both themes (axe).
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
- After changing SCORE_RULES or buildComparisonXlsx, recalculate the workbook in LibreOffice
  (`soffice --headless --convert-to xlsx --outdir rc out/*Comparison*.xlsx`) and check the totals equal E.scoreVendor.
- Open every .pptx in PowerPoint or LibreOffice (`soffice --headless --convert-to pdf out/*.pptx`). A chart series
  whose length differs from its labels makes the whole file unreadable: keep series lengths equal.
- Browser console must show no errors; check light and dark mode and a 390 px wide window.

## 7. Deploy
  git add -A && git commit -m "<what changed>" && git push origin gh-pages
  The site updates at https://pundirannie07-cell.github.io/chs-proposal-studio/ in about a minute.

## 8. Backlog (pick from here when asked "what next")
1. Scanned (image-only) quote PDFs: add OCR (e.g. Tesseract.js, lazy-loaded) before E.extractQuote.
2. Add more regex patterns to E.extractQuote as you meet new quote formats; add each sample to a test file.
3. One-click "Share pack": upload the ZIP to the user's own Google Drive with Google Identity Services and copy the link.
4. Society-specific competitor history: remember previous quotes per vendor name in localStorage.
5. Installable PWA (manifest + service worker caching lib/ and assets/) for site visits with poor signal.
6. Hindi/Marathi versions of the MoM and email.

## 9. How to work
- Make the smallest change that does the job; keep the file layout; no frameworks or bundlers.
- Explain the plan in 3–5 bullets first, then edit, then run section 6, then summarise what changed and how you checked it.

MY CHANGE REQUEST:
```
