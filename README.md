# CHS Proposal Studio

**Live app:** https://pundirannie07-cell.github.io/chs-proposal-studio/
Share the link. Anyone can use it and download files, with no sign-in and nothing to install.

Upload a society's SolarSquare design PDF, add the ₹/Wp rates and the tariff, and download the full proposal pack. All the numbers reconcile across every document.

| Folder in the ZIP | What's inside |
|---|---|
| 01_Proposal | Techno-commercial proposal (DOCX) |
| 02_Decks | Society pitch deck · Loan proposal deck (USPs, reference letter, 3/4/5-yr EMIs, subsidy step by step) · OPEX plan deck (PPTX) |
| 03_Financials | ROI (SolarEdge + String, XIRR) · CAPEX vs ZIP, one per option when both are picked (XLSX) |
| 04_Purchase_Order | PO for the customer's letterhead, milestones 15/15/30/30/5/5; a SolarEdge and a String PO when both are picked (DOCX) |
| 05_MoM | WhatsApp-ready minutes (TXT) |
| 06_Why_SolarSquare | USP document, Silver Crest CHS reference letter, videos, installation SOPs, MMR map, high-rise PDF, brochures |
| 07_Vendor_Comparison | Comparison deck (PPTX) + detailed Excel analysis with live formulas (XLSX) |

## How it works
- **100% in the browser.** Files are generated on the user's device. Nothing is uploaded to any server.
- **Free hosting.** GitHub Pages serves this `gh-pages` branch. Pushing a change updates the site in about a minute.
- **Vendor comparison.** Drop competitors' quotes (PDF, Word or text) in step 3. They are read into the template, scored on one 100-point rubric (tech 25, pricing 20, warranty 20, service 15, vendor 10, execution 5, value-adds 5), and exported as a 13-slide deck and an Excel analysis whose scores are live formulas.
- **Both inverter options.** Pick SolarEdge, String or both in step 2; with both, the pack has a PO and a CAPEX vs ZIP model for each.
- **PM Surya Ghar subsidy tracker.** Step 8 tracks the application through 7 stages (registered to credited). A strip at the top of every step shows the live stage, the loan deck's subsidy slide follows it, and each change syncs to the Google Sheet. Link: https://pmsuryaghar.gov.in/#/
- **Live deck preview.** Step 4 redraws the loan deck's cover, at-a-glance and subsidy slides as you type.
- **Loans on fixed terms.** 3, 4 and 5-year loans at 20% down, 1% fee + GST, 0.3% stamp duty and the table rate (no bank-loan inputs).
- **Eight clear steps**, one at a time, with pack presets, save/open project files, a "What if" simulator and light/dark themes.

## Quality checks
Every release is checked with the skills in `.claude/skills`: decks and Word files pass the Office schema validator, workbooks recalculate with zero formula errors, every page is rendered and reviewed, and the app is clicked through at 375 / 768 / 1024 / 1440 px in both themes with an axe accessibility audit. The design system is in `design-system/chs-proposal-studio/MASTER.md`.

## Change it with Cursor
Open `CURSOR_PROMPT.md`, copy the prompt into Cursor's Agent chat and add your change request.

## Run the checks locally
```bash
npm install
```
```bash
npm run decks
```
```bash
npm run serve
```

---
CHS Proposal Studio · An Ananya Pundir app · Business Development Manager – CHS, SolarSquare
