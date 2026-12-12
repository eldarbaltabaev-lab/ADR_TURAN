// Закрепление за человеком: поиск по ФИО в окне комнаты и на странице «Закрепления» (вымышленные данные)
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  H.section('Закрепление: поиск по ФИО', 'turan');
  const C = await H.computer(b, srv, 'A');
  const p = await H.open(C, 'turan', 'index', 'dashboard', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  await H.seedTuran(p); await H.settle(p, 300);
  const K = await p.evaluate(() => {
    const ks = Object.keys(DB.rooms), free = ks.filter((k) => !DB.people.some((x) => x.key === k));
    DB.staff = [{ e: '', n: 'Данияр', s: 'Безтабельный', c: 'ТОО Подряд', k: '', w: '', x: '' }];
    DB.people.push({ id: 91001, key: free[0], name: 'Асель', sur: 'Живущая', emp: '5151', comp: 'ТОО Вахта', shift: 'B', in: today(), out: today() });
    DB.assign.push({ id: 91002, key: free[1], shift: 'A', name: 'Асель', sur: 'Живущая', emp: '5151' });
    save(); return { live: free[0], asg: free[1], target: free[2] };
  });
  // окно комнаты → «Закрепления»
  await p.evaluate((k) => openRoom(k, 'assign'), K.target); await H.settle(p, 200);
  H.check('в окне комнаты на вкладке «Закрепления» есть поиск по ФИО', !!(await p.$('#nf-as')));
  await p.fill('#nf-as', 'безтабельный'); await H.settle(p, 500);
  let t = await p.evaluate(() => $('#nf-as-r').textContent);
  H.check('находит человека из справочника без таб. №', /Данияр Безтабельный/.test(t), t.slice(0, 150));
  await p.click('#nf-as-r .nf-i >> nth=0'); await H.settle(p, 200);
  t = await p.evaluate(() => [$('#ae').value, $('#an').value, $('#au').value].join('|'));
  H.check('подставлены имя и фамилия', t === '|Данияр|Безтабельный', t);
  await p.evaluate((k) => addA(k), K.target); await H.settle(p, 200);
  t = await p.evaluate((k) => DB.assign.filter((a) => a.key === k).map((a) => nm(a)).join(','), K.target);
  H.check('закрепление создано', t === 'Данияр Безтабельный', t);
  // компания закрепления: видна в списке, «Заселить» подставляет её в форму заселения
  await p.evaluate((k) => openRoom(k, 'assign'), K.target); await H.settle(p, 200);
  t = await p.evaluate(() => $('#md .lst').textContent);
  H.check('в закреплении видна компания из справочника', /Данияр Безтабельный.*ТОО Подряд/.test(t), t.slice(0, 120));
  await p.click('#md .lst button:has-text("Заселить")'); await H.settle(p, 200);
  t = await p.evaluate(() => [$('#fn').value, $('#fu').value, $('#fc').value].join('|'));
  H.check('«Заселить» из закрепления — компания подставлена', t === 'Данияр|Безтабельный|ТОО Подряд', t);
  // таб. № + Enter: человек есть только в закреплении — компания из справочника
  t = await p.evaluate((K) => { DB.staff = [...DB.staff, { e: '6161', n: 'Ербол', s: 'Закреплённый', c: 'ТОО Штат', k: '', w: '', x: '' }]; DB.assign.push({ id: 91003, key: K.asg, shift: 'B', name: 'Ербол', sur: 'Закреплённый', emp: '6161' }); const x = findByEmp('6161'); return x ? [nm(x), x.comp, x.shift].join('|') : ''; }, K);
  H.check('таб. № закреплённого → компания из справочника', t === 'Ербол Закреплённый|ТОО Штат|B', t);
  await p.evaluate((k) => openRoom(k, 'assign'), K.target); await H.settle(p, 200);
  // уже закреплён — предупреждение
  await p.fill('#nf-as', 'живущая'); await H.settle(p, 500);
  await p.click('#nf-as-r .nf-i >> nth=0'); await H.settle(p, 100);
  t = await p.evaluate(() => [$('#ae').value, $('#an').value, $('#as').value, $('#toast')?.textContent || document.body.textContent.match(/уже закреплён[^\n]*/)?.[0] || ''].join('|'));
  H.check('уже закреплённый: таб. №, вахта и предупреждение «уже закреплён»', /^5151\|Асель\|B\|.*уже закреплён/.test(t), t);
  await p.evaluate(() => closeM());
  // страница «Закрепления»
  await p.evaluate(() => go('assign')); await H.settle(p, 200);
  H.check('на странице «Закрепления» есть поиск по ФИО', !!(await p.$('#nf-pa')));
  await p.fill('#nf-pa', 'живущая'); await H.settle(p, 500);
  await p.click('#nf-pa-r .nf-i >> nth=0'); await H.settle(p, 100);
  t = await p.evaluate(() => [$('#pe').value, $('#pn').value, $('#pu').value, $('#pb').value + '|' + $('#pr').value].join('|'));
  const lk = await p.evaluate((k) => k.split('|')[0] + '|' + DB.rooms[k].n, K.live);
  H.check('подставлены таб. №, ФИО и комната, где живёт', t === '5151|Асель|Живущая|' + lk, t);
  await p.fill('#nf-pa', 'безтаб'); await H.settle(p, 500);
  await p.click('#nf-pa-r .nf-i >> nth=0'); await H.settle(p, 100);
  await p.evaluate((k) => { $('#pb').value = k.split('|')[0]; $('#pr').value = DB.rooms[k].n; }, K.asg);
  await p.evaluate(() => gPers()); await H.settle(p, 200);
  t = await p.evaluate((k) => DB.assign.filter((a) => a.key === k).map((a) => nm(a)).sort().join(','), K.asg);
  H.check('закрепление со страницы создано', t === 'Асель Живущая,Данияр Безтабельный,Ербол Закреплённый', t);
  H.check('нет ошибок JS', errs.length === 0, errs.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
