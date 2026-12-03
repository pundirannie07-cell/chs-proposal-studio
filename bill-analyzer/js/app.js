/* Bill Analysis Studio — UI, file reading (PDF.js / Tesseract) and state */
(function () {
  'use strict';
  var C = window.BillCore;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var STORE = 'bill-analysis-studio:v1';
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';

  var state = { project: '', settings: Object.assign({}, C.DEFAULTS), bills: [], consumers: [], ocrLang: 'eng+mar' };
  var charts = {};
  var ocrQueue = Promise.resolve();
  var fileStore = {}; // original files, kept in memory so a bill can be re-read with OCR

  /* ---------------------------------------------------------------- utils */
  function uid() { return Math.random().toString(36).slice(2, 10); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(v, d) { if (v == null || !isFinite(v)) return '–'; return Number(v).toLocaleString('en-IN', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d }); }
  function toast(msg) { var t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('on'); }, 2800); }
  function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function billById(id) { return state.bills.find(function (b) { return b.id === id; }); }

  function save() {
    try {
      var slim = JSON.parse(JSON.stringify(state));
      slim.bills.forEach(function (b) { if (b.parsed && b.parsed.text) b.parsed.text = b.parsed.text.slice(0, 15000); if (b.status === 'reading') { b.status = 'error'; b.error = 'Interrupted — please upload again'; } });
      localStorage.setItem(STORE, JSON.stringify(slim));
    } catch (e) { /* storage full or blocked: the app still works for this session */ }
  }
  function load() {
    try { var s = JSON.parse(localStorage.getItem(STORE) || 'null'); if (s && s.consumers) { state = s; state.settings = Object.assign({}, C.DEFAULTS, s.settings || {}); } } catch (e) { }
  }

  /* ---------------------------------------------------------------- reading files */
  function digitFix(s) {
    // OCR confusions inside number-like words: O→0, I/l/|→1
    s = C.normToken(s);
    var d = (s.match(/\d/g) || []).length;
    if (d >= 3 && d / s.length >= 0.6) return s.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
    return s;
  }

  var ocrWorkers = {}; // one Tesseract worker per language set, created on first use
  function getOcrWorker(lang, onProgress) {
    var w = ocrWorkers[lang];
    if (w) { w._onProgress = onProgress; return w.ready; }
    w = ocrWorkers[lang] = { _onProgress: onProgress, lang: lang };
    w.ready = Tesseract.createWorker(lang.split('+'), 1, {
      workerPath: new URL('vendor/tesseract/worker.min.js', location.href).href,
      corePath: new URL('vendor/tesseract/', location.href).href,
      langPath: new URL('vendor/tessdata', location.href).href,
      gzip: true,
      logger: function (m) { if (m.status === 'recognizing text' && w._onProgress) w._onProgress(m.progress); }
    }).then(function (worker) {
      return worker.setParameters({ preserve_interword_spaces: '1' }).then(function () { w.worker = worker; return w; });
    });
    w.ready.catch(function () { delete ocrWorkers[lang]; });
    return w.ready;
  }

  function wordsToItems(words, page) {
    return words.filter(function (wd) { return wd.text && wd.text.trim(); }).map(function (wd) {
      return { str: digitFix(wd.text.trim()), x: wd.bbox.x0, y: wd.bbox.y0, w: wd.bbox.x1 - wd.bbox.x0, h: wd.bbox.y1 - wd.bbox.y0, page: page, conf: wd.confidence };
    });
  }
  function digitsOf(s) { return String(s).replace(/[^0-9]/g, ''); }
  function overlap(a, b) {
    var x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return (x * y) / Math.max(1, Math.min(a.w * a.h, b.w * b.h));
  }

  /* Devanagari digits (०-९) are where Tesseract's Marathi model slips most (५ read as 4, ८ as C…).
   * For Marathi/Hindi pages a second pass with the Hindi model re-reads every number; where the passes
   * disagree, the Hindi reading is used (it scored better on Devanagari digits in testing) and the value is marked "unsure". */
  function reconcileNumbers(itemsA, itemsB) {
    itemsA.forEach(function (a) {
      var da = digitsOf(a.str); if (!da) return;
      var best = null, bo = 0;
      itemsB.forEach(function (b) { if (!digitsOf(b.str)) return; var o = overlap(a, b); if (o > bo) { bo = o; best = b; } });
      if (!best || bo < 0.35) { if ((a.conf || 0) < 75) a.unsure = true; return; }
      var db = digitsOf(best.str);
      if (db === da) return;                     // both passes agree
      a.unsure = true;
      var shapeA = a.str.replace(/[0-9]/g, '9'), shapeB = best.str.replace(/[0-9]/g, '9');
      if (/^[\d,.\-\/:]+$/.test(best.str) && (best.conf || 0) >= (a.conf || 0) - 10 && Math.abs(db.length - da.length) <= 1) a.str = best.str;
      else if (shapeA === shapeB && (best.conf || 0) > (a.conf || 0)) a.str = best.str;
    });
    return itemsA;
  }

  function ocrCanvas(canvas, page, onProgress) {
    // serialise OCR jobs so the workers are not overloaded
    var lang = state.ocrLang || 'eng+mar';
    var job = ocrQueue.then(function () {
      return getOcrWorker(lang, onProgress).then(function (w) { return w.worker.recognize(canvas); }).then(function (res) {
        var data = res.data || {}, items = wordsToItems(data.words || [], page);
        var devanagariDigits = /[०-९]/.test(data.text || '');
        var devanagari = ((data.text || '').match(/[ऀ-ॿ]/g) || []).length > 20;
        if (!/mar|hin/.test(lang) || !(devanagariDigits || devanagari)) return items;
        if (onProgress) onProgress(0.5);
        return getOcrWorker('hin', null).then(function (w2) { return w2.worker.recognize(canvas); }).then(function (res2) {
          return reconcileNumbers(items, wordsToItems((res2.data && res2.data.words) || [], page));
        }).catch(function () { return items; });
      });
    });
    ocrQueue = job.catch(function () { });
    return job;
  }

  function imageToCanvas(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var scale = Math.min(3, Math.max(1, 2200 / Math.max(img.width, 1)));
        var cv = document.createElement('canvas');
        cv.width = Math.round(img.width * scale); cv.height = Math.round(img.height * scale);
        var g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
        g.filter = 'grayscale(1) contrast(1.25)'; g.drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url); resolve(cv);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('This image format cannot be opened in the browser (try JPG or PNG).')); };
      img.src = url;
    });
  }

  /* ---- bar-chart history. Many bills (MSEDCL among them) show the 12-month history only as a bar chart drawn as shapes:
   * the PDF has no text for it. Find the bars in the rendered page, OCR just the chart area, and give each bar its words. */
  function ocrWords(canvas) {
    var lang = state.ocrLang || 'eng+mar';
    var job = ocrQueue.then(function () { return getOcrWorker(lang, null).then(function (w) { return w.worker.recognize(canvas); }); })
      .then(function (res) { return ((res.data && res.data.words) || []).filter(function (wd) { return wd.text && wd.text.trim(); }); });
    ocrQueue = job.catch(function () { });
    return job;
  }
  function chartRegion(ch, W, H, S) {
    var b = ch.bars, x0, x1, y0, y1;
    if (ch.orientation === 'h') {
      x0 = ch.base - 150 * S; x1 = Math.max.apply(null, b.map(function (q) { return q.x1; })) + 60 * S;
      y0 = b[0].y0 - ch.pitch * 0.6 - 18 * S; y1 = b[b.length - 1].y1 + ch.pitch * 0.6 + 18 * S;  // room for the axis scale
    } else {
      x0 = b[0].x0 - ch.pitch * 0.6 - 45 * S; x1 = b[b.length - 1].x1 + ch.pitch * 0.6;
      y0 = Math.min.apply(null, b.map(function (q) { return q.y0; })) - 40 * S; y1 = ch.base + 60 * S;
    }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(H, Math.ceil(y1));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  function assignWords(ch, words, S) {
    ch.bars.forEach(function (bar) { bar.words = []; bar.end = ch.orientation === 'h' ? bar.x1 + 1 : bar.y0; });
    ch.ticks = [];
    words.forEach(function (wd) {
      var cx = (wd.x0 + wd.x1) / 2, cy = (wd.y0 + wd.y1) / 2, best = null, bd = Infinity;
      ch.bars.forEach(function (bar) {
        var d = ch.orientation === 'h' ? Math.abs(cy - (bar.y0 + bar.y1) / 2) : Math.abs(cx - (bar.x0 + bar.x1) / 2);
        if (d < bd) { bd = d; best = bar; }
      });
      if (best && bd <= ch.pitch * 0.5) best.words.push(wd);
      else if (/^\d[\d,]*(\.\d+)?$/.test(digitFix(wd.text).trim())) {
        // a number away from every bar: an axis tick (scale above/below horizontal bars, left of vertical ones)
        var v = parseFloat(digitFix(wd.text).replace(/,/g, ''));
        if (ch.orientation === 'h' && cx >= ch.base - 6 * S) ch.ticks.push({ pos: cx, value: v });
        if (ch.orientation === 'v' && wd.x1 <= ch.bars[0].x0 + 2 * S) ch.ticks.push({ pos: cy, value: v });
      }
    });
    var gapMax = 14 * S;
    ch.bars.forEach(function (bar) {
      var ws = bar.words;
      if (ch.orientation === 'h') {
        // label: the run of words that ends at the axis (stop at a wide gap: that is other text on the page);
        // value printed at the bar's end, if any: words starting just after it
        var left = ws.filter(function (wd) { return wd.x1 <= ch.base + 4 * S; }).sort(function (a, b) { return b.x1 - a.x1; }), run = [], edge = ch.base;
        for (var i = 0; i < left.length; i++) { if (edge - left[i].x1 > gapMax) break; run.unshift(left[i]); edge = Math.min(edge, left[i].x0); }
        var right = ws.filter(function (wd) { return wd.x0 >= bar.x1 - 2 * S && wd.x0 <= bar.x1 + 30 * S; }).sort(function (a, b) { return a.x0 - b.x0; }).slice(0, 1);
        ws = run.concat(right);
      } else {
        ws = ws.slice().sort(function (a, b) { return (a.y0 - b.y0) || (a.x0 - b.x0); });
      }
      bar.text = ws.map(function (wd) { return digitFix(wd.text); }).join(' ');
    });
    return ch;
  }
  /** canvas: the page rendered at S px per PDF point. words: OCR words already read for this page (scanned pages), else null. */
  async function readChartsOnCanvas(canvas, S, words) {
    var g = canvas.getContext('2d'), img = g.getImageData(0, 0, canvas.width, canvas.height);
    var charts = C.detectBars(img.data, canvas.width, canvas.height, { minRun: Math.round(2 * S), minThick: Math.round(2.5 * S), minLen: Math.round(10 * S) }).slice(0, 2);
    for (var i = 0; i < charts.length; i++) {
      var ch = charts[i], r = chartRegion(ch, canvas.width, canvas.height, S), ws;
      if (words) ws = words.map(function (wd) { return { text: wd.text, x0: wd.bbox.x0, y0: wd.bbox.y0, x1: wd.bbox.x1, y1: wd.bbox.y1 }; })
        .filter(function (wd) { return wd.x0 >= r.x && wd.x1 <= r.x + r.w && wd.y0 >= r.y && wd.y1 <= r.y + r.h; });
      else {
        // OCR only the chart area, with the bars painted white so they do not confuse the OCR
        var cv = document.createElement('canvas'); cv.width = r.w; cv.height = r.h;
        var cg = cv.getContext('2d'); cg.drawImage(canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
        cg.fillStyle = '#fff'; ch.bars.forEach(function (q) { if (!q.empty) cg.fillRect(q.x0 - r.x - 1, q.y0 - r.y - 1, q.x1 - q.x0 + 3, q.y1 - q.y0 + 3); });
        ws = (await ocrWords(cv)).map(function (wd) { return { text: wd.text, x0: wd.bbox.x0 + r.x, y0: wd.bbox.y0 + r.y, x1: wd.bbox.x1 + r.x, y1: wd.bbox.y1 + r.y }; });
      }
      assignWords(ch, ws, S);
    }
    return charts;
  }

  async function readPdf(file, bill, forceOcr) {
    var data = new Uint8Array(await file.arrayBuffer());
    var pdf = await pdfjsLib.getDocument({ data: data }).promise;
    var items = [], ocrPages = 0, pages = Math.min(pdf.numPages, 8);
    bill._charts = [];
    for (var p = 1; p <= pages; p++) {
      var page = await pdf.getPage(p);
      var vp = page.getViewport({ scale: 1 });
      var tc = await page.getTextContent();
      var pageItems = [];
      tc.items.forEach(function (it) {
        if (!it.str || !it.str.trim()) return;
        var tx = pdfjsLib.Util.transform(vp.transform, it.transform);
        var h = Math.hypot(it.transform[2], it.transform[3]) || 8;
        pageItems.push({ str: it.str, x: tx[4], y: tx[5] - h, w: it.width || it.str.length * h * 0.5, h: h, page: p });
      });
      var chars = pageItems.reduce(function (s, i) { return s + i.str.replace(/\s/g, '').length; }, 0);
      if (chars < 60 || forceOcr) {
        // scanned page → render and OCR
        ocrPages++;
        bill.method = 'OCR';
        setProgress(bill, (p - 1) / pages, 'OCR page ' + p + ' of ' + pages);
        var svp = page.getViewport({ scale: 2.5 });
        var cv = document.createElement('canvas'); cv.width = svp.width; cv.height = svp.height;
        await page.render({ canvasContext: cv.getContext('2d'), viewport: svp }).promise;
        pageItems = await ocrCanvas(cv, p, function (pr) { setProgress(bill, (p - 1 + pr) / pages, 'OCR page ' + p + ' of ' + pages); });
      }
      if (p <= 2 && !forceOcr && chars >= 60) {
        try {
          var S = 3, cvp = page.getViewport({ scale: S });
          var ccv = document.createElement('canvas'); ccv.width = cvp.width; ccv.height = cvp.height;
          await page.render({ canvasContext: ccv.getContext('2d'), viewport: cvp }).promise;
          setProgress(bill, p / pages, 'Looking for a consumption graph');
          (await readChartsOnCanvas(ccv, S, null)).forEach(function (ch) { ch.page = p; bill._charts.push(ch); });
        } catch (e) { console.warn('chart reading failed', e); }
      }
      items = items.concat(pageItems);
      setProgress(bill, p / pages);
    }
    bill.method = ocrPages ? (ocrPages === pages ? 'OCR (scanned PDF)' : 'PDF text + OCR') : 'PDF text';
    bill.pages = pdf.numPages;
    return items;
  }

  async function readImage(file, bill) {
    bill.method = 'OCR (photo)';
    setProgress(bill, 0.02, 'Preparing image');
    var cv = await imageToCanvas(file);
    return ocrCanvas(cv, 1, function (pr) { setProgress(bill, pr, 'Reading photo with OCR'); });
  }

  function setProgress(bill, p, label) {
    bill.progress = p; if (label) bill.stage = label;
    var el = document.querySelector('[data-bill="' + bill.id + '"]');
    if (el) { var i = el.querySelector('.bar i'); if (i) i.style.width = Math.round(p * 100) + '%'; var m = el.querySelector('.meta'); if (m && label) m.textContent = label; }
  }

  async function processFile(file, opts) {
    opts = opts || {};
    var bill = { id: uid(), fileName: file.name, size: file.size, status: 'reading', progress: 0, stage: 'Reading', method: '', parsed: null, error: '' };
    fileStore[bill.id] = file;
    state.bills.push(bill); renderQueue();
    try {
      var isPdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name);
      var items = isPdf ? await readPdf(file, bill, opts.forceOcr) : await readImage(file, bill);
      bill.parsed = C.parseBill(items, { source: bill.method === 'PDF text' ? 'text' : 'ocr' });
      applyCharts(bill);
      // Marathi PDFs made with old (non-Unicode) fonts give gibberish text, and some PDFs hide the history table
      // in a picture. If the text layer is garbled or found too little, read the page images with OCR and keep the better result.
      var weak = !bill.parsed.consumerId || bill.parsed.months.length < 3;
      if (isPdf && !opts.forceOcr && bill.method === 'PDF text' && (bill.parsed.garbled || weak)) {
        var why = bill.parsed.garbled ? 'Marathi text in an old font: re-reading with OCR' : 'Little found in the text: trying OCR';
        setProgress(bill, 0, why);
        var prevMethod = bill.method;
        var ocrParsed = C.parseBill(await readPdf(file, bill, true), { source: 'ocr' });
        if (bill._chartRes) C.addChartMonths(ocrParsed, cloneRes(bill._chartRes));
        var wasGarbled = bill.parsed.garbled;
        if (C.quality(ocrParsed) > C.quality(bill.parsed) || wasGarbled) { bill.parsed = ocrParsed; bill.method = 'OCR (auto: ' + (wasGarbled ? 'old Marathi font' : 'text layer incomplete') + ')'; }
        else bill.method = prevMethod;
      }
      delete bill._chartRes;
      bill.status = 'done';
      assignBill(bill);
    } catch (e) {
      console.error(e);
      bill.status = 'error';
      bill.error = /password/i.test(e && e.message) ? 'This PDF is password-protected. Open it, print to PDF without a password, and upload again.' : (e && e.message) || 'Could not read this file';
    }
    renderAll(); save();
  }

  function cloneRes(r) { return { months: r.months.map(function (m) { return Object.assign({}, m, { alt: (m.alt || []).slice() }); }), notes: r.notes.slice() }; }
  /** Turn the bar charts found on the bill into months (text-layer months win) and note it in the method. */
  function applyCharts(bill) {
    var best = null;
    (bill._charts || []).forEach(function (ch) {
      var res = C.readBarChart(ch, { billMonth: bill.parsed.billMonth, refYear: new Date().getFullYear() });
      if (res.months.length && (!best || res.score > best.score)) best = res;
    });
    bill._chartRes = best;
    if (best) {
      C.addChartMonths(bill.parsed, cloneRes(best));
      if (bill.parsed.chartMonths && bill.method && !/graph/.test(bill.method)) bill.method += ' + graph (OCR)';
    }
    delete bill._charts;
  }

  function rereadWithOcr(id) {
    var file = fileStore[id];
    if (!file) { toast('Upload this bill again to re-read it (files are not kept after the page is reloaded).'); return; }
    removeBill(id);
    processFile(file, { forceOcr: true }).then(function () { toast('Re-read with OCR.'); });
  }

  function handleFiles(list) {
    var files = Array.prototype.slice.call(list || []);
    if (!files.length) return;
    toast('Reading ' + files.length + ' bill' + (files.length > 1 ? 's' : '') + '…');
    files.reduce(function (p, f) { return p.then(function () { return processFile(f); }); }, Promise.resolve())
      .then(function () { toast('Done. Review the consumers in step 2.'); });
  }

  /* ---------------------------------------------------------------- grouping */
  function findConsumer(key) { return key ? state.consumers.find(function (c) { return C.normId(c.consumerId) === key; }) : null; }

  function assignBill(bill) {
    var p = bill.parsed, key = C.normId(p.consumerId);
    var c = findConsumer(key);
    if (!c) {
      c = { id: uid(), consumerId: p.consumerId || '', meterName: (p.name || '').slice(0, 40) || ('Meter ' + (state.consumers.length + 1)), autoName: true, nameSrc: p.name ? p.source : '', sanctionedLoad: null, category: null, cycle: 1, discom: '', name: '', months: {}, bills: [] };
      state.consumers.push(c);
    }
    C.mergeIntoConsumer(c, bill);
    // a name read from a digital PDF is exact; an OCR'd name may be misread, so let the better source win
    if (c.autoName && p.name && p.source === 'text' && c.nameSrc !== 'text') { c.meterName = c.baseName = p.name.slice(0, 40); c.nameSrc = 'text'; }
    if (!c.category) c.category = 'Residential';
    if (p.site && !c.site) c.site = p.site;
    distinguishNames();
    latest12(c);
    bill.consumer = c.id;
  }

  /** One owner often has several meters (LOKNAGRI DEVELOPERS: A6/WATERPUMP, A7/WATERPUMP…): add the site to auto names that clash. */
  function distinguishNames() {
    var by = {};
    state.consumers.forEach(function (c) { if (c.autoName) { var base = c.baseName || c.meterName; c.baseName = base; (by[base] = by[base] || []).push(c); } });
    Object.keys(by).forEach(function (base) {
      var list = by[base];
      list.forEach(function (c) { c.meterName = (list.length > 1 && c.site ? c.site + ' – ' + base : base).slice(0, 60); });
    });
  }

  /** The average uses the latest 12 months (6 bi-monthly bills); older months found on a bill (e.g. "same month last year")
   * stay visible but unticked. A month the user ticked or unticked by hand is left alone. */
  function latest12(c) {
    var keys = Object.keys(c.months).sort(), limit = c.cycle === 2 ? 6 : 12;
    var kept = 0;
    keys.slice().reverse().forEach(function (k) {
      var m = c.months[k];
      if (m.userSet) { if (m.include) kept++; return; }
      if (m.autoOld) { m.include = true; delete m.autoOld; }
      if (m.include && kept >= limit) { m.include = false; m.autoOld = true; }
      else if (m.include) kept++;
    });
  }

  function mergeConsumers(into, from) {
    Object.keys(from.months).forEach(function (k) {
      var m = from.months[k], ex = into.months[k];
      if (!ex) into.months[k] = m;
      else if (ex.units !== m.units) ex.conflicts = (ex.conflicts || []).concat([{ units: m.units, source: m.source }]);
    });
    from.bills.forEach(function (b) { if (into.bills.indexOf(b) < 0) into.bills.push(b); var bb = billById(b); if (bb) bb.consumer = into.id; });
    if (into.sanctionedLoad == null) into.sanctionedLoad = from.sanctionedLoad;
    state.consumers = state.consumers.filter(function (c) { return c !== from; });
  }

  function removeBill(id) {
    var bill = billById(id); if (!bill) return;
    state.bills = state.bills.filter(function (b) { return b.id !== id; });
    state.consumers.forEach(function (c) {
      c.bills = c.bills.filter(function (b) { return b !== id; });
      Object.keys(c.months).forEach(function (k) {
        var m = c.months[k];
        if (m.source !== id) { m.conflicts = (m.conflicts || []).filter(function (x) { return x.source !== id; }); return; }
        var alt = (m.conflicts || []).filter(function (x) { return x.source !== id; });
        if (alt.length) { var a = alt.pop(); m.units = a.units; m.source = a.source; m.conflicts = alt; } else delete c.months[k];
      });
    });
    state.consumers = state.consumers.filter(function (c) { return c.bills.length || c.manual; });
    renderAll(); save();
  }

  /* ---------------------------------------------------------------- render: queue */
  function renderQueue() {
    var q = $('#queue');
    q.innerHTML = state.bills.map(function (b) {
      var p = b.parsed, ext = (b.fileName.split('.').pop() || '').toUpperCase().slice(0, 4);
      var status = b.status === 'reading' ? '<span class="pill info">Reading</span>' : b.status === 'error' ? '<span class="pill need">Failed</span>' : (p.warnings.length ? '<span class="pill warn">Check</span>' : '<span class="pill ok">Read</span>');
      var meta = b.status === 'reading' ? esc(b.stage || 'Reading') : b.status === 'error' ? esc(b.error) :
        esc([p.discom, p.language && p.language !== 'English' ? p.language : '', p.consumerId ? 'Consumer ' + p.consumerId : 'No consumer no.', p.months.length + ' month' + (p.months.length === 1 ? '' : 's') + (p.months.length ? ' (' + C.monthLabel(p.months[0].key) + ' → ' + C.monthLabel(p.months[p.months.length - 1].key) + ')' : ''), b.method].filter(Boolean).join(' · '));
      var warns = b.status === 'done' && p.warnings.length ? '<div class="warns">' + p.warnings.slice(0, 6).map(function (w) { return '<span class="pill warn">' + esc(w) + '</span>'; }).join('') + '</div>' : '';
      var raw = b.status === 'done' ? '<details class="raw"><summary>Show text read from this bill</summary><pre>' + esc(p.text || '') + '</pre></details>' : '';
      return '<li class="qi" data-bill="' + b.id + '"><span class="badge">' + esc(ext) + '</span><div><div class="nm">' + esc(b.fileName) + '</div><div class="meta">' + meta + '</div>' +
        (b.status === 'reading' ? '<div class="bar"><i style="width:' + Math.round((b.progress || 0) * 100) + '%"></i></div>' : '') +
        '</div><div class="acts">' + status + (b.status === 'done' && /^PDF text/.test(b.method) ? '<button class="ghost small" data-ocr="' + b.id + '" title="Use this if numbers or Marathi text were read wrongly">Re-read with OCR</button>' : '') + (b.status !== 'reading' ? '<button class="ghost icon small" data-rm="' + b.id + '" aria-label="Remove ' + esc(b.fileName) + '"><svg class="i"><use href="#i-x"/></svg></button>' : '') + '</div>' + warns + raw + '</li>';
    }).join('');
  }

  /* ---------------------------------------------------------------- render: consumers */
  var CATS = ['Residential', 'Commercial', 'Industrial', 'Public Service', 'Agricultural', 'Other'];

  function workingHtml(c, z) {
    if (!z.count) return 'Add at least one month of units to calculate.';
    var s = state.settings;
    var parts = '<code>' + fmt(z.total, 0) + ' units ÷ ' + z.count + ' month' + (z.count > 1 ? 's' : '') + (z.cycle === 2 ? ' ÷ 2 (bi-monthly bills)' : '') + ' = ' + fmt(z.avg) + ' units/month</code> → ' +
      '<code>' + fmt(z.avg) + ' ÷ ' + s.generationFactor + ' = ' + fmt(z.dc) + ' kWp DC</code> → ';
    if (s.capAtSanctionedLoad && z.load != null) parts += '<code>MIN(' + fmt(z.dc) + ', ' + fmt(z.load) + ' sanctioned) = ' + fmt(z.rec) + ' kWp</code> → ';
    else parts += '<code>Recommended = ' + fmt(z.rec) + ' kWp</code> → ';
    parts += '<code>' + fmt(z.rec) + ' ÷ ' + s.dcAcRatio + ' = ' + fmt(z.ac) + ' kW AC</code>';
    return parts + (z.capped ? ' <span class="pill warn">Capped by sanctioned load: consider a load extension</span>' : '');
  }

  function renderConsumers() {
    var host = $('#consumers');
    if (!state.consumers.length) { host.innerHTML = '<div class="empty">No consumers yet. Upload bills in step 1, or add a consumer manually.</div>'; return; }
    Object.keys(charts).forEach(function (k) { if (k.indexOf('m-') === 0) { charts[k].destroy(); delete charts[k]; } });
    host.innerHTML = state.consumers.map(function (c, i) {
      var z = C.sizeConsumer(c, state.settings);
      var keys = Object.keys(c.months).sort();
      var flags = C.monthFlags(c), nFlag = Object.keys(flags).filter(function (k) { return c.months[k].include; }).length;
      var rows = keys.map(function (k) {
        var m = c.months[k], b = billById(m.source);
        var conf = (m.conflicts || []).length ? ' <span class="pill warn" title="Other bills show: ' + esc(m.conflicts.map(function (x) { return x.units; }).join(', ')) + '">differs on another bill</span>' : '';
        var zero = (flags[k] || []).map(function (f) { return ' <span class="pill warn" title="' + (f === 'unusual' ? 'Far from this meter\'s usual level: possibly misread' : f === 'OCR unsure' ? 'The OCR reading is uncertain: check this number on the bill' : f === 'estimated from graph' ? 'The bill shows this month only as a bar with no number: units estimated from the bar length (about ±1%)' : 'Meter may have been faulty or premises vacant') + '">' + f + '</span>'; }).join('');
        if (m.autoOld) zero += ' <span class="pill" title="Only the latest 12 months are averaged. Tick the box to include it.">older than 12 months</span>';
        else if (/graph|bar chart/.test(m.method || '') && !/bar length/.test(m.method || '')) zero += ' <span class="pill info" title="Read from the consumption graph on the bill">graph</span>';
        return '<tr class="' + (m.include ? '' : 'off') + (flags[k] ? ' flag' : '') + '"><td>' + C.monthLabel(k) + '</td>' +
          '<td class="num"><input class="u" type="number" min="0" step="any" value="' + esc(m.units) + '" data-c="' + c.id + '" data-k="' + k + '" data-f="units" aria-label="Units for ' + C.monthLabel(k) + '"></td>' +
          '<td><input type="checkbox" ' + (m.include ? 'checked' : '') + ' data-c="' + c.id + '" data-k="' + k + '" data-f="include" aria-label="Include ' + C.monthLabel(k) + '"></td>' +
          '<td class="srcc"><span class="src" title="' + esc(b ? b.fileName : 'Typed in') + '">' + esc(b ? b.fileName : 'Typed in') + '</span>' + conf + zero + '</td>' +
          '<td><button class="ghost icon small" data-delm="' + k + '" data-c="' + c.id + '" aria-label="Delete ' + C.monthLabel(k) + '"><svg class="i"><use href="#i-trash"/></svg></button></td></tr>';
      }).join('');
      var needId = !c.consumerId, needLoad = c.sanctionedLoad == null || c.sanctionedLoad === '';
      return '<article class="cons" data-cons="' + c.id + '">' +
        '<div class="cons-h"><span class="sl">c' + (i + 1) + '</span><strong>' + esc(c.consumerId || 'Consumer number missing') + '</strong>' +
        (c.discom ? '<span class="pill info">' + esc(c.discom) + '</span>' : '') +
        '<span class="pill">' + c.bills.length + ' bill' + (c.bills.length === 1 ? '' : 's') + ' · ' + z.count + ' month' + (z.count === 1 ? '' : 's') + '</span>' +
        (needId || needLoad ? '<span class="pill need">Needs input</span>' : nFlag ? '<span class="pill warn">' + nFlag + ' month' + (nFlag > 1 ? 's' : '') + ' to check</span>' : '<span class="pill ok">Ready</span>') +
        '<span class="sp"></span><button class="ghost small" data-delc="' + c.id + '"><svg class="i"><use href="#i-trash"/></svg>Remove</button></div>' +
        '<div class="fields">' +
        field(c, 'meterName', 'Meter name', 'text', c.meterName) +
        field(c, 'consumerId', 'Consumer No.', 'text', c.consumerId, needId) +
        field(c, 'sanctionedLoad', 'Sanct. load (kW)', 'number', c.sanctionedLoad, needLoad) +
        '<div class="f"><label for="cat-' + c.id + '">Category of meter</label><select id="cat-' + c.id + '" data-c="' + c.id + '" data-f="category">' + CATS.map(function (x) { return '<option' + (x === c.category ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></div>' +
        '<div class="f"><label for="cyc-' + c.id + '">Billing cycle</label><select id="cyc-' + c.id + '" data-c="' + c.id + '" data-f="cycle"><option value="1"' + (c.cycle !== 2 ? ' selected' : '') + '>Monthly</option><option value="2"' + (c.cycle === 2 ? ' selected' : '') + '>Bi-monthly (÷2)</option></select></div>' +
        '</div>' +
        '<div class="cons-body"><div>' +
        (keys.length ? '<div class="tbl-wrap"><table><thead><tr><th>Month</th><th class="num">Units</th><th>Use</th><th>Source bill</th><th><span class="sr">Delete</span></th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '<div class="empty">No months yet: add them below.</div>') +
        '<div class="addm"><input type="month" id="am-' + c.id + '" aria-label="Month to add"><input type="number" min="0" step="any" placeholder="Units" id="au-' + c.id + '" aria-label="Units to add" style="width:110px"><button class="small" data-addm="' + c.id + '"><svg class="i"><use href="#i-plus"/></svg>Add month</button></div>' +
        '</div><div>' +
        '<p class="chart-title">Monthly units: ' + esc(c.meterName || '') + '</p><p class="chart-sub">Dashed line = average of included months (' + fmt(z.avg) + ')' + (nFlag ? ' · amber bars = months to check' : '') + '</p>' +
        '<div class="chart-box"><canvas id="m-' + c.id + '" role="img" aria-label="Monthly units for ' + esc(c.meterName) + '"></canvas></div>' +
        '</div></div>' +
        '<div class="calc"><div><b>' + fmt(z.avg) + '</b><span>Average units / month</span></div><div><b>' + fmt(z.dc) + '</b><span>Solar DC kWp (÷' + state.settings.generationFactor + ')</span></div><div><b>' + fmt(z.rec) + '</b><span>Recommended kWp</span></div><div><b>' + fmt(z.ac) + '</b><span>AC inverter kW (÷' + state.settings.dcAcRatio + ')</span></div></div>' +
        '<div class="working">' + workingHtml(c, z) + '</div>' +
        '</article>';
    }).join('');
    state.consumers.forEach(function (c) { drawMonthChart(c); });
  }

  function field(c, f, label, type, val, need) {
    return '<div class="f"><label for="' + f + '-' + c.id + '">' + label + '</label><input id="' + f + '-' + c.id + '" type="' + type + '"' + (type === 'number' ? ' step="any" min="0"' : '') + ' value="' + esc(val == null ? '' : val) + '" data-c="' + c.id + '" data-f="' + f + '"' + (need ? ' class="need"' : '') + '></div>';
  }

  /* ---------------------------------------------------------------- charts */
  function chartDefaults() {
    Chart.defaults.font.family = "'Outfit', system-ui, sans-serif";
    Chart.defaults.font.size = 12;
    Chart.defaults.color = cssVar('--mute');
    Chart.defaults.borderColor = cssVar('--grid');
  }

  var avgLine = {
    id: 'avgLine',
    afterDatasetsDraw: function (chart, args, opts) {
      if (opts.value == null) return;
      var y = chart.scales.y.getPixelForValue(opts.value), a = chart.chartArea, g = chart.ctx;
      g.save(); g.setLineDash([5, 4]); g.lineWidth = 2; g.strokeStyle = opts.color; g.beginPath(); g.moveTo(a.left, y); g.lineTo(a.right, y); g.stroke(); g.restore();
    }
  };

  function tooltipCfg() {
    return { backgroundColor: cssVar('--panel-solid'), titleColor: cssVar('--ink'), bodyColor: cssVar('--ink'), borderColor: cssVar('--line'), borderWidth: 1, padding: 10, displayColors: true, boxPadding: 4 };
  }

  function drawMonthChart(c) {
    var cv = document.getElementById('m-' + c.id); if (!cv) return;
    var keys = Object.keys(c.months).sort();
    var z = C.sizeConsumer(c, state.settings);
    var s1 = cssVar('--s1'), mute = cssVar('--mute'), amber = cssVar('--amber'), fl = C.monthFlags(c);
    charts['m-' + c.id] = new Chart(cv, {
      type: 'bar',
      data: { labels: keys.map(C.monthLabel), datasets: [{ label: 'Units', data: keys.map(function (k) { return Number(c.months[k].units) || 0; }), backgroundColor: keys.map(function (k) { return c.months[k].include ? (fl[k] ? amber : s1) : 'transparent'; }), borderColor: keys.map(function (k) { return c.months[k].include ? s1 : mute; }), borderWidth: keys.map(function (k) { return c.months[k].include ? 0 : 1.5; }), borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom', maxBarThickness: 28 }] },
      options: { maintainAspectRatio: false, animation: false, plugins: { legend: { display: false }, tooltip: Object.assign(tooltipCfg(), { callbacks: { label: function (ctx) { var k = keys[ctx.dataIndex]; return fmt(ctx.parsed.y, 0) + ' units' + (c.months[k].include ? '' : ' (excluded)') + (fl[k] ? ' · check: ' + fl[k].join(', ') : ''); } } }), avgLine: { value: z.avg, color: cssVar('--ink') } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: cssVar('--grid') }, ticks: { callback: function (v) { return Number(v).toLocaleString('en-IN'); } } } } },
      plugins: [avgLine]
    });
  }

  function drawSummaryCharts() {
    ['cAvg', 'cCap'].forEach(function (k) { if (charts[k]) { charts[k].destroy(); delete charts[k]; } });
    var rows = state.consumers.map(function (c, i) { return { label: 'c' + (i + 1) + ' ' + (c.meterName || ''), z: C.sizeConsumer(c, state.settings) }; });
    var labels = rows.map(function (r) { return r.label.length > 22 ? r.label.slice(0, 21) + '…' : r.label; });
    var s1 = cssVar('--s1'), s2 = cssVar('--s2'), s3 = cssVar('--s3');
    var base = { maintainAspectRatio: false, animation: false, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: cssVar('--grid') } } } };
    charts.cAvg = new Chart($('#cAvg'), {
      type: 'bar',
      data: { labels: labels, datasets: [{ label: 'Avg units / month', data: rows.map(function (r) { return r.z.avg == null ? 0 : C.round(r.z.avg); }), backgroundColor: s1, borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom', maxBarThickness: 44 }] },
      options: Object.assign({}, base, { plugins: { legend: { display: false }, tooltip: Object.assign(tooltipCfg(), { callbacks: { label: function (ctx) { return fmt(ctx.parsed.y) + ' units / month'; } } }) } })
    });
    var ds = [['Required DC kWp', 'dc', s1], ['Recommended kWp', 'rec', s2], ['Sanctioned load kW', 'load', s3]];
    $('#capLegend').innerHTML = ds.map(function (d) { return '<span><i style="background:' + d[2] + '"></i>' + d[0] + '</span>'; }).join('');
    charts.cCap = new Chart($('#cCap'), {
      type: 'bar',
      data: { labels: labels, datasets: ds.map(function (d) { return { label: d[0], data: rows.map(function (r) { return r.z[d[1]] == null ? null : C.round(r.z[d[1]]); }), backgroundColor: d[2], borderColor: cssVar('--panel-solid'), borderWidth: { left: 1, right: 1 }, borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom', maxBarThickness: 26, categoryPercentage: 0.6, barPercentage: 0.95 }; }) },
      options: Object.assign({}, base, { plugins: { legend: { display: false }, tooltip: Object.assign(tooltipCfg(), { mode: 'index', intersect: false, callbacks: { label: function (ctx) { return ctx.dataset.label + ': ' + fmt(ctx.parsed.y); } } }) } })
    });
  }

  /* ---------------------------------------------------------------- render: report & KPIs */
  function renderReport() {
    var t = $('#report');
    var head = '<thead><tr><th>Sl no</th><th>Meter name</th><th>Consumer No.</th><th class="num">Sanct. Load Kwp</th><th class="num">Average Consumption (Units)</th><th class="num">Solar Capacity DC kwp</th><th class="num">AC - Inverter Capacity KWp</th><th class="num">Recommended Solar Capacity Kwp</th><th>Category of meter</th></tr></thead>';
    if (!state.consumers.length) { t.innerHTML = head + '<tbody><tr><td colspan="9" class="empty" style="border:0">Nothing to show yet.</td></tr></tbody>'; return; }
    var tot = { load: 0, avg: 0, dc: 0, ac: 0, rec: 0 };
    var body = state.consumers.map(function (c, i) {
      var z = C.sizeConsumer(c, state.settings);
      ['load', 'avg', 'dc', 'ac', 'rec'].forEach(function (k) { if (z[k] != null) tot[k] += z[k]; });
      return '<tr><td>c' + (i + 1) + '</td><td>' + esc(c.meterName) + '</td><td>' + esc(c.consumerId) + '</td><td class="num">' + fmt(z.load) + '</td><td class="num">' + fmt(z.avg) + '</td><td class="num dc">' + fmt(z.dc) + '</td><td class="num">' + fmt(z.ac) + '</td><td class="num">' + fmt(z.rec) + '</td><td class="cat">' + esc(c.category || '') + '</td></tr>';
    }).join('');
    var totRow = '<tr class="tot"><td colspan="2">Total</td><td>' + state.consumers.length + '</td><td class="num">' + fmt(tot.load) + '</td><td class="num">' + fmt(tot.avg) + '</td><td class="num">' + fmt(tot.dc) + '</td><td class="num">' + fmt(tot.ac) + '</td><td class="num">' + fmt(tot.rec) + '</td><td></td></tr>';
    t.innerHTML = head + '<tbody>' + totRow + body + '</tbody>';
    return tot;
  }

  function renderKpis() {
    var tot = { avg: 0, rec: 0 };
    state.consumers.forEach(function (c) { var z = C.sizeConsumer(c, state.settings); if (z.avg != null) tot.avg += z.avg; if (z.rec != null) tot.rec += z.rec; });
    $('#kCons').textContent = state.consumers.length;
    $('#kBills').textContent = state.bills.filter(function (b) { return b.status === 'done'; }).length;
    $('#kAvg').textContent = fmt(tot.avg, 0);
    $('#kRec').textContent = fmt(tot.rec, 2);
    $('#st1').classList.toggle('done', state.bills.some(function (b) { return b.status === 'done'; }));
    $('#st2').classList.toggle('done', state.consumers.length > 0 && state.consumers.every(function (c) { return c.consumerId && c.sanctionedLoad != null && c.sanctionedLoad !== '' && Object.keys(c.months).length; }));
  }

  function renderAll() {
    chartDefaults();
    $('#project').value = state.project || '';
    $('#ocrLang').value = state.ocrLang || 'eng+mar';
    $('#genF').value = state.settings.generationFactor;
    $('#ratio').value = state.settings.dcAcRatio;
    $('#cap').value = state.settings.capAtSanctionedLoad ? 'yes' : 'no';
    renderQueue(); renderConsumers(); renderReport(); renderKpis(); drawSummaryCharts();
  }
  function refreshCalcs() { renderConsumers(); renderReport(); renderKpis(); drawSummaryCharts(); save(); }

  /* ---------------------------------------------------------------- events */
  function consById(id) { return state.consumers.find(function (c) { return c.id === id; }); }

  document.addEventListener('change', function (e) {
    var el = e.target, c = el.dataset && el.dataset.c ? consById(el.dataset.c) : null;
    if (!c) return;
    var f = el.dataset.f;
    if (el.dataset.k) {
      var m = c.months[el.dataset.k];
      if (f === 'units') m.units = el.value === '' ? null : Number(el.value);
      if (f === 'include') { m.include = el.checked; m.userSet = true; delete m.autoOld; }
    } else if (f === 'sanctionedLoad') c.sanctionedLoad = el.value === '' ? null : Number(el.value);
    else if (f === 'cycle') c.cycle = Number(el.value);
    else if (f === 'consumerId') {
      c.consumerId = el.value.trim();
      var other = state.consumers.find(function (o) { return o !== c && C.normId(o.consumerId) && C.normId(o.consumerId) === C.normId(c.consumerId); });
      if (other) { mergeConsumers(other, c); toast('Merged into the existing consumer ' + other.consumerId); }
    } else { c[f] = el.value; if (f === 'meterName') c.autoName = false; }
    refreshCalcs();
  });

  document.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.rm) removeBill(b.dataset.rm);
    else if (b.dataset.ocr) rereadWithOcr(b.dataset.ocr);
    else if (b.dataset.delc) {
      var c = consById(b.dataset.delc);
      if (c && confirm('Remove consumer ' + (c.consumerId || c.meterName) + ' and its months from the report?')) {
        state.consumers = state.consumers.filter(function (x) { return x !== c; });
        state.bills = state.bills.filter(function (x) { return x.consumer !== c.id; });
        renderAll(); save();
      }
    } else if (b.dataset.delm) { var cc = consById(b.dataset.c); delete cc.months[b.dataset.delm]; refreshCalcs(); }
    else if (b.dataset.addm) {
      var c2 = consById(b.dataset.addm), mv = $('#am-' + c2.id).value, uv = $('#au-' + c2.id).value;
      if (!mv || uv === '') { toast('Pick a month and type the units first.'); return; }
      c2.months[mv] = { units: Number(uv), include: true, source: null, method: 'typed', conflicts: [] };
      refreshCalcs();
    }
  });

  $('#addConsBtn').addEventListener('click', function () {
    state.consumers.push({ id: uid(), consumerId: '', meterName: 'Meter ' + (state.consumers.length + 1), sanctionedLoad: null, category: 'Residential', cycle: 1, discom: '', name: '', months: {}, bills: [], manual: true });
    refreshCalcs();
    var last = document.querySelector('.cons:last-child'); if (last) last.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  $('#project').addEventListener('input', function (e) { state.project = e.target.value; save(); });
  $('#ocrLang').addEventListener('change', function (e) { state.ocrLang = e.target.value; save(); toast('OCR language: ' + e.target.selectedOptions[0].text); });
  $('#genF').addEventListener('change', function (e) { var v = Number(e.target.value); if (v > 0) state.settings.generationFactor = v; refreshCalcs(); });
  $('#ratio').addEventListener('change', function (e) { var v = Number(e.target.value); if (v > 0) state.settings.dcAcRatio = v; refreshCalcs(); });
  $('#cap').addEventListener('change', function (e) { state.settings.capAtSanctionedLoad = e.target.value === 'yes'; refreshCalcs(); });
  $('#resetBtn').addEventListener('click', function () {
    if (!confirm('Start a new project? This clears all bills and consumers in this browser.')) return;
    state = { project: '', settings: Object.assign({}, C.DEFAULTS), bills: [], consumers: [], ocrLang: state.ocrLang || 'eng+mar' };
    save(); renderAll();
  });
  $('#exportBtn').addEventListener('click', function () {
    if (!state.consumers.length) { toast('Upload bills or add a consumer first.'); return; }
    var btn = this; btn.disabled = true;
    window.BillExport.download(state).then(function (name) { toast('Saved ' + name); }).catch(function (e) { console.error(e); toast('Export failed: ' + e.message); }).then(function () { btn.disabled = false; });
  });
  $('#shareBtn').addEventListener('click', function () {
    var url = location.href.split('#')[0];
    var done = function () { toast('App link copied. Anyone with it can use the app; bills stay on their own device.'); };
    if (navigator.share && matchMedia('(pointer:coarse)').matches) navigator.share({ title: 'Bill Analysis Studio', url: url }).catch(function () { });
    else if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, function () { prompt('Copy this link:', url); });
    else prompt('Copy this link:', url);
  });

  // theme
  function setTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    $('#themeBtn use').setAttribute('href', t === 'light' ? '#i-moon' : '#i-sun');
    try { localStorage.setItem(STORE + ':theme', t); } catch (e) { }
  }
  $('#themeBtn').addEventListener('click', function () { setTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light'); renderAll(); });

  // upload
  var drop = $('#drop'), input = $('#file');
  drop.addEventListener('click', function () { input.click(); });
  drop.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  input.addEventListener('change', function () { handleFiles(input.files); input.value = ''; });
  ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { handleFiles(e.dataTransfer.files); });

  // boot
  var savedTheme = null; try { savedTheme = localStorage.getItem(STORE + ':theme'); } catch (e) { }
  setTheme(savedTheme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'));
  load();
  renderAll();
  window.__BAS = { state: function () { return state; }, handleFiles: handleFiles };
})();
