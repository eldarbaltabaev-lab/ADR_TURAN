// Резервная копия при закрытии отчёта: облако (таблица backups) или файл, если облако недоступно
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  const now = srv.now();
  srv.tbl('admins').set('boss@test.kz', { id: 'boss@test.kz', data: { name: 'Главный' }, updated_at: now });
  H.section('Резервная копия при закрытии отчёта', 'turan');
  const C1 = await H.computer(b, srv, 'A');
  const p = await H.open(C1, 'turan', 'index', 'dashboard', 'boss@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  const dl = []; p.on('download', (d) => dl.push(d.suggestedFilename()));
  const al = []; p.on('dialog', (d) => { al.push(d.message()); });
  await H.seedTuran(p); await H.settle(p, 300);
  const D = await p.evaluate(() => today());
  await p.evaluate(() => { closeReport(); }); await H.dlg(p, true);
  await p.waitForFunction((D) => DB.repDay && DB.repDay.d !== D, D, { timeout: 20000 }); await H.settle(p, 800);
  let rows = [...srv.tbl('backups').values()];
  const r = rows[0] || {};
  H.check('копия сохранена в облако: id «turan_<день>», городок, день', rows.length === 1 && r.id === 'turan_' + D && r.camp === 'turan' && r.day === D, JSON.stringify(rows.map((x) => [x.id, x.camp, x.day])));
  const db = r.data && r.data.db;
  H.check('в копии вся база без истории', !!db && db.people.length > 0 && Object.keys(db.rooms).length > 0 && !('hist' in db) && r.data.camp === 'turan', db ? Object.keys(db).join(',') : 'нет');
  let t = await p.evaluate(() => $('#toast').textContent);
  H.check('сообщение «резервная копия сохранена»', /резервная копия сохранена/.test(t), t);
  H.check('файл копии не скачивался (облако доступно)', !dl.some((n) => /backup/.test(n)), dl.join(','));
  // восстановление: копия совместима с «Восстановить из файла»
  const same = await p.evaluate((d) => d.people.length === DB.people.length, db);
  H.check('копия совпадает с базой', same);

  H.section('Облако недоступно (нет таблицы backups)', 'turan');
  srv.missing.add('backups'); dl.length = 0; al.length = 0;
  // наступил следующий календарный день: рабочий день снова «сегодня» (иначе второй раз подряд закрыть нельзя)
  await p.evaluate(() => { DB.repDay.d = uiIso(new Date()); save(); }); await H.settle(p, 300);
  const D2 = await p.evaluate(() => today());
  await p.evaluate(() => { closeReport(); }); await H.dlg(p, true);
  await p.waitForFunction((D) => DB.repDay && DB.repDay.d !== D, D2, { timeout: 30000 }); await H.settle(p, 800);
  H.check('копия скачана файлом на компьютер', dl.includes('turan_backup_' + D2 + '.json'), dl.join(','));
  H.check('предупреждение с подсказкой про backups.sql', al.some((m) => /backups\.sql/.test(m)), al.join(' | '));
  t = await p.evaluate(() => $('#toast').textContent);
  H.check('отчёт всё равно закрыт, без «копия сохранена»', /закрыт/.test(t) && !/копия сохранена/.test(t), t);

  H.section('Вкладка «Администратор»: список копий', 'turan');
  await p.evaluate(() => go('admin'));
  await p.waitForFunction(() => /Резервные копии/.test(document.querySelector('#main').textContent) && !ADM.busy, null, { timeout: 30000 }); await H.settle(p, 500);
  t = await p.evaluate(() => document.querySelector('#main').textContent);
  H.check('нет таблицы — подсказка выполнить backups.sql', /backups\.sql/.test(t));
  srv.missing.delete('backups');
  srv.tbl('backups').set('kerege_2026-12-01', { id: 'kerege_2026-12-01', camp: 'kerege', day: '2026-12-01', size: 2048, created_by: 'k@test.kz', data: { v: 1, camp: 'kerege', db: { people: [], rooms: {} } }, updated_at: now });
  await p.evaluate(() => admBk()); await H.settle(p, 600);
  t = await p.evaluate(() => { const c = [...document.querySelectorAll('#main .card')].find((x) => /Резервные копии/.test(x.textContent)); return { rows: c.querySelectorAll('tr').length - 1, txt: c.textContent, btn: c.querySelectorAll('button').length }; });
  H.check('список копий всех городков (Turan, Kerege), новые сверху', t.rows === 2 && /Kerege/.test(t.txt) && /Turan/.test(t.txt) && t.txt.indexOf('Turan') < t.txt.indexOf('Kerege'), JSON.stringify(t).slice(0, 300));
  dl.length = 0;
  await p.evaluate(() => admBkGet('kerege_2026-12-01')); await H.settle(p, 500);
  H.check('«Скачать» — файл kerege_backup_2026-12-01.json', dl.includes('kerege_backup_2026-12-01.json'), dl.join(','));
  await p.setViewportSize({ width: 1280, height: 900 });
  await p.evaluate(() => [...document.querySelectorAll('#main .card')].find((x) => /Резервные копии/.test(x.textContent)).scrollIntoView());
  await p.screenshot({ path: __dirname + '/out/Резервные_копии.png' });
  H.check('нет ошибок JS', errs.length === 0, errs.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
