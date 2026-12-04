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

  var DEFAULTS = { generationFactor: 112, dcAcRatio: 1.2, capAtSanctionedLoad: true, bufferPct: 10 };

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


  /* ------------------------------------------------------------------ Marathi / Hindi (Devanagari) support */
  // Devanagari digits → ASCII, strip zero-width joiners, fix legacy vowel sign forms.
  function normToken(s) {
    s = String(s == null ? '' : s);
    if (s.normalize) s = s.normalize('NFC');
    return s.replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\u0906\u0945/g, '\u0911').replace(/\u0905\u0945/g, '\u0972')
      .replace(/[\u0966-\u096F]/g, function (d) { return String(d.charCodeAt(0) - 0x0966); });
  }
  /* ---- Legacy "DVB-TTYogesh" Marathi font (used on MSEDCL / Mahavitaran bills).
   * Its text layer comes out as Latin-1 gibberish ("¬îèîÙ´ø ´èøËîîëë´ø" = ग्राहक क्रमांक) because each glyph sits on a
   * Latin-1 code. The table below was built from real MSEDCL bills; decodeYogesh() rebuilds Unicode Marathi from it,
   * including the visual-order quirks (ि written before the letter, reph ì after it). ASCII text passes through. */
  var YG_HALF = { '¬': 'ग', 'Æ': 'न', 'É': 'ब', 'Ë': 'म', 'Ò': 'व', '²': 'ज', 'Ê': 'भ', 'Ö': 'स', 'Ç': 'प', 'Ì': 'य', 'Ñ': 'ल', '°': 'च',
    'º': 'ण', 'Å': 'ध', 'ª': 'ख', '»': 'त', 'Ó': 'श', 'Õ': 'ष', 'à': 'क्ष', '±': 'छ', '®': 'घ', '¾': 'थ', '¼': 'त्त', '½': 'त्र', 'Ä': 'द्व',
    'Ã': 'द्य', 'Î': 'ऱ', '©': 'क', 'Ô': 'श', 'Ú': 'फ', 'Û': 'झ', '³': 'झ', '¯': 'ञ' };
  var YG_FULL = { 'Ï': 'र', 'Ù': 'ह', '¿': 'द', '¶': 'ट', '¸': 'ड', '·': 'ठ', '¹': 'ढ', 'ß': 'ळ', '´': 'क', 'Ø': 'ह्य', 'Á': 'द्व', '¨': 'ङ' };
  var YG_SIGN = { 'ó': 'ी', 'ú': 'े', 'û': 'ै', 'õ': 'ु', '÷': 'ू', 'ü': 'ं', 'ë': 'ं', 'ý': 'ॅ', 'ù': 'ृ', 'â': 'ु', 'ö': 'ृ' };
  var YG_VOWEL = { '¤': 'अ', '¥': 'इ', '¦': 'उ', '§': 'ए' };
  var YG_SKIP = /[øþæç]/;
  function decodeYogesh(s) {
    var out = [], syl = null, half = '', preI = false, chars = Array.from(String(s));
    function flush() { if (syl) out.push(syl.c + (syl.i ? 'ि' : '') + syl.m); syl = null; }
    function addSign(v) { if (!syl) return; if (v === 'ं' && /ं$/.test(syl.m)) return; syl.m += v; }
    for (var i = 0; i < chars.length; i++) {
      var ch = chars[i], nx = chars[i + 1];
      while (nx && YG_SKIP.test(nx) && chars[i + 2] === 'î' && YG_HALF[ch]) { i++; nx = chars[i + 1]; }
      if (YG_SKIP.test(ch)) continue;
      if (ch === 'ï' || ch === 'ð') { preI = true; continue; }
      if (YG_HALF[ch] || YG_FULL[ch]) {
        var full = !!YG_FULL[ch], val = YG_FULL[ch] || YG_HALF[ch];
        if (!full && nx === 'î') { full = true; i++; }
        if (ch === '©') full = false;                       // © is always the half form of क (रक्कम)
        if (!full) { half += val + '्'; continue; }
        flush(); syl = { c: half + val, m: '', i: preI }; half = ''; preI = false; continue;
      }
      if (YG_VOWEL[ch]) { flush(); syl = { c: YG_VOWEL[ch], m: '', i: false }; continue; }
      if (ch === 'Ð') { flush(); syl = { c: 'र', m: 'ु', i: false }; continue; }
      if (ch === 'î') {
        if (syl && syl.c === 'अ' && !syl.m) { syl.c = 'आ'; continue; }
        if (syl && syl.c === 'आ' && nx === 'ý') { syl.c = 'ऑ'; i++; continue; }
        if (syl && !syl.m && (nx === 'ú' || nx === 'û')) { syl.m = nx === 'ú' ? 'ो' : 'ौ'; i++; continue; }
        if (syl && !syl.m) { syl.m = 'ा'; continue; }
        continue;
      }
      if (ch === 'è') { if (syl) syl.c += '्र'; continue; }
      if (ch === 'ì') {                                    // reph: र् belongs before the letter it is drawn over
        if (syl && syl.c === 'इ') { syl.c = 'ई'; continue; }
        if (syl) syl.c = 'र्' + syl.c; continue;
      }
      if (YG_SIGN[ch]) { addSign(YG_SIGN[ch]); continue; }
      flush();
      if (half) { out.push(half.replace(/्$/, '')); half = ''; }
      preI = false;
      out.push(ch);
    }
    flush(); if (half) out.push(half.replace(/्$/, ''));
    return out.join('');
  }
  /** True when a document's text is in the DVB-TTYogesh legacy encoding (lots of 'î' stems among Latin-1 letters). */
  function isYogesh(text) {
    var t = String(text), stems = (t.match(/î/g) || []).length, lat1 = (t.match(/[¡-ÿ]/g) || []).length;
    return stems >= 12 && stems / Math.max(lat1, 1) > 0.18;
  }

  var DV = '\\u0900-\\u097F';
  /* Real Marathi PDFs often lose glyphs: conjuncts (ग्र, प्र) and the pre-base sign ि come out as U+0000, reph (र्) vanishes,
   * and words get split by stray spaces ("ऑक् टो"). fz() turns a Devanagari pattern into a tolerant one:
   * vowel signs are optional, letters joined by a virama may be missing or lost (U+0000); standalone letters must match,
   * and up to two spaces / lost glyphs may sit between letters. */
  function fz(src) {
    var out = '', chars = Array.from(src), prevVirama = false;
    for (var i = 0; i < chars.length; i++) {
      var c = chars[i], code = c.charCodeAt(0);
      if (code < 0x0900 || code > 0x097F) { out += c; prevVirama = false; continue; }
      var isVirama = code === 0x094D;
      var isSign = (code <= 0x0903) || (code >= 0x093A && code <= 0x094F && code !== 0x093D) || (code >= 0x0951 && code <= 0x0957) || code === 0x0962 || code === 0x0963;
      if (isVirama) { out += '(?:\u094D|\u0000)?[ ]{0,2}'; prevVirama = true; }
      else if (isSign) out += c === '\u0941' || c === '\u0942' ? '[\u0941\u0942\u0000]?' : c === '\u093F' || c === '\u0940' ? '[\u093F\u0940\u0000]?' : '(?:' + c + '|\u0000)?';
      else {
        var nextVirama = chars[i + 1] === '\u094D';
        // a letter inside a conjunct may be missing or lost (U+0000); a standalone letter must be present
        out += '[ \u0000]{0,2}' + (prevVirama || nextVirama ? '(?:' + c + '|\u0000)?' : c);
        prevVirama = false;
      }
    }
    return out;
  }
  var DV_LETTER = /[\u0904-\u0939\u0958-\u0961\u0972-\u097F]/;
  function dvLetters(s) { return Array.from(s).filter(function (c) { return DV_LETTER.test(c) || c === '\u0000'; }).length; } // a lost glyph (U+0000) counts as a letter
  /** Fewest Devanagari letters any expansion of a pattern can have (optional groups count as 0). */
  function minLetters(p) {
    var i = 0;
    function seq() {
      var br = [0];
      while (i < p.length) {
        var c = p[i];
        if (c === '\\') { i += 2; continue; }
        if (c === '[') { while (i < p.length && p[i] !== ']') i++; i++; continue; }
        if (c === '(') { i++; if (p[i] === '?') i += 2; var n = seq(); if (p[i] === '?' || p[i] === '*') i++; else br[br.length - 1] += n; continue; }
        if (c === ')') { i++; return Math.min.apply(null, br); }
        if (c === '|') { br.push(0); i++; continue; }
        if (DV_LETTER.test(c)) br[br.length - 1]++;
        i++;
      }
      return Math.min.apply(null, br);
    }
    return seq();
  }
  function splitTop(src) {
    var out = [], depth = 0, cur = '';
    for (var i = 0; i < src.length; i++) {
      var c = src[i];
      if (c === '\\') { cur += c + src[i + 1]; i++; continue; }
      if (c === '(') depth++; if (c === ')') depth--;
      if (c === '|' && !depth) { out.push(cur); cur = ''; continue; }
      cur += c;
    }
    out.push(cur); return out;
  }
  /* Each alternative is a capture group so a match can be checked against the letters it needs: since conjunct letters are
   * optional, "प्रवर्ग" could otherwise shrink to a bare "व" (the Marathi word "and"). A match must keep half the letters. */
  function W(src) {
    var alts = splitTop(src);
    var re = new RegExp('(?<![' + DV + '])(?:' + alts.map(function (a) { return '(' + fz(a) + ')'; }).join('|') + ')(?![' + DV + '])', 'g');
    re._min = alts.map(function (a) { return Math.max(1, Math.ceil(minLetters(a) * 0.6)); });
    re._alts = alts.map(function (a) { return new RegExp('(?:' + fz(a) + ')(?![' + DV + '])', 'y'); });
    return re;
  }
  // Ordered: longer / more specific phrases first. Every rule maps Marathi (and common Hindi) wording onto the
  // English wording the parser already understands, so one set of rules serves every language.
  var LOCAL_RULES = [
    [W('महावितरण|महाराष्ट्र\\s*राज्य\\s*विद्युत\\s*वितरण(?:\\s*कंपनी)?(?:\\s*मर्यादित)?'), 'MSEDCL Mahavitaran'],
    [W('बेस्ट\\s*उपक्रम'), 'BEST Undertaking'],
    [W('टाटा\\s*पॉवर'), 'Tata Power'],
    [W('अदानी\\s*इलेक्ट्रिसिटी'), 'Adani Electricity'],
    [W('ग्राहक(?:ाचा)?\\s*(?:क्रमांक|क्र\\.?|नंबर|नं\\.?)|उपभोक्ता\\s*(?:संख्या|क्रमांक|सं\\.?|नंबर)'), 'Consumer No'],
    [W('खाते\\s*क्रमांक|खाता\\s*(?:संख्या|क्रमांक|नंबर)'), 'Account No'],
    [W('मीटर\\s*(?:क्रमांक|क्र\\.?|नंबर|संख्या)'), 'Meter No'],
    [W('मंजूर\\s*(?:वीज\\s*)?(?:भार|लोड)|स्वीकृत\\s*(?:भार|लोड)|संस्वीकृत\\s*भार'), 'Sanctioned Load'],
    [W('जोडलेला\\s*भार|जोड\\s*भार|संयोजित\\s*भार|जुड़ा\\s*भार'), 'Connected Load'],
    [W('करार\\s*मागणी|अनुबंधित\\s*मांग|संविदा\\s*मांग'), 'Contract Demand'],
    [W('के\\.?\\s*व्ही\\.?\\s*ए\\.?|केव्हीए'), 'KVA'],
    [W('कि\\.?\\s*वॅ\\.?|किलोवॅट|किलोवाट|कि\\.?\\s*वा\\.?'), 'KW'],
    [W('अश्वशक्ती|अश्वशक्ति|हॉर्स\\s*पॉवर'), 'HP'],
    [W('(?:बिलाचा|देयकाचा|बिल|देयक)\\s*(?:महिना|माह|मास)'), 'Bill Month'],
    [W('(?:बिलाची|देयकाची|बिल|देयक)\\s*(?:दिनांक|तारीख|दि\\.)'), 'Bill Date'],
    [W('देय\\s*(?:दिनांक|तारीख)|अंतिम\\s*तिथि'), 'Due Date'],
    [W('महिना|महीना|माह|मास'), 'Month'],
    [W('(?:चालू|मागील|पूर्वीचे|मागचे|वर्तमान|पिछला|पिछली)\\s*(?:रीडिंग|रिडिंग|वाचन|पठन)|रीडिंग|रिडिंग|पठन'), 'Reading'],
    [W('(?:चालू|एकूण|कुल)\\s*(?:वापर|खपत|उपभोग)|(?:वापरलेली|आकारलेली)\\s*(?:युनिट्स?|एकके)|आकारणी\\s*युनिट्स?'), 'Units Consumed'],
    [W('वापर|युनिट्स?|युनिटस|यूनिट|एकके|एकक|खपत|उपभोग'), 'Units'],
    [W('(?:बिलाची\\s*)?रक्कम|देय\\s*रक्कम|राशि|रुपये|रु\\.?'), 'Amount'],
    [W('(?:ग्राहकाचे\\s*)?नाव|उपभोक्ता\\s*का\\s*नाम|नाम'), 'Name'],
    [W('दर\\s*संकेत|दरसंकेत|वर्गवारी|प्रवर्ग|श्रेणी|टॅरिफ|टैरिफ|वापराचा\\s*प्रकार|उपयोग\\s*प्रकार'), 'Tariff'],
    [W('बिगर\\s*घरगुती|अनिवासी|गैर\\s*घरेलू|अघरेलू'), 'Non-Domestic'],
    [W('घरगुती|निवासी|रहिवासी|घरेलू|आवासीय'), 'Residential'],
    [W('वाणिज्यिक|वाणिज्य|व्यावसायिक|व्यवसायिक|व्यापारी'), 'Commercial'],
    [W('औद्योगिक'), 'Industrial'],
    [W('कृषी|कृषि|शेती'), 'Agricultural'],
    [W('सार्वजनिक\\s*(?:सेवा|पाणीपुरवठा|पाणी\\s*पुरवठा)|पथदिवे'), 'Public Service'],
    [W('सामायिक|सामाईक|कॉमन'), 'Common Area'],
    [W('नंबर'), 'No'],                                   // "number": keeps it from being read as नोव्हेंबर
    [W('जानेवारी|जान्युआरी|जनवरी|जाने\\.?'), 'Jan'],
    [W('फेब्रुवारी|फेब्रुअरी|फ़रवरी|फरवरी|फेब्रु\\.?'), 'Feb'],
    [W('मार्च'), 'Mar'],
    [W('एप्रिल|अप्रैल|एप्रि\\.?'), 'Apr'],
    [W('मे|मई'), 'May'],
    [W('जून'), 'Jun'],
    [W('जुलै|जुलाई'), 'Jul'],
    [W('ऑगस्ट|ऑगस्त|अगस्त|ऑग\\.?'), 'Aug'],
    [W('सप्टेंबर|सितंबर|सितम्बर|सप्टें\\.?|सप्टे\\.?'), 'Sep'],
    [W('ऑक्टोबर|ऑक्टोंबर|अक्टूबर|अक्तूबर|ऑक्टो\\.?'), 'Oct'],
    [W('नोव्हेंबर|नवंबर|नवम्बर|नोव्हें\\.?|नोव्हे\\.?'), 'Nov'],
    [W('डिसेंबर|दिसंबर|दिसम्बर|डिसें\\.?|डिसे\\.?'), 'Dec']
  ];
  var HAS_DV = /[\u0900-\u097F]/;

  // Replace inside a built line while keeping every character's x position (needed for column matching).
  function replaceInLine(ln, re, repl) {
    var text = ln.text, out = '', xs = [], last = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      if (!m[0].length) { re.lastIndex++; continue; }
      if (re._min) {
        var g = 1; while (g < m.length && m[g] === undefined) g++;
        if (dvLetters(m[0]) < (re._min[g - 1] || 1)) {
          // too few letters for that alternative: try the others at the same spot ("ऑग" is ऑग., not a shrunken ऑगस्ट)
          var good = null;
          re._alts.forEach(function (ar, j) { ar.lastIndex = m.index; var mm = ar.exec(text); if (mm && mm[0].length && dvLetters(mm[0]) >= re._min[j] && (!good || mm[0].length > good.length)) good = mm[0]; });
          if (!good) { re.lastIndex = m.index + 1; continue; }
          m = { 0: good, index: m.index }; re.lastIndex = m.index + good.length;
        }
      }
      out += text.slice(last, m.index); Array.prototype.push.apply(xs, ln.xs.slice(last, m.index));
      var x0 = ln.xs[m.index], x1 = ln.xs[m.index + m[0].length - 1];
      var r = repl;
      // keep a word gap when the replacement would glue onto an ASCII letter or digit
      if (r && /[A-Za-z0-9]$/.test(out)) r = ' ' + r;
      if (r && /^[A-Za-z]/.test(text.slice(m.index + m[0].length))) r = r + ' ';
      for (var i = 0; i < r.length; i++) xs.push(r.length > 1 ? x0 + (x1 - x0) * i / (r.length - 1) : (x0 + x1) / 2);
      out += r; last = m.index + m[0].length;
    }
    if (!last) return false;
    out += text.slice(last); Array.prototype.push.apply(xs, ln.xs.slice(last));
    ln.text = out; ln.xs = xs; return true;
  }

  function localizeLine(ln) {
    var hit = false;
    if (HAS_DV.test(ln.text)) for (var i = 0; i < LOCAL_RULES.length; i++) if (replaceInLine(ln, LOCAL_RULES[i][0], LOCAL_RULES[i][1])) hit = true;
    replaceInLine(ln, /[\u0000\uFFFD]+/g, ''); // drop lost-glyph markers left over
    return hit;
  }

  function detectLanguage(rawText) {
    var dv = (rawText.match(/[\u0900-\u097F]/g) || []).length, lat = (rawText.match(/[A-Za-z]/g) || []).length;
    if (!dv) return 'English';
    if (/[\u0933\u0931]|आहे|आणि|करावे|ग्राहक|महावितरण|देयक|वापर/.test(rawText)) return dv > lat ? 'Marathi' : 'Marathi + English';
    return dv > lat ? 'Hindi' : 'Hindi + English';
  }

  // PDFs made with old non-Unicode Marathi fonts (Shivaji, Kruti Dev…) come out as Latin-1 gibberish.
  function looksGarbled(rawText) {
    var t = rawText.replace(/\s/g, ''); if (t.length < 40) return false;
    var odd = (t.match(/[\u00C0-\u00FF\u0152-\u02FF]/g) || []).length;
    return odd / t.length > 0.06;
  }

  function quality(p) { return (p.months ? p.months.length : 0) * 2 + (p.consumerId ? 6 : 0) + (p.sanctionedLoad != null ? 2 : 0); }

  /* ------------------------------------------------------------------ line building */
  /** items: [{str, x, y, w, h, page}] with y measured from the top of the page. */
  function buildLines(items) {
    var pages = {};
    items.forEach(function (it) {
      if (!it || !it.str) return;
      var str = normToken(it.str); if (!str.trim()) return;
      it = Object.assign({}, it, { str: str });
      var p = it.page || 1, list = (pages[p] = pages[p] || []);
      // some PDFs draw bold text twice, a hair apart ("021524858549" over "02152485854"): keep one copy
      for (var k = 0; k < list.length; k++) {
        var o = list[k], a = o.str.trim(), b = str.trim();
        if (Math.abs(o.x - it.x) < 3 && Math.abs(o.y - it.y) < 3 && (a.indexOf(b) === 0 || b.indexOf(a) === 0)) { if (b.length > a.length) list[k] = it; return; }
      }
      list.push(it);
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
      ln.raw = text;
      localizeLine(ln);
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
    var reWord = new RegExp('(?<![A-Za-z0-9])' + MON_WORD + "[\\s\\-\\/'.,]{0,5}((?:19|20)\\d{2}|\\d{2})(?![0-9])", 'gi');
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

  /* Net-metered meters can export more than they import, so a month's net units can be negative.
   * Bills print that as -290, −290 (Unicode minus), (290) or 290 Cr. A minus only counts when it touches the digits
   * and does not follow a digit, so dates (05-11-2026), ranges (120–130) and spaced dashes ("Sep-26 – 874") stay positive. */
  var SIGN = '[\\-\\u2212\\u2013]';
  var CREDIT_AFTER = /^\s*(?:cr\b\.?|credit\b|exp(?:ort)?\b)/i;
  function signedValue(text, s, e, sign, digits) {
    var v = num(digits);
    if (sign) return -v;
    if (text.charAt(s - 1) === '(' && text.charAt(e) === ')') return -v;
    if (CREDIT_AFTER.test(text.slice(e, e + 8))) return -v;
    return v;
  }

  function findNumbers(ln, months) {
    var out = [], text = ln.text, m;
    var re = new RegExp('(?<![A-Za-z0-9.\\/:\\-\\u2212\\u2013])(' + SIGN + ')?(\\d{1,3}(?:,\\d{2,3})+|\\d+)(\\.\\d+)?(?![A-Za-z0-9\\/:]|[\\-.]\\d)', 'g');
    while ((m = re.exec(text))) {
      var s = m.index, e = s + m[0].length;
      if (months && months.some(function (mo) { return s < mo.end && e > mo.start; })) continue;
      var sp = spanX(ln, s, e);
      var tok = null;
      for (var ti = 0; ti < (ln.toks || []).length; ti++) { var t = ln.toks[ti]; if (sp.cx >= t.x - 1 && sp.cx <= t.x + (t.w || 0) + 1) { tok = t; break; } }
      out.push({ v: signedValue(text, s, e, m[1], m[2] + (m[3] || '')), raw: m[0], start: s, end: e, cx: sp.cx, x0: sp.x0, x1: sp.x1, unsure: !!(tok && tok.unsure) });
    }
    return out;
  }

  function plausibleUnits(v) { return isFinite(v) && v >= -2000000 && v <= 2000000; }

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
      var kl = Object.keys(keys).sort();
      // a 2-row "this month vs same month last year" box (MSEDCL वीज वापर: Nov-2025 839 / Nov-2026 895)
      var yoy = kl.length === 2 && monthIndex(kl[1]) - monthIndex(kl[0]) === 12;
      if (kl.length < 3 && !yoy) return;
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
        if (yoy) { method = 'same month last year'; pick = r.seg[r.seg.length - 1]; }
        if (pick && plausibleUnits(pick.v)) found.push({ key: r.key, units: pick.v, unsure: pick.unsure, method: method, line: r.line, score: yoy ? 1 : method === 'row+header' ? 3 : 2 });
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
        if (best.map[k]) found.push({ key: mo.key, units: best.map[k].v, unsure: best.map[k].unsure, method: 'column', line: best.line, score: 4 });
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
        if (best) found.push({ key: mo.key, units: best.n.v, unsure: best.n.unsure, method: 'chart', line: best.line, score: 1 });
      });
    });
    return found;
  }

  /* ------------------------------------------------------------------ field extraction */
  /** Every labelled consumer-number candidate on these lines, best first (ties keep page order). */
  function findConsumerIds(lines) {
    var all = [];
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
          all.push({ value: val, score: score, label: m[0].trim(), line: i });
        }
      });
    });
    return all.map(function (x, k) { x._k = k; return x; }).sort(function (a, b) { return b.score - a.score || a._k - b._k; });
  }
  function findConsumerId(lines) { var all = findConsumerIds(lines); return all.length ? all[0] : null; }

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
    var m = /(?:consumer\s*name|name\s*of\s*(?:the\s*)?consumer|customer\s*name|(?<!beneficiary\s{0,3}|bank\s{0,3}|branch\s{0,3})\bname)\s*[:\-]\s*([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F .&\/,'()\-]{2,70})/i.exec(text);
    if (!m) return '';
    return m[1].split(/\s{2,}|(?:address|consumer\s*no|bill\s*(?:month|date|no|period)|ca\s*no|account\s*no|tariff|meter\s*no|sanction)/i)[0].trim().replace(/[,\-]+$/, '').trim();
  }

  /** Bills like MSEDCL print the name without a label, on the line under the consumer number. */
  function nameBelowId(lines, idInfo) {
    if (!idInfo || idInfo.line == null) return '';
    var base = lines[idInfo.line];
    for (var j = idInfo.line + 1; j <= Math.min(lines.length - 1, idInfo.line + 3); j++) {
      if (lines[j].page !== base.page) break;
      var seg = lines[j].text.split(/\s{2,}/)[0].trim();
      if (/\d/.test(seg) || /\b(bill|date|amount|due|address|tariff|units?|reading|meter|load|consumer|mobile|email)\b/i.test(seg)) continue;
      if (/^[A-Z][A-Z .&'\/,()\-]{3,60}$/.test(seg) && /[A-Z]{2,}\s+[A-Z]{2,}|[A-Z]{5,}/.test(seg)) { idInfo.nameLine = j; return seg.replace(/[,\-]+$/, '').trim(); }
    }
    return '';
  }
  /** First part of the address under the name ("A6/WATERPUMP; LOKNAGRI; …" → "A6/WATERPUMP"): tells apart meters of one owner. */
  function siteTag(lines, idInfo) {
    if (!idInfo || idInfo.nameLine == null || !lines[idInfo.nameLine + 1]) return '';
    var seg = lines[idInfo.nameLine + 1].text.split(/\s{2,}/)[0].split(/[;,]/)[0].trim();
    return seg.length >= 2 && seg.length <= 30 && !/\b(bill|date|amount|due|units?)\b/i.test(seg) ? seg : '';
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

  var CUR_UNITS_LABEL = '(units?\\s*(?:consumed|billed)|billed\\s*units|net\\s*(?:billed\\s*)?units|total\\s*(?:consumption|units)|consumption\\s*\\(?\\s*(?:kwh|units)\\s*\\)?|current\\s*consumption|units\\s*\\(\\s*kwh\\s*\\))';
  function findCurrentUnits(text, lines) {
    // groups: 2 = minus touching the digits, 3 = "(", 4+5 = the number, 6 = ")". A spaced dash ("Units - 290") is a separator.
    var re = new RegExp(CUR_UNITS_LABEL + '[ \\t:.=]*(?:' + SIGN + '\\s+)?(' + SIGN + '(?=\\d))?(\\()?(\\d{1,3}(?:,\\d{2,3})+|\\d+)(\\.\\d+)?(?![\\d\\/\\-])(\\))?', 'i');
    var m = re.exec(text);
    if (m) {
      var v = num(m[4] + (m[5] || ''));
      var neg = !!m[2] || (!!m[3] && !!m[6]) || CREDIT_AFTER.test(text.slice(m.index + m[0].length, m.index + m[0].length + 8));
      return neg ? -v : v;
    }
    // a readings table: the label heads a column and the value sits underneath (MSEDCL "एकूण वापर")
    var lre = new RegExp(CUR_UNITS_LABEL, 'gi');
    for (var i = 0; lines && i < lines.length; i++) {
      lre.lastIndex = 0; var lm;
      while ((lm = lre.exec(lines[i].text))) {
        var sx = spanX(lines[i], lm.index, lm.index + lm[0].length), best = null;
        for (var j = i + 1; j <= Math.min(lines.length - 1, i + 2) && best == null; j++) {
          if (lines[j].page !== lines[i].page) break;
          lines[j].toks.forEach(function (t) {
            var cx = t.x + (t.w || 0) / 2;
            var ts = t.str.trim(), tm = /^([\-−–])?\(?(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)\)?(\s*cr\.?)?$/i.exec(ts);
            if (best == null && tm && cx > sx.x0 - 20 && cx < sx.x1 + 20) best = (tm[1] || /^\(.*\)$/.test(ts) || tm[3] ? -1 : 1) * num(tm[2]);
          });
        }
        if (best != null) return best;
      }
    }
    return null;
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
    var legacy = isYogesh(items.map(function (i) { return i && i.str ? i.str : ''; }).join(' '));
    if (legacy) items = items.map(function (i) { return i && i.str && /[\u00A1-\u00FF]/.test(i.str) ? Object.assign({}, i, { str: decodeYogesh(i.str) }) : i; });
    var lines = buildLines(items);
    var text = lines.map(function (l) { return l.text; }).join('\n');
    var rawText = lines.map(function (l) { return l.raw; }).join('\n');
    var ctx = lines.map(function (ln) { var mo = findMonths(ln, refYear); return { months: mo, nums: findNumbers(ln, mo) }; });

    var cand = [].concat(columnStrategy(lines, ctx), rowStrategy(lines, ctx, refYear));
    if (cand.length < 3) cand = cand.concat(chartStrategy(lines, ctx));

    var maxIdx = today.getFullYear() * 12 + today.getMonth() + 1;
    var byKey = {};
    cand.forEach(function (c) {
      if (monthIndex(c.key) > maxIdx) return;
      var cur = byKey[c.key];
      if (!cur || c.score > cur.score) byKey[c.key] = { key: c.key, units: c.units, unsure: !!c.unsure, method: c.method, score: c.score, alt: cur ? (cur.alt || []).concat([cur.units]) : [] };
      else if (cur.units !== c.units) cur.alt.push(c.units);
    });

    var warnings = [];
    var billMonth = findBillMonth(lines, refYear);
    var cu = findCurrentUnits(text, lines);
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
      return { key: k, units: b.units, unsure: !!b.unsure, method: b.method, alt: (b.alt || []).filter(function (a, i, arr) { return a !== b.units && arr.indexOf(a) === i; }) };
    });

    var idInfo = findConsumerId(lines) || guessConsumerId(text);
    var load = findSanctionedLoad(text);
    var cat = findCategory(lines, text);
    var billDate = findBillDate(text, refYear);

    if (!idInfo) warnings.push('Consumer number not found — please type it in.');
    else if (idInfo.guessed) warnings.push('Consumer number ' + idInfo.value + ' was guessed (label unreadable) — please confirm.');
    var fl = flagUnusual(months);
    months.forEach(function (m) { if (fl[m.key]) m.unusual = true; });
    var unsure = months.filter(function (m) { return m.unsure; }).map(function (m) { return monthLabel(m.key); });
    var odd = months.filter(function (m) { return m.unusual; }).map(function (m) { return monthLabel(m.key) + ' (' + m.units + ')'; });
    if (unsure.length) warnings.push('OCR unsure of units for ' + unsure.join(', ') + ' — check against the bill.');
    if (odd.length) warnings.push('Unusual value for ' + odd.join(', ') + ' — far from this meter\'s normal level, possibly misread.');
    var neg = months.filter(function (m) { return m.units < 0; }).map(function (m) { return monthLabel(m.key) + ' (' + m.units + ')'; });
    if (neg.length) warnings.push('Net export (negative units) for ' + neg.join(', ') + ' — kept negative in the average; check the sign on the bill.');
    if (!load) warnings.push('Sanctioned load not found.');
    if (months.length === 0) warnings.push('No month-wise units found.');
    else if (months.length < 6) warnings.push('Only ' + months.length + ' month(s) of history found — check the bill.');
    if (load && load.note) warnings.push('Sanctioned load: ' + load.note + '.');
    months.forEach(function (m) { if (m.units === 0) warnings.push(monthLabel(m.key) + ' shows 0 units.'); });

    return {
      consumerId: idInfo ? idInfo.value : '',
      idLabel: idInfo ? idInfo.label : '',
      idGuessed: !!(idInfo && idInfo.guessed),
      source: opts.source || 'text',
      name: cleanName(findName(text) || nameBelowId(lines, idInfo), opts.source),
      site: siteTag(lines, idInfo),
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
      text: rawText,
      normalizedText: text,
      language: detectLanguage(rawText),
      garbled: looksGarbled(rawText),
      legacyFont: legacy ? 'DVB-TTYogesh (decoded)' : '',
      lineCount: lines.length
    };
  }



  /* ------------------------------------------------------------------ bar-chart history (graph on the bill) */
  /* Several DISCOMs (MSEDCL among them) print the 12-month history only as a bar chart, often drawn as shapes so the PDF
   * has no text for it. The browser renders the page, detectBars() finds the bars in the pixels, OCR reads each bar's
   * label, and readBarChart() turns that into months: the label gives month/year/units, and the bar lengths give an
   * independent check of every number (and an estimate when a label is cut off, e.g. "ऑक्टोबर-2026..."). */

  /** rgba: Uint8ClampedArray (canvas ImageData), w×h. Returns bar charts: [{orientation:'h'|'v', base, bars:[{x0,x1,y0,y1,len,empty}]}] */
  function detectBars(rgba, w, h, opts) {
    opts = opts || {};
    var minRun = opts.minRun || 6, minThick = opts.minThick || 6;
    function sat(i) { var r = rgba[i], g = rgba[i + 1], b = rgba[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx >= 90 && mx - mn >= 70; }
    function close(i, c) { return Math.abs(rgba[i] - c[0]) + Math.abs(rgba[i + 1] - c[1]) + Math.abs(rgba[i + 2] - c[2]) <= 60; }
    var open = [], rects = [];
    for (var y = 0; y < h; y++) {
      var runs = [], x = 0;
      while (x < w) {
        var i = (y * w + x) * 4;
        if (!sat(i)) { x++; continue; }
        var c = [rgba[i], rgba[i + 1], rgba[i + 2]], x0 = x;
        while (x < w && sat((y * w + x) * 4) && close((y * w + x) * 4, c)) x++;
        if (x - x0 >= minRun) runs.push({ x0: x0, x1: x - 1, c: c });
      }
      var next = [];
      runs.forEach(function (r) {
        var hit = null;
        for (var k = 0; k < open.length; k++) { var o = open[k]; if (!o.used && Math.abs(o.x0 - r.x0) <= 2 && Math.abs(o.x1 - r.x1) <= 2 && Math.abs(o.c[0] - r.c[0]) + Math.abs(o.c[1] - r.c[1]) + Math.abs(o.c[2] - r.c[2]) <= 60) { hit = o; break; } }
        if (hit) { hit.used = true; hit.y1 = y; hit.x0 = Math.min(hit.x0, r.x0); hit.x1 = Math.max(hit.x1, r.x1); next.push(hit); }
        else next.push({ x0: r.x0, x1: r.x1, y0: y, y1: y, c: r.c, used: true });
      });
      open.forEach(function (o) { if (!o.used) rects.push(o); });
      next.forEach(function (o) { o.used = false; });
      open = next;
    }
    rects = rects.concat(open).filter(function (r) { var rh = r.y1 - r.y0 + 1, rw = r.x1 - r.x0 + 1; return (rh >= minThick && rw >= 2) || (rw >= minThick && rh >= 2); });
    var charts = [];
    function sameColor(a, b) { return Math.abs(a.c[0] - b.c[0]) + Math.abs(a.c[1] - b.c[1]) + Math.abs(a.c[2] - b.c[2]) <= 60; }
    function group(keyFn, thickFn, posFn, orientation) {
      var used = {};
      rects.forEach(function (r, i) {
        if (used[i]) return;
        if (thickFn(r) < minThick) return;
        var g = rects.filter(function (q, j) { return !used[j] && thickFn(q) >= minThick && sameColor(q, r) && Math.abs(keyFn(q) - keyFn(r)) <= 3; });
        if (g.length < 4) return;
        var th = g.map(thickFn), mt = median(th);
        g = g.filter(function (q) { var t = thickFn(q); return t >= mt * 0.7 && t <= mt * 1.4; });
        if (g.length < 4) return;
        g.sort(function (a, b) { return posFn(a) - posFn(b); });
        var gaps = []; for (var k = 1; k < g.length; k++) gaps.push(posFn(g[k]) - posFn(g[k - 1]));
        var pitch = median(gaps);
        if (pitch < mt) return;                                             // overlapping: not a bar series
        // fill missing slots (a 0-unit month has no visible bar) so the month order stays right
        var slots = [g[0]];
        for (var k2 = 1; k2 < g.length; k2++) {
          var miss = Math.round((posFn(g[k2]) - posFn(g[k2 - 1])) / pitch) - 1;
          if (miss > 3) break;
          for (var mm = 1; mm <= miss; mm++) {
            var p0 = posFn(g[k2 - 1]) + pitch * mm;
            slots.push(orientation === 'h' ? { x0: g[0].x0, x1: g[0].x0, y0: p0 - mt / 2, y1: p0 + mt / 2, empty: true } : { x0: p0 - mt / 2, x1: p0 + mt / 2, y0: g[0].y1, y1: g[0].y1, empty: true });
          }
          slots.push(g[k2]);
        }
        if (slots.filter(function (q) { return !q.empty; }).length < 4) return;
        var lens = g.map(function (q) { return orientation === 'h' ? q.x1 - q.x0 + 1 : q.y1 - q.y0 + 1; });
        if (median(lens) < (opts.minLen || 20)) return;
        rects.forEach(function (q, j) { if (g.indexOf(q) >= 0) used[j] = true; });
        var base = orientation === 'h' ? Math.min.apply(null, g.map(function (q) { return q.x0; })) : Math.max.apply(null, g.map(function (q) { return q.y1; }));
        charts.push({
          orientation: orientation, base: base, pitch: pitch, thick: mt, color: r.c,
          bars: slots.map(function (q) { return { x0: q.x0, x1: q.x1, y0: q.y0, y1: q.y1, empty: !!q.empty, len: q.empty ? 0 : orientation === 'h' ? q.x1 - base + 1 : base - q.y0 + 1 }; })
        });
      });
    }
    group(function (q) { return q.x0; }, function (q) { return q.y1 - q.y0 + 1; }, function (q) { return (q.y0 + q.y1) / 2; }, 'h');
    group(function (q) { return q.y1; }, function (q) { return q.x1 - q.x0 + 1; }, function (q) { return (q.x0 + q.x1) / 2; }, 'v');
    return charts;
  }

  /** Reads one bar's OCR'd label ("सप्टेंबर-2026 874", "Sep-26 874", "874") into {key, year, value}. */
  function parseBarLabel(text, refYear) {
    var ln = buildLines(textToItems(String(text || '').replace(/\n/g, ' ')))[0];
    if (!ln) return {};
    var months = findMonths(ln, refYear);
    var t = ln.text, out = {};
    if (months.length) out.key = months[0].key;
    var ym = /(?:^|[^\d])(20[1-3]\d)(?!\d)/.exec(t); if (ym) out.year = +ym[1];
    var nums = findNumbers(ln, months).filter(function (n) {
      if (/^20[1-3]\d$/.test(n.raw) && (!out.key || +n.raw === keyToParts(out.key).y) && out.year === +n.raw && t.slice(0, n.start).search(/[A-Za-zऀ-ॿ]/) >= 0 && !/\d\s*$/.test(t.slice(0, n.start).trim().slice(-1))) return false;
      return true;
    });
    // the year printed next to the month is not the units
    nums = nums.filter(function (n) { return !(out.year && n.v === out.year && /[-\/]\s*$/.test(t.slice(Math.max(0, n.start - 3), n.start))); });
    if (nums.length) { var last = nums[nums.length - 1]; if (/^\d{1,3}(?:,\d{2,3})+$|^\d{1,7}(?:\.\d+)?$/.test(last.raw)) out.value = last.v; }
    return out;
  }

  /** Axis tick labels ({pos, value}) → linear scale value = a + b·pos, keeping the model most ticks agree with (OCR slips drop out). */
  function fitTicks(ticks) {
    ticks = (ticks || []).filter(function (t) { return isFinite(t.value) && isFinite(t.pos); });
    if (ticks.length < 2) return null;
    var best = null;
    for (var i = 0; i < ticks.length; i++) for (var j = i + 1; j < ticks.length; j++) {
      var A = ticks[i], B = ticks[j]; if (Math.abs(B.pos - A.pos) < 3 || A.value === B.value) continue;
      var b = (B.value - A.value) / (B.pos - A.pos), a = A.value - b * A.pos;
      var span = Math.abs(b) * Math.abs(B.pos - A.pos);
      var inl = ticks.filter(function (t) { return Math.abs(a + b * t.pos - t.value) <= Math.max(1, span * 0.03); });
      if (!best || inl.length > best.inl.length) best = { a: a, b: b, inl: inl };
    }
    if (!best || best.inl.length < (ticks.length >= 4 ? 3 : 2)) return null;
    var n = best.inl.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
    best.inl.forEach(function (t) { sx += t.pos; sy += t.value; sxx += t.pos * t.pos; sxy += t.pos * t.value; });
    var d = n * sxx - sx * sx; if (!d) return { a: best.a, b: best.b, n: n };
    var bb = (n * sxy - sx * sy) / d; return { a: (sy - bb * sx) / n, b: bb, n: n };
  }

  /**
   * chart: {orientation, bars:[{len, end, text, empty}], ticks:[{pos, value}]}, opts: {billMonth, refYear}
   * (end = the bar's far edge in page pixels: right edge for horizontal bars, top edge for vertical ones)
   * → {months:[{key, units, unsure, method, alt}], notes:[]}
   */
  function readBarChart(chart, opts) {
    opts = opts || {};
    var refYear = opts.refYear || new Date().getFullYear(), notes = [];
    var bars = chart.bars.map(function (b) { var p = parseBarLabel(b.text, refYear); return { len: b.len || 0, empty: !!b.empty, key: p.key, year: p.year, value: p.value }; });
    var n = bars.length;
    // 1. scale: units per unit of bar length, from the bars whose label shows a number
    var pairs = bars.filter(function (b) { return b.value != null && b.value > 0 && b.len > 0; });
    var k = pairs.length >= 2 ? median(pairs.map(function (b) { return b.value / b.len; })) : null;
    if (k && pairs.length >= 3) {
      var dev = pairs.filter(function (b) { return Math.abs(b.value - k * b.len) > Math.max(10, 0.08 * b.value); }).length;
      if (dev > pairs.length / 2) { notes.push('Bar lengths do not match the printed numbers (axis may not start at 0): numbers used as printed.'); k = null; }
    }
    // no numbers on the bars (Adani-style charts): read the value axis instead
    var axis = !k ? fitTicks(chart.ticks) : null;
    if (axis) notes.push('No numbers printed on the bars: units read from the bar heights against the chart scale (approximate).');
    // 2. months: consecutive, in either direction; anchored by what the labels say, else by the bill month
    var bmI = opts.billMonth ? monthIndex(opts.billMonth) : null, cands = [];
    [-1, 1].forEach(function (d) {
      bars.forEach(function (b, i) { if (b.key) cands.push({ a: monthIndex(b.key) - d * i, d: d, src: 'label' }); });
      if (bmI != null) {
        if (d === -1) { cands.push({ a: bmI - 1, d: d, src: 'bill', bonus: 0.6 }); cands.push({ a: bmI, d: d, src: 'bill', bonus: 0.3 }); }
        else { cands.push({ a: bmI - n, d: d, src: 'bill', bonus: 0.5 }); cands.push({ a: bmI - n + 1, d: d, src: 'bill', bonus: 0.4 }); }
      }
    });
    var best = null, info = bars.some(function (b) { return b.key || b.year; });
    cands.forEach(function (c) {
      var sc = c.bonus || 0;
      if (chart.orientation === 'h' && c.d === -1) sc += 0.2;               // MSEDCL lists the latest month on top
      if (chart.orientation === 'v' && c.d === 1) sc += 0.2;                // column charts usually run old → new
      bars.forEach(function (b, i) {
        var idx = c.a + c.d * i;
        if (b.key) sc += monthIndex(b.key) === idx ? 3 : -3;
        if (b.year) sc += Math.floor(idx / 12) === b.year ? 1 : -1;
      });
      if (bmI != null && c.a + c.d * (n - 1) > bmI && c.a > bmI) sc -= 5;  // never after the bill month
      if (!best || sc > best.sc) best = Object.assign({ sc: sc }, c);
    });
    var labelled = bars.filter(function (b) { return b.key || b.year; }).length;
    // junk guard: a real history chart has several readable labels, or (labels unreadable) several numbers on one scale
    if (!best || (info && (best.sc <= 1 || labelled < Math.min(3, n))) || (!info && (bmI == null || ((pairs.length < 4 || !k) && !fitTicks(chart.ticks))))) return { months: [], notes: [], score: 0 };
    if (!info) notes.push('Month order assumed from the bill month (labels unreadable).');
    var months = [];
    bars.forEach(function (b, i) {
      var key = keyFromIndex(best.a + best.d * i);
      if (bmI != null && monthIndex(key) > bmI) return;
      var raw = chart.bars[i], est = k ? Math.round(k * b.len) : axis && raw.end != null ? Math.max(0, Math.round(axis.a + axis.b * raw.end)) : null, m = null;
      if (b.value != null) {
        m = { key: key, units: b.value, unsure: false, method: 'bar chart', alt: [] };
        if (est != null && Math.abs(b.value - est) > Math.max(10, 0.08 * Math.max(b.value, est))) { m.unsure = true; m.alt = [est]; }
        if (b.key && monthIndex(b.key) !== monthIndex(key)) m.unsure = true;
      } else if (est != null && (b.len > 0 || b.empty)) {
        m = { key: key, units: est, unsure: true, method: 'bar length (number not printed)', alt: [] };
        if (!axis) notes.push(monthLabel(key) + ': number not printed on the chart, estimated from the bar length as ' + est + '.');
      }
      if (m && plausibleUnits(m.units)) months.push(m);
    });
    return { months: months, notes: notes, scale: k, score: best.sc + months.length };
  }

  /** Adds chart months to a parsed bill (months already read from text win) and refreshes flags and warnings. */
  function addChartMonths(parsed, res) {
    if (!res || !res.months || !res.months.length) return parsed;
    var have = {}; parsed.months.forEach(function (m) { have[m.key] = m; });
    var added = 0;
    res.months.forEach(function (m) {
      var h = have[m.key];
      if (!h) { parsed.months.push(m); added++; }
      else if (h.units !== m.units && (h.alt || []).indexOf(m.units) < 0) (h.alt = h.alt || []).push(m.units);
    });
    parsed.months.sort(function (a, b) { return monthIndex(a.key) - monthIndex(b.key); });
    parsed.warnings = parsed.warnings.filter(function (w) { return !/^(Only \d+ month|No month-wise|OCR unsure|Unusual value|Bar chart|Estimated from the graph)/.test(w); });
    var fl = flagUnusual(parsed.months);
    parsed.months.forEach(function (m) { m.unusual = !!fl[m.key]; });
    monthWarnings(parsed.months).forEach(function (w) { parsed.warnings.push(w); });
    (res.notes || []).forEach(function (n) { parsed.warnings.push('Bar chart: ' + n); });
    parsed.cycle = detectCycle(parsed.months.map(function (m) { return m.key; }));
    parsed.chartMonths = added;
    return parsed;
  }

  function monthWarnings(months) {
    var w = [];
    var unsure = months.filter(function (m) { return m.unsure && !/bar length/.test(m.method || ''); }).map(function (m) { return monthLabel(m.key); });
    var est = months.filter(function (m) { return /bar length/.test(m.method || ''); }).map(function (m) { return monthLabel(m.key); });
    var odd = months.filter(function (m) { return m.unusual; }).map(function (m) { return monthLabel(m.key) + ' (' + m.units + ')'; });
    if (est.length > 2) w.push('Estimated from the graph (no number printed): ' + est.join(', ') + ' — check against the bill.');
    if (unsure.length) w.push('OCR unsure of units for ' + unsure.join(', ') + ' — check against the bill.');
    if (odd.length) w.push('Unusual value for ' + odd.join(', ') + ' — far from this meter\'s normal level, possibly misread.');
    if (months.length === 0) w.push('No month-wise units found.');
    else if (months.length < 6) w.push('Only ' + months.length + ' month(s) of history found — check the bill.');
    return w;
  }

  /** OCR'd Marathi names can pick up stray Latin fragments ("रॉयल ASS सोसायटी"): keep the dominant script only. */
  function cleanName(name, source) {
    if (!name || source !== 'ocr') return name;
    var words = name.split(/\s+/), dv = words.filter(function (w) { return HAS_DV.test(w); }).length;
    if (dv === 0 || dv === words.length) return name;
    var keepDv = dv >= words.length / 2;
    return words.filter(function (w) { return keepDv ? HAS_DV.test(w) || /^[^A-Za-z]*$/.test(w) : !HAS_DV.test(w); }).join(' ');
  }

  /** Months whose units sit far from the meter's normal level (median of non-zero months): likely misreads. */
  function flagUnusual(list) {
    var vals = list.map(function (m) { return Number(m.units); }).filter(function (v) { return isFinite(v) && v > 0; });
    var out = {};
    // a net-metered meter swings around zero by nature: its months are checked by sign instead ("net export")
    if (vals.length < 4 || list.some(function (m) { return Number(m.units) < 0; })) return out;
    var med = median(vals);
    list.forEach(function (m) { var v = Number(m.units); if (isFinite(v) && v > 0 && (v < med * 0.35 || v > med * 3)) out[m.key] = true; });
    return out;
  }

  /** When the consumer-number label is unreadable, take the 9–13 digit number that repeats most on the bill. */
  function guessConsumerId(text) {
    var re = /(?<![\d\-\/.,])(\d{9,13})(?![\d\-\/.,])/g, m, counts = {}, first = {};
    while ((m = re.exec(text))) {
      var before = text.slice(Math.max(0, m.index - 24), m.index);
      if (/meter|mobile|phone|tel|ph\.?|contact|gst|pan|receipt|txn|transaction|bill\s*no|invoice|ifsc|a\/c\s*no\s*of\s*bank|helpline|toll/i.test(before)) continue;
      counts[m[1]] = (counts[m[1]] || 0) + 1; if (first[m[1]] == null) first[m[1]] = m.index;
    }
    var keys = Object.keys(counts); if (!keys.length) return null;
    keys.sort(function (a, b) { return counts[b] - counts[a] || first[a] - first[b]; });
    return { value: keys[0], label: 'guessed', guessed: true, score: 0 };
  }

  /** Per-month review flags for a merged consumer: unsure (OCR passes disagreed), unusual (outlier), zero. */
  function monthFlags(c) {
    var keys = Object.keys(c.months || {}).filter(function (k) { return c.months[k].include; });
    var fl = flagUnusual(keys.map(function (k) { return { key: k, units: c.months[k].units }; }));
    var out = {};
    Object.keys(c.months || {}).forEach(function (k) {
      var m = c.months[k], f = [];
      if (m.unsure) f.push(/bar length/.test(m.method || '') ? 'estimated from graph' : 'OCR unsure');
      if (fl[k]) f.push('unusual');
      if (Number(m.units) === 0) f.push('0 units');
      if (Number(m.units) < 0) f.push('net export');
      if (f.length) out[k] = f;
    });
    return out;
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
      var src = p.source || 'text';
      if (!ex) { consumer.months[m.key] = { units: m.units, include: true, source: bill.id, recency: recency, method: m.method, srcType: src, unsure: !!m.unsure, conflicts: [] }; return; }
      if (ex.units === m.units) { if (ex.unsure && !m.unsure) ex.unsure = false; return; } // a second reading confirms it
      var exType = ex.srcType || 'text', take;
      if (src !== exType) take = src === 'text';                       // exact digital text beats OCR
      else if (recency !== (ex.recency || '')) take = recency > (ex.recency || ''); // newer bill wins
      else take = ex.unsure && !m.unsure;                              // same bill date: the surer reading wins
      if (take) {
        ex.conflicts.push({ units: ex.units, source: ex.source });
        ex.units = m.units; ex.source = bill.id; ex.recency = recency; ex.method = m.method; ex.srcType = src; ex.unsure = !!m.unsure;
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
    // Negative (net-export) months stay in the total, so they lower this meter's average. A meter that exports more
    // than it imports overall needs no more solar: its DC requirement is 0, never negative.
    var avg = used.length ? total / (used.length * cycle) : null;
    var dc = avg != null ? Math.max(0, avg / settings.generationFactor) : null;
    var load = c.sanctionedLoad != null && c.sanctionedLoad !== '' && isFinite(c.sanctionedLoad) ? Number(c.sanctionedLoad) : null;
    var capOn = settings.capAtSanctionedLoad && load != null;
    var rec = dc == null ? null : (capOn ? Math.min(dc, load) : dc);
    var ac = rec == null ? null : rec / settings.dcAcRatio;
    // contingency: the buffer is added to the DC requirement, and the sanctioned-load cap still applies after it
    var b = isFinite(settings.bufferPct) ? Math.max(0, Number(settings.bufferPct)) : DEFAULTS.bufferPct;
    var dcBuf = dc == null ? null : dc * (1 + b / 100);
    var recBuf = dcBuf == null ? null : (capOn ? Math.min(dcBuf, load) : dcBuf);
    var negMonths = used.filter(function (k) { return Number(c.months[k].units) < 0; });
    return {
      monthsUsed: used, count: used.length, total: total, cycle: cycle, avg: avg, dc: dc, load: load, rec: rec, ac: ac,
      capped: rec != null && dc != null && rec < dc, bufferPct: b, recBuf: recBuf, acBuf: recBuf == null ? null : recBuf / settings.dcAcRatio,
      bufferCapped: recBuf != null && dcBuf != null && recBuf < dcBuf - 1e-9, negMonths: negMonths, netExporter: avg != null && avg < 0
    };
  }

  /* ------------------------------------------------------------------ one PDF, several meters */
  /**
   * pages: [{ page, items }] in page order. Each Consumer No. is one meter, so a page showing a new Consumer No.
   * starts a new bill; pages with no Consumer No. (page 2 of a bill, a history page) stay with the bill before them,
   * and pages before the first Consumer No. join the first bill. Only labelled numbers split a PDF: guesses never do.
   * Returns [{ consumerId, pages: [pageNo…], multiIdPages: [pageNo…] }].
   */
  function pageConsumerIds(items) {
    var legacy = isYogesh(items.map(function (i) { return i && i.str ? i.str : ''; }).join(' '));
    if (legacy) items = items.map(function (i) { return i && i.str && /[¡-ÿ]/.test(i.str) ? Object.assign({}, i, { str: decodeYogesh(i.str) }) : i; });
    var lines = buildLines(items), all = findConsumerIds(lines);
    var best = all.length ? all[0] : null;
    var strong = {}; all.forEach(function (x) { if (x.score >= 9) strong[normId(x.value)] = 1; });
    return { best: best && best.score >= 7 ? best : null, distinct: Object.keys(strong) };
  }

  function segmentPages(pages) {
    var segs = [], cur = null;
    pages.forEach(function (pg) {
      var ids = pageConsumerIds(pg.items || []), id = ids.best ? normId(ids.best.value) : '';
      if (!cur || (id && cur.key && id !== cur.key)) { cur = { key: id, consumerId: ids.best ? ids.best.value : '', pages: [], multiIdPages: [] }; segs.push(cur); }
      else if (id && !cur.key) { cur.key = id; cur.consumerId = ids.best.value; }
      cur.pages.push(pg.page);
      if (ids.distinct.length > 1) cur.multiIdPages.push(pg.page);
    });
    return segs.map(function (s) { return { consumerId: s.consumerId, pages: s.pages, multiIdPages: s.multiIdPages }; });
  }

  /* ------------------------------------------------------------------ contingency checks across meters */
  function digitDiff(a, b) {
    if (a.length !== b.length) return Infinity;
    var d = 0; for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
    return d;
  }
  /**
   * Edge cases that would silently skew the society total. Returns { consumerIndex: [message…] }:
   *  - two Consumer Nos. one digit apart when either was read by OCR (a misread splits one meter in two). Society meters
   *    often have consecutive numbers, so two exact numbers from PDF text are never flagged, and nothing is merged automatically.
   *  - two meters with the same units for 3+ months (the same bill read twice under different numbers)
   *  - a meter that exports more than it imports overall (net exporter: 0 kWp)
   *  - a meter with no usable months, or no Consumer No.
   */
  function consumerChecks(consumers, settings) {
    var out = {};
    function add(i, msg) { (out[i] = out[i] || []).push(msg); }
    var ids = consumers.map(function (c) { return normId(c.consumerId); });
    var ocr = consumers.map(function (c) { return c.idSrc === 'ocr' || (!c.idSrc && Object.keys(c.months || {}).some(function (k) { return c.months[k].srcType === 'ocr'; })); });
    consumers.forEach(function (c, i) {
      var z = sizeConsumer(c, settings);
      if (!ids[i]) add(i, 'Consumer No. missing — type it in so this meter is kept separate.');
      if (!z.count) add(i, 'No usable months — add units or remove this meter.');
      if (z.netExporter) add(i, 'Net exporter: average is ' + round(z.avg) + ' units/month, so recommended solar is 0 kWp.');
      else if (z.negMonths.length) add(i, z.negMonths.length + ' net-export month' + (z.negMonths.length > 1 ? 's' : '') + ' (' + z.negMonths.map(monthLabel).join(', ') + ') lower this average.');
      if (z.bufferCapped && !z.capped) add(i, 'Buffer limited by sanctioned load: a load extension is needed for the full +' + z.bufferPct + '%.');
      for (var j = 0; j < consumers.length; j++) {
        if (j === i || !ids[i] || !ids[j]) continue;
        if ((ocr[i] || ocr[j]) && digitDiff(ids[i], ids[j]) === 1) add(i, 'Consumer No. differs by one digit from c' + (j + 1) + ' (' + consumers[j].consumerId + '): check it is not a misread of the same meter.');
        var same = Object.keys(c.months || {}).filter(function (k) {
          var a = c.months[k], b = (consumers[j].months || {})[k];
          return a && b && a.units != null && Number(a.units) !== 0 && Number(a.units) === Number(b.units);
        });
        if (same.length >= 3) add(i, 'Same units as c' + (j + 1) + ' for ' + same.length + ' months: possibly the same bill uploaded twice.');
      }
    });
    return out;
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
    segmentPages: segmentPages,
    consumerChecks: consumerChecks,
    unionMonths: unionMonths,
    monthFlags: monthFlags,
    flagUnusual: flagUnusual,
    classifyCategory: classifyCategory,
    normId: normId,
    monthLabel: monthLabel,
    monthKey: monthKey,
    monthIndex: monthIndex,
    keyFromIndex: keyFromIndex,
    round: round,
    normToken: normToken,
    quality: quality,
    looksGarbled: looksGarbled,
    decodeYogesh: decodeYogesh,
    detectBars: detectBars,
    parseBarLabel: parseBarLabel,
    readBarChart: readBarChart,
    fitTicks: fitTicks,
    addChartMonths: addChartMonths,
    isYogesh: isYogesh,
    _internal: { localizeLine: localizeLine,  findMonths: findMonths, findNumbers: findNumbers, findSanctionedLoad: findSanctionedLoad, findConsumerId: findConsumerId }
  };
});
