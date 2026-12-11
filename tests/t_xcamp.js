// Поиск по трём городкам и сообщение о переселении
const H = require('./harness');
H.XMV = true;
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  const now = srv.now();
  const kp = (id, name, sur, emp, key) => srv.tbl('kerege_people').set(id, { id, data: { id: +id, key, name, sur, emp, comp: 'ТОО Тест', dept: 'Бурение', in: '2026-12-01', out: '2026-12-30' }, updated_at: now });
  kp('5001', 'Пётр', 'Переездов', '777', 'A|12'); kp('5002', 'Ольга', 'Безномерова', '', 'A|14'); kp('5003', 'Иван', 'Другой', '888', 'A|15'); kp('5004', 'Dilnaz', 'Azamatova', '', 'A|24');
  srv.tbl('permanent_people').set('6001', { id: '6001', data: { id: 6001, key: 'B1|204', name: 'Пётр', sur: 'Переездов', emp: '0777' }, updated_at: now });
  H.section('Поиск по трём городкам', 'turan');
  const C1 = await H.computer(b, srv, 'A');
  const p = await H.open(C1, 'turan', 'index', 'board', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  await H.seedTuran(p); await H.settle(p, 300);
  await p.fill('#q', 'Переездов'); await p.waitForFunction(() => /В других городках/.test($('#main').textContent), null, { timeout: 10000 });
  let t = await p.evaluate(() => [...document.querySelectorAll('#main h3')].map((h) => h.textContent).join(' | ') + ' || ' + $('#main').textContent);
  H.check('раздел «В других городках»: Kerege и Permanent с комнатами', /В других городках 2/.test(t) && /Kerege Camp/.test(t) && /Permanent Camp/.test(t) && /A-12/.test(t) && /B1-204/.test(t), t.slice(0, 300));
  await p.fill('#q', '888'); await H.settle(p, 400);
  t = await p.evaluate(() => $('#main').textContent);
  H.check('поиск по табельному №', /Другой/.test(t) && /Kerege/.test(t), t.slice(0, 200));
  // печать по буквам: результат других городков появляется, даже если запрос успел измениться
  await p.evaluate(() => { XC.L = null; }); await p.fill('#q', 'д'); await p.fill('#q', 'ди'); await p.fill('#q', 'диль');
  await H.settle(p, 1500);
  t = await p.evaluate(() => $('#main').textContent);
  H.check('печать по буквам: «диль» находит Dilnaz в Kerege, без зависшего «Ищем…»', /Dilnaz Azamatova/.test(t) && !/Ищем в других/.test(t), t.slice(0, 200));
  await p.fill('#q', ''); await H.settle(p, 200);

  H.section('Заселение человека, который числится в другом городке', 'turan');
  const free = await p.evaluate(() => Object.keys(DB.rooms).find((k) => !DB.people.some((x) => x.key === k) && !uiRoomSt(DB.rooms[k])));
  await p.evaluate((k) => { openRoom(k, 'in'); $('#fn').value = 'Пётр'; $('#fu').value = 'Переездов'; $('#fe').value = '777'; doIn(k); }, free);
  const d = await H.dlg(p, true);
  H.check('сообщение: числится в Kerege и Permanent с комнатами', /ещё числится/.test(d) && /Kerege Camp/.test(d) && /A-12/.test(d) && /Permanent Camp/.test(d) && /B1-204/.test(d), d);
  await H.settle(p, 1200);
  const M = srv.dump('msgs');
  H.check('ресепшенам обоих городков ушло сообщение о переселении', M.length === 2 && M.some((m) => m.to === 'camp:kerege' && /A-12/.test(m.text) && /теперь живёт в Turan Camp, комната/.test(m.text)) && M.some((m) => m.to === 'camp:permanent'), JSON.stringify(M.map((m) => [m.to, m.text])));
  t = await p.evaluate(() => DB.people.some((x) => x.emp === '777'));
  H.check('сам человек заселён', t);
  // без табельного — по имени и фамилии; «Не отправлять» — сообщения нет
  const free2 = await p.evaluate(() => Object.keys(DB.rooms).find((k) => !DB.people.some((x) => x.key === k) && !uiRoomSt(DB.rooms[k])));
  await p.evaluate((k) => { openRoom(k, 'in'); $('#fn').value = 'Ольга'; $('#fu').value = 'безномерова'; doIn(k); }, free2);
  const d2 = await H.dlg(p, false); await H.settle(p, 800);
  H.check('без таб. № — совпадение по имени и фамилии; «Не отправлять» — без сообщения', /Безномерова|безномерова/.test(d2) && /A-14/.test(d2) && srv.dump('msgs').length === 2, d2);
  // нет совпадения — нет окна
  const free3 = await p.evaluate(() => Object.keys(DB.rooms).find((k) => !DB.people.some((x) => x.key === k) && !uiRoomSt(DB.rooms[k])));
  await p.evaluate((k) => { openRoom(k, 'in'); $('#fn').value = 'Новый'; $('#fu').value = 'Человек'; $('#fe').value = '999'; doIn(k); }, free3);
  await H.settle(p, 1200);
  t = await p.evaluate(() => !!document.querySelector('#uidlg') && getComputedStyle(document.querySelector('#uidlg')).display !== 'none' && document.querySelector('#uidlg').classList.contains('on'));
  H.check('нет в других городках — окно не появляется', !t);

  // кириллица при заселении, латиница в другом городке
  const free4 = await p.evaluate(() => Object.keys(DB.rooms).find((k) => !DB.people.some((x) => x.key === k) && !uiRoomSt(DB.rooms[k])));
  await p.evaluate((k) => { openRoom(k, 'in'); $('#fn').value = 'Дильназ'; $('#fu').value = 'Азаматова'; doIn(k); }, free4);
  const d4 = await H.dlg(p, true); await H.settle(p, 1000);
  H.check('Дильназ Азаматова (кириллица) = Dilnaz Azamatova в Kerege — окно и сообщение', /A-24/.test(d4) && srv.dump('msgs').some((m) => /A-24/.test(m.text) && m.to === 'camp:kerege'), d4);
  H.section('Прибытие через Enclosement', 'turan');
  const e = await H.open(C1, 'turan', 'enclosement', '', 'ed@test.kz'); e.on('pageerror', (x) => errs.push('E:' + x.message));
  await H.settle(e, 800);
  const fr = await e.evaluate(() => { const d = uiOpDay(); const k = Object.keys(DB.rooms).find((k) => !DB.people.some((x) => x.key === k));
    mut(() => DB.enc.push({ id: 9101, n: 1, type: 'in', date: d, name: 'Иван', sur: 'Другой', emp: '888', comp: 'ТОО Тест' })); doArriveNow(9101, k, false, {}, null, ''); return k; });
  const d3 = await H.dlg(e, true); await H.settle(e, 1200);
  H.check('Enclosement: при прибытии то же сообщение, ушло в Kerege', /Kerege Camp/.test(d3) && /A-15/.test(d3) && srv.dump('msgs').some((m) => /Другой/.test(m.text) && m.to === 'camp:kerege'), d3);
  await e.close();
  H.section('Kerege получает сообщение', 'kerege');
  const C2 = await H.computer(b, srv, 'B');
  const k = await H.open(C2, 'kerege', 'index', 'board', 'k@test.kz'); k.on('pageerror', (e) => errs.push(e.message));
  await H.settle(k, 1500);
  t = await k.evaluate(() => ({ n: unread(), txt: myMsgs().map((m) => m.text).join(' | ') }));
  H.check('в Kerege новое сообщение о переселении', t.n >= 1 && /Переездов/.test(t.txt), JSON.stringify(t));
  await p.fill('#q', 'Переездов'); await H.settle(p, 600);
  t = await p.evaluate(() => $('#main').textContent);
  H.check('в поиске пометка «и здесь» — числится в двух местах', /и здесь/.test(t), t.slice(0, 200));
  // кто живёт сейчас — не дублируется в «Не проживают сейчас» (например, из рейтинга)
  t = await p.evaluate(() => { const x = DB.people.find((y) => y.sur === 'Азаматова'); rtSet(DB, x, { s: 5 }); DB.people.push({ ...x, id: 77001, name: 'Dilnaz', sur: 'Azamatova', key: x.key }); DB.people = DB.people.filter((y) => y.id !== x.id); return nameSearch('азаматова').map((y) => y.src); });
  H.check('живёт и есть в рейтинге — только «Проживают», без «был в лагере (рейтинг)»', t.length === 1 && t[0] === 'live', JSON.stringify(t));
  await p.evaluate(() => closeM()); await H.settle(p, 300); await p.setViewportSize({ width: 1280, height: 700 }); await p.screenshot({ path: __dirname + '/out/Поиск_городки.png' });
  H.section('Сброс поиска', 'turan');
  await p.evaluate(() => closeM()); await H.settle(p, 200);
  await p.fill('#q', 'Переездов'); await H.settle(p, 400);
  const xv = await p.isVisible('.srch .q-x');
  await p.setViewportSize({ width: 1280, height: 700 }); await p.screenshot({ path: __dirname + '/out/Поиск_крестик.png', clip: { x: 0, y: 0, width: 1280, height: 330 } });
  await p.evaluate(() => { S.dept = 'ОФ'; S.free = true; });
  await p.click('#side nav button[data-p=board]'); await H.settle(p, 300);
  t = await p.evaluate(() => ({ q: S.q, v: $('#q').value, dept: S.dept, free: S.free, title: $('#ptitle').textContent, x: getComputedStyle($('.srch .q-x')).display }));
  H.check('в поле поиска виден крестик; «Блоки» в меню сбрасывают поиск и фильтры', xv && t.q === '' && t.v === '' && !t.dept && !t.free && /Блок/.test(t.title) && t.x === 'none', JSON.stringify(t));
  await p.fill('#q', 'Переездов'); await H.settle(p, 300); await p.click('.srch .q-x'); await H.settle(p, 300);
  t = await p.evaluate(() => ({ q: S.q, title: $('#ptitle').textContent }));
  H.check('крестик очищает поиск и возвращает блоки', t.q === '' && /Блок/.test(t.title), JSON.stringify(t));
  H.check('нет ошибок JS', errs.length === 0, errs.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
