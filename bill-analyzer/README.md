# Bill Analysis Studio

Upload DISCOM electricity bills → the app reads the month-wise units, groups bills by **consumer number**, averages the units and sizes rooftop solar → download the **SolarSquare Bill Report** in Excel.

**Live app:** https://pundirannie07-cell.github.io/chs-proposal-studio/bill-analyzer/

An Ananya Pundir app for SolarSquare.

## How it works

1. **Upload bills.** Add any number of PDFs or photos (JPG/PNG/WEBP), from any DISCOM.
   - Digital PDFs are read instantly with PDF.js.
   - Scanned PDFs and photos are read with Tesseract OCR.
   - Everything runs in the browser; bills are never uploaded anywhere.
2. **Review by consumer number.** Bills sharing a consumer number are merged into one consumer.
   - Overlapping months are de-duplicated. When two bills disagree on a month, the newer bill wins and the clash is flagged.
   - You can edit any value, untick a month to leave it out, or add a month by hand.
3. **Export.** The Excel workbook has four sheets:

| Sheet | What it contains |
|---|---|
| `<Site name>` | Same layout as the Royal Meadows sheet: Sl no, Meter name, Consumer No., Sanct. Load, Average Consumption, Solar DC kWp, AC Inverter, Recommended kWp, Category, with a Total row. All values are live formulas. |
| `Calculations` | The assumptions (editable), a month-by-month units matrix, Months counted, Total, Average, DC kWp, Recommended, AC and a written working for every meter. |
| `Charts` | Average consumption by meter, required vs recommended vs sanctioned capacity, and the monthly trend. |
| `Source Log` | Each bill: DISCOM, consumer no., months captured, how it was read, and any warnings. |

## Formulas

| Output | Formula | Example (c2, Royal Meadows) |
|---|---|---|
| Average Consumption | Σ monthly units ÷ months (÷ 2 more if billed bi-monthly) | 62,964 ÷ 12 = **5,247** units |
| Solar Capacity DC kWp | Average ÷ generation factor (default **112** units/kWp/month) | 5,247 ÷ 112 = **46.85** kWp |
| Recommended kWp | MIN(DC kWp, Sanctioned load) — cap can be switched off | MIN(46.85, 18) = **18** kWp |
| AC Inverter kW | Recommended ÷ DC:AC ratio (default **1.2**) | 18 ÷ 1.2 = **15** kW |

## Supported bills

The parser recognises these history layouts:
- month-per-row tables (MSEDCL style)
- months across a row with units underneath (Tata Power style)
- side-by-side month/units pairs
- bar-chart labels (Adani style)
- the "Units consumed" figure on the current bill

DISCOMs detected by name: MSEDCL, Tata Power, Adani, BEST, BESCOM, TPDDL, BSES, Torrent, TNPDCL, CESC, PSPCL, KSEB, the UP, Rajasthan, Gujarat, Karnataka, MP, Haryana, Telangana/AP DISCOMs and Goa. Any other bill is read with the generic rules.

Always glance at the review step: the app highlights missing consumer numbers, missing sanctioned loads, 0-unit months and bills that disagree.

## Project layout

```
index.html        UI and styles
js/core.js        parsing, grouping and sizing engine (no DOM; unit-tested)
js/app.js         file reading (PDF.js / OCR), state, review UI, charts
js/export.js      Excel workbook (ExcelJS)
vendor/           pinned copies of pdf.js 3.11.174, ExcelJS 4.4.0, Chart.js 4.4.1, tesseract.js 5.1.1 + English data
tests/core.test.js  node tests/core.test.js
```

## Hosting

This is a static site on GitHub Pages. It lives in the `bill-analyzer/` folder of the `gh-pages` branch of `chs-proposal-studio`, and needs no server or API key. To update it, push to `gh-pages`. Run the tests with `node bill-analyzer/tests/core.test.js`.
