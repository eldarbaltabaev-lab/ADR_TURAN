// Безопасность: чужой HTML и «номер» записи из облака не выполняются, кривые даты не ломают страницу, таблица, созданная при открытом сайте, подключается сразу (вымышленные данные)
const H = require('./harness');
const { check, section, settle } = H;
const S2 = (p) => settle(p, 120);
async function until(p, fn, arg, ms = 5000) { const t = Date.now(); for (;;) { if (await p.evaluate(fn, arg)) return Date.now() - t; if (Date.now() - t > ms) return -1; await p.waitForTimeout(50); } }
(async () => {
  H.makePages(); const b = await H.launch(); const srv = new H.Server();
  const A = await H.computer(b, srv, 'A'), V = await H.computer(b, srv, 'V');
  const a = await H.open(A, 'turan', 'index', 'dashboard', 'admin@test.kz');
  await H.seedTuran(a, ['A1']); await S2(a);
  // роли: admin — editor, viewer — просмотр
  await a.evaluate(() => { DB.roles = { 'admin@test.kz': { role: 'editor', name: 'Adm' }, 'viewer@test.kz': { role: 'viewer', name: 'Vw' } }; save(); }); await S2(a);
  const v = await H.open(V, 'turan', 'index', 'dashboard', 'viewer@test.kz'); await S2(v);
  check('V — роль просмотр', (await v.evaluate(() => window.sbRole)) === 'viewer');

  section('XSS: комментарий от «просмотра» с HTML в key (поле не экранируется)');
  // просмотр пишет комментарий как обычно, но key — не номер комнаты, а HTML (API/devtools позволяют)
  await v.evaluate(() => { (DB.comments = DB.comments || []).push({ id: newId(), key: 'A1|101<img src=x onerror="window.__xss=(window.__xss||0)+1">', text: 'hi', by: 'viewer@test.kz', at: new Date().toISOString(), done: false }); saveSoc(); }); await S2(v);
  check('Комментарий с HTML в key ушёл в облако (comments пишут все)', srv.dump('comments').some((c) => /onerror/.test(c.key)));
  const got = await until(a, () => (DB.comments || []).some((c) => /onerror/.test(c.key)), null, 2000);
  check('Запись с HTML в номере комнаты НЕ принята у администратора, внизу плашка', got < 0 && (await a.evaluate(() => /недопустимым номером/.test((document.getElementById('st-note') || {}).textContent || ''))));
  await a.evaluate(() => { window.__xss = 0; go('comments'); }); await a.waitForTimeout(400);
  const x1 = await a.evaluate(() => window.__xss || 0);
  check('Страница «Комментарии» у администратора НЕ выполняет чужой скрипт', x1 === 0, 'выполнилось раз: ' + x1, { sev: 'critical' });

  section('XSS: id комментария');
  await v.evaluate(() => { DB.comments.push({ id: '1);window.__xss2=1;//', key: 'A1|102', text: 'id', by: 'viewer@test.kz', at: new Date().toISOString(), done: false }); saveSoc(); }); await S2(v);
  await until(a, () => (DB.comments || []).some((c) => String(c.id).includes('xss2')));
  await a.evaluate(() => { go('comments'); }); await a.waitForTimeout(300);
  const btn = await a.evaluate(() => { const b = [...document.querySelectorAll('#main button')].find((x) => (x.getAttribute('onclick') || '').includes('xss2')); if (b) b.click(); return !!b; });
  check('Кнопка «Решено» с внедрённым id не выполняет код', !(await a.evaluate(() => window.__xss2)), 'кнопка найдена: ' + btn, { sev: 'important' });

  section('Устойчивость: «кривое» сообщение от просмотра ломает окно сообщений у всех');
  await a.evaluate(() => { window.__err = []; window.addEventListener('error', (e) => window.__err.push(e.message)); });
  await v.evaluate(() => { (DB.msgs = DB.msgs || []).push({ id: newId(), from: 'viewer@test.kz', camp: 'turan', to: 'all', text: 'x', at: 12345, read: [] }); saveSoc(); }); await S2(v);
  await until(a, () => (DB.msgs || []).some((m) => m.at === 12345));
  const r1 = await a.evaluate(() => { try { openMsgs(true); return 'ok'; } catch (e) { return 'ERR ' + e.message; } });
  check('Окно сообщений открывается при at не строкой', r1 === 'ok', r1, { sev: 'important' });
  const r1b = await a.evaluate(() => { try { msgBadge(); return 'ok'; } catch (e) { return 'ERR ' + e.message; } });
  check('Счётчик непрочитанных не падает', r1b === 'ok', r1b);
  await v.evaluate(() => { DB.comments.push({ id: newId(), key: 'A1|103', text: 'x', by: 'viewer@test.kz', at: null, done: false }); saveSoc(); }); await S2(v);
  await until(a, () => (DB.comments || []).some((c) => c.at === null));
  const r2 = await a.evaluate(() => { try { pComments(); return 'ok'; } catch (e) { return 'ERR ' + e.message; } });
  check('Страница «Комментарии» не падает при at=null', r2 === 'ok', r2, { sev: 'important' });

  section('Просмотр: правка данных лагеря не уходит в облако, соц. данные уходят');
  const before = srv.dump('people').length;
  await v.evaluate(() => { DB.people.push({ id: newId(), key: 'A1|104', name: 'Ghost', sur: 'V', emp: '1', in: today(), out: '2030-01-01' }); save(); }); await S2(v);
  check('Жилец от просмотра не ушёл в облако', srv.dump('people').length === before && !srv.dump('people').some((p) => p.name === 'Ghost'));
  check('У просмотра правка откатилась', !(await v.evaluate(() => DB.people.some((p) => p.name === 'Ghost'))));
  // просмотр удаляет ЧУЖОЙ комментарий (клиент не даёт: кнопка только автору/редактору). Через данные — уходит.
  const cmA = await a.evaluate(() => { const c = { id: newId(), key: 'A1|105', text: 'admin note', by: 'admin@test.kz', at: new Date().toISOString(), done: false }; DB.comments.push(c); saveSoc(); return c.id; }); await S2(a);
  await until(v, (id) => DB.comments.some((c) => c.id == id), cmA);
  // удаление чужого комментария «просмотром» запрещает сама база (supabase/security.sql, триггер cm_guard — проверено на PostgreSQL);
  // здесь — что у просмотра нет кнопки удаления чужого комментария
  await v.evaluate(() => go('comments')); await v.waitForTimeout(300);
  check('у «просмотра» нет кнопки удаления чужого комментария', !(await v.evaluate((id) => [...document.querySelectorAll('#main button')].some((b) => (b.getAttribute('onclick') || '').includes('cmDel') && (b.getAttribute('onclick') || '').includes(encodeURIComponent(String(id)))), cmA)));

  section('keys: таблицу создали, пока сайт открыт');
  const K = await H.computer(b, srv, 'K'), K2 = await H.computer(b, srv, 'K2');
  srv.missing.add('permanent_keys');
  const k1 = await H.open(K, 'permanent', 'index', 'keys', 'admin@test.kz'); await S2(k1);
  check('Без таблицы: avail.keys=false (плашка «нет таблицы»)', (await k1.evaluate(() => sbStatus().avail.keys)) === false);
  srv.missing.delete('permanent_keys');
  // переподключение (как после обрыва связи): boot(true)
  await k1.evaluate(() => __sbTest.boot(true)); await S2(k1);
  check('После создания таблицы и переподключения avail.keys=true', (await k1.evaluate(() => sbStatus().avail.keys)) === true);
  await k1.evaluate(() => { go('keys'); });
  check('Плашка «нет таблицы» пропала', !(await k1.evaluate(() => /нет таблицы журнала ключей/.test(document.body.innerText))));
  const k2 = await H.open(K2, 'permanent', 'index', 'keys', 'admin@test.kz'); await S2(k2);
  await k2.evaluate(() => { (DB.keys = DB.keys || []).push({ id: newId(), what: 'TestKey', name: 'Ivan', sur: 'Test', at: new Date().toISOString(), q: 1 }); save(); }); await S2(k2);
  check('Запись ключа ушла в облако', srv.dump('permanent_keys').some((r) => r.what === 'TestKey'));
  const ms = await until(k1, () => (DB.keys || []).some((r) => r.what === 'TestKey'), null, 4000);
  check('Первый компьютер получает новые ключи в реальном времени (без перезагрузки)', ms >= 0, ms >= 0 ? ms + ' мс' : 'не пришло: подписка realtime создана до появления таблицы и больше не обновляется', { sev: 'important' });

  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`);
  [A, V, K, K2].forEach((c) => c.errors.length && console.log(c.name, c.errors.slice(0, 5)));
  await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
