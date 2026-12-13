/* ═══ v13.5 — رفع تقرير «حركة مبيعات - تفصيلي أصناف» PDF ═══
   التقرير اللي بيطلع من برنامج الحسابات بيتقرا جوه المتصفح صفحة صفحة (مش مرة واحدة،
   عشان الملف الكبير ٤١٩٤ صفحة ما يعلّقش الموبايل)، وبيتحوّل لنفس بيانات «رفع الشيت»:
   مبيعات كل عميل، توزيعها على القطاعات، المخزن، تفصيل الأصناف والأبواب.
   مفيش أي حاجة بتتحفظ غير بعد ما تشوف الشهور والإجماليات وتوافق. */
let pdfImpPending=null, pdfImpJob=null;
function pdfImpCancel(){ if(pdfImpJob) pdfImpJob.stop=true; closeSheet(); toast('اتلغت قراءة الملف'); }
/* كود الصنف من اسمه لو التقرير مطلعهوش: «باب كامل ارو 80 سم A01» */
function pdfImpCodeFromName(n){ const m=String(n||'').match(/\b([A-Za-z]\s?\d{1,3})\b/); return m? m[1].replace(/\s/g,'').toUpperCase() : ''; }
/* الأبواب زي استيراد الشيت بالظبط: من مجموعة الصنف، ولو الصنف مش في القايمة من اسمه */
function pdfImpIsDoor(it, nm){
  /* نفس isDoorItem بتاعة التطبيق بالظبط، عشان الأبواب تطلع زي رفع الشيت */
  const name = (it && it.name) || nm || '';
  const sub  = (it && it.subGroup) || '';
  if(typeof isDoorItem === 'function') return isDoorItem(name, sub);
  return /(^|\s)(باب|ابواب|أبواب|ضلف)/.test(name);
}
/* الصنف بالاسم، ولو مش موجود بنجرّب إن اسم التقرير بداية اسم صنف معروف (الأسماء
   الطويلة بتتقطع في الـPDF) — بس لو النتيجة صنف واحد بس، عشان ما نغلطش */
function itemFindLoose(name){
  const hit=itemFind(name); if(hit) return hit;
  const k=ordNorm(name); if(!k || k.length<8) return null;
  if(itemFindLoose._for!==items || !itemFindLoose._arr){
    itemFindLoose._arr=items.map(i=>({k:ordNorm(i.name), i})).filter(x=>x.k).sort((a,b)=> a.k<b.k? -1 : a.k>b.k? 1 : 0);
    itemFindLoose._for=items;
  }
  const arr=itemFindLoose._arr;
  let lo=0, hi=arr.length;
  while(lo<hi){ const mid=(lo+hi)>>1; if(arr[mid].k<k) lo=mid+1; else hi=mid; }
  let one=null, n=0;
  for(let i=lo;i<arr.length && arr[i].k.indexOf(k)===0;i++){ one=arr[i].i; if(++n>1) return null; }
  if(n===1) return one;
  /* اسم الصنف في التقرير بيزحف على خانة الوحدة/المخزن، فبيبقى في آخره كلام زيادة
     («aksa ISP - M 600»، «kom 6.5 م»). بنجرّب أطول اسم في القايمة يبقى بداية الاسم ده. */
  for(let L=k.length-1; L>=10; L--){
    const hit=arr.find(x=> x.k===k.slice(0,L));
    if(hit) return hit.i;
  }
  return null;
}
/* فهرس العملاء: بالاسم، بالبصمة، وبكلمات الاسم مرتبة (عشان «SM - م مصطفي رمضان»
   اللي التقرير بيطلعها «م مصطفي رمضان SM -») */
