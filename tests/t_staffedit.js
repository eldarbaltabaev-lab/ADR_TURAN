const H=require('./harness');const fs=require('fs');
(async()=>{H.makePages();fs.copyFileSync(H.DATA + 'kerege_z.xlsx',H.REPO + '/_t/kerege_z.xlsx');
 const b=await H.launch();const srv=new H.Server();
 const A=await H.computer(b,srv,'A',{width:1400,height:900}),B=await H.computer(b,srv,'B',{width:1400,height:900});
 const p=await H.open(A,'kerege','index','employees');const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await H.importFile(p,'importXlsx','kerege.xlsx');await p.waitForFunction(()=>DB.people.length>0,null,{timeout:20000});await H.settle(p,300);
 await H.importFile(p,'importStaff','kerege_z.xlsx');await H.dlg(p,true);await H.settle(p,300);
 const n0=await p.evaluate(()=>DB.staff.length);
 H.section('Добавление вручную');
 await p.evaluate(()=>go('employees'));
 await p.click('text=+ Добавить сотрудника');await p.waitForFunction(()=>document.activeElement&&/^se_/.test(document.activeElement.id));   // окно само ставит курсор чуть позже — ждём, иначе текст попадёт не в то поле
 await p.fill('#se_n','Erlan');await p.fill('#se_s','Tokpaev');await p.fill('#se_c','ТОО Новый Подрядчик');
 await p.fill('#se_k','а1-101');
 await p.click('#md button.p');await H.settle(p,700);
 let r=await p.evaluate(()=>({n:DB.staff.length,last:DB.staff[DB.staff.length-1],ov:$('#ov').classList.contains('on')}));
 H.check('добавлен без таб. № (подрядчик)',r.n===n0+1&&r.last.n==='Erlan'&&r.last.k==='A1|101'&&r.last.m===1&&!r.ov,JSON.stringify(r.last));
 // поиск находит по латинице/кириллице
 const found=await p.evaluate(async()=>{empSoon('токпаев');await new Promise(r=>setTimeout(r,300));return $('#res').innerText.includes('Erlan Tokpaev')});
 H.check('поиск «токпаев» находит Erlan Tokpaev',found);
 // дубль таб. №
 const someE=await p.evaluate(()=>DB.staff.find(x=>x.e).e);
 await p.evaluate(()=>staffEdit(-1));await p.fill('#se_n','X');await p.fill('#se_e',someE);await p.selectOption('#se_w','');await p.click('#md button.p');
 r=await p.evaluate(()=>({n:DB.staff.length,ov:$('#ov').classList.contains('on')}));
 H.check('дубль таб. № не добавляется',r.n===n0+1&&r.ov);
 await p.evaluate(()=>closeM());
 // добавить с таб. № и в другом ВГ
 await p.evaluate(()=>staffEdit(-1));await p.fill('#se_n','Aidos');await p.fill('#se_s','Serikov');await p.fill('#se_e','99887766');await p.selectOption('#se_w','turan');await p.click('#md button.p');await H.settle(p,700);
 r=await p.evaluate(()=>({s:DB.staff.find(x=>x.e==='99887766'),f:findByEmp('99887766')}));
 H.check('добавлен с таб. № в ВГ Туран, подстановка по таб. № работает',r.s&&r.s.w==='turan'&&!r.s.k&&r.f&&r.f.name==='Aidos',JSON.stringify(r));
 H.section('Изменение и удаление');
 await p.evaluate(()=>{const i=DB.staff.findIndex(x=>x.e==='99887766');staffEdit(i)});
 await p.waitForFunction(()=>document.activeElement&&/^se_/.test(document.activeElement.id));   // то же: ждём курсор окна
 await p.fill('#se_x','декрет');await p.click('#md button.p');await H.settle(p,700);
 r=await p.evaluate(()=>DB.staff.filter(x=>x.e==='99887766'));
 H.check('изменён (пометка декрет), без дубля',r.length===1&&r[0].x==='декрет');
 // резидент без справочника → + в справочник
 const pid=await p.evaluate(()=>{const P=DB.people.find(x=>!staffRows().find(r=>r.p===x&&r.s));return P&&P.id});
 if(pid){await p.evaluate((id)=>staffEdit(-1,id),pid);const v=await p.evaluate(()=>({n:$('#se_n').value,k:$('#se_k').value}));await p.click('#md button.p');await H.settle(p,700);
  const ok=await p.evaluate((id)=>staffRows().find(r=>r.p&&r.p.id===id).s!=null,pid);H.check('«+ в справочник» из проживающего: '+v.n+' '+v.k,ok);}
 // удаление
 await p.evaluate(()=>{const i=DB.staff.findIndex(x=>x.n==='Erlan');staffEdit(i)});
 await p.click('text=Удалить из справочника');await H.dlg(p,true);await H.settle(p,700);
 r=await p.evaluate(()=>DB.staff.some(x=>x.n==='Erlan'));
 H.check('удалён',!r);
 H.section('Синхронизация и повторная загрузка');
 await H.settle(p,1500);
 const q=await H.open(B,'kerege','index','employees');await H.settle(q,1500);
 r=await q.evaluate(()=>({a:DB.staff.some(x=>x.e==='99887766'&&x.x==='декрет'),e:DB.staff.some(x=>x.n==='Erlan'),n:DB.staff.length}));
 const nA=await p.evaluate(()=>DB.staff.length);
 H.check('второй компьютер видит изменения справочника',r.a&&!r.e&&r.n===nA,JSON.stringify(r)+' A='+nA);
 await p.evaluate(()=>{S.emp.q='live';go('employees')});
 await q.evaluate(()=>{staffEdit(-1);$('#se_n').value='Live';$('#se_s').value='Test';$('#se_w').value='';staffSave()});await H.settle(q,1500);await H.settle(p,800);
 r=await p.evaluate(()=>({has:DB.staff.some(x=>x.n==='Live'),ui:$('#res')?.innerText.includes('Live Test')}));
 H.check('A видит добавление с B вживую (и страница обновилась)',r.has&&r.ui,JSON.stringify(r));
 // повторная загрузка файла: ручные остаются
 await H.importFile(p,'importStaff','kerege_z.xlsx');const msg=await H.dlg(p,true);await H.settle(p,500);
 r=await p.evaluate(()=>({m:DB.staff.filter(x=>x.m).map(x=>x.n),n:DB.staff.length}));
 H.check('повторная загрузка файла сохраняет ручные записи',r.m.includes('Aidos')&&r.m.includes('Live'),JSON.stringify(r)+' | '+msg.replace(/\s+/g,' ').slice(0,200));
 H.check('нет ошибок JS',!errs.length,errs.join('; '));
 await p.evaluate(()=>{go('employees');staffEdit(DB.staff.findIndex(x=>x.n==='Aidos'))});await p.screenshot({path:require('path').join(__dirname, 'out', 'emp_edit.png')});
 await p.evaluate(()=>{closeM();go('employees')});await p.screenshot({path:require('path').join(__dirname, 'out', 'emp_list.png')});
 console.log(`\n${H.R.ok} ok / ${H.R.fail} fail`);await b.close();process.exit(0)})().catch(e=>{console.error(e);process.exit(1)});
