// Администратор: роль из таблицы admins (меняется только в Supabase), вкладка обзора городков и сервера
const H = require('./harness');
(async () => { H.makePages();
  const b = await H.launch(); const srv = new H.Server(); const errs = [];
  const now = srv.now();
  srv.tbl('admins').set('boss@test.kz', { id: 'boss@test.kz', data: { name: 'Главный' }, updated_at: now });
  srv.tbl('kv').set('roles', { id: 'roles', data: { v: { 'ed@test.kz': { role: 'editor', name: 'Редактор' }, 'view@test.kz': { role: 'viewer', name: 'Смотрящий' } } }, updated_at: now });
  // Перманент: данные из ADR (импорт от имени администратора)
  H.section('Администратор: роль и меню', 'turan');
  const C1 = await H.computer(b, srv, 'A');
  const pp = await H.open(C1, 'permanent', 'index', 'board', 'boss@test.kz'); pp.on('pageerror', (e) => errs.push(e.message));
  await H.importFile(pp, 'importXlsx', 'permanent.xlsx'); await H.dlg(pp, true).catch(() => {}); await pp.waitForFunction(() => DB.people.length > 50, null, { timeout: 60000 }); await H.settle(pp, 400);
  const pst = await pp.evaluate(() => ({ role: sbRole, rooms: Object.keys(DB.rooms).length, people: DB.people.length }));
  H.check('администратор не в списке пользователей городка — полный доступ (импорт ADR прошёл)', pst.role === 'admin' && pst.people > 800, JSON.stringify(pst));
  const p = await H.open(C1, 'turan', 'index', 'dashboard', 'boss@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  await H.seedTuran(p); await H.settle(p, 300);
  let t = await p.evaluate(() => ({ role: sbRole, adm: sbIsAdmin, cls: document.body.classList.contains('adm'), ro: document.body.classList.contains('ro'), nav: getComputedStyle(document.querySelector('#side nav button[data-p=admin]')).display, ce: canEdit() }));
  H.check('почта из таблицы admins — роль «admin», полный доступ, пункт меню виден', t.role === 'admin' && t.adm && t.cls && !t.ro && t.nav !== 'none' && t.ce, JSON.stringify(t));
  await p.evaluate(() => go('admin'));
  await p.waitForFunction(() => document.querySelectorAll('#main .adm-g .card').length >= 3 && !/Загрузка/.test(document.querySelector('#main .bar').textContent), null, { timeout: 30000 });
  t = await p.evaluate(() => ({ page: S.page, title: $('#ptitle').textContent, cards: [...document.querySelector('#main .adm-g').querySelectorAll('.card h4')].map((h) => h.textContent.trim()), d: ADM.d.camps.map((x) => ({ id: x.c.id, rooms: x.rooms, people: x.people, ok: x.ok, last: Object.keys(x.last), roles: Object.keys(x.roles).length, n: x.counts.people })), txt: $('#main').textContent }));
  const per = t.d.find((x) => x.id === 'permanent'), tu = t.d.find((x) => x.id === 'turan');
  H.check('вкладка «Администратор»: карточки трёх городков', t.page === 'admin' && t.cards.length === 3 && /Turan/.test(t.cards[0]) && /Permanent/.test(t.cards[1]) && /Kerege/.test(t.cards[2]), JSON.stringify(t.cards));
  H.check('данные другого городка (Перманент) — из облака: комнаты, жильцы, последний импорт ADR', per.rooms === pst.rooms && per.people === pst.people && per.last.includes('ADR') && per.n === pst.people, JSON.stringify(per));
  H.check('этот городок (Туран): комнаты, пользователи', tu.rooms === 180 && tu.roles === 2, JSON.stringify(tu));
  H.check('сервер: таблицы, синхронизация, пользователи всех городков', /Сервер: таблицы Supabase/.test(t.txt) && /Синхронизация этого компьютера/.test(t.txt) && /ed@test\.kz/.test(t.txt) && /Администратор во всех городках/.test(t.txt), '');
  const s = await p.evaluate(() => sbStatus());
  H.check('sbStatus: облако, таблица admins, время отправки', s.ready && s.adminsOk && s.admins.includes('boss@test.kz') && !!s.lastPushAt && !!s.lastPullAt && s.pending === 0, JSON.stringify(s));
  // таблицы нет в базе → «нет»
  srv.missing.add('kerege_rooms');
  await p.evaluate(() => admLoad()); await p.waitForFunction(() => !ADM.busy);
  t = await p.evaluate(() => ({ k: ADM.d.camps.find((x) => x.c.id === 'kerege'), bad: document.querySelectorAll('#main .adm-t .bad').length }));
  H.check('нет таблицы в Supabase — городок «недоступен», в таблице сервера «нет»', !t.k.ok && t.k.counts.rooms === null && t.bad >= 1, JSON.stringify({ ok: t.k.ok, c: t.k.counts.rooms, bad: t.bad }));
  srv.missing.delete('kerege_rooms');
  // данные на вкладке только читаются
  const before = srv.reqs, up = await p.evaluate(async () => { const s0 = JSON.stringify(DB); await admLoad(); return JSON.stringify(DB) === s0; });
  H.check('обновление вкладки не меняет данные', up, '');

  H.section('Пользователи: администратора не изменить', 'turan');
  await p.evaluate(() => { S.dt = 'users'; go('data'); });
  t = await p.evaluate(() => { const it = [...document.querySelectorAll('#main .lst .it')]; const a = it.find((x) => /boss@test\.kz/.test(x.textContent)); return { lock: !!a && !!a.querySelector('.adm-lock'), sel: !!a && !!a.querySelector('select,button'), other: it.filter((x) => x.querySelector('select')).length, form: !!$('#u-e') }; });
  H.check('администратор в списке — с замком, без выбора роли и кнопки «Убрать»', t.lock && !t.sel && t.other === 2 && t.form, JSON.stringify(t));
  t = await p.evaluate(() => { $('#u-e').value = 'boss@test.kz'; $('#u-n').value = 'x'; $('#u-r').value = 'viewer'; usrAdd(); usrSet('boss@test.kz', 'viewer'); usrDel('boss@test.kz'); return { r: (DB.roles || {})['boss@test.kz'], role: sbRole }; });
  H.check('добавить / изменить / убрать администратора с сайта нельзя', !t.r && t.role === 'admin', JSON.stringify(t));
  await p.evaluate(() => { $('#u-e').value = 'new@test.kz'; $('#u-n').value = 'Новый'; $('#u-r').value = 'viewer'; usrAdd(); }); await H.settle(p, 300);
  t = await p.evaluate(() => DB.roles);
  H.check('администратор добавляет пользователя (себя в список не добавляет)', t['new@test.kz']?.role === 'viewer' && !t['boss@test.kz'], JSON.stringify(t));

  H.section('Не администратор', 'turan');
  const C2 = await H.computer(b, srv, 'B');
  const q = await H.open(C2, 'turan', 'index', 'admin', 'ed@test.kz'); q.on('pageerror', (e) => errs.push(e.message));
  await q.evaluate(() => go('admin'));
  t = await q.evaluate(() => ({ role: sbRole, page: S.page, nav: getComputedStyle(document.querySelector('#side nav button[data-p=admin]')).display, adm: document.body.classList.contains('adm') }));
  H.check('редактор: пункта меню нет, вкладка «Администратор» не открывается', t.role === 'editor' && t.page === 'dashboard' && t.nav === 'none' && !t.adm, JSON.stringify(t));
  await q.evaluate(() => { S.dt = 'users'; go('data'); });
  t = await q.evaluate(() => { const r0 = JSON.stringify(DB.roles); usrSet('view@test.kz', 'editor'); usrDel('new@test.kz'); return { form: !!$('#u-e'), sel: document.querySelectorAll('#main .lst select').length, same: JSON.stringify(DB.roles) === r0, txt: /меняет только администратор/.test($('#main').textContent) }; });
  H.check('когда администратор назначен, пользователей меняет только он', !t.form && !t.sel && t.same && t.txt, JSON.stringify(t));

  H.section('Без таблицы admins — как раньше', 'kerege');
  srv.missing.add('admins');
  const r = await H.open(C2, 'kerege', 'index', 'board', 'boss@test.kz'); r.on('pageerror', (e) => errs.push(e.message));
  t = await r.evaluate(() => ({ role: sbRole, adm: sbIsAdmin, ok: sbStatus().adminsOk, form: (() => { S.dt = 'users'; go('data'); return !!$('#u-e'); })() }));
  H.check('таблицы admins нет — администратора нет, у всех полный доступ, список пользователей меняется', t.role === 'editor' && !t.adm && !t.ok && t.form, JSON.stringify(t));
  srv.missing.delete('admins');

  H.check('нет ошибок JS', !errs.length && !C1.errors.length && !C2.errors.length, errs.concat(C1.errors, C2.errors).join('; ').slice(0, 400));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
