// Бронь находит тех же людей, что страница «Сотрудники»: таб. №, ФИО, список активных, «Заселить по списку» (данные вымышленные)
const H=require('./harness');
let ok=0,bad=0;const check=(n,c,d)=>{H.check(n,c,d);c?ok++:bad++;};
(async()=>{H.makePages();H.section('Бронь: поиск сотрудника как на странице «Сотрудники»','turan');
 const b=await H.launch();const srv=new H.Server();const A=await H.computer(b,srv,'A',{width:1366,height:900});
 const p=await H.open(A,'turan','index','data');const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.evaluate(async()=>{DB.rooms={};for(let n=101;n<=110;n++){const k='A1|'+n;DB.rooms[k]={key:k,b:'A1',n,f:1,dept:''};}
  DB.staff=[{n:'Aidar',s:'Testov',e:'5001',c:'TOO Alfa',k:'A1|101',f:'Тестов Айдар'},{n:'Bolat',s:'Dvoinov',e:'6001',c:'TOO Beta'},{n:'Bolat',s:'Dvoinov',e:'6002',c:'TOO Gamma'}];
  DB.assign=[{id:newId(),key:'A1|101',name:'Chuzhoi',sur:'Chelovek',emp:'5001',shift:'A'}];
  await actSet({v:'t1',at:'2026-12-01',L:[['007007','Daniyar','Sampleov','TOO Delta','Цех','Самплеев Данияр Ерланович']]});save();});
 const T=await p.evaluate(async()=>{const out={};
  openRoom('A1|102','book');$('#be').value='5001';await fillBook();out.a=[$('#bn').value,$('#bu').value,$('#bc').value];
  openRoom('A1|102','book');$('#be').value='7007';await fillBook();out.b=[$('#bn').value,$('#bu').value,$('#bc').value];
  openRoom('A1|102','book');$('#be').value='9999';await fillBook();out.c=$('#bn').value;
  out.d=bkParse('Самплеев Данияр Ерланович');out.e=bkParse('Testov Aidar');out.f=bkParse('Dvoinov Bolat');out.g=bkParse('6002');
  closeM();go('employees');S.emp.q='Testov';listEmp();out.h=$('#res').textContent;return out;});
 check('Таб. № 5001 → ФИО из справочника, а не чужое из закрепления ADR',T.a.join('|')==='Aidar|Testov|TOO Alfa',T.a);
 check('Таб. № 7007 (в списке активных 007007) → найден',T.b.join('|')==='Daniyar|Sampleov|TOO Delta',T.b);
 check('Неизвестный таб. № → поля пустые',T.c==='');
 check('Список: «Фамилия Имя Отчество» по-русски → человек из списка активных с таб. №',T.d&&T.d.found&&T.d.sur==='Sampleov'&&T.d.emp==='007007',T.d);
 check('Список: «Testov Aidar» без таб. № → найден с таб. №',T.e&&T.e.found&&T.e.emp==='5001',T.e);
 check('Список: два одинаковых ФИО → не угадываем',T.f&&!T.f.found&&!T.f.emp,T.f);
 check('Список: таб. № 6002 → нужный из двух тёзок',T.g&&T.g.found&&T.g.emp==='6002',T.g);
 check('Сотрудники: тот же человек виден на странице',/Testov/.test(T.h));
 // поиск по ФИО в карточке брони
 await p.evaluate(()=>{closeM();openRoom('A1|103','book')});await p.fill('#nf-bk','Самплеев');await p.waitForTimeout(400);
 await p.click('#nf-bk-r .nf-i >> nth=0');const f=await p.evaluate(()=>[$('#be').value,$('#bn').value,$('#bc').value]);
 check('Поиск по ФИО в брони → таб. №, имя и компания',f.join('|')==='007007|Daniyar|TOO Delta',f);
 // таб. № без Enter: ушли из поля — тоже подставилось
 await p.evaluate(()=>{closeM();openRoom('A1|104','book')});await p.fill('#be','5001');await p.click('#bu');await p.waitForTimeout(200);
 check('Таб. № без Enter (переход в другое поле) → подставилось',await p.evaluate(()=>$('#bn').value)==='Aidar');
 // закреплена (имя, фамилия, компания), а в рейтинге / старой брони ФИО целиком в «Имени» и без компании
 await p.evaluate(()=>{closeM();DB.assign.push({id:newId(),key:'A1|105',name:'Zoya',sur:'Testimbetova',emp:'',comp:'TOO Omega',shift:'B'});
  DB.rating=DB.rating||{};DB.rating['nzoya testimbetova']={name:'Zoya Testimbetova',sur:'',emp:'',comp:'',s:4};
  DB.book.push({id:newId(),key:'A1|109',name:'Zoya Testimbetova',sur:'',emp:'',comp:'',from:'2026-11-01',to:'2026-11-05'});save();openRoom('A1|106','book')});
 await p.fill('#nf-bk','Testimbetova');await p.waitForTimeout(400);
 const zr=await p.$$eval('#nf-bk-r .nf-i',L=>L.map(x=>x.textContent.replace(/\s+/g,' ')));
 await p.click('#nf-bk-r .nf-i >> nth=0');const zf=await p.evaluate(()=>[$('#bn').value,$('#bu').value,$('#bc').value]);
 check('Закреплённая: в брони имя, фамилия и компания как в закреплении',zf.join('|')==='Zoya|Testimbetova|TOO Omega',zf);
 check('Один человек — одна строка в поиске (без дублей из рейтинга и старой брони)',zr.length===1&&/закреплён A1-105/.test(zr[0]),zr);
 const ze=await p.evaluate(()=>{DB.rating['nzoya testimbetova'].emp='7701';DB.assign.find(a=>a.sur==='Testimbetova').emp='7701';const f=findByEmp('7701');return [f.name,f.sur,f.comp];});
 check('По таб. №: неполная запись рейтинга дополняется из закрепления',ze.join('|')==='Zoya|Testimbetova|TOO Omega',ze);
 check('Нет ошибок JavaScript',!errs.length,errs);
 console.log(`Итого: ${ok} пройдено, ${bad} с ошибкой`);await b.close();process.exit(0)})().catch(e=>{H.crash(e);console.error('СБОЙ',e);process.exit(1)});
