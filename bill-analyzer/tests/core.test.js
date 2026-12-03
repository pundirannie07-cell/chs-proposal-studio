// Run: node tests/core.test.js
const C = require('../js/core.js');
const today = new Date(2026, 11, 3);
let fails = 0;
function eq(name, got, exp) { const ok = JSON.stringify(got) === JSON.stringify(exp); if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : `\n   got ${JSON.stringify(got)}\n   exp ${JSON.stringify(exp)}`)); }
const units = r => r.months.map(m => C.monthLabel(m.key) + ':' + m.units);

// 1. MSEDCL-style: row layout with header Month / Units / Bill Amount
const msedcl = `MAHARASHTRA STATE ELECTRICITY DISTRIBUTION CO. LTD. (MSEDCL)
Consumer No.: 020107132270          Bill Date: 05-11-2026
Name : ROYAL MEADOWS CHS COMMON METER
Tariff : 90 LT I Res 1-Phase        Sanctioned Load (KW) : 18.00
Bill Month : OCT-2026               Units Consumed : 2410
Consumption History
Month      Units     Bill Amount
OCT-26     2410      21,560.00
SEP-26     2295      20,110.50
AUG-26     2350      20,600.00
JUL-26     2198      19,350.00
JUN-26     2501      22,010.00
MAY-26     2690      23,400.00
APR-26     2580      22,700.00
MAR-26     2260      19,880.00
FEB-26     2105      18,500.00
JAN-26     2150      18,900.00
DEC-25     2230      19,600.00
NOV-25     2329      20,480.00`;
let r = C.parseText(msedcl, { today });
eq('MSEDCL id', r.consumerId, '020107132270');
eq('MSEDCL load', r.sanctionedLoad, 18);
eq('MSEDCL category', r.category, 'Residential');
eq('MSEDCL discom', r.discom, 'MSEDCL');
eq('MSEDCL months', r.months.length, 12);
eq('MSEDCL Oct', r.months[11].units, 2410);
eq('MSEDCL Nov-25', r.months[0].units, 2329);
eq('MSEDCL name', r.name, 'ROYAL MEADOWS CHS COMMON METER');
eq('MSEDCL bill date', r.billDate, '2026-11-05');

// 2. Tata Power style: months across, units row below, amount row below that
const tata = `The Tata Power Company Limited
CA No : 900001234567                 Bill Date : 12 Nov 2026
Sanctioned Load : 5 kW               Tariff Category : LT-I Residential
Consumption History
            Nov-25  Dec-25  Jan-26  Feb-26  Mar-26  Apr-26  May-26  Jun-26  Jul-26  Aug-26  Sep-26  Oct-26
Amount Rs   2,310   2,105   1,980   2,050   2,640   3,410   3,880   3,120   2,560   2,480   2,610   2,300
Units(kWh)  262     240     228     236     301     389     442     356     292     283     298     263`;
r = C.parseText(tata, { today });
eq('Tata id', r.consumerId, '900001234567');
eq('Tata load', r.sanctionedLoad, 5);
eq('Tata discom', r.discom, 'Tata Power');
eq('Tata months', units(r), ['Nov-25:262','Dec-25:240','Jan-26:228','Feb-26:236','Mar-26:301','Apr-26:389','May-26:442','Jun-26:356','Jul-26:292','Aug-26:283','Sep-26:298','Oct-26:263']);

// 3. Adani style: two side-by-side tables (month/units pairs on one line), commercial
const adani = `Adani Electricity Mumbai Limited
Account No: 152345678    Bill Date: 02/11/2026
Category: LT II (a) Commercial      Sanctioned Load 10.5 KW
Units consumed in last 12 months
Month   Units      Month   Units
Nov-25  812        May-26  1,104
Dec-25  790        Jun-26  980
Jan-26  755        Jul-26  902
Feb-26  801        Aug-26  888
Mar-26  930        Sep-26  861
Apr-26  1,045      Oct-26  845`;
r = C.parseText(adani, { today });
eq('Adani id', r.consumerId, '152345678');
eq('Adani load', r.sanctionedLoad, 10.5);
eq('Adani category', r.category, 'Commercial');
eq('Adani months count', r.months.length, 12);
eq('Adani May', r.months.find(m => m.key === '2026-05').units, 1104);

// 4. Row layout with readings (no clear header): Month, Prev rdg, Curr rdg, Units
const readings = `BESCOM  Bangalore Electricity Supply Company
Account ID: 7894561230   Sanctioned Load: 4 KW   Tariff: LT2a(i) Domestic
Month     Prev     Curr     Units   Amount
Jun-26    45120    45410    290     2,150
Jul-26    45410    45688    278     2,070
Aug-26    45688    45950    262     1,960
Sep-26    45950    46231    281     2,090`;
r = C.parseText(readings, { today });
eq('BESCOM units via header', units(r), ['Jun-26:290','Jul-26:278','Aug-26:262','Sep-26:281']);
eq('BESCOM category', r.category, 'Residential');
eq('BESCOM id', r.consumerId, '7894561230');

