/* Bill Analysis Studio — Excel export (ExcelJS)
 * Sheet 1  <Project>      : the SolarSquare bill report, same layout as the Royal Meadows sheet, live formulas
 * Sheet 2  Calculations   : assumptions + month-wise units matrix + every step of the sizing, live formulas
 * Sheet 3  Charts         : consumption & capacity charts (images)
 * Sheet 4  Source Log     : which bill each consumer's numbers came from
 */
(function () {
  'use strict';
  var C = window.BillCore;
  var FONT = 'Arial';
  var NAVY = 'FF20124D', DC_FILL = 'FF76A5AF', CAT_FILL = 'FF6AA84F', INPUT_FILL = 'FFFFF2CC', HEAD2 = 'FFE8EAF6', ZERO_FILL = 'FFFCE4D6';
  var thin = { style: 'thin', color: { argb: 'FFB7B7B7' } };
  var BORDER = { top: thin, left: thin, bottom: thin, right: thin };
  var LIGHT = { s1: '#2a39c8', s2: '#0a8fc7', s3: '#0d8257', grid: '#e6e8f0', text: '#1f2440', mute: '#5b6699' };
  var CAT8 = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];

  function colL(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  function sheetName(p) { var s = String(p || '').replace(/[\[\]:*?\/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31); if (!s || /^(calculations|charts|source log)$/i.test(s)) s = 'Bill Report'; return s; }
  function ref(name) { return "'" + name.replace(/'/g, "''") + "'"; }
  function r2(v) { return v == null || !isFinite(v) ? '' : Math.round(v * 100) / 100; }
  function f(v, d) { return v == null || !isFinite(v) ? '–' : Number(v).toLocaleString('en-IN', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d }); }
  function styleRange(ws, r1, c1, r2_, c2, fn) { for (var r = r1; r <= r2_; r++) for (var c = c1; c <= c2; c++) fn(ws.getCell(r, c), r, c); }

  /* ------------------------------------------------------------ charts → PNG */
  function chartPng(config, w, h) {
    var cv = document.createElement('canvas');
    cv.width = w * 2; cv.height = h * 2; cv.style.width = w + 'px'; cv.style.height = h + 'px';
    var holder = document.createElement('div'); holder.style.cssText = 'position:fixed;left:-99999px;top:0;width:' + w + 'px;height:' + h + 'px';
    holder.appendChild(cv); document.body.appendChild(holder);
    config.options = Object.assign({ responsive: false, animation: false, devicePixelRatio: 2, layout: { padding: { left: 16, right: 20, top: 12, bottom: 8 } } }, config.options || {});
    config.plugins = (config.plugins || []).concat([{ id: 'white', beforeDraw: function (ch) { var g = ch.ctx; g.save(); g.fillStyle = '#ffffff'; g.fillRect(0, 0, ch.width, ch.height); g.restore(); } }]);
    var prevColor = Chart.defaults.color, prevBorder = Chart.defaults.borderColor;
    Chart.defaults.color = LIGHT.mute; Chart.defaults.borderColor = LIGHT.grid;
    var ch = new Chart(cv, config);
    var url = ch.toBase64Image('image/png');
    ch.destroy(); holder.remove();
    Chart.defaults.color = prevColor; Chart.defaults.borderColor = prevBorder;
    return url;
  }

  function titleOpts(t, sub) {
    return { title: { display: true, text: t, color: LIGHT.text, align: 'start', font: { size: 16, weight: '600' }, padding: { bottom: sub ? 2 : 12 } }, subtitle: { display: !!sub, text: sub || '', color: LIGHT.mute, align: 'start', padding: { bottom: 12 } } };
  }

  /* ------------------------------------------------------------ build workbook */
  function build(state) {
    var s = state.settings, cons = state.consumers;
    var main = sheetName(state.project);
    var wb = new ExcelJS.Workbook();
    wb.creator = 'Bill Analysis Studio'; wb.created = new Date();
    wb.calcProperties.fullCalcOnLoad = true;

    var sizes = cons.map(function (c) { return C.sizeConsumer(c, s); });
    var months = C.unionMonths(cons);
    var N = months.length;

    /* ---------- Sheet 1: report ---------- */
    var ws = wb.addWorksheet(main, { views: [{ state: 'frozen', ySplit: 3 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    var widths = [8, 22, 16, 12, 16, 14, 16, 18, 16, 20];
    var BUF = 'With +' + s.bufferPct + '% buffer Kwp';
    widths.forEach(function (w, i) { ws.getColumn(i + 1).width = w; });
    ws.mergeCells('A1:J1');
    ws.getCell('A1').value = 'Solar Square Bill Report';
    ws.getCell('A1').font = { name: FONT, bold: true, size: 14 };
    ws.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(1).height = 24;
    var heads = ['Sl no', 'Meter name', 'Consumer No.', 'Sanct. Load Kwp', 'Average Consumption (Units)', 'Solar Capacity DC kwp', 'AC - Inverter Capacity KWp', 'Recommended Solar Capacity Kwp', BUF, 'Category of meter'];
    heads.forEach(function (h, i) {
      var c = ws.getCell(2, i + 1); c.value = h;
      c.font = { name: FONT, bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
      c.alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' };
      c.border = BORDER;
    });
    ws.getRow(2).height = 42;

    var first = 4, last = first + cons.length - 1, sumEnd = Math.max(50, last);
    var calcFirst = 11; // first data row on the Calculations sheet
    var cc = { cycle: 4, m0: 5, count: 5 + N, total: 6 + N, avg: 7 + N, dc: 8 + N, load: 9 + N, rec: 10 + N, ac: 11 + N, buf: 12 + N, work: 13 + N, notes: 14 + N };
    var checks = C.consumerChecks(cons, s);
    var CALC = 'Calculations';

    cons.forEach(function (c, i) {
      var r = first + i, cr = calcFirst + i, z = sizes[i];
      var row = ws.getRow(r);
      row.getCell(1).value = 'c' + (i + 1);
      row.getCell(2).value = c.meterName || '';
      row.getCell(3).value = String(c.consumerId || ''); row.getCell(3).numFmt = '@';
      row.getCell(4).value = z.load != null ? z.load : null;
      row.getCell(5).value = { formula: CALC + '!' + colL(cc.avg) + cr, result: r2(z.avg) };
      row.getCell(6).value = { formula: CALC + '!' + colL(cc.dc) + cr, result: r2(z.dc) };
      row.getCell(7).value = { formula: CALC + '!' + colL(cc.ac) + cr, result: r2(z.ac) };
      row.getCell(8).value = { formula: CALC + '!' + colL(cc.rec) + cr, result: r2(z.rec) };
      row.getCell(9).value = { formula: CALC + '!' + colL(cc.buf) + cr, result: r2(z.recBuf) };
      row.getCell(10).value = c.category || '';
      for (var k = 1; k <= 10; k++) { var cell = row.getCell(k); cell.font = { name: FONT, size: 10 }; cell.border = BORDER; }
      row.getCell(4).numFmt = '0.00'; row.getCell(5).numFmt = '#,##0.00;[Red]-#,##0.00';
      [6, 7, 8, 9].forEach(function (k) { row.getCell(k).numFmt = '#,##0.00'; });
      row.getCell(6).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: DC_FILL } };
      row.getCell(10).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CAT_FILL } };
      row.getCell(4).font = { name: FONT, size: 10, color: { argb: 'FF0000FF' } }; // input (blue)
      if (z.load == null) row.getCell(4).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INPUT_FILL } };
    });

    // totals row (row 3), same formulas as the reference sheet
    ws.mergeCells('A3:B3');
    ws.getCell('A3').value = 'Total';
    var tot = { load: 0, avg: 0, dc: 0, ac: 0, rec: 0, recBuf: 0 };
    sizes.forEach(function (z) { Object.keys(tot).forEach(function (k) { if (z[k] != null) tot[k] += z[k]; }); });
    ws.getCell('C3').value = { formula: 'COUNTA(C4:C' + sumEnd + ')', result: cons.length };
    ws.getCell('D3').value = { formula: 'SUM(D4:D' + sumEnd + ')', result: r2(tot.load) };
    ws.getCell('E3').value = { formula: 'SUM(E4:E' + sumEnd + ')', result: r2(tot.avg) };
    ws.getCell('F3').value = { formula: 'SUM(F4:F' + sumEnd + ')', result: r2(tot.dc) };
    ws.getCell('G3').value = { formula: 'SUM(G4:G' + sumEnd + ')', result: r2(tot.ac) };
    ws.getCell('H3').value = { formula: 'SUM(H4:H' + sumEnd + ')', result: r2(tot.rec) };
    ws.getCell('I3').value = { formula: 'SUM(I4:I' + sumEnd + ')', result: r2(tot.recBuf) };
    styleRange(ws, 3, 1, 3, 10, function (c, r, k) { c.font = { name: FONT, bold: true, size: 10 }; c.border = BORDER; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEAD2 } }; if (k >= 4 && k <= 9) c.numFmt = '#,##0.00'; });

    var nr = Math.max(last, 3) + 2;
    var notes = [
      'How the numbers are worked out (full workings on the Calculations sheet):',
      'Average Consumption = SUM of monthly units captured from the bills ÷ number of months' + (cons.some(function (c) { return c.cycle === 2; }) ? ' (÷ 2 more for bi-monthly bills)' : '') + '.',
      'Solar Capacity DC kWp = Average Consumption ÷ ' + s.generationFactor + ' units per kWp per month (generation factor, input on Calculations!C5). Net-export (negative) months stay in the average; a meter whose average is below 0 needs 0 kWp.',
      'Recommended Solar Capacity = ' + (s.capAtSanctionedLoad ? 'MIN(Solar Capacity DC, Sanctioned Load), the net-metering limit' : 'Solar Capacity DC (no cap applied)') + '.  AC Inverter Capacity = Recommended ÷ DC:AC ratio ' + s.dcAcRatio + '.',
      'With buffer = ' + (s.capAtSanctionedLoad ? 'MIN(Solar Capacity DC × (1 + ' + s.bufferPct + '%), Sanctioned Load)' : 'Solar Capacity DC × (1 + ' + s.bufferPct + '%)') + ': the contingency margin (input on Calculations!C8).',
      'Blue values are inputs read from the bills: edit Sanct. Load here, or monthly units on the Calculations sheet, and everything recalculates.'
    ];
    notes.forEach(function (t, i) {
      ws.mergeCells(nr + i, 1, nr + i, 10);
      var c = ws.getCell(nr + i, 1); c.value = t; c.font = { name: FONT, size: 9, italic: i > 0, bold: i === 0, color: { argb: 'FF555555' } };
    });

    /* ---------- Sheet 2: calculations ---------- */
    var wc = wb.addWorksheet(CALC, { views: [{ state: 'frozen', xSplit: 3, ySplit: 10 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    wc.getColumn(1).width = 7; wc.getColumn(2).width = 22; wc.getColumn(3).width = 16; wc.getColumn(4).width = 9;
    for (var m = 0; m < N; m++) wc.getColumn(cc.m0 + m).width = 9;
    [cc.count, cc.total, cc.avg, cc.dc, cc.load, cc.rec, cc.ac, cc.buf].forEach(function (k) { wc.getColumn(k).width = 13; });
    wc.getColumn(cc.work).width = 90; wc.getColumn(cc.notes).width = 40;

    wc.mergeCells(1, 1, 1, 8);
    wc.getCell('A1').value = 'Calculation workings: ' + (state.project || main);
    wc.getCell('A1').font = { name: FONT, bold: true, size: 14 };
    wc.getCell('A2').value = 'Every number on the "' + main + '" sheet is pulled from this sheet. Yellow cells are inputs; change them and the report recalculates.';
    wc.getCell('A2').font = { name: FONT, size: 9, italic: true, color: { argb: 'FF555555' } };

    wc.getCell('B4').value = 'Assumption'; wc.getCell('C4').value = 'Value'; wc.getCell('D4').value = 'Note';
    styleRange(wc, 4, 2, 4, 4, function (c) { c.font = { name: FONT, bold: true, size: 10, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; c.border = BORDER; });
    var assum = [
      ['Generation factor (units per kWp per month)', s.generationFactor, 'Set in the app (default 112, as in the Royal Meadows sheet). DC kWp = Average ÷ this.', '0.0'],
      ['DC : AC ratio', s.dcAcRatio, 'Set in the app (default 1.2). AC inverter kW = Recommended kWp ÷ this.', '0.00'],
      ['Cap recommended capacity at sanctioned load? (Yes/No)', s.capAtSanctionedLoad ? 'Yes' : 'No', 'Yes = Recommended is MIN(DC kWp, Sanctioned load).', '@'],
      ['Contingency buffer (%)', s.bufferPct, 'Set in the app (default 10). With buffer = DC kWp × (1 + this %), still capped at sanctioned load when C7 = Yes.', '0']
    ];
    assum.forEach(function (a, i) {
      var r = 5 + i;
      wc.getCell(r, 2).value = a[0]; wc.getCell(r, 3).value = a[1]; wc.getCell(r, 4).value = a[2];
      wc.getCell(r, 3).numFmt = a[3];
      styleRange(wc, r, 2, r, 4, function (c) { c.font = { name: FONT, size: 10 }; c.border = BORDER; });
      wc.getCell(r, 3).font = { name: FONT, size: 10, bold: true, color: { argb: 'FF0000FF' } };
      wc.getCell(r, 3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INPUT_FILL } };
    });
    wc.mergeCells(5, 4, 5, 12); wc.mergeCells(6, 4, 6, 12); wc.mergeCells(7, 4, 7, 12); wc.mergeCells(8, 4, 8, 12);
    wc.getColumn(2).width = 44;
    wc.getCell(9, 1).value = 'Month-wise units captured from the bills (blank = month not on any bill, or excluded in the app) → average → solar sizing';
    wc.getCell(9, 1).font = { name: FONT, bold: true, size: 11 };

    var ch = ['Sl no', 'Meter name', 'Consumer No.', 'Billing cycle (months)'].concat(months.map(C.monthLabel)).concat(['Months counted', 'Total units', 'Average monthly units', 'Solar DC kWp required', 'Sanct. load kW', 'Recommended kWp', 'AC inverter kW', 'With +' + s.bufferPct + '% buffer kWp', 'Working (values at export)', 'Notes']);
    ch.forEach(function (h, i) {
      var c = wc.getCell(10, i + 1); c.value = h;
      c.font = { name: FONT, bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
      c.alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' }; c.border = BORDER;
    });
    wc.getRow(10).height = 42;

    cons.forEach(function (c, i) {
      var r = calcFirst + i, z = sizes[i], mr = first + i;
      var row = wc.getRow(r);
      row.getCell(1).value = 'c' + (i + 1);
      row.getCell(2).value = c.meterName || '';
      row.getCell(3).value = String(c.consumerId || ''); row.getCell(3).numFmt = '@';
      row.getCell(cc.cycle).value = c.cycle || 1;
      var excluded = [], conflicts = [], flags = C.monthFlags(c), toCheck = [];
      months.forEach(function (k, j) {
        var mo = c.months[k], cell = row.getCell(cc.m0 + j);
        if (mo && mo.include && mo.units != null && mo.units !== '' && isFinite(mo.units)) {
          cell.value = Number(mo.units);
          if (flags[k]) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZERO_FILL } };
            if (Number(mo.units) !== 0) toCheck.push(C.monthLabel(k) + ' (' + flags[k].join(', ') + ')');
          }
          if (flags[k] && !(mo.conflicts && mo.conflicts.length)) cell.note = 'Check against the bill: ' + flags[k].join(', ') + '.';
          if (mo.conflicts && mo.conflicts.length) { cell.note = (flags[k] ? 'Check: ' + flags[k].join(', ') + '. ' : '') + 'Other bill(s) show: ' + mo.conflicts.map(function (x) { return x.units; }).join(', ') + '. The newest bill was used.'; conflicts.push(C.monthLabel(k)); }
        }
      });
      Object.keys(c.months).sort().forEach(function (k) { if (!c.months[k].include) excluded.push(C.monthLabel(k) + ' (' + c.months[k].units + (c.months[k].autoOld ? ', older than the latest 12 months' : '') + ')'); });
      var mRange = N ? colL(cc.m0) + r + ':' + colL(cc.m0 + N - 1) + r : null;
      var A = function (k) { return colL(k) + r; };
      row.getCell(cc.count).value = mRange ? { formula: 'COUNT(' + mRange + ')', result: z.count } : 0;
      row.getCell(cc.total).value = mRange ? { formula: 'SUM(' + mRange + ')', result: z.total } : 0;
      row.getCell(cc.avg).value = { formula: 'IF(' + A(cc.count) + '=0,"",' + A(cc.total) + '/(' + A(cc.count) + '*' + A(cc.cycle) + '))', result: r2(z.avg) };
      row.getCell(cc.dc).value = { formula: 'IF(' + A(cc.avg) + '="","",MAX(0,' + A(cc.avg) + '/$C$5))', result: r2(z.dc) };
      row.getCell(cc.load).value = { formula: 'IF(ISNUMBER(' + ref(main) + '!D' + mr + '),' + ref(main) + '!D' + mr + ',"")', result: z.load == null ? '' : z.load };
      row.getCell(cc.rec).value = { formula: 'IF(' + A(cc.dc) + '="","",IF(AND($C$7="Yes",ISNUMBER(' + A(cc.load) + ')),MIN(' + A(cc.dc) + ',' + A(cc.load) + '),' + A(cc.dc) + '))', result: r2(z.rec) };
      row.getCell(cc.ac).value = { formula: 'IF(' + A(cc.rec) + '="","",' + A(cc.rec) + '/$C$6)', result: r2(z.ac) };
      row.getCell(cc.buf).value = { formula: 'IF(' + A(cc.dc) + '="","",IF(AND($C$7="Yes",ISNUMBER(' + A(cc.load) + ')),MIN(' + A(cc.dc) + '*(1+$C$8/100),' + A(cc.load) + '),' + A(cc.dc) + '*(1+$C$8/100)))', result: r2(z.recBuf) };
      var work = z.count ? ('(' + z.monthsUsed.map(function (k) { return f(Number(c.months[k].units), 0); }).join(' + ') + ') = ' + f(z.total, 0) + ' units ÷ ' + z.count + ' months' + (z.cycle === 2 ? ' ÷ 2 (bi-monthly)' : '') + ' = ' + f(z.avg) + ' units/month  →  ' + f(z.avg) + ' ÷ ' + s.generationFactor + ' = ' + f(z.dc) + ' kWp DC  →  ' +
        (s.capAtSanctionedLoad && z.load != null ? 'MIN(' + f(z.dc) + ', ' + f(z.load) + ') = ' : 'Recommended = ') + f(z.rec) + ' kWp  →  ' + f(z.rec) + ' ÷ ' + s.dcAcRatio + ' = ' + f(z.ac) + ' kW AC  ·  buffer: ' + f(z.dc) + ' × ' + (1 + z.bufferPct / 100).toFixed(2) + (s.capAtSanctionedLoad && z.load != null ? ', capped at ' + f(z.load) : '') + ' = ' + f(z.recBuf) + ' kWp') : 'No months entered';
      if (z.netExporter) work = '(' + z.monthsUsed.map(function (k) { return f(Number(c.months[k].units), 0); }).join(' + ') + ') = ' + f(z.total, 0) + ' units ÷ ' + z.count + ' months = ' + f(z.avg) + ' units/month: below 0, the meter exports more than it uses  →  0 kWp';
      row.getCell(cc.work).value = work;
      var nt = [];
      if (z.capped) nt.push('Capped by sanctioned load (load extension may be needed for full offset)');
      if (excluded.length) nt.push('Excluded: ' + excluded.join(', '));
      if (conflicts.length) nt.push('Bills disagree for ' + conflicts.join(', ') + ' (see cell notes)');
      if (z.load == null) nt.push('Sanctioned load missing');
      if (toCheck.length) nt.push('Check against bill: ' + toCheck.join(', '));
      (checks[i] || []).forEach(function (m) { if (!/^Buffer limited/.test(m) || !z.capped) nt.push(m.replace(/\.$/, '')); });
      row.getCell(cc.notes).value = nt.join('; ');
      for (var k = 1; k <= cc.notes; k++) {
        var cell = row.getCell(k);
        cell.border = BORDER;
        cell.font = { name: FONT, size: 10, color: k >= cc.m0 && k < cc.m0 + N || k === cc.cycle ? { argb: 'FF0000FF' } : (k === cc.load ? { argb: 'FF008000' } : undefined) };
        if (k >= cc.m0 && k <= cc.buf) cell.numFmt = (k >= cc.avg ? '#,##0.00;[Red]-#,##0.00' : '#,##0;[Red]-#,##0');
        if (k === cc.work || k === cc.notes) cell.alignment = { wrapText: true, vertical: 'top' };
      }
      row.getCell(cc.dc).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: DC_FILL } };
    });
    // totals
    var tr = calcFirst + cons.length;
    wc.getCell(tr, 2).value = 'Total';
    [cc.total, cc.avg, cc.dc, cc.load, cc.rec, cc.ac, cc.buf].forEach(function (k) {
      var key = { }; key[cc.total] = 'total'; key[cc.avg] = 'avg'; key[cc.dc] = 'dc'; key[cc.load] = 'load'; key[cc.rec] = 'rec'; key[cc.ac] = 'ac'; key[cc.buf] = 'recBuf';
      var res = sizes.reduce(function (a, z) { var v = z[key[k]]; return a + (v == null ? 0 : v); }, 0);
      wc.getCell(tr, k).value = cons.length ? { formula: 'SUM(' + colL(k) + calcFirst + ':' + colL(k) + (tr - 1) + ')', result: r2(res) } : 0;
      wc.getCell(tr, k).numFmt = '#,##0.00';
    });
    styleRange(wc, tr, 1, tr, cc.notes, function (c) { c.font = { name: FONT, bold: true, size: 10 }; c.border = BORDER; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEAD2 } }; });

    var lg = tr + 2;
    [['Legend', true], ['Blue text = value read from a bill (edit it to correct a misread); green text = pulled from the report sheet; black = formula.', false], ['Yellow fill = assumption you can change. Orange fill = month to check: 0 units, a net-export (negative, red) month, a value far from the meter\'s usual level, or an OCR reading the app was unsure of (see the cell note).', false], ['Formulas: Average = Total units ÷ (Months counted × Billing cycle); DC kWp = MAX(0, Average ÷ $C$5); Recommended = MIN(DC kWp, Sanct. load) when $C$7 = "Yes"; AC kW = Recommended ÷ $C$6; With buffer = MIN(DC kWp × (1 + $C$8%), Sanct. load).', false]].forEach(function (t, i) {
      wc.mergeCells(lg + i, 1, lg + i, Math.max(12, cc.ac));
      var c = wc.getCell(lg + i, 1); c.value = t[0]; c.font = { name: FONT, size: 9, bold: t[1], color: { argb: 'FF444444' } };
    });

    /* ---------- Sheet 3: charts ---------- */
    var wch = wb.addWorksheet('Charts');
    wch.getColumn(1).width = 2;
    wch.getCell('B1').value = 'Charts: ' + (state.project || main); wch.getCell('B1').font = { name: FONT, bold: true, size: 14 };
    wch.getCell('B2').value = 'Pictures generated at export from the values on the Calculations sheet.'; wch.getCell('B2').font = { name: FONT, size: 9, italic: true, color: { argb: 'FF555555' } };
    var labels = cons.map(function (c, i) { var l = 'c' + (i + 1) + ' ' + (c.meterName || ''); return l.length > 24 ? l.slice(0, 23) + '…' : l; });
    var bar = { borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom' };
    var img1 = chartPng({ type: 'bar', data: { labels: labels, datasets: [Object.assign({ label: 'Average units / month', data: sizes.map(function (z) { return r2(z.avg) || 0; }), backgroundColor: LIGHT.s1, maxBarThickness: 48 }, bar)] },
      options: { plugins: Object.assign({ legend: { display: false } }, titleOpts('Average monthly consumption by meter', 'Units per month')), scales: { x: { grid: { display: false } }, y: { beginAtZero: true } } } }, 900, 420);
    var img2 = chartPng({ type: 'bar', data: { labels: labels, datasets: [['Required DC kWp', 'dc', LIGHT.s1], ['Recommended kWp', 'rec', LIGHT.s2], ['Sanctioned load kW', 'load', LIGHT.s3]].map(function (d) { return Object.assign({ label: d[0], data: sizes.map(function (z) { return z[d[1]] == null ? null : r2(z[d[1]]); }), backgroundColor: d[2], borderColor: '#ffffff', borderWidth: { left: 1, right: 1 }, maxBarThickness: 30, categoryPercentage: 0.55, barPercentage: 0.95 }, bar); }) },
      options: { plugins: Object.assign({ legend: { display: true, position: 'top', align: 'start', labels: { color: LIGHT.text, boxWidth: 12, boxHeight: 12 } } }, titleOpts('Solar capacity by meter', 'kW: required DC vs recommended vs sanctioned load')), scales: { x: { grid: { display: false } }, y: { beginAtZero: true } } } }, 900, 420);
    var top = cons.map(function (c, i) { return { c: c, i: i, z: sizes[i] }; }).sort(function (a, b) { return (b.z.avg || 0) - (a.z.avg || 0); }).slice(0, 8).sort(function (a, b) { return a.i - b.i; });
    var img3 = chartPng({ type: 'line', data: { labels: months.map(C.monthLabel), datasets: top.map(function (t, j) { return { label: labels[t.i], data: months.map(function (k) { var mo = t.c.months[k]; return mo && mo.include ? Number(mo.units) : null; }), borderColor: CAT8[j], backgroundColor: CAT8[j], borderWidth: 2, pointRadius: 3, spanGaps: false, tension: 0 }; }) },
      options: { plugins: Object.assign({ legend: { display: true, position: 'top', align: 'start', labels: { color: LIGHT.text, boxWidth: 12, boxHeight: 12 } } }, titleOpts('Monthly units by meter', cons.length > 8 ? 'Top 8 meters by average consumption' : 'Units per month, as captured from the bills')), scales: { x: { grid: { display: false } }, y: { beginAtZero: true } } } }, 900, 420);
    [img1, img2, img3].forEach(function (img, i) {
      var id = wb.addImage({ base64: img, extension: 'png' });
      wch.addImage(id, { tl: { col: 1, row: 3 + i * 23 }, ext: { width: 900, height: 420 } });
    });

    /* ---------- Sheet 4: source log ---------- */
    var wl = wb.addWorksheet('Source Log', { views: [{ state: 'frozen', ySplit: 1 }] });
    var lh = ['#', 'File name', 'Read by', 'Language', 'DISCOM', 'Consumer No. found', 'Name on bill', 'Bill date', 'Bill month', 'Months captured', 'Period', 'Sanct. load found (kW)', 'Category found', 'Tariff text', 'Checks / warnings'];
    var lw = [5, 34, 22, 16, 16, 18, 28, 12, 11, 10, 18, 12, 14, 26, 60];
    lh.forEach(function (h, i) { var c = wl.getCell(1, i + 1); c.value = h; c.font = { name: FONT, bold: true, size: 10, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; c.alignment = { wrapText: true, vertical: 'middle' }; c.border = BORDER; wl.getColumn(i + 1).width = lw[i]; });
    state.bills.filter(function (b) { return b.status === 'done'; }).forEach(function (b, i) {
      var p = b.parsed, r = 2 + i;
      var vals = [i + 1, b.fileName, b.method, p.language || 'English', p.discom, p.consumerId || '(not found)', p.name, p.billDate, p.billMonth ? C.monthLabel(p.billMonth) : '', p.months.length,
        p.months.length ? C.monthLabel(p.months[0].key) + ' to ' + C.monthLabel(p.months[p.months.length - 1].key) : '', p.sanctionedLoad == null ? '' : p.sanctionedLoad, p.category || '', p.tariff || '', p.warnings.join(' | ')];
      vals.forEach(function (v, k) { var c = wl.getCell(r, k + 1); c.value = v; c.font = { name: FONT, size: 10 }; c.border = BORDER; c.alignment = { wrapText: k === 14, vertical: 'top' }; });
      wl.getCell(r, 6).numFmt = '@';
    });
    return { wb: wb, main: main };
  }

  function download(state) {
    var out = build(state);
    return out.wb.xlsx.writeBuffer().then(function (buf) {
      var name = (out.main.replace(/\s+/g, '_') || 'Bill_Report') + '_Bills_analysis.xlsx';
      var blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      return name;
    });
  }

  window.BillExport = { build: build, download: download };
})();
