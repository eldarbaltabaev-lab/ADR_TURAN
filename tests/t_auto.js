// Данные обновляются сами: живое соединение потеряло события, курсор в строке поиска, вкладка «Администратор»
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(), srv = new H.Server(), errs = [], now = srv.now();
  srv.tbl('admins').set('boss@test.kz', { id: 'boss@test.kz', data: { name: 'Главный' }, updated_at: now });
  const row = (t, id, data) => srv.tbl(t).set(String(id), { id: String(id), data, updated_at: srv.now() });
  for (let n = 101; n <= 104; n++) row('rooms', 'A1|' + n, { key: 'A1|' + n, b: 'A1', n, f: 1, dept: '' });
  row('people', 1, { id: 1, key: 'A1|101', name: 'Ivan', sur: 'Testov', emp: '7001', comp: 'TOO Test', in: '2026-01-10' });
  const A = await H.computer(b, srv, 'A'), p = await H.open(A, 'turan', 'index', 'dashboard', 'boss@test.kz'); p.on('pageerror', (e) => errs.push(e.message)); await H.settle(p, 600);
  const E = await H.open(A, 'turan', 'enclosement', null, 'boss@test.kz'); E.on('pageerror', (e) => errs.push(e.message)); await H.settle(E, 400);
  const has = (pg, id, ms) => pg.waitForFunction((i) => DB.people.some((x) => x.id === i), id, { timeout: ms }).then(() => true, () => false);
  const until = async (f, ms) => { for (const t = Date.now(); !f() && Date.now() - t < ms;) await p.waitForTimeout(50); return f(); };
  const later = (ms) => p.evaluate((m) => { const d = Date.now.bind(Date); Date.now = () => d() + m; }, ms);
  const ev = (t, id) => srv.broadcast(t, [{ eventType: 'UPDATE', new: srv.tbl(t).get(String(id)), old: null }]);

  H.section('Живое соединение потеряло события', 'turan'); await p.bringToFront();
  row('people', 2, { id: 2, key: 'A1|102', name: 'Petr', sur: 'Lost', emp: '7002', comp: 'TOO Test', in: '2026-01-10' });          // событие не пришло
  H.check('сразу его нет (событие потеряно)', !(await has(p, 2, 1500)));
  await later(310000); H.check('в тишине страница догрузила его сама', await has(p, 2, 14000));
  // база ответила до правки, а ответ дошёл после того, как правка сделана здесь и уже отправлена: старое не должно вернуться
  row('people', 1, { ...srv.tbl('people').get('1').data, dept: 'Было' }); ev('people', 1); await p.waitForFunction(() => DB.people.find((x) => x.id === 1).dept === 'Было'); await p.waitForTimeout(500); await H.settle(p, 2500);      // тишина: своё ушло, эхо пришло
  const h0 = srv.handle; let slow = 0;
  srv.handle = async function (op, pg) { const r = await h0.call(this, op, pg); if (op.since && op.t === 'people') { slow++; await new Promise((z) => setTimeout(z, 3000)); slow++; } return r; };
  await later(310000); await until(() => slow, 14000);
  await p.evaluate(() => { DB.people.find((x) => x.id === 1).dept = 'Моя правка'; save(); });
  await until(() => srv.tbl('people').get('1').data.dept === 'Моя правка', 5000);
  H.check('правка отправлена раньше, чем дошёл старый ответ', slow === 1); let back = false;
  await until(() => slow > 1, 5000); for (let i = 0; i < 15; i++) { await p.waitForTimeout(100); if (await p.evaluate(() => DB.people.find((x) => x.id === 1).dept !== 'Моя правка')) back = true; }
  srv.handle = h0; H.check('старый ответ не вернул прежнее значение', !back && srv.tbl('people').get('1').data.dept === 'Моя правка');

  H.section('Курсор в строке поиска', 'turan');
  await p.evaluate(() => go('dashboard')); await p.focus('#q'); let n = await p.innerText('#main');
  row('people', 3, { id: 3, key: 'A1|103', name: 'Anna', sur: 'Nova', emp: '7003', comp: 'TOO Test', in: '2026-01-10' }); ev('people', 3);
  H.check('страница обновилась, хотя курсор в поиске', await p.waitForFunction((x) => $('#main').innerText !== x, n, { timeout: 5000 }).then(() => true, () => false));
  H.check('курсор остался в поиске', await p.evaluate(() => document.activeElement.id === 'q'));
  await p.fill('#q', 'Testov'); await p.waitForFunction(() => /Ivan Testov|Testov Ivan/.test($('#main').innerText)); row('people', 4, { id: 4, key: 'A1|104', name: 'Olga', sur: 'Testova', emp: '7004', comp: 'TOO Test', in: '2026-01-10' }); ev('people', 4);
  H.check('найденные в поиске тоже обновляются', await p.waitForFunction(() => /Olga/.test($('#main').innerText), null, { timeout: 6000 }).then(() => true, () => false));
  await E.bringToFront(); await E.focus('#q'); const day = await E.evaluate(() => S.date);
  row('enc', 50, { id: 50, n: 1, type: 'in', date: day, time: '10:00', name: 'Enc', sur: 'Auto', emp: '7050', comp: 'TOO Test', block: 'A1', room: '102' }); ev('enc', 50);
  H.check('Enclosement: запись появилась, хотя курсор в поиске', await E.waitForFunction(() => /Auto/.test(document.body.innerText), null, { timeout: 5000 }).then(() => true, () => false));

  H.section('Вкладка «Администратор»', 'turan'); await p.bringToFront();
  await p.evaluate(() => { $('#q').value = S.q = ''; go('admin'); }); await p.waitForFunction(() => ADM.d && !ADM.busy && ADM.sig, null, { timeout: 15000 });
  n = await p.evaluate(() => ADM.d.at); await p.waitForTimeout(50); await p.evaluate(() => admTick()); await p.waitForTimeout(600);
  H.check('ничего не изменилось — заново не загружает', await p.evaluate(() => ADM.d.at) === n);
  row('permanent_people', 9, { id: 9, key: 'C1|1', name: 'Oleg', sur: 'Other', in: '2026-01-10' });
  await p.evaluate(() => { window.LOADS = 0; new MutationObserver(() => { if (/Загрузка…|Загружаем данные/.test($('#main').innerText)) LOADS++; }).observe($('#main'), { childList: true, subtree: true }); admTick(); });
  H.check('в другом городке заселили — сводка обновилась', await p.waitForFunction(() => ADM.d.camps.find((x) => x.c.id === 'permanent').people === 1 && !ADM.busy, null, { timeout: 8000 }).then(() => true, () => false));
  H.check('без мигания «Загрузка…»', await p.evaluate(() => LOADS === 0));
  H.check('нет ошибок на страницах', !errs.length, errs.join('; '));
  await b.close();
  console.log(`Итого: ${H.R.ok} ok / ${H.R.fail} fail`); process.exit(H.R.fail ? 1 : 0);
})().catch((e) => { console.log('СБОЙ', e); process.exit(1); });
