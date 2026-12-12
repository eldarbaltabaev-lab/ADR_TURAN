const H=require('./harness');const fs=require('fs');
let ok=0,bad=0;const check=(n,c,d)=>{H.check(n,c,d);c?ok++:bad++;};
(async()=>{H.makePages();H.section('Рабочий день 15:00 и отчёт на момент закрытия','turan');const b=await H.launch();const srv=new H.Server();
 const A=await H.computer(b,srv,'A');const B=await H.computer(b,srv,'B');
 // 9 декабря, 10:00
 await A.clock.install({time:new Date('2026-12-09T10:00:00')});await B.clock.install({time:new Date('2026-12-09T10:00:00')});
 const p=await H.open(A,'permanent','index','data');
 await H.importFile(p,'importXlsx','permanent.xlsx');await p.waitForFunction(()=>DB.people.length>0,null,{timeout:30000});await H.settle(p,300);
 check('До 15:00 рабочий день — 09.12',await p.evaluate(()=>today())==='2026-12-09');
 const free=await p.evaluate(()=>Object.keys(DB.rooms).filter(k=>!DB.people.some(x=>x.key==k)).slice(0,3));
 const n0=await p.evaluate(()=>DB.people.length);
 // до 15:00: заселяем Утро, выселяем одного, переселяем одного
 await p.evaluate(k=>{openRoom(k,'in');$('#fn').value='Утро';$('#fu').value='Заселён';doIn(k)},free[0]);await H.settle(p,200);
 const vic=await p.evaluate(()=>DB.people.find(x=>x.out).id);
 // 9 декабря 16:00
 await p.clock.setFixedTime(new Date('2026-12-09T16:00:00'));
 check('После 15:00 без «Закрыть отчёт» рабочий день — всё ещё 09.12 (сам не переходит)',await p.evaluate(()=>today())==='2026-12-09');
 await p.evaluate(k=>{openRoom(k,'in');$('#fn').value='Вечер';$('#fu').value='Заселён';doIn(k)},free[1]);await H.settle(p,200);
 const ev=await p.evaluate(()=>DB.people.find(x=>x.name=='Вечер'));
 check('Заселённый после 15:00 до закрытия отчёта получает дату заезда 09.12',ev.in==='2026-12-09',ev.in);
 await p.evaluate(id=>checkout(id),vic);await H.settle(p,200);
 const mvP=await p.evaluate(()=>DB.people.find(x=>x.name!='Вечер'&&x.name!='Утро').id);
 const mvFrom=await p.evaluate(id=>DB.people.find(x=>x.id==id).key,mvP);
 await p.evaluate(([id,k])=>{askMove(DB.people.find(x=>x.id==id),k)},[mvP,free[2]]);await H.dlg(p,true);await H.settle(p,300);
 // 10 декабря 09:00: смотрим отчёт за 09.12 (закрыт 09.12 15:00)
 await p.clock.setFixedTime(new Date('2026-12-10T09:00:00'));
 const r=await p.evaluate(([vic,mvP])=>{const L=uiAsOf(DB,'2026-12-09');return {n:L.length,utro:L.some(x=>x.name=='Утро'),vecher:L.some(x=>x.name=='Вечер'),vic:L.some(x=>x.id==vic),mvKey:L.find(x=>x.id==mvP)?.key,now:DB.people.length,left:(DB.left||[]).length}},[vic,mvP]);
 check('Отчёт за 09.12: заехавший до 15:00 есть, после 15:00 — нет',r.utro&&!r.vecher,r);
 check('Отчёт за 09.12: выселенный после 15:00 ещё числится',r.vic);
 check('Отчёт за 09.12: переселённый после 15:00 — в прежней комнате',r.mvKey===mvFrom,[r.mvKey,mvFrom]);
 check('Отчёт за 09.12: число жильцов = было + 1 (утренний)',r.n===n0+1,[r.n,n0]);
 // дашборд с выбором дня
 await p.evaluate(()=>{go('dashboard');setDay('2026-12-09')});
 const dash=await p.evaluate(()=>({bar:$('#main .daybar')?.textContent.replace(/\s+/g,' '),past:!!$('#main .daybar.past'),people:DB.people.length}));
 check('Дашборд: выбран 09.12, плашка «данные на 15:00»',dash.past&&/Данные на 09\.12 15:00/.test(dash.bar),dash.bar.slice(0,160));
 await p.evaluate(()=>{closeM();S.open=null;});await p.screenshot({path:require('path').join(__dirname, 'out', 'dash_day.png'),clip:{x:240,y:80,width:1126,height:240}});check('Дашборд прошедшего дня не меняет реальные данные',dash.people===r.now,[dash.people,r.now]);
 const [d]=await Promise.all([p.waitForEvent('download'),p.evaluate(()=>{exportDashboard()})]);
 check('ADR за 09.12 скачивается с датой в имени',/^09_12_2026_ADR_PERMANENT/.test(d.suggestedFilename()),d.suggestedFilename());
 await d.saveAs(H.REPO + '/_t/day.xlsx');
 const X=require('xlsx');const w=X.readFile(H.REPO + '/_t/day.xlsx');let utro=0,vech=0;w.SheetNames.forEach(n=>X.utils.sheet_to_json(w.Sheets[n],{header:1,defval:''}).forEach(r=>{const t=r.join('|');if(/Утро\|Заселён/.test(t))utro++;if(/Вечер\|Заселён/.test(t))vech++;}));
 check('В файле ADR за 09.12: утренний есть, вечернего нет',utro>0&&vech===0,{utro,vech});
 // синхронизация архива выселенных
 const q=await H.open(B,'permanent','index','dashboard');await H.settle(q,300);
 const rb=await q.evaluate(([vic])=>({left:(DB.left||[]).some(x=>x.id==vic),inPeople:DB.people.some(x=>x.id==vic)}),[vic]);
 check('Второй компьютер: выселенный в архиве, не в жильцах',rb.left&&!rb.inPeople,rb);
 const srvRow=srv.dump('permanent_people').find(x=>x.id==vic);
 check('На сервере выселенный хранится с отметкой gone',!!srvRow&&!!srvRow.gone);
 // Enclosement: рабочий день
 const e=await H.open(A,'permanent','enclosement');
 check('Enclosement после 15:00 открывается на завтрашней дате',await e.evaluate(()=>{return S.date})==='2026-12-10');
 console.log(`Итого: ${ok} пройдено, ${bad} с ошибкой`);
 await b.close();process.exit(0)})().catch(e=>{H.crash(e);console.error('СБОЙ',e);process.exit(1)});
