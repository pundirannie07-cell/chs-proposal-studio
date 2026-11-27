# CHS Proposal Studio

**Live app:** https://pundirannie07-cell.github.io/chs-proposal-studio/
Share the link. Anyone can use it and download files, with no sign-in and nothing to install.

Upload a society's SolarSquare design PDF, add the ₹/Wp rates and the tariff, and download the full proposal pack. All the numbers reconcile across every document.

| Folder in the ZIP | What's inside |
|---|---|
| 01_Proposal | Techno-commercial proposal (DOCX) |
| 02_Decks | Society pitch deck · Vendor comparison deck · Loan plan deck · OPEX plan deck (PPTX) |
| 03_Financials | ROI (SolarEdge + String, XIRR) · CAPEX vs ZIP · Loan amortization (XLSX) |
| 04_Purchase_Order | PO for the customer's letterhead, milestones 15/15/30/30/5/5 (DOCX) |
| 05_MoM | WhatsApp-ready minutes (TXT) |
| 06_Why_SolarSquare | Videos, installation SOPs, MMR installations map, high-rise structures PDF, brochures |

## How it works
- **100% in the browser.** Files are generated on the user's device. Nothing is uploaded to any server.
- **Free hosting.** GitHub Pages serves this `gh-pages` branch. Pushing a change updates the site in about a minute.
- **Vendor comparison.** Type each competitor's quote terms into step 7. Every proposal is scored on the same 100-point rubric (tech 25, pricing 20, warranty 20, service 15, vendor 10, execution 5, value-adds 5), and a 13-slide comparison deck is built.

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
