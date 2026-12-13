/* قارئ تقرير «حركة مبيعات - تفصيلي أصناف» من برنامج الحسابات (PDF).
   بيشتغل في المتصفح على pdf.js، صفحة صفحة، من غير ما يحمّل الملف كله في الذاكرة أكتر من مرة.
   بيرجّع تجميع خام لكل شهر: عميل ← صنف ← {قيمة، كمية، كود} + عميل ← مخزن ← صنف ← قيمة.
   التحويل لمجموعات القطاعات والأبواب بيحصل في التطبيق (عشان يستخدم نفس قايمة الأصناف بتاعته).

   حدود الأعمدة بتتاخد من صف العناوين في كل صفحة (مش أرقام ثابتة)، عشان أي مقاس ورق
   أو سكيل طباعة يشتغل. ولو صفحة مفيهاش عناوين، بنستخدم آخر حدود معروفة. */
(function(root, factory){
  if(typeof module==='object' && module.exports) module.exports = factory();
  else root.PdfSales = factory();
})(typeof globalThis!=='undefined' ? globalThis : this, function(){
  'use strict';

  /* ترتيب أعمدة التقرير زي ما بتطلع من البرنامج */
  var C = {doc:0, date:1, type:2, cust:3, wh:4, item:5, unit:6, dpct:7, disc:8, val:9, price:10, qty:11, rval:12, rprice:13, rqty:14};
  /* حدود احتياطية على عرض 842pt لو صفحة مفيهاش صف عناوين */
  var FALLBACK_X0 = [35, 79, 118, 196, 262, 325, 413, 462, 490, 537, 587, 629, 679, 729, 771];
  var BASE_WIDTH = 842;

  var UNITS = ['عود','عدد','لفه','كرتونه','متر','كيلو','علبه','شكاره','قطعه','دسته','رول','لتر','طن','كجم','زوج','طقم','باكيت','م2','سم','جوال'];
  var WAREHOUSE_RE = /طنط|سكندر|اكسا|شتر|بلسي|مخزن|شبل|مطروح/;
  /* أسماء المخازن زي ما هي في البرنامج - بنطابقها كآخر جزء من الخانة،
     وأي كلام قبلها يبقى زيادة من اسم الصنف (الاسم الطويل بيزحف على خانة المخزن). */
  var WH_NAMES = ['مخزن طنطا','الاسكندرية','اكسا','بلسيه'];
  function whSplit(txt){
    var t = String(txt||'').replace(/\s+/g,' ').trim();
    for(var i=0;i<WH_NAMES.length;i++){
      var n = WH_NAMES[i];
      if(t === n) return {wh: n, extra: ''};
      if(t.length > n.length && t.slice(-n.length) === n) return {wh: n, extra: t.slice(0, -n.length).trim()};
    }
    return {wh: t, extra: ''};
  }
  var TYPES = ['فاتورة مبيعات','فاتورة مردود'];
  function typeSplit(txt){
    var t = String(txt||'').replace(/\s+/g,' ').trim();
    for(var i=0;i<TYPES.length;i++){
      var n = TYPES[i];
      if(t === n) return {type: n, extra: ''};
      if(t.length > n.length && t.slice(-n.length) === n) return {type: n, extra: t.slice(0, -n.length).trim()};
    }
    return {type: t, extra: ''};
  }
  var DATE_RE = /^\d{1,2}\/\d{1,2}\/\d{4}$/;

  function normText(s){
    if(s==null) return '';
    var t = String(s);
    if(t.normalize) t = t.normalize('NFKC');
    t = t.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');
    t = t.replace(/[٠-٩]/g, function(d){ return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); });
    t = t.replace(/[۰-۹]/g, function(d){ return String(d.charCodeAt(0) - 0x06F0); });
    t = t.replace(/\u06cc|\u0649/g, 'ي');       // ی / ى → ي
    t = t.replace(/[\u06be\u06c1\u06d5]/g, 'ه'); // ھ → ه
    t = t.replace(/\u06a9/g, 'ك');               // ک → ك
    t = t.replace(/\u066c/g, '').replace(/\u066b/g, '.');
    t = t.replace(/\u0640/g, '');                // تطويل
    t = t.replace(/[\u064b-\u0652]/g, '');       // تشكيل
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
  /* حدود الأعمدة من صف العناوين: كل خانة عنوان بدايتها = بداية عمودها،
     وآخر حد للعمود = بداية العمود اللي بعده (ناقص شوية) */
  function edgesFromHeader(line, width){
    var toks = line.slice().sort(function(a,b){ return a.x - b.x; });
    var cells = [], cur = null;
    for(var i=0;i<toks.length;i++){
      var t = toks[i];
      if(!cur || t.x - cur.x1 > 5){ cur = {x: t.x, x1: t.x + t.w, s: t.s}; cells.push(cur); }
      else { cur.s += ' ' + t.s; cur.x1 = Math.max(cur.x1, t.x + t.w); }
    }
    if(cells.length !== 15) return null;
    var edges = [];
    for(var c=0;c<15;c++) edges.push(c < 14 ? cells[c+1].x - 2 : (width || 842) - 2);
    return edges;
  }
  function fallbackEdges(width){
    var k = (width && width > 0) ? width / BASE_WIDTH : 1;
    var e = [];
    for(var i=0;i<15;i++) e.push(i < 14 ? FALLBACK_X0[i+1]*k - 2 : (width || BASE_WIDTH) - 2);
    return e;
  }
  function colOf(rightEdge, edges){
    for(var i=0;i<edges.length;i++) if(rightEdge <= edges[i] + 1) return i;
    return edges.length - 1;
  }
  function swapParens(s){
    if(s.indexOf('(') < 0 && s.indexOf(')') < 0) return s;
    return s.replace(/[()]/g, function(ch){ return ch === '(' ? ')' : '('; });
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
  var SKIP_LINE = /صفحة|القرشي|فرع |حركة مبيعات|تفصيلي|نوع المستند|اسم الصنف/;

  /* صفحة ← سطور ← خانات */
  function pageRows(items, width, fix, edges){
    fix = fix || function(x){ return x; };
    var lines = [], cur = null;
    items.sort(function(a,b){ return b.y - a.y || a.x - b.x; });
    for(var i=0;i<items.length;i++){
      var it = items[i];
      if(!cur || Math.abs(cur.y - it.y) > 3){ cur = {y: it.y, items: []}; lines.push(cur); }
      cur.items.push(it);
    }
    /* صف العناوين: بيحدد حدود الأعمدة للصفحة دي */
    var used = edges;
    for(var li=0; li<lines.length; li++){
      var names = lines[li].items.map(function(t){ return t.s; });
      if(names.indexOf('المستند') >= 0 && names.indexOf('اسم الصنف') >= 0){
        var e2 = edgesFromHeader(lines[li].items, width);
        if(e2) used = e2;
        break;
      }
    }
    var rows = [];
    for(var lj=0; lj<lines.length; lj++){
      var cells = {}, ln = lines[lj].items;
      for(var j=0;j<ln.length;j++){
        var c = colOf(ln[j].x + ln[j].w, used);
        (cells[c] = cells[c] || []).push(ln[j]);
      }
      var cellText = function(c){
        var arr = cells[c];
        if(!arr) return '';
        arr.sort(function(a,b){ return b.x - a.x; });       // يمين ← شمال = ترتيب القراية
        var s = arr.map(function(t){ return t.s; }).join(' ').replace(/\s+/g,' ').trim();
        return fix(swapParens(s));
      };
      var dateTxt = cellText(C.date);
      var isData = DATE_RE.test(dateTxt);
      if(isData){
        var whRaw = cells[C.wh] ? cells[C.wh].slice() : [];
        var whTxt = whRaw.length ? fix(swapParens(whRaw.slice().sort(function(a,b){return b.x-a.x;}).map(function(t){return t.s;}).join(' ').trim())) : '';
        var stray = [], whS = whSplit(whTxt);
        if(whS.wh && !isWarehouse(whS.wh)){ stray = whRaw; whTxt = ''; }   // اسم صنف طويل زحف على خانة المخزن
        else { whTxt = whS.wh; if(whS.extra) stray = [{s: whS.extra, x: 0}]; }
        var itemTxt = cellText(C.item);
        if(stray.length){
          stray.sort(function(a,b){ return b.x - a.x; });
          itemTxt = (itemTxt + ' ' + fix(swapParens(stray.map(function(t){return t.s;}).join(' ')))).replace(/\s+/g,' ').trim();
        }
        var tyS = typeSplit(cellText(C.type));
        var custTxt = cellText(C.cust);
        if(tyS.extra) custTxt = (custTxt + ' ' + tyS.extra).replace(/\s+/g,' ').trim();
        var unitTxt = cellText(C.unit);
        if(unitTxt && !isUnit(unitTxt)){ itemTxt = (itemTxt + ' ' + unitTxt).trim(); unitTxt = ''; }
        rows.push({
          doc: cellText(C.doc).replace(/\s/g,''),
          date: dateTxt,
          type: tyS.type,
          cust: custTxt,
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
          y: lines[lj].y,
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
        rows.push({ cont: true, y: lines[lj].y, type: t(C.type), wh: t(C.wh),
                    item: latinOnly ? itemAsc : itemDesc, cust: t(C.cust),
                    lineText: lines[lj].items.map(function(x){ return x.s; }).join(' ').slice(0, 200) });
      }
    }
    return {rows: rows, edges: used};
  }
  function attachContinuations(rows){
    var out = [];
    for(var i=0;i<rows.length;i++){
      var r = rows[i];
      if(!r.cont){ out.push(r); continue; }
      var last = out[out.length-1];
      if(!last || !last.doc) continue;
      if(SKIP_LINE.test([r.type, r.wh, r.item, r.cust].join(' '))) continue;
      if(r.y && last.y && (last.y - r.y) > 20) continue;
      var it = (r.item || '').trim();
      if(it){
        last.item = (last.item + ' ' + it).replace(/\s+/g,' ').trim();
        if(!last.code && /(^|[^\u0600-\u06FF])[A-Za-z]{1,4}\s*-?\s*\w*\d/.test(it)) last.code = it;
      }
      /* السطر التاني بيحمل وصف جانبي في خانة العميل (زي «( اسكان )») — ده مش جزء
         من اسم العميل، فبنحفظه لوحده بدل ما نلزقه في الاسم. */
      var cu = (r.cust || '').trim();
      if(cu && !last.custSub) last.custSub = cu;
      if(r.type && !last.typeSub && !/^تجزئة$/.test(last.type||'')) last.typeSub = r.type;
      if(r.wh && !last.wh2) last.wh2 = r.wh;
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
    var months = {}, title = '';
    var stats = {pages: doc.numPages, rows: 0, badDates: 0, noCust: 0, skipped: 0, emptyPages: 0, noRowsPages: 0,
      sales: 0, returns: 0, disc: 0, firstDate: '', lastDate: '', types: {}, units: {}, warehouses: {},
      samples: [], headerEdges: null, chars: 0};
    var edges = null;
    var started = Date.now();
    for(var p=1; p<=doc.numPages; p++){
      if(shouldStop()) throw new Error('stopped');
      var page = await doc.getPage(p);
      var tc = await page.getTextContent();
      /* الصفحات في الملف الأصلي مطبوعة مدوّرة (Page rot 90)، فإحداثيات النص
         بتطلع على المحور التاني: السطر بيتمادد في y والأعمدة على x.
         بنحوّل كل قطعة لمساحة العرض الأول، وبعد كده نفس منطق السطور والأعمدة يشتغل. */
      var vp = page.getViewport({ scale: 1 });
      var items = [], rawChars = 0;
      for(var i=0;i<tc.items.length;i++){
        var it = tc.items[i];
        if(!it.str) continue;
        rawChars += it.str.length;
        if(!it.str.trim()) continue;
        var t = it.transform;
        var a = vp.convertToViewportPoint(t[4], t[5]);
        var w = it.width || 0;
        var hh = Math.sqrt(t[0]*t[0] + t[1]*t[1]) || 1;   /* اتجاه السطر كوحدة */
        var b = vp.convertToViewportPoint(t[4] + w * t[0] / hh, t[5] + w * t[1] / hh);
        items.push({s: normText(it.str), x: Math.min(a[0], b[0]), y: a[1], w: Math.abs(b[0] - a[0])});
      }
      stats.chars += rawChars;
      if(p === 1){
        var head = items.map(function(x){ return x.s; }).join(' ');
        var mt = head.match(/حركة مبيعات[^\d]{0,40}/);
        title = mt ? mt[0].trim() : '';
        if(!/حركة مبيعات/.test(head) || !/تفصيلي أصناف/.test(head)) stats.notThisReport = head.slice(0, 120);
      }
      if(!items.length){ stats.emptyPages++; }
      var res = pageRows(items, vp.width, fix, edges || fallbackEdges(vp.width));
      if(res.edges && !edges){ edges = res.edges; stats.headerEdges = res.edges.map(function(x){ return Math.round(x); }); }
      var rows = attachContinuations(res.rows);
      var dataRows = 0;
      for(var k=0;k<rows.length;k++){
        var r = rows[k];
        var mo = dateToMonth(r.date);
        if(!mo){ stats.badDates++; continue; }
        if(!r.cust){ stats.noCust++; continue; }
        dataRows++;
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
        if(r.custSub && !cu.custSub) cu.custSub = r.custSub;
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
      if(!dataRows){
        stats.noRowsPages++;
        /* بنحتفظ بأول سطور من الصفحات اللي مفيهاش سطور — دي اللي بتورينا
           الشكل الحقيقي للنص اللي اتقرا لو التقرير مختلف عن المتوقع */
        if(stats.samples.length < 4 && p <= 3){
          for(var s=0;s<rows.length && stats.samples.length<4;s++){
            var rr = rows[s];
            if(rr.cont && rr.lineText) stats.samples.push({page: p, text: rr.lineText.slice(0,180)});
          }
          if(!rows.length || !stats.samples.length){
            var firstLine = items.slice(0,8).map(function(x){ return x.s; }).join(' | ').slice(0,180);
            stats.samples.push({page: p, text: firstLine || '(صفحة من غير نص)'});
          }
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
