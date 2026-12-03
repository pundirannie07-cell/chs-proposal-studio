/*!
 * Bill Analysis Studio — core engine
 * Reads positioned text (from PDF.js or OCR), finds the consumer number, sanctioned load,
 * tariff category and the month-wise units history, then groups bills by consumer and
 * computes the solar sizing. Pure functions only: no DOM, so it runs in the browser and in Node tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BillCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ constants */
  var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  var MON_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MON_WORD = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  var UNITS_KW = /\b(units?|consumption|consumed|kwh|kvah|cons\.?|energy|usage)\b/i;
  var AMOUNT_KW = /(\brs\.?\b|₹|\bamount\b|\bamt\b|\binr\b|\bpaid\b|\bpayment\b|\bcharges?\b|\bbill\s*value\b)/i;
  var READING_KW = /\b(reading|rdg|meter\s*status|date)\b/i;

  var DEFAULTS = { generationFactor: 112, dcAcRatio: 1.2, capAtSanctionedLoad: true };

  var DISCOMS = [
    [/msedcl|mahavitaran|maharashtra\s+state\s+electricity/i, 'MSEDCL'],
    [/tata\s*power[\s-]*ddl|tpddl|tata\s*power\s*delhi/i, 'TPDDL'],
    [/tata\s*power/i, 'Tata Power'],
    [/adani\s*electricity|aeml/i, 'Adani Electricity'],
    [/\bbest\b.*(undertaking|electric)|brihan\s*mumbai\s*electric/i, 'BEST'],
    [/bescom|bangalore\s*electricity/i, 'BESCOM'],
    [/bses\s*rajdhani|\bbrpl\b/i, 'BSES Rajdhani'],
    [/bses\s*yamuna|\bbypl\b/i, 'BSES Yamuna'],
    [/torrent\s*power/i, 'Torrent Power'],
    [/\bmgvcl|\bugvcl|\bdgvcl|\bpgvcl|gujarat\s*vij/i, 'Gujarat DISCOM'],
    [/tangedco|tnpdcl|tamil\s*nadu\s*(generation|power)/i, 'TNPDCL'],
    [/\bcesc\b/i, 'CESC'],
    [/\bpspcl\b|punjab\s*state\s*power/i, 'PSPCL'],
    [/\bkseb\b|kerala\s*state\s*electricity/i, 'KSEB'],
    [/uppcl|pvvnl|mvvnl|dvvnl|puvvnl|kesco/i, 'UP DISCOM'],
    [/jvvnl|avvnl|jdvvnl/i, 'Rajasthan DISCOM'],
    [/tsspdcl|tgspdcl|tsnpdcl|apspdcl|apepdcl|apcpdcl/i, 'Telangana/AP DISCOM'],
    [/hescom|gescom|mescom|cesc\s*mysore/i, 'Karnataka DISCOM'],
    [/mpez|mppkvvcl|mpmkvvcl|mp\s*(paschim|poorv|madhya)/i, 'MP DISCOM'],
    [/\bdhbvn|\buhbvn/i, 'Haryana DISCOM'],
    [/goa\s*electricity/i, 'Goa Electricity Dept']
  ];

  var ID_LABELS = [
    [/consumer\s*(?:no|number|num|id|a\/?c|account)\b\.?/i, 10],
    [/\bcons(?:umer)?\.?\s*no\b\.?/i, 9],
    [/\bca\s*(?:no|number)\b\.?/i, 9],
    [/contract\s*a\/?c(?:count)?\s*(?:no|number)?\b\.?/i, 8],
    [/\bcustomer\s*(?:no|id|number)\b\.?/i, 7],
    [/\baccount\s*(?:no|number|id)\b\.?/i, 7],
    [/\ba\/c\s*no\b\.?/i, 7],
    [/\bservice\s*(?:connection\s*)?(?:no|number)\b\.?/i, 6],
    [/\bk\s*\.?\s*no\b\.?/i, 6],
    [/\b(?:bp|rr|sc|usc|ivrs)\s*(?:no|number)\b\.?/i, 5],
    [/\bconnection\s*(?:id|no)\b\.?/i, 5]
  ];

  /* ------------------------------------------------------------------ helpers */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function monthKey(y, m) { return y + '-' + pad2(m); }
  function keyToParts(k) { var p = k.split('-'); return { y: +p[0], m: +p[1] }; }
  function monthLabel(k) { var p = keyToParts(k); return MON_SHORT[p.m - 1] + '-' + String(p.y).slice(2); }
  function monthIndex(k) { var p = keyToParts(k); return p.y * 12 + (p.m - 1); }
  function keyFromIndex(i) { return monthKey(Math.floor(i / 12), (i % 12) + 1); }
  function num(s) { return parseFloat(String(s).replace(/,/g, '')); }
  function median(a) { if (!a.length) return 0; var b = a.slice().sort(function (x, y) { return x - y; }); var h = b.length >> 1; return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2; }
  function normId(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

  function expandYear(y, refYear) {
    y = +y;
    if (y < 100) y += 2000;
    if (y < 2010 || y > refYear + 1) return null;
    return y;
  }

  /* ------------------------------------------------------------------ line building */
  /** items: [{str, x, y, w, h, page}] with y measured from the top of the page. */
  function buildLines(items) {
    var pages = {};
    items.forEach(function (it) {
      if (!it || !it.str || !String(it.str).trim()) return;
      var p = it.page || 1; (pages[p] = pages[p] || []).push(it);
    });
    var lines = [];
    Object.keys(pages).map(Number).sort(function (a, b) { return a - b; }).forEach(function (p) {
      var arr = pages[p].slice().sort(function (a, b) { return (a.y + a.h / 2) - (b.y + b.h / 2) || a.x - b.x; });
      var hMed = median(arr.map(function (i) { return i.h || 10; })) || 10;
      var cur = null;
      arr.forEach(function (it) {
        var cy = it.y + (it.h || hMed) / 2;
        if (cur && Math.abs(cy - cur.cy) <= hMed * 0.45) { cur.toks.push(it); cur.cy = (cur.cy * (cur.toks.length - 1) + cy) / cur.toks.length; }
        else { cur = { page: p, cy: cy, toks: [it], h: hMed }; lines.push(cur); }
      });
    });
    lines.forEach(function (ln, idx) {
      ln.idx = idx;
      ln.toks.sort(function (a, b) { return a.x - b.x; });
      var text = '', xs = [];
      ln.toks.forEach(function (t, i) {
        var s = String(t.str);
        if (i > 0) {
          var prev = ln.toks[i - 1];
          var cw = (prev.w || 6) / Math.max(String(prev.str).length, 1);
          var gap = t.x - (prev.x + (prev.w || 0));
          if (gap > cw * 0.12 || /\s$/.test(text)) { if (!/\s$/.test(text)) { text += ' '; xs.push(t.x - Math.max(gap, 0) / 2); } }
          if (gap > cw * 2.5) { text += ' '; xs.push(t.x - 1); } // keep wide gaps visible as double spaces
        }
        var w = t.w || s.length * 6;
        for (var c = 0; c < s.length; c++) { text += s[c]; xs.push(t.x + (c + 0.5) * (w / s.length)); }
      });
      ln.text = text; ln.xs = xs;
    });
    return lines;
  }

  /** Plain text to pseudo-positioned items (monospace grid). Used for tests and pasted text. */
  function textToItems(text) {
    var items = [];
    String(text).split(/\r?\n/).forEach(function (row, r) {
      var re = /\S+/g, m;
      while ((m = re.exec(row))) items.push({ str: m[0], x: m.index * 6, y: r * 14, w: m[0].length * 6, h: 10, page: 1 });
    });
    return items;
  }

  function spanX(ln, start, end) {
    var a = ln.xs[start], b = ln.xs[Math.max(start, end - 1)];
    return { x0: a, x1: b, cx: (a + b) / 2 };
  }

  /* ------------------------------------------------------------------ month & number tokens */
  function findMonths(ln, refYear) {
    var out = [], text = ln.text, m;
    var reWord = new RegExp('(?<![A-Za-z0-9])' + MON_WORD + "[\\s\\-\\/'.,]{0,3}((?:19|20)\\d{2}|\\d{2})(?![0-9])", 'gi');
    while ((m = reWord.exec(text))) {
      var pre = text.slice(Math.max(0, m.index - 4), m.index);
      var post = text.slice(m.index + m[0].length, m.index + m[0].length + 7);
      if (/\d[\-\/.]\s?$/.test(pre)) continue;                        // 12-Nov-2024 (a date)
      if (/,\s*\d{4}/.test(post) || /^[\-\/.]\d/.test(post)) continue; // Nov 12, 2024
      var dm = /(\d{1,2}) $/.exec(pre);
      if (dm && m[2].length === 4 && text.slice(0, m.index).trim() !== dm[1]) continue; // 12 Nov 2024
      var y = expandYear(m[2], refYear); if (!y) continue;
      var mo = MONTHS[m[1].slice(0, 3).toLowerCase()];
      out.push({ key: monthKey(y, mo), start: m.index, end: m.index + m[0].length, kind: 'word' });
    }
    var reNum = /(?<![\d\/.\-:])(0?[1-9]|1[0-2])[\/\-.](20\d{2})(?![\d\/.\-:])/g;
    while ((m = reNum.exec(text))) { var y2 = expandYear(m[2], refYear); if (y2) out.push({ key: monthKey(y2, +m[1]), start: m.index, end: m.index + m[0].length, kind: 'num' }); }
    var reIso = /(?<![\d\/.\-:])(20\d{2})[\/\-.](0?[1-9]|1[0-2])(?![\d\/.\-:])/g;
    while ((m = reIso.exec(text))) { var y3 = expandYear(m[1], refYear); if (y3) out.push({ key: monthKey(y3, +m[2]), start: m.index, end: m.index + m[0].length, kind: 'iso' }); }
    var reCompact = /(?<![\d.,])(20[1-3]\d)(0[1-9]|1[0-2])(?![\d.,])/g;
    while ((m = reCompact.exec(text))) { var y4 = expandYear(m[1], refYear); if (y4) out.push({ key: monthKey(y4, +m[2]), start: m.index, end: m.index + m[0].length, kind: 'compact' }); }
    out.sort(function (a, b) { return a.start - b.start; });
    // drop overlaps (keep the first / longest)
    var res = [];
    out.forEach(function (o) { var last = res[res.length - 1]; if (!last || o.start >= last.end) res.push(o); });
    res.forEach(function (o) { var s = spanX(ln, o.start, o.end); o.cx = s.cx; o.x0 = s.x0; o.x1 = s.x1; });
    return res;
  }

  function findNumbers(ln, months) {
    var out = [], text = ln.text, m;
    var re = /(?<![A-Za-z0-9.\/\-:])(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d+)?(?![A-Za-z0-9\/:]|[\-.]\d)/g;
    while ((m = re.exec(text))) {
      var s = m.index, e = s + m[0].length;
      if (months && months.some(function (mo) { return s < mo.end && e > mo.start; })) continue;
      var sp = spanX(ln, s, e);
      out.push({ v: num(m[0]), raw: m[0], start: s, end: e, cx: sp.cx, x0: sp.x0, x1: sp.x1 });
    }
    return out;
  }

  function plausibleUnits(v) { return isFinite(v) && v >= 0 && v <= 2000000; }

  /* ------------------------------------------------------------------ history strategies */
  function headerAbove(lines, i, page) {
    for (var j = i - 1; j >= Math.max(0, i - 4); j--) {
      var ln = lines[j]; if (ln.page !== page) break;
      var m = UNITS_KW.exec(ln.text);
      if (m) {
        var sp = spanX(ln, m.index, m.index + m[0].length);
        return { cx: sp.cx, w: Math.max(sp.x1 - sp.x0, 20), line: j };
      }
    }
    return null;
  }

  /** Strategy A — one month per row (or month/value pairs running along a line). */
  function rowStrategy(lines, ctx, refYear) {
    var rows = [];
    ctx.forEach(function (c, i) {
      if (!c.months.length) return;
      // column-header lines (months with no numbers between) are handled by strategy B
      if (c.months.length >= 3 && c.nums.length <= 1) return;
      c.months.forEach(function (mo, k) {
        var endPos = k + 1 < c.months.length ? c.months[k + 1].start : Infinity;
        var seg = c.nums.filter(function (n) { return n.start >= mo.end && n.start < endPos; });
        if (!seg.length) return;
        rows.push({ line: i, key: mo.key, seg: seg, multi: c.months.length > 1 });
      });
    });
    // group rows into runs of nearby lines
    var runs = [], cur = null;
    rows.forEach(function (r) {
      if (cur && r.line - cur.lastLine <= 2 && lines[r.line].page === lines[cur.lastLine].page) { cur.rows.push(r); cur.lastLine = r.line; }
      else { cur = { rows: [r], lastLine: r.line, firstLine: r.line }; runs.push(cur); }
    });
    var found = [];
    runs.forEach(function (run) {
      var keys = {}; run.rows.forEach(function (r) { keys[r.key] = 1; });
      if (Object.keys(keys).length < 3) return;
      var hdr = headerAbove(lines, run.firstLine, lines[run.firstLine].page);
      run.rows.forEach(function (r) {
        var pick = null, method = 'row';
        if (hdr && !r.multi && r.seg.length > 1) {
          var best = null;
          r.seg.forEach(function (n) { var d = Math.abs(n.cx - hdr.cx); if (!best || d < best.d) best = { n: n, d: d }; });
          if (best && best.d <= hdr.w * 3 + 40) { pick = best.n; method = 'row+header'; }
        }
        if (!pick) {
          // skip obvious meter readings (large numbers followed by other numbers) when no header is known
          pick = r.seg[0];
          if (r.seg.length >= 3 && r.seg[0].v > 9999 && r.seg[1].v > 9999 && Math.abs(r.seg[1].v - r.seg[0].v) < r.seg[0].v) {
            var diff = Math.abs(r.seg[1].v - r.seg[0].v);
            var match = r.seg.slice(2).filter(function (n) { return Math.abs(n.v - diff) < 1.5; })[0];
            pick = match || r.seg[2]; method = 'row+readings';
          }
        }
        if (pick && plausibleUnits(pick.v)) found.push({ key: r.key, units: pick.v, method: method, line: r.line, score: method === 'row+header' ? 3 : 2 });
      });
    });
    return found;
  }

  /** Strategy B — months across one line, units in a nearby line aligned by x position. */
  function columnStrategy(lines, ctx) {
    var found = [];
    ctx.forEach(function (c, i) {
      if (c.months.length < 3) return;
      var numsBetween = c.nums.filter(function (n) { return n.start > c.months[0].start; });
      if (numsBetween.length > 1) return;
      var page = lines[i].page;
      var centers = c.months.map(function (m) { return m.cx; });
      var gaps = []; for (var g = 1; g < centers.length; g++) gaps.push(Math.abs(centers[g] - centers[g - 1]));
      var tol = Math.max(median(gaps) * 0.55, 8);
      var best = null;
      for (var j = Math.max(0, i - 5); j <= Math.min(lines.length - 1, i + 6); j++) {
        if (j === i || lines[j].page !== page) continue;
        var cj = ctx[j];
        if (cj.months.length >= 2) continue;
        var nums = cj.nums.filter(function (n) { return plausibleUnits(n.v); });
        if (nums.length < 2) continue;
        var map = {}, hits = 0;
        c.months.forEach(function (mo, k) {
          var bestN = null;
          nums.forEach(function (n) { var d = Math.abs(n.cx - mo.cx); if (d <= tol && (!bestN || d < bestN.d)) bestN = { n: n, d: d }; });
          if (bestN) { map[k] = bestN.n; hits++; }
        });
        if (hits < Math.max(2, Math.ceil(c.months.length / 2))) continue;
        var t = lines[j].text;
        var score = hits + (UNITS_KW.test(t) ? c.months.length : 0) - (AMOUNT_KW.test(t) ? c.months.length : 0) - (READING_KW.test(t) ? c.months.length : 0) - Math.abs(j - i) * 0.1;
        if (!best || score > best.score) best = { score: score, map: map, line: j };
      }
      if (!best) return;
      c.months.forEach(function (mo, k) {
        if (best.map[k]) found.push({ key: mo.key, units: best.map[k].v, method: 'column', line: best.line, score: 4 });
      });
    });
    return found;
  }

  /** Strategy C — bar-chart labels: each value sits above/below its month at its own height. */
  function chartStrategy(lines, ctx) {
    var found = [];
    ctx.forEach(function (c, i) {
      if (c.months.length < 3) return;
      var page = lines[i].page, h = lines[i].h || 10;
      var centers = c.months.map(function (m) { return m.cx; });
      var gaps = []; for (var g = 1; g < centers.length; g++) gaps.push(Math.abs(centers[g] - centers[g - 1]));
      var tol = Math.max(median(gaps) * 0.45, 6);
      c.months.forEach(function (mo) {
        var best = null;
        for (var j = Math.max(0, i - 25); j <= Math.min(lines.length - 1, i + 3); j++) {
          if (j === i || lines[j].page !== page || ctx[j].months.length) continue;
          var dy = Math.abs(lines[j].cy - lines[i].cy);
          if (dy > h * 30) continue;
          ctx[j].nums.forEach(function (n) {
            var dx = Math.abs(n.cx - mo.cx);
            if (dx <= tol && plausibleUnits(n.v) && (!best || dy < best.dy)) best = { n: n, dy: dy, line: j };
          });
        }
        if (best) found.push({ key: mo.key, units: best.n.v, method: 'chart', line: best.line, score: 1 });
      });
    });
    return found;
  }

  /* ------------------------------------------------------------------ field extraction */
  function findConsumerId(lines) {
    var best = null;
    lines.forEach(function (ln, i) {
      ID_LABELS.forEach(function (pair) {
        var re = new RegExp(pair[0].source, 'gi'), m;
        while ((m = re.exec(ln.text))) {
          var rest = ln.text.slice(m.index + m[0].length);
          var vm = /^[\s.:#\-–=]*(?:\((?:[A-Za-z ]{1,12})\)[\s.:#\-–]*)?([0-9][0-9\-\/]{4,22}[0-9])(?![0-9])/.exec(rest);
          var val = vm ? vm[1] : null;
          if (!val && /^[\s.:#\-–]*$/.test(rest.slice(0, 6))) {
            // value printed under the label
            var lx = spanX(ln, m.index, m.index + m[0].length);
            for (var j = i + 1; j <= Math.min(lines.length - 1, i + 2) && !val; j++) {
              lines[j].toks.forEach(function (t) {
                if (!val && /^[0-9][0-9\-\/]{4,22}[0-9]$/.test(t.str.trim()) && t.x < lx.x1 + 80 && t.x + (t.w || 0) > lx.x0 - 80) val = t.str.trim();
              });
            }
          }
          if (!val) continue;
          var digits = val.replace(/\D/g, '');
          if (digits.length < 6 || digits.length > 20) continue;
          if (/^\d{1,2}[\-\/]\d{1,2}[\-\/]\d{2,4}$/.test(val)) continue; // a date
          var score = pair[1] + (digits.length >= 9 ? 1 : 0);
          if (!best || score > best.score) best = { value: val, score: score, label: m[0].trim() };
        }
      });
    });
    return best;
  }

  function findSanctionedLoad(text) {
    var pats = [
      [/sanct(?:ioned|\.|n\.?)?\s*(?:load|ld|demand)\s*(?:\(\s*(kw|kva|hp|watts?|w)\s*\))?[^\d\n]{0,18}?(\d+(?:\.\d+)?)\s*(kw|kva|hp|watts?|w)?\b/i, 3],
      [/\bs\.?\s*load\s*(?:\(\s*(kw|kva|hp|w)\s*\))?[^\d\n]{0,12}?(\d+(?:\.\d+)?)\s*(kw|kva|hp|w)?\b/i, 2],
      [/contract(?:ed)?\s*demand\s*(?:\(\s*(kw|kva)\s*\))?[^\d\n]{0,15}?(\d+(?:\.\d+)?)\s*(kw|kva)?\b/i, 2],
      [/connected\s*load\s*(?:\(\s*(kw|kva|hp|w)\s*\))?[^\d\n]{0,15}?(\d+(?:\.\d+)?)\s*(kw|kva|hp|w)?\b/i, 1]
    ];
    for (var i = 0; i < pats.length; i++) {
      var m = pats[i][0].exec(text);
      if (!m) continue;
      var unit = (m[1] || m[3] || 'kw').toLowerCase();
      var v = parseFloat(m[2]);
      if (!isFinite(v)) continue;
      var note = '';
      if (unit === 'hp') { v = v * 0.746; note = 'Converted from HP (×0.746)'; }
      else if (unit === 'w' || unit === 'watt' || unit === 'watts' || v >= 1000 && unit === 'kw' && !m[1] && !m[3]) { v = v / 1000; note = 'Converted from watts'; }
      else if (unit === 'kva') note = 'Read as kVA (treated as kW)';
      return { value: Math.round(v * 100) / 100, unit: unit, note: note, source: m[0].trim() };
    }
    return null;
  }

  function classifyCategory(s) {
    if (!s) return null;
    if (/non[\s\-]?(res|dom)/i.test(s)) return 'Commercial';
    if (/industr|\blt[\s\-]*(?:iv|v)\b|\bht[\s\-]*i\b/i.test(s)) return 'Industrial';
    if (/agri|\bpump\b|irrigation/i.test(s)) return 'Agricultural';
    if (/public\s*service|street\s*light|water\s*works|\bpws\b/i.test(s)) return 'Public Service';
    if (/commercial|\blt[\s\-]*(?:ii|2)\b|\bshop|office|\bnds\b|\bnrs\b|business/i.test(s)) return 'Commercial';
    if (/resid|domestic|\blt[\s\-]*(?:i|1)\b|\bres\b|housing|society|common\s*(?:area|meter)|\bbpl\b|\bds\b|\blt[\s\-]*1[ab]/i.test(s)) return 'Residential';
    return null;
  }

  function findCategory(lines, text) {
    var re = /(tariff|category|cat\.|purpose|supply\s*type|consumer\s*type|type\s*of\s*supply|rate\s*category)\b[\s:.\-]*([^\n]{0,60})/i;
    for (var i = 0; i < lines.length; i++) {
      var m = re.exec(lines[i].text);
      if (m) {
        var tail = (m[2] || '') + ' ' + ((lines[i + 1] && lines[i + 1].text) || '').slice(0, 40);
        var c = classifyCategory(tail);
        if (c) return { category: c, tariff: m[2].trim().slice(0, 60) };
      }
    }
    var c2 = classifyCategory(text);
    return c2 ? { category: c2, tariff: '' } : null;
  }

  function findName(text) {
    var m = /(?:consumer\s*name|name\s*of\s*(?:the\s*)?consumer|customer\s*name|\bname)\s*[:\-]\s*([A-Za-z][A-Za-z .&\/,'()\-]{2,70})/i.exec(text);
    if (!m) return '';
    return m[1].split(/\s{2,}|(?:address|consumer\s*no|bill\s*(?:month|date|no|period)|ca\s*no|account\s*no|tariff|meter\s*no|sanction)/i)[0].trim().replace(/[,\-]+$/, '').trim();
  }

  function parseDate(s, refYear) {
    var m = /(\d{1,2})[\-\/. ](\d{1,2})[\-\/. ](\d{2,4})/.exec(s);
    if (m) { var y = expandYear(m[3], refYear); if (y && +m[2] >= 1 && +m[2] <= 12) return new Date(y, +m[2] - 1, +m[1]); }
    m = new RegExp('(\\d{1,2})[\\-\\/. ]' + MON_WORD + '[\\-\\/., ]+(\\d{2,4})', 'i').exec(s);
    if (m) { var y2 = expandYear(m[3], refYear); if (y2) return new Date(y2, MONTHS[m[2].slice(0, 3).toLowerCase()] - 1, +m[1]); }
    return null;
  }

  function findBillDate(text, refYear) {
    var m = /(bill\s*(?:issue\s*)?date|date\s*of\s*bill|billing\s*date|bill\s*dt\.?|issue\s*date)[\s:.\-]*([^\n]{0,24})/i.exec(text);
    if (m) { var d = parseDate(m[2], refYear); if (d) return d; }
    return null;
  }

  function findBillMonth(lines, refYear) {
    var re = /(bill(?:ing)?\s*(?:month|period|for\s*(?:the\s*)?month)|month\s*of\s*bill|bill\s*of\s*month|for\s*the\s*month\s*of)/i;
    for (var i = 0; i < lines.length; i++) {
      var m = re.exec(lines[i].text); if (!m) continue;
      var months = findMonths(lines[i], refYear).filter(function (mo) { return mo.start >= m.index; });
      if (months.length) return months[0].key;
    }
    return null;
  }

  function findCurrentUnits(text) {
    var re = /(units?\s*(?:consumed|billed)|billed\s*units|net\s*(?:billed\s*)?units|total\s*(?:consumption|units)|consumption\s*\(?\s*(?:kwh|units)\s*\)?|current\s*consumption|units\s*\(\s*kwh\s*\))[\s:.\-=]*(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d+)?(?![\d\/\-])/i;
    var m = re.exec(text);
    return m ? num(m[2] + (m[3] || '')) : null;
  }

  function detectDiscom(text) {
    for (var i = 0; i < DISCOMS.length; i++) if (DISCOMS[i][0].test(text)) return DISCOMS[i][1];
    return 'Other / Unknown';
  }

  function detectCycle(keys) {
    if (keys.length < 3) return 1;
    var idx = keys.map(monthIndex).sort(function (a, b) { return a - b; });
    var twos = 0;
    for (var i = 1; i < idx.length; i++) if (idx[i] - idx[i - 1] === 2) twos++;
    return twos / (idx.length - 1) >= 0.7 ? 2 : 1;
  }

  /* ------------------------------------------------------------------ main parse */
  function parseBill(items, opts) {
    opts = opts || {};
    var today = opts.today || new Date();
    var refYear = today.getFullYear();
    var lines = buildLines(items);
    var text = lines.map(function (l) { return l.text; }).join('\n');
    var ctx = lines.map(function (ln) { var mo = findMonths(ln, refYear); return { months: mo, nums: findNumbers(ln, mo) }; });

    var cand = [].concat(columnStrategy(lines, ctx), rowStrategy(lines, ctx, refYear));
    if (cand.length < 3) cand = cand.concat(chartStrategy(lines, ctx));

    var maxIdx = today.getFullYear() * 12 + today.getMonth() + 1;
    var byKey = {};
    cand.forEach(function (c) {
      if (monthIndex(c.key) > maxIdx) return;
      var cur = byKey[c.key];
      if (!cur || c.score > cur.score) byKey[c.key] = { key: c.key, units: c.units, method: c.method, score: c.score, alt: cur ? (cur.alt || []).concat([cur.units]) : [] };
      else if (cur.units !== c.units) cur.alt.push(c.units);
    });

    var warnings = [];
    var billMonth = findBillMonth(lines, refYear);
    var cu = findCurrentUnits(text);
    if (billMonth && cu != null && plausibleUnits(cu) && !byKey[billMonth]) {
      byKey[billMonth] = { key: billMonth, units: cu, method: 'current bill', score: 0, alt: [] };
    }

    // keep the densest window: drop isolated stray months far from the main block
    var keys = Object.keys(byKey).sort();
    if (keys.length >= 4) {
      var idxs = keys.map(monthIndex), med = median(idxs);
      keys.forEach(function (k) { if (Math.abs(monthIndex(k) - med) > 30) { delete byKey[k]; warnings.push('Ignored stray month ' + monthLabel(k)); } });
    }
    var months = Object.keys(byKey).sort().map(function (k) {
      var b = byKey[k];
      return { key: k, units: b.units, method: b.method, alt: (b.alt || []).filter(function (a, i, arr) { return a !== b.units && arr.indexOf(a) === i; }) };
    });

    var idInfo = findConsumerId(lines);
    var load = findSanctionedLoad(text);
    var cat = findCategory(lines, text);
    var billDate = findBillDate(text, refYear);

    if (!idInfo) warnings.push('Consumer number not found — please type it in.');
    if (!load) warnings.push('Sanctioned load not found.');
    if (months.length === 0) warnings.push('No month-wise units found.');
    else if (months.length < 6) warnings.push('Only ' + months.length + ' month(s) of history found — check the bill.');
    if (load && load.note) warnings.push('Sanctioned load: ' + load.note + '.');
    months.forEach(function (m) { if (m.units === 0) warnings.push(monthLabel(m.key) + ' shows 0 units.'); });

    return {
      consumerId: idInfo ? idInfo.value : '',
      idLabel: idInfo ? idInfo.label : '',
      name: findName(text),
      sanctionedLoad: load ? load.value : null,
      loadSource: load ? load.source : '',
      category: cat ? cat.category : null,
      tariff: cat ? cat.tariff : '',
      discom: detectDiscom(text),
      billDate: billDate ? billDate.toISOString().slice(0, 10) : '',
      billMonth: billMonth || '',
      months: months,
      cycle: detectCycle(months.map(function (m) { return m.key; })),
      warnings: warnings,
      text: text,
      lineCount: lines.length
    };
  }

  /* ------------------------------------------------------------------ grouping & sizing */
  /**
   * bills: [{id, fileName, parsed, ...}] → consumers keyed by normalised consumer number.
   * Months already on file keep their value unless a newer bill (later bill date / bill month) disagrees.
   */
  function mergeIntoConsumer(consumer, bill) {
    var p = bill.parsed;
    var recency = p.billDate || (p.billMonth ? p.billMonth + '-28' : '') || '';
    consumer.bills = consumer.bills || [];
    if (consumer.bills.indexOf(bill.id) < 0) consumer.bills.push(bill.id);
    if (p.sanctionedLoad != null && (consumer.sanctionedLoad == null || recency >= (consumer._loadRecency || ''))) { consumer.sanctionedLoad = p.sanctionedLoad; consumer._loadRecency = recency; }
    if (!consumer.category && p.category) consumer.category = p.category;
    if (!consumer.discom || consumer.discom === 'Other / Unknown') consumer.discom = p.discom;
    if (!consumer.name && p.name) consumer.name = p.name;
    if (p.cycle === 2) consumer.cycle = 2;
    consumer.months = consumer.months || {};
    p.months.forEach(function (m) {
      var ex = consumer.months[m.key];
      if (!ex) { consumer.months[m.key] = { units: m.units, include: true, source: bill.id, recency: recency, method: m.method, conflicts: [] }; return; }
      if (ex.units === m.units) return;
      if (recency > (ex.recency || '')) {
        ex.conflicts.push({ units: ex.units, source: ex.source });
        ex.units = m.units; ex.source = bill.id; ex.recency = recency; ex.method = m.method;
      } else ex.conflicts.push({ units: m.units, source: bill.id });
    });
    return consumer;
  }

  function round(v, d) { var f = Math.pow(10, d == null ? 2 : d); return Math.round(v * f) / f; }

  function sizeConsumer(c, settings) {
    settings = settings || DEFAULTS;
    var keys = Object.keys(c.months || {}).sort();
    var used = keys.filter(function (k) { var m = c.months[k]; return m.include && m.units != null && m.units !== '' && isFinite(m.units); });
    var total = used.reduce(function (s, k) { return s + Number(c.months[k].units); }, 0);
    var cycle = c.cycle || 1;
    var avg = used.length ? total / (used.length * cycle) : null;
    var dc = avg != null ? avg / settings.generationFactor : null;
    var load = c.sanctionedLoad != null && c.sanctionedLoad !== '' && isFinite(c.sanctionedLoad) ? Number(c.sanctionedLoad) : null;
    var rec = dc == null ? null : (settings.capAtSanctionedLoad && load != null ? Math.min(dc, load) : dc);
    var ac = rec == null ? null : rec / settings.dcAcRatio;
    return { monthsUsed: used, count: used.length, total: total, cycle: cycle, avg: avg, dc: dc, load: load, rec: rec, ac: ac, capped: rec != null && dc != null && rec < dc };
  }

  function unionMonths(consumers) {
    var set = {};
    consumers.forEach(function (c) { Object.keys(c.months || {}).forEach(function (k) { if (c.months[k].include) set[k] = 1; }); });
    return Object.keys(set).sort();
  }

  return {
    DEFAULTS: DEFAULTS,
    buildLines: buildLines,
    textToItems: textToItems,
    parseBill: parseBill,
    parseText: function (t, o) { return parseBill(textToItems(t), o); },
    mergeIntoConsumer: mergeIntoConsumer,
    sizeConsumer: sizeConsumer,
    unionMonths: unionMonths,
    classifyCategory: classifyCategory,
    normId: normId,
    monthLabel: monthLabel,
    monthKey: monthKey,
    monthIndex: monthIndex,
    keyFromIndex: keyFromIndex,
    round: round,
    _internal: { findMonths: findMonths, findNumbers: findNumbers, findSanctionedLoad: findSanctionedLoad, findConsumerId: findConsumerId }
  };
});