function pdfImpCustSig(n){ return String(n||'').split(/\s+/).map(ordNorm).filter(Boolean).sort().join('|'); }
function pdfImpCustIndex(){
  const exact=new Map(), norm=new Map(), sig=new Map();
  customers.forEach(c=>{ exact.set(c.name,c);
    const k=ordNorm(c.name); if(k && !norm.has(k)) norm.set(k,c);
    const s=pdfImpCustSig(c.name); if(s && !sig.has(s)) sig.set(s,c); });
  return {exact, norm, sig};
}
function pdfImpCustFind(ix, name){
  return ix.exact.get(name) || ix.norm.get(ordNorm(name)) || ix.sig.get(pdfImpCustSig(name)) || null;
}
/* مطابقة أوسع للعميل: الاسم لوحده، وبعده الاسم مع الوصف الجانبي اللي التقرير بيحطه
   في سطر تاني (زي «( اسكان )»)، وبعده مطابقة «الاسم الأساسي» (اللي قبل أول قوس)
   لو مفيش غير عميل واحد في القايمة بالاسم الأساسي ده. */
function pdfImpCustFind2(ix, name, sub){
  const a = pdfImpCustFind(ix, name); if(a) return {c: a, how: 'name'};
  const s2 = String(sub||'').trim();
  if(s2){
    const b = pdfImpCustFind(ix, (String(name||'') + ' ' + s2).replace(/\s+/g,' ').trim());
    if(b) return {c: b, how: 'sub'};
  }
  const baseOf = x => ordNorm(String(x||'').replace(/\(.*$/, ''));
  const base = baseOf(name);
  if(base && base.length >= 8){
    const cands = customers.filter(c=> baseOf(c.name) === base);
    if(cands.length === 1) return {c: cands[0], how: 'base'};
  }
  return {c: null, how: 'new'};
}
/* تحويل تجميع التقرير لنفس شكل بيانات الشيت */
function pdfImpBuild(res){
  const ix=pdfImpCustIndex();
  const lookCache=new Map();
  const look=n=>{ if(!lookCache.has(n)) lookCache.set(n, itemFindLoose(n)); return lookCache.get(n); };
  const secOf=(it, nm)=> it? (it.mainGroup||'غير معروف') : 'غير معروف';
  const months={}, unknown=new Set(), approx=[];
  Object.keys(res.months).forEach(mo=>{
    const pm=res.months[mo];
    const custMap={}, sectorMap={}, doorMap={}, itemMap={}, whMap={}, newCust=[];
    Object.keys(pm.cust).forEach(cname=>{
      const cu=pm.cust[cname];
      /* اسم العميل والصنف بناخدهم من قوايم التطبيق لو موجودين (مسافات الأقواس
         وأشكال الحروف بتختلف بين التقرير والقوايم، والاسم لازم يطابق بالحرف
         عشان تقارير العملاء تلاقيه) */
      const cf=pdfImpCustFind2(ix, cname, cu.custSub);
      const cObj=cf.c;
      if(!cObj) newCust.push(cname);
      else if(cf.how!=='name') approx.push(cname + ' → ' + cObj.name);
      const ckey=cObj? cObj.name : cname;
      custMap[ckey]=(custMap[ckey]||0)+cu.net;
      const sec=sectorMap[ckey]||(sectorMap[ckey]={});
      Object.keys(cu.byItem).forEach(iname=>{
        const d=cu.byItem[iname], it=look(iname), sector=secOf(it, iname);
        const ikey=it? it.name : iname;
        if(!it) unknown.add(iname);
        sec[sector]=(sec[sector]||0)+d.v;
        const im=itemMap[ikey]||(itemMap[ikey]={qty:0, val:0, disc:0});
        im.qty+=d.q; im.val+=d.v; im.disc+=(d.d||0);
        if(pdfImpIsDoor(it, iname)){
          /* زي رفع الشيت: العميل بيدخل جدول الأبواب بس لو عنده صنف باب فعلاً */
          const dm=doorMap[ckey]||(doorMap[ckey]={});
          const e=dm[ikey]||(dm[ikey]={qty:0, val:0, code:'', sub:''});
          e.qty+=d.q; e.val+=d.v;
          if(!e.code) e.code=(d.c||'') || pdfImpCodeFromName(iname);
          if(!e.sub && it && it.subGroup) e.sub=it.subGroup;
        }
      });
      const bw=cu.byWh||{}, wks=Object.keys(bw);
      if(wks.length){
        const w=whMap[ckey]||(whMap[ckey]={});
        wks.forEach(wname=>{
          const wk=whKeyOf(wname), dst=w[wk]||(w[wk]={}), items2=bw[wname];
          Object.keys(items2).forEach(iname=>{
            const it=look(iname), sector=secOf(it, iname);
            dst[sector]=(dst[sector]||0)+items2[iname];
          });
        });
      }
    });
    /* متوسط سعر البيع للوحدة في الشهر (للي حابب يشوفه بعدين) */
    Object.keys(itemMap).forEach(n=>{ const e=itemMap[n]; if(e.qty) e.p=Math.round(e.val/e.qty*100)/100; });
    months[mo]={custMap, sectorMap, doorMap, itemMap, whMap, newCust, net:pm.net, rows:pm.rows};
  });
  return {months, unknownItems:[...unknown], approxCust:[...new Set(approx)], stats:res.stats};
}
function importSalesPdf(file){
  if(!file) return;
  if(!(/\.pdf$/i.test(file.name||'') || /pdf/i.test(file.type||''))){ toast('الملف لازم يكون PDF'); return; }
  pdfImpJob={stop:false};
  openSheet(`<h3>📄 قراءة تقرير المبيعات</h3>
    <p style="font-size:13px;color:var(--muted);margin:2px 0 10px">${esc(file.name)} · ${fmtKB(file.size)}</p>
    <div id="pdfp_msg" style="font-size:13.5px;margin-bottom:8px">بنفتح الملف…</div>
    <div style="height:10px;background:var(--panel2);border-radius:8px;overflow:hidden"><div id="pdfp_bar" style="height:100%;width:0;background:var(--blue);transition:width .25s"></div></div>
    <p style="font-size:12px;color:var(--muted);margin-top:10px">سيب الشاشة مفتوحة — الملف الكبير بياخد شوية دقايق.</p>
    <div class="f-actions"><button class="btn-cancel" onclick="pdfImpCancel()">إلغاء</button></div>`);
  (async()=>{
    try{
      await loadLib('pdfsales', ()=> !!window.PdfSales);
      await loadLib('pdfjs', ()=> !!window.pdfjsLib);
      window.pdfjsLib.GlobalWorkerOptions.workerSrc='lib/pdf.worker.min.js';
      const buf=await file.arrayBuffer();
      const vocab=new Set();
      const addW=s=>String(s||'').split(/[\s()\/\-.،,]+/).forEach(w=>{ w=w.trim(); if(w) vocab.add(w); });
      items.forEach(i=>addW(i.name)); customers.forEach(c=>addW(c.name));
      const res=await window.PdfSales.parse({pdfjsLib:window.pdfjsLib, data:new Uint8Array(buf), vocab:vocab,
        shouldStop:()=> !pdfImpJob || pdfImpJob.stop,
        onProgress:o=>{
          const m=$('#pdfp_msg'), b=$('#pdfp_bar'); if(!m||!b) return;
          const pct=Math.round(o.page/o.total*100); b.style.width=pct+'%';
          m.innerHTML=`صفحة ${fmtN(o.page)} من ${fmtN(o.total)} — ${pct}%<br><span style="font-size:12.5px;color:var(--muted)">${fmtN(o.rows)} سطر · ${Math.round((o.ms||0)/1000)} ثانية</span>`;
        }});
      if(!pdfImpJob || pdfImpJob.stop){ closeSheet(); return; }
      pdfImpShowResult(res);
    }catch(err){
      const stopped=!pdfImpJob || pdfImpJob.stop;
      if(!stopped){
        openSheet(`<h3>مش عارف أقرا الملف</h3>
          <p style="font-size:13.5px">${esc(err&&err.message? err.message : 'خطأ غير متوقع')}</p>
          <p style="font-size:12.5px;color:var(--muted)">اتأكد إنه تقرير «حركة مبيعات - تفصيلي أصناف» طالع من برنامج الحسابات، وإن الملف مش مقفول بكلمة سر.</p>
          <div class="f-actions"><button class="btn-cancel" onclick="closeSheet()">تمام</button></div>`);
      }
    }finally{ pdfImpJob=null; }
  })();
}
function pdfImpShowResult(res){
  const st=res.stats||{};
  if(st.notThisReport){
    openSheet(`<h3>ده مش التقرير المطلوب</h3>
      <p style="font-size:13.5px">الزرار ده بيقرا تقرير <b>«حركة مبيعات - تفصيلي أصناف»</b> من برنامج الحسابات بس.<br>
      الملف اللي اخترته مش هو.</p>
      <div class="f-actions"><button class="btn-cancel" onclick="closeSheet()">تمام</button></div>`);
    return;
  }
  const mos=Object.keys(res.months||{}).sort((a,b)=>moNum(a)-moNum(b));
  if(!mos.length){
    const smp=(st.samples||[]).slice(0,3);
    const smpHtml=smp.length? `<p style="font-size:12.5px;color:var(--muted);margin:10px 0 4px">ده شكل السطور اللي اتقرت من الملف (أول ${fmtN(smp.length)} سطور من غير تاريخ):</p>
      <div style="max-height:40vh;overflow:auto;background:var(--panel2);border-radius:8px;padding:8px;font-size:11.5px;line-height:1.5">${smp.map(o=>`<div style="margin-bottom:6px"><b>صفحة ${fmtN(o.page)}</b><br>${esc(o.text||'')}</div>`).join('')}</div>
      <p style="font-size:12px;color:var(--muted)">لو التقرير مفيهوش تواريخ خالص، ابعت صورة من السطور دي وهنظبط القراية.</p>`: '';
    openSheet(`<h3>مفيش سطور مبيعات</h3><p style="font-size:13.5px">التقرير اتقرا (${fmtN(st.pages)} صفحة) بس مفيش سطر فيه تاريخ وعميل وقيمة.</p>${smpHtml}
      <div class="f-actions"><button class="btn-cancel" onclick="closeSheet()">تمام</button></div>`);
    return;
  }
  const built=pdfImpBuild(res);
  pdfImpPending=built;
  const total=mos.reduce((a,mo)=> a+(built.months[mo].net||0), 0);
  const rows=mos.map(mo=>{
    const m=res.months[mo], exists=Object.keys(monthlySales).some(k=> moNum(k)===moNum(mo));
    return `<label class="card" style="display:flex;gap:10px;align-items:center;margin-bottom:6px;padding:8px 10px">
      <input type="checkbox" class="pdfmo" value="${mo}" checked style="width:19px;height:19px;flex:none">
      <span style="flex:1"><b>${esc(moName(mo))}</b>
      <div class="sub">${fmtN(m.rows)} سطر · ${fmtN(Object.keys(m.cust).length)} عميل · ${fmtN(Math.round(m.net))} ج${exists? ' · <b style="color:#b45309">موجود هيتبدّل</b>':''}</div></span>
    </label>`;
  }).join('');
  const newCust=[];
  mos.forEach(mo=> built.months[mo].newCust.forEach(n=>{ if(newCust.indexOf(n)<0) newCust.push(n); }));
  const unk=built.unknownItems;
  openSheet(`<h3>قراءة التقرير تمت</h3>
    <p style="font-size:12.5px;color:var(--muted);margin:2px 0 6px">${fmtN(st.pages)} صفحة · ${fmtN(st.rows)} سطر · من ${esc(st.firstDate||'—')} لـ ${esc(st.lastDate||'—')}</p>
    <p style="font-size:13.5px;margin:4px 0">الإجمالي: <b>${fmtN(Math.round(total))} ج</b> <span style="color:var(--muted);font-size:12px">(مبيعات ${fmtN(Math.round(st.sales||0))} − مرتجعات ${fmtN(Math.round(st.returns||0))})</span></p>
    ${unk.length? `<div class="warn">${fmtN(unk.length)} صنف مش موجود في قايمة الأصناف — مبيعاتهم هتتحسب تحت «غير معروف»، وتقدر تنقلهم بعد كده من شاشة القطاعات.</div>`:''}
    ${newCust.length? `<div class="warn">عملاء جداد ${fmtN(newCust.length)} هيتضافوا: ${esc(newCust.slice(0,6).join('، '))}${newCust.length>6? ' …':''}</div>`:''}
    ${(built.approxCust&&built.approxCust.length)? `<div class="warn">${fmtN(built.approxCust.length)} عميل اتطابق تقريبي (الاسم أو الوصف مش زي القايمة بالحرف) — راجعه: ${esc(built.approxCust.slice(0,4).join('، '))}${built.approxCust.length>4? ' …':''}</div>`:''}
    <div style="max-height:44vh;overflow:auto;margin:8px 0">${rows}</div>
    <p style="font-size:12px;color:var(--muted)">الشهور المعلّمة بس هي اللي هتتحفظ، والشهر الموجود بيتستبدل ببيانات التقرير.</p>
    <div class="f-actions"><button class="btn-cancel" onclick="pdfImpPending=null;closeSheet()">إلغاء</button>
    <button class="btn-save" onclick="pdfImpCommit()">💾 حفظ الشهور المعلّمة</button></div>`);
}
function pdfImpCommit(){
  if(!pdfImpPending){ toast('مفيش حاجة تتحفظ'); return; }
  const sel=[...document.querySelectorAll('.pdfmo')].filter(x=>x.checked).map(x=>x.value);
  if(!sel.length){ toast('اختار شهر واحد على الأقل'); return; }
  const ix=pdfImpCustIndex(), addNames=[];
  sel.forEach(mo=> (pdfImpPending.months[mo].newCust||[]).forEach(n=>{ if(addNames.indexOf(n)<0) addNames.push(n); }));
  addNames.forEach(name=>{ if(!pdfImpCustFind(ix, name)) customers.push({id:uid(), name, cls:''}); });
  save('customers_v1', customers);
  sel.forEach(mo=>{
    const b=pdfImpPending.months[mo];
    /* نفس الشهر بصيغة قديمة (2026-1) بيتشال عشان ما يتحسبش مرتين */
    Object.keys(monthlySales).filter(k=> moNum(k)===moNum(mo) && k!==mo).forEach(k=>{
      delete monthlySales[k]; delete monthlySector[k]; delete monthlyDoors[k]; delete monthlyItems[k]; delete monthlyWh[k];
      salesArchive=salesArchive.filter(x=> x!==k);
    });
    monthlySales[mo]=b.custMap; monthlySector[mo]=b.sectorMap;
    monthlyDoors[mo]=b.doorMap; monthlyItems[mo]=b.itemMap;
    if(Object.keys(b.whMap).length) monthlyWh[mo]=b.whMap; else delete monthlyWh[mo];
    salesArchive=salesArchive.filter(x=> x!==mo);
  });
  save('monthlySales_v1', monthlySales); save('monthlySector_v1', monthlySector);
  save('monthlyDoors_v1', monthlyDoors); save('monthlyItems_v1', monthlyItems);
  save('monthlyWh_v1', monthlyWh); save('salesArchive_v1', salesArchive);
  const n=sel.length; pdfImpPending=null; closeSheet(); render(true);
  toast('اتحفظ '+n+' شهر من تقرير الـPDF');
}

/* تحميل المكتبات عند الطلب بس، عشان فتح التطبيق يفضل زي ما هو */
(function(){
  try{
    if(typeof LIB_URLS==='object'){
      LIB_URLS.pdfjs=['lib/pdf.min.js'];
      LIB_URLS.pdfsales=['lib/pdf-sales.js'];
    }
  }catch(e){}
  document.addEventListener('change', function(e){
    const t=e.target;
    if(!t || t.id!=='impSalesPdf') return;
    const f=t.files && t.files[0];
    t.value='';
    if(f) importSalesPdf(f);
  }, true);
})();
