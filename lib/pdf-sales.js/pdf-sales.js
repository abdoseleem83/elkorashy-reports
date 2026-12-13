/* قارئ تقرير «حركة مبيعات - تفصيلي أصناف» من برنامج الحسابات (PDF).
   بيشتغل في المتصفح على pdf.js، صفحة صفحة، من غير ما يحمّل الملف كله في الذاكرة أكتر من مرة.
   بيرجّع تجميع خام لكل شهر: عميل ← صنف ← {قيمة، كمية، كود} + عميل ← مخزن ← صنف ← قيمة.
   التحويل لمجموعات القطاعات والأبواب بيحصل في التطبيق (عشان يستخدم نفس قايمة الأصناف بتاعته). */
(function(root, factory){
  if(typeof module==='object' && module.exports) module.exports = factory();
  else root.PdfSales = factory();
})(typeof globalThis!=='undefined' ? globalThis : this, function(){
  'use strict';

  /* حدود الأعمدة = الحرف الأخير (يمين) لكل عمود في تخطيط التقرير، مقاسة على عرض 842pt.
     التقرير بيطلع من نفس البرنامج بنفس التخطيط، فالأرقام دي ثابتة؛ وبنعيد قياسها
     لو عرض الصفحة مختلف (تكبير/تصغير في إعدادات الطابعة). */
  var BASE_WIDTH = 842;
  var EDGES = [64, 116, 159, 258, 298, 400, 434, 481, 522, 574, 618, 657, 710, 761, 804];
  var C = {doc:0, date:1, type:2, cust:3, wh:4, item:5, unit:6, dpct:7, disc:8, val:9, price:10, qty:11, rval:12, rprice:13, rqty:14};

  var UNITS = ['عود','عدد','لفه','كرتونه','متر','كيلو','علبه','شكاره','قطعه','دسته','رول','لتر','طن','كجم','زوج','طقم','باكيت','م2','سم','جوال'];
  var WAREHOUSE_RE = /طنط|سكندر|اكسا|شتر|بلسي|مخزن|شبل|مطروح/;

  function normText(s){
    if(s==null) return '';
    var t = String(s);
    if(t.normalize) t = t.normalize('NFKC');
    t = t.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');
    t = t.replace(/[٠-٩]/g, function(d){ return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); });
    t = t.replace(/[۰-۹]/g, function(d){ return String(d.charCodeAt(0) - 0x06F0); });
    t = t.replace(/\u06cc|\u0649/g, 'ي');      // ی / ى → ي
    t = t.replace(/[\u06be\u06c1\u06d5]/g, 'ه'); // ھ → ه
    t = t.replace(/\u06a9/g, 'ك');              // ک → ك
    t = t.replace(/\u066c/g, '').replace(/\u066b/g, '.');
    t = t.replace(/\u0640/g, '');               // تطويل
    t = t.replace(/[\u064b-\u0652]/g, '');      // تشكيل
    return t.replace(/\s+/g, ' ').trim();
  }
  function toNum(s){
    if(s==null) return 0;
    var t = normText(s).replace(/[^\d.\-]/g, '');
    if(!t || t==='-') return 0;
    var v = parseFloat(t);
    return isFinite(v) ? v : 0;
  }
  function isUnit(t){
    var k = normText(t).replace(/ة/g,'ه').replace(/\s+/g,'');
    for(var i=0;i<UNITS.length;i++) if(k===UNITS[i]) return true;
    return false;
  }
  function isWarehouse(t){ return WAREHOUSE_RE.test(normText(t)); }
  function dateToMonth(d){
    var m = String(d||'').match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if(!m) return '';
    var mm = ('0'+m[2]).slice(-2);
    if(+m[2] < 1 || +m[2] > 12) return '';
    return m[3] + '-' + mm;
  }
  function edgesFor(width){
    if(!width || Math.abs(width - BASE_WIDTH) < 2) return EDGES;
    var k = width / BASE_WIDTH;
    return EDGES.map(function(e){ return e * k; });
  }
  /* عمود النص: أصغر حدّ يمين أكبر من أو يساوي آخر حرف في القطعة */
  function colOf(rightEdge, edges){
    for(var i=0;i<edges.length;i++) if(rightEdge <= edges[i] + 1) return i;
    return edges.length - 1;
  }

  /* صفحة ← سطور ← خانات. كل خانة بتتجمّع بالترتيب من اليمين للشمال (ترتيب عربي منطقي). */
  function pageRows(items, width, fix){
    fix = fix || function(x){ return x; };
    var edges = edgesFor(width);
    items.sort(function(a,b){ return b.y - a.y || a.x - b.x; });
    var lines = [], cur = null;
    for(var i=0;i<items.length;i++){
      var it = items[i];
      if(!cur || Math.abs(cur.y - it.y) > 3){ cur = {y: it.y, items: []}; lines.push(cur); }
      cur.items.push(it);
    }
    var rows = [];
    for(var li=0; li<lines.length; li++){
      var cells = {};
      var ln = lines[li].items;
      for(var j=0;j<ln.length;j++){
        var c = colOf(ln[j].x + ln[j].w, edges);
        (cells[c] = cells[c] || []).push(ln[j]);
      }
      var cellText = function(c){
        var arr = cells[c];
        if(!arr) return '';
        arr.sort(function(a,b){ return b.x - a.x; });       // يمين ← شمال = ترتيب القراية
        var s = arr.map(function(t){ return t.s; }).join(' ').replace(/\s+/g,' ').trim();
        return fix(swapParens(s));
      };
      var doc = cellText(C.doc).replace(/\s/g,'');
      var isData = /^\d{3,}$/.test(doc) && /\d{1,2}\/\d{1,2}\/\d{4}/.test(cellText(C.date));
      if(isData){
        var whRaw = cells[C.wh] ? cells[C.wh].slice() : [];
        var whTxt = whRaw.length ? fix(swapParens(whRaw.slice().sort(function(a,b){return b.x-a.x;}).map(function(t){return t.s;}).join(' ').trim())) : '';
        var stray = [];
        if(whTxt && !isWarehouse(whTxt)){ stray = whRaw; whTxt = ''; }   // اسم صنف طويل زحف على خانة المخزن
        var itemTxt = cellText(C.item);
        if(stray.length){
          stray.sort(function(a,b){ return b.x - a.x; });
          itemTxt = (itemTxt + ' ' + fix(swapParens(stray.map(function(t){return t.s;}).join(' ')))).replace(/\s+/g,' ').trim();
        }
        var unitTxt = cellText(C.unit);
        if(unitTxt && !isUnit(unitTxt)){ itemTxt = (itemTxt + ' ' + unitTxt).trim(); unitTxt = ''; }
        rows.push({
          doc: doc,
          date: cellText(C.date),
          type: cellText(C.type),
          cust: cellText(C.cust),
          wh: whTxt,
          item: itemTxt,
          code: '',
          unit: unitTxt,
          disc: toNum(cellText(C.disc)),
          val: toNum(cellText(C.val)),
          price: toNum(cellText(C.price)),
          qty: toNum(cellText(C.qty)),
          rval: toNum(cellText(C.rval)),
          rprice: toNum(cellText(C.rprice)),
          rqty: toNum(cellText(C.rqty)),
          y: lines[li].y,
          extra: ''
        });
      } else {
        /* سطر تاني لنفس الصنف: اسم الصنف بيكمّل، أو كود الصنف، أو «تجزئة»/مجموعة تحت المخزن.
           الكود والحروف اللاتينية بتتقرا من الشمال لليمين، فبنعكس ترتيبها بس لو مفيش عربي. */
        var t = function(c, asc){
          if(!cells[c]) return '';
          var arr = cells[c].slice().sort(function(a,b){ return asc ? a.x-b.x : b.x-a.x; });
          return fix(swapParens(arr.map(function(x){ return x.s; }).join(' ').trim()));
        };
        var itemDesc = t(C.item, false), itemAsc = t(C.item, true);
        var latinOnly = /[A-Za-z]/.test(itemDesc) && !/[\u0600-\u06FF]/.test(itemDesc);
        rows.push({ cont: true, y: lines[li].y, type: t(C.type), wh: t(C.wh),
                    item: latinOnly ? itemAsc : itemDesc, cust: t(C.cust) });
      }
    }
    return rows;
  }
  /* بعض الكلمات في التقرير بتطلع حروفها معكوسة (خط بيخرج حروف أساسية بدل أشكال العرض).
     لو الكلمة مش معروفة وفي قاموس التطبيق كلمتها المعكوسة، بناخد المعكوسة. */
  function makeWordFix(vocab){
    if(!vocab || !vocab.size) return function(s){ return s; };
    return function(s){
      if(!s) return s;
      var parts = s.split(' '), out = [];
      for(var i=0;i<parts.length;i++){
        var w = parts[i];
        if(!/^[\u0600-\u06FF]+$/.test(w) || vocab.has(w)){ out.push(w); continue; }
        var r = Array.from(w).reverse().join('');
        out.push(vocab.has(r) ? r : w);
      }
      return out.join(' ');
    };
  }

  /* التقرير بيطبع الأقواس معكوسة لما النص بيتجمع بترتيب عربي */
  function swapParens(s){
    if(s.indexOf('(') < 0 && s.indexOf(')') < 0) return s;
    return s.replace(/[()]/g, function(ch){ return ch === '(' ? ')' : '('; });
  }

  var SKIP_LINE = /صفحة|القرشي|فرع |حركة مبيعات|تفصيلي|نوع المستند|اسم الصنف/;
  function attachContinuations(rows){
    var out = [];
    for(var i=0;i<rows.length;i++){
      var r = rows[i];
      if(!r.cont){ out.push(r); continue; }
      var last = out[out.length-1];
      if(!last || !last.doc) continue;
      /* سطر الترويسة أو الفوتر مش تكملة لأي صنف */
      if(SKIP_LINE.test([r.type, r.wh, r.item, r.cust].join(' '))) continue;
      if(r.y && last.y && (last.y - r.y) > 20) continue;
      /* اسم الصنف الطويل بيتكمّل في السطر التاني (وكمان كود الصنف بيتطبع تحته)،
         واسم العميل الطويل كذلك — بنكمّل الاتنين عشان يطابقوا قايمة الأصناف والعملاء */
      var it = (r.item || '').trim();
      if(it){
        last.item = (last.item + ' ' + it).replace(/\s+/g,' ').trim();
        if(!last.code && /(^|[^\u0600-\u06FF])[A-Za-z]{1,4}\s*-?\s*\w*\d/.test(it)) last.code = it;
      }
      var cu = (r.cust || '').trim();
      if(cu) last.cust = (last.cust + ' ' + cu).replace(/\s+/g,' ').trim();
      if(r.wh && !last.wh2) last.wh2 = r.wh;        // المجموعة اللي تحت المخزن (PVC …)
    }
    return out;
  }

  /* بيرجّع {title, months:{YYYY-MM:{rows,net,sales,returns,disc,cust:{...}}}, stats} */
  async function parse(opts){
    var pdfjsLib = opts.pdfjsLib, data = opts.data;
    var onProgress = opts.onProgress || function(){};
    var shouldStop = opts.shouldStop || function(){ return false; };
    var doc = await pdfjsLib.getDocument({data: data, useSystemFonts: false, isEvalSupported: false,
      disableFontFace: true, verbosity: 0}).promise;
    var fix = makeWordFix(opts.vocab);
    var months = {}, title = '', stats = {pages: doc.numPages, rows: 0, badDates: 0, noCust: 0, skipped: 0,
      sales: 0, returns: 0, disc: 0, firstDate: '', lastDate: '', types: {}, units: {}, warehouses: {}};
    var started = Date.now();
    for(var p=1; p<=doc.numPages; p++){
      if(shouldStop()) throw new Error('stopped');
      var page = await doc.getPage(p);
      var tc = await page.getTextContent();
      var items = [];
      for(var i=0;i<tc.items.length;i++){
        var it = tc.items[i];
        if(!it.str || !it.str.trim()) continue;
        items.push({s: normText(it.str), x: it.transform[4], y: it.transform[5], w: it.width || 0});
      }
      if(p === 1){
        var head = items.map(function(x){ return x.s; }).join(' ');
        var mt = head.match(/حركة مبيعات[^\d]{0,40}/);
        title = mt ? mt[0].trim() : '';
        if(!/حركة مبيعات/.test(head) || !/تفصيلي أصناف/.test(head)) stats.notThisReport = head.slice(0, 120);
      }
      var rows = attachContinuations(pageRows(items, page.view && page.view[2], fix));
      items = null; tc = null;
      for(var k=0;k<rows.length;k++){
        var r = rows[k];
        var mo = dateToMonth(r.date);
        if(!mo){ stats.badDates++; continue; }
        if(!r.cust){ stats.noCust++; continue; }
        var net = r.val - r.rval;
        var q = r.qty - r.rqty;
        var m = months[mo] || (months[mo] = {rows: 0, net: 0, sales: 0, returns: 0, disc: 0, cust: {}});
        m.rows++; m.net += net; m.sales += r.val; m.returns += r.rval; m.disc += r.disc;
        stats.rows++; stats.sales += r.val; stats.returns += r.rval; stats.disc += r.disc;
        var dparts = r.date.split('/');
        var dkey = mo + '-' + ('0'+dparts[0]).slice(-2);
        if(!stats.firstKey || dkey < stats.firstKey){ stats.firstKey = dkey; stats.firstDate = r.date; }
        if(!stats.lastKey || dkey > stats.lastKey){ stats.lastKey = dkey; stats.lastDate = r.date; }
        stats.types[r.type] = (stats.types[r.type]||0) + 1;
        stats.units[r.unit] = (stats.units[r.unit]||0) + 1;
        stats.warehouses[r.wh] = (stats.warehouses[r.wh]||0) + 1;
        var cu = m.cust[r.cust] || (m.cust[r.cust] = {net: 0, byItem: {}, byWh: {}});
        cu.net += net;
        var ie = cu.byItem[r.item] || (cu.byItem[r.item] = {v: 0, q: 0, d: 0});
        ie.v += net; ie.q += q; ie.d += r.disc;
        if(r.code && !ie.c) ie.c = r.code;
        var whk = r.wh || '';
        if(whk){
          var w = cu.byWh[whk] || (cu.byWh[whk] = {});
          w[r.item] = (w[r.item] || 0) + net;
        }
      }
      try{ page.cleanup(); }catch(e){}
      if(p % 25 === 0 || p === doc.numPages){
        onProgress({page: p, total: doc.numPages, rows: stats.rows, ms: Date.now()-started});
        await new Promise(function(res){ setTimeout(res, 0); });
      }
    }
    try{ doc.destroy(); }catch(e){}
    return {title: title, months: months, stats: stats};
  }

  return {parse: parse, normText: normText, toNum: toNum, dateToMonth: dateToMonth, isUnit: isUnit, isWarehouse: isWarehouse};
});
