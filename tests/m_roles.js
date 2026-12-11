// Пользователи и доступ: пустой список, добавление/смена/удаление, «только просмотр» (что скрыто, что можно),
// мгновенная смена роли, роли отдельно по городкам, Enclosement у смотрителя, правила сервера (SQL).
const H = require('./harness');
const fs = require('fs');
const { check, metric, section, settle } = H;
const S2 = (p) => settle(p, 120);
const visBtns = (p) => p.evaluate(() => [...document.querySelectorAll('#main button.b, #main label.b, #md button.b')].filter((x) => x.offsetParent).map((x) => x.textContent.trim()).filter(Boolean));
(async () => {
  H.makePages(); const b = await H.launch(); const srv = new H.Server();
  const A = await H.computer(b, srv, 'A'), V = await H.computer(b, srv, 'V'), X = await H.computer(b, srv, 'X'), K = await H.computer(b, srv, 'K');
  const a = await H.open(A, 'permanent', 'index', 'data');
  await H.importFile(a, 'importXlsx', 'permanent.xlsx'); await a.waitForFunction(() => DB.people.length > 0, null, { timeout: 25000 }); await S2(a);

  section('Доступ: пустой список пользователей', 'permanent');
  const x0 = await H.open(X, 'permanent', 'index', 'dashboard', 'anyone@test.kz'); await S2(x0);
  check('Список пуст — у любого вошедшего полный доступ', (await x0.evaluate(() => window.sbRole)) === 'editor' && !(await x0.evaluate(() => document.body.classList.contains('ro'))));
  const srvSql = fs.readFileSync(H.REPO + '/supabase/roles_comments_messages.sql', 'utf8') + fs.readFileSync(H.REPO + '/supabase/camps_permanent_kerege.sql', 'utf8');
  check('Сервер (SQL): то же правило — пустой список = полный доступ, иначе кого нет в списке — только просмотр', /= '\{\}'::jsonb then false/.test(srvSql) && /if v = '\{\}'::jsonb then return false/.test(srvSql) && /'viewer'\) = 'viewer'/.test(srvSql));
  check('Сервер (SQL): смотритель не может записывать данные городка (insert/update/delete запрещены для rooms, people, assign, book, enc, kv)', /array\['rooms','people','assign','book','enc','kv'\]/.test(srvSql) && /as restrictive for insert to authenticated with check \(not public\.camp_is_viewer/.test(srvSql) && /as restrictive for delete/.test(srvSql));
  check('Сервер (SQL): комментарии и сообщения смотрителю разрешены, рейтинг — только тем, у кого полный доступ хотя бы в одном городке', /any_camp_editor/.test(srvSql) && !/array\['rooms','people','assign','book','enc','kv','comments','msgs'\] loop\s*\n\s*execute format\('create policy turan_viewer_no_insert/.test(srvSql));

  section('Доступ: добавление пользователей', 'permanent');
  await a.evaluate(() => { S.dt = 'users'; go('data'); });
  await a.fill('#u-e', 'не почта'); await a.fill('#u-n', 'X'); await a.evaluate(() => usrAdd());
  check('Неверная почта — отказ с подсказкой', /Укажите почту/.test(await a.evaluate(() => $('#toast').textContent)) && !Object.keys(await a.evaluate(() => DB.roles || {})).length);
  await a.fill('#u-e', 'Viewer@Test.kz'); await a.fill('#u-n', 'Смотритель'); await a.selectOption('#u-r', 'viewer'); await a.evaluate(() => usrAdd()); await S2(a);
  const R1 = await a.evaluate(() => DB.roles);
  check('Первым в список автоматически добавлен сам администратор с полным доступом (чтобы не потерять права)', R1['admin@test.kz'] && R1['admin@test.kz'].role === 'editor', Object.keys(R1));
  check('Почта сохранена в нижнем регистре (Viewer@Test.kz → viewer@test.kz)', !!R1['viewer@test.kz'] && R1['viewer@test.kz'].role === 'viewer');
  const xr = await x0.waitForFunction(() => window.sbRole === 'viewer', null, { timeout: 4000 }).then(() => true).catch(() => false);
  check('Тот, кого нет в списке, сразу стал «только просмотр» (без перезагрузки)', xr && (await x0.evaluate(() => document.body.classList.contains('ro'))));

  section('Доступ: «только просмотр» — что скрыто', 'permanent');
  const v = await H.open(V, 'permanent', 'index', 'dashboard', 'viewer@test.kz'); await S2(v);
  check('Смотритель: включён режим «только просмотр»', (await v.evaluate(() => window.sbRole)) === 'viewer');
  const hidden = {};
  for (const pg of ['dashboard', 'board', 'employees', 'assign', 'out', 'book', 'search', 'depts', 'data']) { await v.evaluate((pg) => { if (pg === 'data') S.dt = 'out'; go(pg); }, pg); hidden[pg] = await visBtns(v); }
  const bad = Object.entries(hidden).flatMap(([pg, L]) => L.filter((t) => /Импорт|Заселить|Выселить|Продлить|Удалить|Добавить департамент|Закрыть отчёт|Восстановить|Сохранить|Очистить/i.test(t)).map((t) => pg + ': ' + t));
  check('Кнопки изменения данных скрыты на всех страницах (импорт, заселить, выселить, продлить, удалить, закрыть отчёт, восстановить)', !bad.length, bad.slice(0, 6));
  const keep = Object.values(hidden).flat();
  check('Остались кнопки выгрузки: «Экспорт в Excel», «Скачать отчёт», «Скачать копию»', keep.some((t) => /Экспорт в Excel/.test(t)) && keep.some((t) => /Скачать отчёт/.test(t)) && keep.some((t) => /Скачать копию/.test(t)), [...new Set(keep)].slice(0, 12));
  const key = await v.evaluate(() => DB.people[0].key);
  const tabs = await v.evaluate((k) => { openRoom(k); return [...document.querySelectorAll('#md .mtabs button')].map((x) => x.textContent.replace(/\d+.*$/, '').trim()); }, key);
  check('Карточка комнаты: вкладок «Заселить» и «Брони» нет', !tabs.includes('Заселить') && !tabs.includes('Брони'), tabs);
  const inputsLocked = await v.evaluate(() => [...document.querySelectorAll('#md input')].every((x) => getComputedStyle(x).pointerEvents === 'none'));
  check('Карточка комнаты: поля нельзя редактировать', inputsLocked);
  await v.evaluate(() => closeM());

  section('Доступ: «только просмотр» — попытки изменить данные', 'permanent');
  const before = srv.dump('permanent_people').length + '|' + JSON.stringify(srv.tbl('permanent_kv').get('roles')?.data);
  const tries = await v.evaluate(() => {
    const r = {}; const n0 = DB.people.length;
    DB.people.pop(); save(); r.people = DB.people.length === n0;
    DB.roles = { ...DB.roles, 'viewer@test.kz': { role: 'editor', name: 'Взлом' } }; save(); r.roles = DB.roles['viewer@test.kz'].role === 'viewer';
    return r;
  });
  await v.waitForTimeout(900); await S2(v);
  const after = srv.dump('permanent_people').length + '|' + JSON.stringify(srv.tbl('permanent_kv').get('roles')?.data);
  check('Смотритель удалил жильца через консоль — изменение откатилось на его компьютере', tries.people);
  check('Смотритель попытался выдать себе полный доступ — откатилось', tries.roles);
  check('В облако ничего не ушло', before === after);
  const [dl] = await Promise.all([v.waitForEvent('download', { timeout: 15000 }).catch(() => null), v.evaluate(() => exportADR())]);
  check('Смотритель может скачать ADR', !!dl, dl && dl.suggestedFilename());
  const [dl2] = await Promise.all([v.waitForEvent('download', { timeout: 15000 }).catch(() => null), v.evaluate(() => backup())]);
  check('Смотритель может скачать резервную копию', !!dl2, dl2 && dl2.suggestedFilename());
  await v.evaluate((k) => { openRoom(k, 'cm'); $('#md textarea').value = 'Замечание смотрителя'; cmAdd(k); }, key); await S2(v);
  const cmA = await a.waitForFunction(() => (DB.comments || []).some((c) => c.text === 'Замечание смотрителя'), null, { timeout: 4000 }).then(() => true).catch(() => false);
  check('Смотритель может оставить комментарий к комнате — он виден у администратора', cmA);
  const stars = await v.evaluate(() => { go('rating'); const s = document.querySelector('.stars.ed'); return s ? getComputedStyle(s).pointerEvents : 'нет звёзд'; });
  check('Смотритель не может ставить оценки (звёзды не нажимаются)', stars === 'none' || stars === 'нет звёзд', stars);

  section('Доступ: смена роли и удаление из списка', 'permanent');
  await a.evaluate(() => { S.dt = 'users'; go('data'); usrSet('viewer@test.kz', 'editor'); }); await S2(a);
  const up = await v.waitForFunction(() => window.sbRole === 'editor' && !document.body.classList.contains('ro'), null, { timeout: 4000 }).then(() => true).catch(() => false);
  check('Смотрителю выдан полный доступ — у него сразу появились кнопки (без перезагрузки)', up);
  await a.evaluate(() => usrSet('viewer@test.kz', 'viewer')); await S2(a);
  const down = await v.waitForFunction(() => window.sbRole === 'viewer', null, { timeout: 4000 }).then(() => true).catch(() => false);
  check('Права сняты — сразу снова «только просмотр»', down);
  const dlgs = []; a.removeAllListeners('dialog'); a.on('dialog', (d) => { dlgs.push(d.message()); d.dismiss(); });
  await a.evaluate(() => usrSet('admin@test.kz', 'viewer')); await a.waitForTimeout(150);
  check('Снять полный доступ с себя — предупреждение «Вы снимаете полный доступ с себя»', dlgs.some((m) => /с себя/.test(m)) && (await a.evaluate(() => DB.roles['admin@test.kz'].role)) === 'editor', dlgs.slice(-1));
  await a.evaluate(() => usrDel('admin@test.kz')); await a.waitForTimeout(150);
  const msg = dlgs.slice(-1)[0] || '';
  check('Убрать из списка себя — отдельное предупреждение, что вы потеряете полный доступ', /себя|потеряете|доступ/.test(msg) && !/^Убрать admin@test\.kz из списка\?$/.test(msg), `окно: «${msg}»`, { sev: 'низкая', exp: 'как при смене роли: «Вы снимаете полный доступ с себя»' });
  a.removeAllListeners('dialog'); a.on('dialog', (d) => d.accept());

  section('Доступ: роли отдельно в каждом городке', 'kerege');
  const k = await H.open(K, 'kerege', 'index', 'dashboard', 'viewer@test.kz'); await S2(k);
  check('Смотритель Перманента в Кереге (где список пуст) — с полным доступом', (await k.evaluate(() => window.sbRole)) === 'editor');
  await k.evaluate(() => { DB.roles = { 'admin@test.kz': { role: 'editor', name: 'Админ' } }; save(); }); await S2(k);
  check('Список ролей Кереге хранится отдельно (permanent_kv не тронут)', (srv.tbl('kerege_kv').get('roles')?.data.v || {})['admin@test.kz'] && !(srv.tbl('permanent_kv').get('roles')?.data.v || {})['viewer@test.kz']?.name?.includes('Кереге'));

  section('Доступ: Enclosement у смотрителя', 'permanent');
  const ve = await H.open(V, 'permanent', 'enclosement', '', 'viewer@test.kz'); await S2(ve);
  const vb = await ve.evaluate(() => [...document.querySelectorAll('#main button.b, #main label.b')].filter((x) => x.offsetParent).map((x) => x.textContent.trim()).filter(Boolean));
  check('Enclosement: кнопки «Добавить», «Импорт», «Очистить» скрыты, «Отчёт за день» доступен', !vb.some((t) => /Добавить|Импорт|Очистить|Travel/i.test(t)) && vb.some((t) => /Отчёт за день/.test(t)), vb.slice(0, 8));
  const n0 = srv.dump('permanent_enc').length;
  await ve.evaluate(() => { openAdd(); $('#fn').value = 'Взлом'; $('#fu').value = 'Смотрителя'; addEv(); }); await ve.waitForTimeout(800);
  check('Enclosement: добавление через консоль заблокировано (сообщение), в облако ничего не ушло', srv.dump('permanent_enc').length === n0 && !(await ve.evaluate(() => DB.enc.some((x) => x.sur === 'Смотрителя'))), await ve.evaluate(() => $('#toast').textContent));

  section('Доступ: ошибки JavaScript', 'all');
  const errs = [A, V, X, K].flatMap((c) => c.errors);
  check('Нет ошибок JavaScript', !errs.length, errs.slice(0, 4));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`);
  await b.close(); process.exit(0);
})().catch((e) => { H.crash(e); console.error(e); process.exit(1); });