// 5. HP load + BEST hyphen id + numeric months MM/YYYY
const best = `BEST Undertaking Electric Supply
Consumer No : 123-456-789     Sanctioned Load (HP): 10
Category: LT-I Residential
History  10/2026  09/2026  08/2026  07/2026
Units    410      390      402      399`;
r = C.parseText(best, { today });
eq('BEST id', r.consumerId, '123-456-789');
eq('BEST load HP->kW', r.sanctionedLoad, 7.46);
eq('BEST months', units(r), ['Jul-26:399','Aug-26:402','Sep-26:390','Oct-26:410']);

// 6. Grouping & sizing — reproduces the Royal Meadows reference row (5247 avg -> 46.85 kWp)
const s = C.DEFAULTS;
let cons = { months: {}, sanctionedLoad: 18 };
C.mergeIntoConsumer(cons, { id: 'b1', parsed: { billDate: '2026-10-01', months: [{ key: '2026-08', units: 5000 }, { key: '2026-09', units: 5494 }], cycle: 1 } });
C.mergeIntoConsumer(cons, { id: 'b2', parsed: { billDate: '2026-11-01', months: [{ key: '2026-09', units: 5494 }, { key: '2026-10', units: 5247 }], cycle: 1 } });
let z = C.sizeConsumer(cons, s);
eq('merge month count', z.count, 3);
eq('avg', C.round(z.avg, 2), 5247);
eq('DC = avg/112', C.round(z.dc, 2), 46.85);
eq('Recommended capped at load', z.rec, 18);
eq('AC = rec/1.2', C.round(z.ac, 2), 15);
// conflict: newer bill wins
C.mergeIntoConsumer(cons, { id: 'b3', parsed: { billDate: '2026-12-01', months: [{ key: '2026-10', units: 5300 }], cycle: 1 } });
eq('newer bill wins conflict', cons.months['2026-10'].units, 5300);
eq('conflict recorded', cons.months['2026-10'].conflicts.length, 1);
// bi-monthly
eq('bimonthly detect', C.parseText(`Consumer No: 445566778899\nMonth Units\nFeb-26 600\nApr-26 640\nJun-26 700\nAug-26 660`, { today }).cycle, 2);


// 7. Fully Marathi MSEDCL bill, Devanagari digits and Marathi month names
const marathi = `महाराष्ट्र राज्य विद्युत वितरण कंपनी मर्यादित
वीज देयक
ग्राहक क्रमांक : ०२०१०७१३२२७०        बिल दिनांक : ०५-११-२०२६
ग्राहकाचे नाव : रॉयल मेडोज को-ऑप हौसिंग सोसायटी
दर संकेत : ९० एलटी I निवासी           मंजूर भार (कि.वॅ.) : १८.००
बिलाचा महिना : ऑक्टो-२०२६           चालू वापर : २४१०
मागील वापराचा तपशील
महिना        वापर (युनिट)      रक्कम (रु.)
ऑक्टो-२६      २४१०           २१,५६०.००
सप्टें-२६      २२९५           २०,११०.५०
ऑग-२६        २३५०           २०,६००.००
जुलै-२६       २१९८           १९,३५०.००
जून-२६        २५०१           २२,०१०.००
मे-२६         २६९०           २३,४००.००
एप्रि-२६      २५८०           २२,७००.००
मार्च-२६      २२६०           १९,८८०.००
फेब्रु-२६     २१०५           १८,५००.००
जाने-२६      २१५०           १८,९००.००
डिसें-२५      २२३०           १९,६००.००
नोव्हें-२५    २३२९           २०,४८०.००`;
r = C.parseText(marathi, { today });
eq('MR id (Devanagari digits)', r.consumerId, '020107132270');
eq('MR sanctioned load', r.sanctionedLoad, 18);
eq('MR category', r.category, 'Residential');
eq('MR discom', r.discom, 'MSEDCL');
eq('MR language', r.language, 'Marathi');
eq('MR months', r.months.length, 12);
eq('MR Oct-26 units (not amount)', r.months[11].units, 2410);
eq('MR Nov-25 units', r.months[0].units, 2329);
eq('MR bill date', r.billDate, '2026-11-05');
eq('MR name kept in Marathi', r.name, 'रॉयल मेडोज को-ऑप हौसिंग सोसायटी');
eq('MR avg = English bill avg', C.round(r.months.reduce((a, m) => a + m.units, 0) / r.months.length, 2), 2341.5);

// 8. Bilingual bill (Marathi labels + English values), months across columns, commercial
const bi = `MSEDCL महावितरण
ग्राहक क्रमांक / Consumer No: 170012345678     मंजूर भार / Sanctioned Load: 7.5 KW
वर्गवारी : बिगर घरगुती (LT II)
महिना     Jun-26   Jul-26   Aug-26   Sep-26   Oct-26
वापर      640      655      610      598      701
रक्कम     7,210    7,380    6,900    6,750    7,910`;
r = C.parseText(bi, { today });
eq('BI id', r.consumerId, '170012345678');
eq('BI load', r.sanctionedLoad, 7.5);
eq('BI category non-domestic', r.category, 'Commercial');
eq('BI units row chosen over amount row', units(r), ['Jun-26:640','Jul-26:655','Aug-26:610','Sep-26:598','Oct-26:701']);

