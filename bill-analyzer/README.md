# Bill Analysis Studio

Upload DISCOM electricity bills → the app reads the month-wise units, groups bills by **consumer number**, averages the units and sizes rooftop solar → download the **SolarSquare Bill Report** in Excel.

**Live app:** https://pundirannie07-cell.github.io/chs-proposal-studio/bill-analyzer/

An Ananya Pundir app for SolarSquare.

## How it works

1. **Upload bills.** Add any number of PDFs or photos (JPG/JPEG/JFIF/PNG/WEBP), from any DISCOM.
   - Digital PDFs are read instantly with PDF.js.
   - Scanned PDFs and photos are read with Tesseract OCR.
   - **One PDF with many meters** is split by Consumer No. (see below).
   - Everything runs in the browser; bills are never uploaded anywhere.
2. **Review by consumer number.** Bills sharing a consumer number are merged into one consumer.
   - Overlapping months are de-duplicated. When two bills disagree on a month, the newer bill wins and the clash is flagged.
   - You can edit any value, untick a month to leave it out, or add a month by hand.
3. **Export.** The Excel workbook has four sheets:

| Sheet | What it contains |
|---|---|
| `<Site name>` | Same layout as the Royal Meadows sheet: Sl no, Meter name, Consumer No., Sanct. Load, Average Consumption, Solar DC kWp, AC Inverter, Recommended kWp, **With +10% buffer kWp**, Category, with a Total row. All values are live formulas. |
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
| With buffer kWp | MIN(DC kWp × (1 + buffer %), Sanctioned load); buffer default **10%** | MIN(46.85 × 1.10, 18) = **18** kWp |

## One PDF, several meters

A society often sends one PDF holding the bills of every meter (lift, pumps, common lights…). **Each Consumer No. is one meter**, so the app reads every page (up to 200) and splits the PDF wherever the Consumer No. changes:

| Pages | Consumer No. on the page | Becomes |
|---|---|---|
| 1–2 | 170012345678 (page 2 is the history, no number) | `bills.pdf · pp. 1–2 (meter 1 of 3)` |
| 3–4 | 170012345679 | `bills.pdf · pp. 3–4 (meter 2 of 3)` |
| 5 | 170099990001 | `bills.pdf · p. 5 (meter 3 of 3)` |

- Pages without a Consumer No. stay with the bill before them; a cover page joins the first bill.
- Only a **labelled** Consumer No. (Consumer No., ग्राहक क्रमांक, CA No., Account No.…) starts a new meter; a guessed number never splits a PDF.
- A Consumer No. that appears again later (another month of the same meter) is merged into that meter, as with separate files.
- A page showing two different Consumer Nos. is flagged for checking.
- Scanned and old-font PDFs are split after OCR.

## Net-metered meters (negative months)

A net-metered meter can export more than it imports, so a month's net units can be negative. Bills print it as `-290`, `−290`, `(290)` or `290 Cr`; all four are read as **−290**. Dates (`05-11-2026`), ranges (`120–130`) and spaced dashes (`Units – 290`) stay positive.

| Rule | Example |
|---|---|
| Negative months **stay negative** and lower that meter's average | (120 + 95 − 40 − 160 …) ÷ 12 = **−23.75** units/month |
| DC, Recommended, AC and buffer never go below 0 | −23.75 ÷ 112 → **0 kWp** ("Net exporter") |
| Each negative month is flagged **net export** (amber in the app, red in Excel) | so a misread minus sign is caught |

## Contingency checks

Shown on each meter in step 2 and in the Notes column of the Calculations sheet:

- **Net exporter**: the average is below 0, so 0 kWp is recommended.
- **Buffer limited by sanctioned load**: the +10% does not fit under the load; a load extension is needed.
- **Consumer No. one digit apart** from another meter, when either was read by OCR: possibly one meter split in two by a misread. Exact numbers from PDF text are not flagged, because society meters often have consecutive numbers.
- **Same units as another meter for 3+ months**: possibly the same bill uploaded twice.
- **No usable months**, or **Consumer No. missing**.

## Photos

- Large phone photos (24–108 MP) are scaled to OCR size (≈2400 px wide, at most 12 MP) so they also work on iPhone Safari, whose canvas limit is 16.7 MP.
- EXIF orientation is applied. A photo taken sideways or upside down is detected (little found) and re-read at 90°, 270° and 180°; the best reading wins and is noted.
- The file type is checked from its first bytes, so a JPEG named `.jfif`, with no extension or with a wrong extension still reads.
- An iPhone HEIC photo the browser cannot open gets a clear message on how to share it as JPEG.

