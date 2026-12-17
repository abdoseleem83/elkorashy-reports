// «تم الصرف»: البند اللي اتصرف بيتعلّم ويترحّل للأرشيف، والباقي يفضل ظاهر،
// ولو صرفت ربع وفيه ربع قبله لسه ما اتصرفش يقول الأرقام والاتنين
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
let pass=0, fail=0;
const check=(n,ok,x='')=>{ console.log((ok?'✅':'❌')+' '+n+(x?'  — '+x:'')); ok?pass++:fail++; };
const b = await chromium.launch();
const errs=[];
const pg = await (await b.newContext()).newPage();
pg.on('pageerror', e=>errs.push(e.message));
pg.on('dialog', d=> d.accept('تمام'));
await pg.addInitScript(()=>{ localStorage.setItem('_sync_', JSON.stringify({off:true})); });
await pg.goto(process.env.APP_URL); await pg.waitForTimeout(1200);

const fk = await pg.evaluate(()=>BONUS_FILES[0].k);
const setAxa = (period, val)=> pg.evaluate(([period,val,fk])=>{
  bonusData={period, files:{[fk]:{file:'a.xlsx', at:'2026-04-01', rows:[{name:'صنف 1', type:'', val}]}}, rates:{}, itemLine:{}, aksa:{}};
  bonusSave(); }, [period,val,fk]);

await setAxa('الربع الأول 2026', 100000);
await setAxa('الربع الثاني 2026', 50000);
await setAxa('الربع الرابع 2026', 30000);
check('التلات فترات اتحفظوا', (await pg.evaluate(()=>bonusArchive.length))===3);

await pg.evaluate(()=>{ module='bonus'; save('_bonusTab_','files'); render(true); }); await pg.waitForTimeout(350);
let txt = await pg.evaluate(()=>document.querySelector('#main').innerText);
check('شاشة بونص اكسا فيها قايمة «لسه ما اتصرفش»', /لسه ما اتصرفش/.test(txt), txt.slice(0,160));
check('وفيها التلات فترات', /الربع الأول 2026/.test(txt)&&/الربع الثاني 2026/.test(txt)&&/الربع الرابع 2026/.test(txt));
const btnTxt = await pg.evaluate(()=>[...document.querySelectorAll('.bnpay')].map(b=>b.textContent.trim()));
check('وفيها زرار «تم الصرف» لكل فترة', btnTxt.length===3 && btnTxt.every(t=>/تم الصرف/.test(t)), btnTxt.join('|'));

// صرف الربع الرابع وفيه الأول والتاني لسه ما اتصرفوش
const id4 = await pg.evaluate(()=>bonusArchive.find(x=>x.period==='الربع الرابع 2026').id);
await pg.evaluate(id=>bnPay('aksa', id), id4); await pg.waitForTimeout(300);
let sheet = await pg.evaluate(()=>document.querySelector('#sheet')?.innerText||'');
check('قبل الصرف بيطلّع ملخص بالفترات اللي قبلها', /الربع الأول 2026/.test(sheet)&&/الربع الثاني 2026/.test(sheet), sheet.slice(0,200));
check('وبيقول إنهم لسه ما اتصرفوش', /لسه ما اتصرفش/.test(sheet));
check('وبيعرض مبلغ الفترة اللي هتتصرف', /البونص المستحق/.test(sheet)&&/الربع الرابع 2026/.test(sheet));
check('ومفيش حاجة اتغيّرت قبل التأكيد', (await pg.evaluate(()=>bonusArchive.filter(x=>x.paid).length))===0);

await pg.evaluate(id=>bnPayDo('aksa', id), id4); await pg.waitForTimeout(350);
check('بعد التأكيد الربع الرابع بقى متصرف', await pg.evaluate(()=>!!bonusArchive.find(x=>x.period==='الربع الرابع 2026').paid));
check('وفيه تاريخ صرف', !!(await pg.evaluate(()=>bonusArchive.find(x=>x.period==='الربع الرابع 2026').paidAt)));
txt = await pg.evaluate(()=>document.querySelector('#main').innerText);
check('الربع الرابع خرج من قايمة اللي ما اتصرفش', (await pg.evaluate(()=>[...document.querySelectorAll('.bnpay')].length))===2, txt.slice(0,120));

// الأرشيف بيعرض الحالة
await pg.evaluate(()=>{ save('_bonusTab_','arch'); render(true); }); await pg.waitForTimeout(300);
txt = await pg.evaluate(()=>document.querySelector('#main').innerText);
check('الأرشيف بيعلّم المتصرف', /متصرف/.test(txt));
check('واللي ما اتصرفش لسه مكتوب', /لسه ما اتصرفش/.test(txt));
check('وفيه زرار إلغاء الصرف للمتصرف', /إلغاء الصرف/.test(txt));

// إلغاء الصرف يرجّعه
await pg.evaluate(id=>bnUnpay('aksa', id), id4); await pg.waitForTimeout(300);
check('إلغاء الصرف رجّعه لسه ما اتصرفش', !(await pg.evaluate(()=>bonusArchive.find(x=>x.period==='الربع الرابع 2026').paid)));

// نفس السلوك في بونص الموزعين
await pg.evaluate(()=>{ const k0=DB_DEF.shibl[0]; distBonus={period:'الربع الثالث 2026', files:{ghamry:{file:'g.xlsx',at:'2026-09-30',cats:[{name:k0, net:200000}]}}, cfg:{}, show:{}}; dbSave(); });
await pg.evaluate(()=>{ module='dbonus'; save('_dbTab_','shibl'); render(true); }); await pg.waitForTimeout(350);
const dbBtn = await pg.evaluate(()=>[...document.querySelectorAll('.bnpay')].map(b=>b.textContent.trim()));
check('بونص الموزعين فيه زرار تم الصرف', dbBtn.length===1 && /تم الصرف/.test(dbBtn[0]), dbBtn.join('|'));
const idd = await pg.evaluate(()=>distBonusArchive[0].id);
await pg.evaluate(id=>bnPay('dist', id), idd); await pg.waitForTimeout(300);
check('اتصرف في بونص الموزعين', await pg.evaluate(()=>!!distBonusArchive[0].paid));

// تعديل بعد الصرف ما يضيّعش علامة الصرف
await pg.evaluate(()=>{ distBonus.cfg=distBonus.cfg||{}; dbSave(); });
check('تعديل بعد الصرف ما بيلغيش علامة متصرف', await pg.evaluate(()=>!!distBonusArchive[0].paid));

check('مفيش أخطاء في الصفحة', errs.length===0, errs.slice(0,3).join(' | '));
await b.close();
console.log(`\n${pass} نجح · ${fail} فشل`);
process.exit(fail?1:0);