// 9. Hindi bill (UP/Delhi style)
const hi = `उपभोक्ता संख्या : 4455667788      स्वीकृत भार : 3 किलोवाट
श्रेणी : घरेलू
माह        खपत (यूनिट)
जुलाई-26    310
अगस्त-26    298
सितंबर-26   305
अक्टूबर-26  280`;
r = C.parseText(hi, { today });
eq('HI id', r.consumerId, '4455667788');
eq('HI load', r.sanctionedLoad, 3);
eq('HI category', r.category, 'Residential');
eq('HI months', units(r), ['Jul-26:310','Aug-26:298','Sep-26:305','Oct-26:280']);

// 10. Word boundaries: "वापराचा प्रकार" is a tariff label, "मे." (M/s) is not a month
eq('MR boundary: tariff label', C.parseText('वापराचा प्रकार : घरगुती', { today }).category, 'Residential');
eq('garbled legacy-font text detected', C.looksGarbled('ÄÖÆ¿Ö ÛÖÏ¿Ö ¯ÖÖ¾Ö ¿ÖÖ¾Ö ÄÖÆ¿Ö ÛÖÏ¿Ö ¯ÖÖ¾Ö ¿ÖÖ¾Ö 020107132270'), true);
eq('normal text not garbled', C.looksGarbled(msedcl), false);


// 11. Broken-glyph Marathi PDF text (lost conjuncts / ि as U+0000, split words) — as PDF.js really returns it
const broken = [
  'महारा\u0000्र राज्  य \u0000व\u0000ुत \u0000वतरण कंपनी मया\u0000\u0000दत',
  '\u0000ाहक क्र  मांक : 020107132261  \u0000बल \u0000दनांक : 05-11-2026',
  '\u0000ाहकाचे नाव : रॉयल मेडोज सोसायटी  \u0000बलाचा म\u0000हना : ऑक् टो-2026',
  'दर संकेत : 90 एलटी I \u0000नवासी  मंजूर भार (\u0000क.वॅ.) : 18.00',
  'म\u0000हना  वापर (यु\u0000नट)  रक् कम (रु .)',
  'ऑक् टो-26  5300 47,560.00', 'सप् ट\u0000-26  5120 45,110.50', 'ऑग-26  5260 46,600.00', 'जुलै-26  5010 44,350.00',
  'जून-26  5480 48,010.00', 'मे-26  5690 50,400.00', 'ए\u0000\u0000-26  5580 49,700.00', 'माच\u0000-26  5160 45,880.00',
  'फे\u0000ु-26  4905 43,500.00', 'जाने-26  4950 43,900.00', '\u0000डस\u0000-25  5230 46,600.00', 'नोव् ह\u0000-25  5279 46,480.00'].join('\n');
r = C.parseText(broken, { today });
eq('BROKEN id', r.consumerId, '020107132261');
eq('BROKEN load', r.sanctionedLoad, 18);
eq('BROKEN category', r.category, 'Residential');
eq('BROKEN all 12 months', r.months.length, 12);
eq('BROKEN avg = 5247', C.round(r.months.reduce((a, m) => a + m.units, 0) / 12, 2), 5247);

// 12. Digital text beats OCR for the same month, whatever the upload order
cons = { months: {} };
C.mergeIntoConsumer(cons, { id: 'ocr', parsed: { source: 'ocr', billDate: '2026-11-05', months: [{ key: '2026-10', units: 4300, unsure: true }, { key: '2026-09', units: 5120 }] } });
C.mergeIntoConsumer(cons, { id: 'pdf', parsed: { source: 'text', billDate: '2026-11-05', months: [{ key: '2026-10', units: 5300 }, { key: '2026-09', units: 5120 }] } });
eq('text beats OCR', cons.months['2026-10'].units, 5300);
eq('OCR value kept as conflict', cons.months['2026-10'].conflicts[0].units, 4300);
eq('replaced value no longer unsure', cons.months['2026-10'].unsure, false);
C.mergeIntoConsumer(cons, { id: 'ocr2', parsed: { source: 'ocr', billDate: '2026-12-05', months: [{ key: '2026-10', units: 53 }] } });
eq('newer OCR does not override digital text', cons.months['2026-10'].units, 5300);

// 13. Outliers flagged (likely misreads), normal seasonal swing not flagged
const fl = C.flagUnusual([5300, 5120, 44, 5010, 5480, 9100, 5580, 53000].map((u, i) => ({ key: '2026-0' + (i + 1), units: u })));
eq('outliers flagged', Object.keys(fl).sort(), ['2026-03', '2026-08']);

// 14. Consumer number guessed when its label is unreadable; meter number ignored
r = C.parseText('ÄÖÆ¿Ö : 170099887766\nMeter No 987654321012\nPay 170099887766 by 20-11-2026\nMonth Units\nJun-26 300\nJul-26 310\nAug-26 320', { today });
eq('guessed id', r.consumerId, '170099887766');
eq('guessed flagged', r.idGuessed, true);

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
