// Сразу, без обновления страницы: объявление разработчика, «Завершить входы»; прочитанное сообщение не становится новым.
// Вымышленные данные.
const H = require('./harness');
const OWN = 'chief@test.kz', ED = 'ed@test.kz', ED2 = 'ed2@test.kz';
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const dead = new Set(), who = new Map(), now = srv.now();
  srv.tbl('owner').set(OWN, { id: OWN, data: { name: 'Разработчик' }, updated_at: now });
  srv.tbl('kerege_kv').set('roles', { id: 'roles', data: { v: { [ED]: { role: 'editor' } } }, updated_at: now });
  srv.rpcs = { session_ok: (pg) => !dead.has(who.get(pg.context())) };
  const open = async (name, camp, email, kind = 'index') => { const C = await H.computer(b, srv, name); who.set(C, email); return [C, await H.open(C, camp, kind, '', email)]; };
  const [O, o] = await open('O', 'turan', OWN), [E, e] = await open('E', 'kerege', ED), [I, i] = await open('I', 'permanent', ED2, 'enclosement');
  const bar = (p) => p.evaluate(() => (document.querySelector('#sys-notice') || {}).textContent || '');
  const sys = (id, data) => o.evaluate(([id, data]) => mockSb.from('sys').upsert([{ id, data }]), [id, data]);

  H.section('Объявление', 'all');
  await sys('notice', { on: true, text: 'Обновление в 18:00', lv: 'warn', at: new Date().toISOString() });
  await e.waitForFunction(() => document.querySelector('#sys-notice'), null, { timeout: 2000 }).catch(() => {});
  H.check('появилось в другом городке сразу, страницу не обновляли', /18:00/.test(await bar(e)), await bar(e));
  H.check('и на странице Enclosement', /18:00/.test(await bar(i)));
  await sys('notice', { on: false, text: '' }); await e.waitForTimeout(500);
  H.check('«Убрать» — исчезло сразу', !(await bar(e)) && !(await bar(i)));

  H.section('Сообщения', 'kerege');
  await o.evaluate(() => { openMsgs(true); document.querySelector('#ms-to').value = 'camp:kerege'; document.querySelector('#ms-t').value = 'Привет, Кереге'; sendMsg(); }); await H.settle(o);
  await e.waitForFunction(() => document.querySelector('#msg-btn .n'));
  const n = (p) => p.evaluate(() => (document.querySelector('#msg-btn .n') || {}).textContent || '');
  H.check('новое сообщение — красная единица', (await n(e)) === '1');
  await e.evaluate(() => { openMsgs(true); closeM(); }); await H.settle(e);
  H.check('открыл — значок погас, отметка в облаке', !(await n(e)) && [...srv.tbl('msgs').values()][0].data.read.includes(ED));
  await e.close();
  const C = E, p = await C.newPage(); await p.goto('http://localhost:8765/_t/kerege_index.html'); await p.waitForFunction(() => window.__sbTest); await p.evaluate(() => CAMP_STORE.ready); await p.waitForTimeout(300);
  H.check('сайт открыт снова, вход ещё идёт: значок не красный', (await p.evaluate(() => DB.msgs.length)) === 1 && !(await n(p)), await n(p));
  await p.evaluate(async (m) => { __sbTest.setClient(mockSb); __sbTest.setEmail(m); await __sbTest.boot(true); }, ED); await p.waitForTimeout(500);
  H.check('после входа — тоже: прочитанное забыто', !(await n(p)) && (await p.evaluate(() => unread())) === 0);
  H.check('в окне нет метки «новое»', await p.evaluate(() => { openMsgs(true); const r = !/новое/.test(document.querySelector('#md').textContent); closeM(); return r; }));

  H.section('Завершить входы', 'kerege');
  srv.offline.add(E); await p.evaluate(() => { DB.comments = [{ id: 'cz', key: 'x', text: 'не отправлено', by: 'ed@test.kz', at: new Date().toISOString() }]; save(); }); await p.waitForTimeout(700); srv.offline.delete(E);
  dead.add(ED); const re = p.waitForNavigation({ timeout: 4000 }).then(() => 1, () => 0);
  await sys('kick', { at: Date.now() });
  H.check('у пользователя страница закрылась сразу', (await re) === 1);
  await p.waitForFunction(() => window.__sbTest); await p.evaluate(() => CAMP_STORE.ready); await p.evaluate(() => __sbTest.showLogin());
  const t = await p.textContent('#sb-login');
  H.check('экран входа с объяснением', /завершён разработчиком/.test(t), t.replace(/\s+/g, ' ').slice(0, 120));
  H.check('неотправленное осталось на компьютере', await p.evaluate(() => (DB.comments || []).some((x) => x.id === 'cz')));
  H.check('остальных не выбросило', await i.evaluate(() => !document.querySelector('#sb-login') && __sbTest.state().ready) && await o.evaluate(() => __sbTest.state().ready));
  dead.add(ED2); await i.evaluate(() => { delete window.__rtFire; }); const r2 = i.waitForNavigation({ timeout: 4000 }).then(() => 1, () => 0);
  await i.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  H.check('живой канал не дошёл — сработает при возврате на вкладку (и раз в минуту)', (await r2) === 1);
  const X = [O, E, I].flatMap((z) => z.errors).filter((x) => !/network error|Failed to load/.test(x));
  H.check('нет ошибок JS', !X.length, X.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
