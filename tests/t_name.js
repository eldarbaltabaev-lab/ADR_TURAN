const H=require('./harness');const fs=require('fs');
let ok=0,bad=0;const check=(n,c,d)=>{H.check(n,c,d);c?ok++:bad++;};
(async()=>{H.makePages();H.section('Поиск по ФИО без табельного (заселение, бронь, закрепление)','permanent');fs.copyFileSync(H.DATA + 'turan_z.xlsx',H.REPO + '/_t/turan_z.xlsx');
 const b=await H.launch();const srv=new H.Server();const A=await H.computer(b,srv,'A',{width:1366,height:900});
 const p=await H.open(A,'turan','index','data');const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluate(()=>{DB.rooms={};for(const bl of ['A1','A2'])for(let f=1;f<=2;f++)for(let n=1;n<=14;n++){const k=bl+'|'+(f*100+n);DB.rooms[k]={key:k,b:bl,n:f*100+n,f,dept:''};}DB.people=[{id:newId(),key:'A1|101',name:'Ivan',sur:'Petrov',emp:'',comp:'TOO Podryad',in:'2026-12-01',out:'2026-12-20'}];save();});
 await H.importFile(p,'importStaff','turan_z.xlsx');await H.dlg(p,true);await H.settle(p,300);
 // 1. поиск в шапке по-русски — человек из справочника без таб. №
 await p.evaluate(()=>{S.q='@@N2@@';go('board')});
 let t=await p.textContent('#main');
 check('Шапка: «@@N2@@» (по-русски) находит Yermek @@N1@@ из справочника',/Не проживают сейчас/.test(t)&&/Yermek @@N1@@/.test(t)&&/справочник/.test(t));
 await p.evaluate(()=>{S.q='Ермек @@N2@@';go('board')});check('Шапка: порядок слов «Имя Фамилия» по-русски',/Yermek @@N1@@/.test(await p.textContent('#main')));
 await p.evaluate(()=>{S.q='@@N4@@';go('board')});check('Шапка: опечатка «@@N4@@» тоже находит',/Yermek @@N1@@/.test(await p.textContent('#main')));
 await p.evaluate(()=>{S.q='Петров';go('board')});t=await p.textContent('#main');check('Шапка: проживающий подрядчик «Петров» → Ivan Petrov',/Проживают\s*1/.test(t)&&/Ivan Petrov/.test(t));
 // 2. заселение по ФИО
 await p.evaluate(()=>{S.q='';openRoom('A1|102','in')});
 await p.fill('#nf-in','@@N3@@');await p.waitForTimeout(400);
 const res=await p.$$eval('#nf-in-r .nf-i',L=>L.map(x=>x.textContent.replace(/\s+/g,' ').trim()));
 check('Заселение: поиск по ФИО показывает варианты',res.length>0&&/Yermek @@N1@@/.test(res[0]),res[0]);
 await p.screenshot({path:require('path').join(__dirname, 'out', 'nf_in.png')});
 await p.click('#nf-in-r .nf-i >> nth=0');
 const f=await p.evaluate(()=>({n:$('#fn').value,u:$('#fu').value,c:$('#fc').value,e:$('#fe').value}));
 check('Выбор подставил имя, фамилию и компанию',f.n=='Yermek'&&f.u=='@@N1@@'&&f.c=='Eurasia Service Solutions',f);
 await p.evaluate(()=>{doIn('A1|102')});await H.settle(p,300);
 const live=srv.dump('people').find(x=>x.sur=='@@N1@@');
 check('Заселён и ушёл на сервер (компания из справочника)',!!live&&live.comp=='Eurasia Service Solutions'&&live.key=='A1|102');
 await p.evaluate(()=>{S.q='Sakhazanov';go('board')});t=await p.textContent('#main');check('После заселения: латиница с опечаткой «Sakhazanov» → проживает',/Проживают\s*1/.test(t)&&/A1-102/.test(t));
 // 3. уже живёт → предлагает переселить
 await p.evaluate(()=>{S.q='';openRoom('A2|101','in')});await p.fill('#nf-in','petrov');await p.waitForTimeout(400);await p.click('#nf-in-r .nf-i >> nth=0');
 const mv=await H.dlg(p,false);check('Подрядчик уже живёт → «Переселить сотрудника?», а не второй раз',!!mv&&/Переселить/.test(mv));
 // 4. страница сотрудников
 await p.evaluate(()=>{closeM&&closeM();go('employees');S.emp.q='@@N8@@ Нурбол';listEmp()});t=await p.textContent('#res');
 check('Сотрудники: «@@N8@@ Нурбол» → Nurbol @@N7@@',/Nurbol @@N7@@/.test(t),t.match(/Найдено\s*\d+/)[0]);
 // 5. выехал
 await p.evaluate(()=>{const x=DB.people.find(p=>p.sur=='Petrov');uiGone(DB,x);save();S.q='петров';go('board')});t=await p.textContent('#main');
 check('Выселенный подрядчик находится как «выехал … из A1-101»',/выехал/.test(t)&&/A1-101/.test(t));
 // 6. бронь
 await p.evaluate(()=>{S.q='';openRoom('A2|103','book')});await p.fill('#nf-bk','айгерім @@N6@@');await p.waitForTimeout(400);
 const r6=await p.$$eval('#nf-bk-r .nf-i',L=>L.map(x=>x.textContent.replace(/\s+/g,' ')));
 await p.click('#nf-bk-r .nf-i >> nth=0');const bf=await p.evaluate(()=>[$('#bn').value,$('#bu').value,$('#bc').value]);
 check('Бронь: казахские буквы «@@N6@@» → Aigerim @@N5@@',bf[1]=='@@N5@@',[bf,r6[0]]);
 // 7. скорость на 5300 записях
 const ms=await p.evaluate(()=>{const t=performance.now();for(let i=0;i<5;i++)nameSearch('@@N3@@');return Math.round((performance.now()-t)/5)});
 check('Скорость поиска по ~5300 людям',ms<150,ms+' мс');
 check('Нет ошибок JavaScript',!errs.length,errs);
 console.log(`Итого: ${ok} пройдено, ${bad} с ошибкой`);await b.close();process.exit(0)})().catch(e=>{H.crash(e);console.error('СБОЙ',e);process.exit(1)});
