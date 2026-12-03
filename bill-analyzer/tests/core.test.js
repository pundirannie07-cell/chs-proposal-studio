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

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