## Supported bills

The parser recognises these history layouts:
- month-per-row tables (MSEDCL style)
- months across a row with units underneath (Tata Power style)
- side-by-side month/units pairs
- bar-chart labels (Adani style)
- the "Units consumed" figure on the current bill

DISCOMs detected by name: MSEDCL, Tata Power, Adani, BEST, BESCOM, TPDDL, BSES, Torrent, TNPDCL, CESC, PSPCL, KSEB, the UP, Rajasthan, Gujarat, Karnataka, MP, Haryana, Telangana/AP DISCOMs and Goa. Any other bill is read with the generic rules.

## Bills that show the history only as a graph

Real MSEDCL bills print the last 11 months only as a bar chart (वीज वापर graph), drawn as shapes with no text behind it. Adani bills show a column chart with only an axis scale. The app reads these charts:

1. It renders the page and finds the bars by colour.
2. It reads each bar's label with OCR ("सप्टेंबर-2026 874").
3. It checks every number against the bar's length; a misread number is flagged.
4. When a bar has no number (MSEDCL cuts off the top bar's label, e.g. "ऑक्टोबर-2026…"), units are estimated from the bar length (about ±1%) and flagged **estimated from graph**.
5. When no bar has a number, the axis scale (0, 250, 500…) converts bar lengths to units, and every month is flagged.

| Example (A6 bill) | Source | Units |
|---|---|---|
| Nov-26 | readings table (एकूण वापर) | 895 |
| Sep-26 | graph label | 874 |
| Oct-26 | graph bar length (label cut off) | ≈ 893 |
| Nov-25 | "same month last year" box | 839 (shown, not averaged) |

**Latest 12 months.** The average uses the latest 12 months (6 for bi-monthly bills). Older months found on a bill stay visible, unticked, marked "older than 12 months". Tick one to include it.

**Several meters, one owner.** When meters share an owner name, the meter name adds the first part of the address, e.g. "A6/WATERPUMP – LOKNAGRI DEVELOPERS".

## Marathi and Hindi bills

| Bill type | How it is read |
|---|---|
| Digital PDF in Marathi | Read from the PDF's text. Devanagari digits (०-९), Marathi month names (ऑक्टो, नोव्हें, डिसें…) and labels (ग्राहक क्रमांक, मंजूर भार, वापर, रक्कम, बिलाचा महिना, दर संकेत, निवासी/घरगुती…) are mapped to the English fields. |
| PDF with broken Marathi text | Many PDFs lose joined letters (ग्र, प्र) and the ि sign when their text is extracted. Matching tolerates these losses, so a damaged label like "\0ाहक क्र मांक" is still read as ग्राहक क्रमांक. |
| MSEDCL PDF in the old DVB-TTYogesh font | The text layer looks like gibberish ("¬îèîÙ´ø ´èøËîîëë´ø"). The app decodes it back to Marathi (ग्राहक क्रमांक) and reads it like any digital bill, with no OCR needed. |
| Other old-font Marathi PDFs (Shivaji, Kruti Dev…) | The text layer is gibberish, so the app detects it and switches to OCR automatically. |
| Photo or scan | OCR in English + मराठी (selectable: + हिन्दी, or English only). If the page uses Devanagari digits, a second Hindi-model pass re-checks every number. |

**Safety checks.** OCR cannot read Devanagari digits perfectly, so every number it is unsure of is flagged:
- **OCR unsure:** the two OCR passes disagreed on the value.
- **unusual:** the value is below 35% or above 300% of the meter's median month.

Flagged months are marked amber in the review screen and the Excel file. Exact digital text always wins over an OCR reading of the same month, whatever order the bills were uploaded in.

Always glance at the review step: the app highlights missing consumer numbers, missing sanctioned loads, 0-unit months and bills that disagree.

## Project layout

```
index.html        UI and styles
js/core.js        parsing, grouping and sizing engine (no DOM; unit-tested)
js/app.js         file reading (PDF.js / OCR), state, review UI, charts
js/export.js      Excel workbook (ExcelJS)
vendor/           pinned copies of pdf.js 3.11.174, ExcelJS 4.4.0, Chart.js 4.4.1, tesseract.js 5.1.1 + English, Marathi, Hindi data
tests/core.test.js  node tests/core.test.js
```

## Hosting

This is a static site on GitHub Pages. It lives in the `bill-analyzer/` folder of the `gh-pages` branch of `chs-proposal-studio`, and needs no server or API key. Run the tests with `node bill-analyzer/tests/core.test.js`.
