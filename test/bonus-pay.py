# «تم الصرف»: البند اللي اتصرف بيتعلّم ويترحّل للأرشيف، والباقي يفضل ظاهر،
# ولو صرفت ربع وفيه ربع قبله لسه ما اتصرفش يقول الأرقام والاتنين
import os, sys
from playwright.sync_api import sync_playwright

passn=0; fails=[]
def check(name, ok, extra=''):
    global passn
    print(('✅ ' if ok else '❌ ')+name+(('  — '+str(extra)) if extra else ''))
    if ok: passn+=1
    else: fails.append(name)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    pg = b.new_page()
    errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: d.accept('تمام'))
    pg.add_init_script("localStorage.setItem('_sync_', JSON.stringify({off:true}))")
    pg.goto(os.environ['APP_URL']); pg.wait_for_timeout(1200)

    fk = pg.evaluate("()=>BONUS_FILES[0].k")
    def set_axa(period, val):
        pg.evaluate("""([period,val,fk])=>{
          bonusData={period, files:{[fk]:{file:'a.xlsx', at:'2026-04-01', rows:[{name:'صنف 1', type:'', val}]}}, rates:{}, itemLine:{}, aksa:{}};
          bonusSave(); }""", [period,val,fk])

    set_axa('الربع الأول 2026', 100000)
    set_axa('الربع الثاني 2026', 50000)
    set_axa('الربع الرابع 2026', 30000)
    check('التلات فترات اتحفظوا', pg.evaluate("()=>bonusArchive.length")==3)

    pg.evaluate("()=>{ module='bonus'; save('_bonusTab_','files'); render(true); }"); pg.wait_for_timeout(350)
    txt = pg.inner_text('#main')
    check('شاشة بونص اكسا فيها قايمة «لسه ما اتصرفش»', 'لسه ما اتصرفش' in txt, txt[:120].replace('\n',' / '))
    check('وفيها التلات فترات', all(x in txt for x in ['الربع الأول 2026','الربع الثاني 2026','الربع الرابع 2026']))
    btns = pg.eval_on_selector_all('.bnpay', "els=>els.map(e=>e.textContent.trim())")
    check('زرار «تم الصرف» لكل فترة', len(btns)==3 and all('تم الصرف' in t for t in btns), btns)

    id4 = pg.evaluate("()=>bonusArchive.find(x=>x.period==='الربع الرابع 2026').id")
    pg.evaluate("(id)=>bnPay('aksa', id)", id4); pg.wait_for_timeout(300)
    sheet = pg.eval_on_selector('#sheet', "e=>e.innerText") if pg.query_selector('#sheet') else ''
    check('قبل الصرف بيطلّع ملخص بالفترات اللي قبلها', ('الربع الأول 2026' in sheet) and ('الربع الثاني 2026' in sheet), sheet[:160].replace('\n',' / '))
    check('وبيقول إنهم لسه ما اتصرفوش', 'لسه ما اتصرفش' in sheet)
    check('وبيعرض مبلغ الفترة اللي هتتصرف', ('البونص المستحق' in sheet) and ('الربع الرابع 2026' in sheet))
    check('ومفيش حاجة اتغيّرت قبل التأكيد', pg.evaluate("()=>bonusArchive.filter(x=>x.paid).length")==0)

    pg.evaluate("(id)=>bnPayDo('aksa', id)", id4); pg.wait_for_timeout(350)
    check('بعد التأكيد الربع الرابع بقى متصرف', pg.evaluate("()=>!!bonusArchive.find(x=>x.period==='الربع الرابع 2026').paid"))
    check('وفيه تاريخ صرف', bool(pg.evaluate("()=>bonusArchive.find(x=>x.period==='الربع الرابع 2026').paidAt")))
    check('الربع الرابع خرج من قايمة اللي ما اتصرفش', pg.eval_on_selector_all('.bnpay', "e=>e.length")==2)

    pg.evaluate("()=>{ save('_bonusTab_','arch'); render(true); }"); pg.wait_for_timeout(300)
    txt = pg.inner_text('#main')
    check('الأرشيف بيعلّم المتصرف', 'متصرف' in txt)
    check('واللي ما اتصرفش لسه مكتوب', 'لسه ما اتصرفش' in txt)
    check('وفيه زرار إلغاء الصرف', 'إلغاء الصرف' in txt)

    pg.evaluate("(id)=>bnUnpay('aksa', id)", id4); pg.wait_for_timeout(300)
    check('إلغاء الصرف رجّعه لسه ما اتصرفش', not pg.evaluate("()=>bonusArchive.find(x=>x.period==='الربع الرابع 2026').paid"))

    # نفس السلوك في بونص الموزعين
    pg.evaluate("""()=>{ const k0=DB_DEF.shibl[0]; distBonus={period:'الربع الثالث 2026',
      files:{ghamry:{file:'g.xlsx',at:'2026-09-30',cats:[{name:k0, net:200000}]}}, cfg:{}, show:{}}; dbSave(); }""")
    pg.evaluate("()=>{ module='dbonus'; save('_dbTab_','shibl'); render(true); }"); pg.wait_for_timeout(350)
    dbb = pg.eval_on_selector_all('.bnpay', "els=>els.map(e=>e.textContent.trim())")
    check('بونص الموزعين فيه زرار تم الصرف', len(dbb)==1 and 'تم الصرف' in dbb[0], dbb)
    idd = pg.evaluate("()=>distBonusArchive[0].id")
    pg.evaluate("(id)=>bnPay('dist', id)", idd); pg.wait_for_timeout(300)
    check('اتصرف في بونص الموزعين', pg.evaluate("()=>!!distBonusArchive[0].paid"))

    pg.evaluate("()=>{ distBonus.cfg=distBonus.cfg||{x:1}; dbSave(); }")
    check('تعديل بعد الصرف ما بيلغيش علامة متصرف', pg.evaluate("()=>!!distBonusArchive[0].paid"))

    # لو الفترات اللي ما اتصرفتش كتير، القايمة بتتقصّر وبتتفتح بزرار
    for per in ['الربع الأول 2025','الربع الثاني 2025','الربع الثالث 2025','الربع الرابع 2025','الربع الأول 2026']:
        pg.evaluate("""(per)=>{ const fk0=BONUS_FILES[0].k;
          const keep=bonusData;
          bonusData={period:per, files:{[fk0]:{file:'x.xlsx', at:'2025-01-01', rows:[{name:'صنف', type:'', val:10000}]}}, rates:{}, itemLine:{}, aksa:{}};
          bonusSave(); bonusData=keep; bonusSave(); }""", per)
    pg.evaluate("()=>{ module='bonus'; save('_bonusTab_','files'); render(true); }"); pg.wait_for_timeout(350)
    n3 = pg.eval_on_selector_all('.bnpay', "e=>e.length")
    more = pg.evaluate("()=>document.body.innerText.includes('فترة أقدم')")
    check('القايمة بتعرض 3 فترات وزرار «اعرضها» للباقي', n3==3 and more, f'{n3} {more}')
    pg.evaluate("()=>bnPendMore()"); pg.wait_for_timeout(300)
    check('وبعد ما تدوس اعرضها كلهم بيظهروا', pg.eval_on_selector_all('.bnpay', "e=>e.length")>3)

    # تصدير الفترات: المصروف كله مع بعض في قسم «متصرف»
    pg.evaluate("""()=>{ bonusArchive=[]; const fk0=BONUS_FILES[0].k;
      ['الربع الأول 2026','الربع الثاني 2026','الربع الثالث 2026'].forEach((per,i)=>{
        bonusData={period:per, files:{[fk0]:{file:'x.xlsx', at:'2026-01-01', rows:[{name:'صنف', type:'', val:100000+i*10000}]}}, rates:{}, itemLine:{}, aksa:{}};
        bonusSave(); });
      const id2=bonusArchive.find(x=>x.period==='الربع الثاني 2026').id;
      bnPayDo('aksa', id2); }""")
    doc = pg.evaluate("()=>bnArchiveDocHtml('aksa')")
    i_wait = doc.find('لسه ما اتصرفش'); i_paid = doc.find('متصرف (')
    check('التصدير فيه قسم «لسه ما اتصرفش» وقسم «متصرف»', i_wait>=0 and i_paid>=0, f'{i_wait} {i_paid}')
    check('قسم اللي ما اتصرفش قبل قسم المتصرف', 0 <= i_wait < i_paid)
    check('الفترات المصروفة كلها جوه قسم متصرف', doc.find('الربع الثاني 2026') > i_paid)
    check('الفترات اللي ما اتصرفتش جوه قسمها', doc.find('الربع الأول 2026') < i_paid)
    aoa_u = pg.evaluate("()=>bnArchiveAoa('aksa', bnArchGroups('aksa').unpaid)")
    aoa_p = pg.evaluate("()=>bnArchiveAoa('aksa', bnArchGroups('aksa').paid)")
    check('إكسل: شيت اللي ما اتصرفش فيه 2 فترات', len(aoa_u)==3, aoa_u)
    check('إكسل: شيت متصرف فيه الفترة المصروفة بتاريخها', len(aoa_p)==2 and 'متصرف' in aoa_p[1] and bool(aoa_p[1][4]), aoa_p)

    check('مفيش أخطاء في الصفحة', len(errs)==0, errs[:2])
    b.close()

print('\n%d نجح · %d فشل' % (passn, len(fails)))
sys.exit(1 if fails else 0)
