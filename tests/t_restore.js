// Кабинет разработчика → «Восстановление из копии»: проверка файла, сравнение, копия текущего, подтверждение,
// меняются только отличия, история дополняется, пользователи и права не трогаются. Вымышленные данные.
const H = require('./harness'), fs = require('fs'), os = require('os'), path = require('path');
const OWN = 'chief@test.kz';
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [], calls = [];
  const now = srv.now(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adr-rs-'));
  srv.tbl('owner').set(OWN, { id: OWN, data: {}, updated_at: now });
  let failAt = 0;
  // функция базы owner_restore (supabase/owner_mfa_restore.sql)
  srv.rpcs = { owner_server: () => ({}), owner_stats: () => ({}), owner_restore: (pg, a) => {
    calls.push(a); const T = srv.tbl(a.p_table), h = a.p_table.endsWith('hist'), ev = [];
    for (const r of a.p_rows) { if (h && T.has(r.id)) continue; const row = { id: r.id, data: r.data, updated_at: h ? r.updated_at : srv.now() }, old = T.has(r.id); T.set(r.id, row); ev.push({ eventType: old ? 'UPDATE' : 'INSERT', new: row, old: {} }); }
    if (!h) for (const id of a.p_del) if (T.delete(id)) ev.push({ eventType: 'DELETE', old: { id }, new: {} });
    srv.broadcast(a.p_table, ev, pg); return ev.length; } };
  const C = await H.computer(b, srv, 'A');
  const p = await H.open(C, 'turan', 'index', 'dashboard', 'ed@test.kz');
  await H.seedTuran(p); await H.settle(p, 400);
  const E = await H.computer(b, srv, 'C');
  const o = await E.newPage(); o.setDefaultTimeout(20000); o.on('pageerror', (e) => errs.push(e.message)); let ans = [], said = []; o.on('dialog', (d) => { said.push(d.message()); d.accept(d.type() === 'prompt' ? ans.shift() || '' : undefined); });
  await o.goto('http://localhost:8765/_t/owner.html'); await o.waitForFunction(() => window.__own);
  await o.evaluate((e) => __own.start(mockSb, e), OWN); await o.waitForFunction(() => OWN.at && !OWN.busy); await o.evaluate(() => ownTab('ctl'));
  const txt = () => o.evaluate(() => document.querySelector('.own-rs').textContent.replace(/\s+/g, ' '));
  const file = async (name, v) => { const f = path.join(dir, name); fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v)); await o.setInputFiles('#own-rsf', f); await o.waitForFunction(() => !(OWN.rs && OWN.rs.busy)); return txt(); };

  H.section('Проверка файла', 'turan');
  H.check('не JSON — отказ с подсказкой про .gpg', /не файл копии/.test(await file('a.gpg.json', 'xx')) );
  H.check('другой JSON (копия одного городка) — отказ', /не полная копия/.test(await file('b.json', { rooms: {}, people: [] })));
  H.check('испорченная таблица — отказ', /повреждена/.test(await file('c.json', { kind: 'adr-full', at: now, tables: { people: [{ id: 5 }] } })));
  H.check('номер со скриптом — отказ', /недопустимый номер/.test(await file('d.json', { kind: 'adr-full', at: now, tables: { people: [{ id: "x');alert(1)//", data: {} }] } })));

  // копия — настоящей кнопкой
  srv.tbl('kv').set('roles', { id: 'roles', data: { v: { 'ed@test.kz': { role: 'editor' }, 'old@test.kz': { role: 'editor' } } }, updated_at: srv.now() });
  srv.tbl('comments').set('c1', { id: 'c1', data: { id: 'c1', by: 'ed@test.kz', text: 'как было' }, updated_at: srv.now() });
  let [dl] = await Promise.all([o.waitForEvent('download'), o.evaluate(() => { ownDump(); })]);
  const good = path.join(dir, 'good.json'); await dl.saveAs(good); await o.waitForFunction(() => !OWN.dump.busy);
  const J = JSON.parse(fs.readFileSync(good, 'utf8')); const nP = J.tables.people.length, was = srv.tbl('people').get(J.tables.people[0].id).data;
  // ночная копия: тот же формат, другой порядок полей — не должен считаться отличием
  const flip = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, flip(x)])) : v);
  J.by = 'night'; for (const t in J.tables) J.tables[t].forEach((r) => (r.data = flip(r.data)));

  H.section('Порча данных и сравнение', 'turan');
  const ids = J.tables.people.map((r) => r.id);
  await p.evaluate(([a, d]) => { DB.people.find((x) => String(x.id) === a).comment = 'испорчено'; DB.people = DB.people.filter((x) => String(x.id) !== d); DB.people.push({ id: newId(), key: Object.keys(DB.rooms)[40], name: 'Lishniy', sur: 'Posle', emp: '', comp: 'KAL', in: today(), out: addDays(today(), 3) }); log('Проверка', 'событие после копии'); save(); }, [ids[0], ids[1]]);
  await H.settle(p, 400);
  srv.tbl('comments').get('c1').data = { id: 'c1', by: 'ed@test.kz', text: 'изменено' };
  srv.tbl('kv').get('roles').data = { v: { 'ed@test.kz': { role: 'editor' } } };
  srv.tbl('permanent_people').set('77', { id: '77', data: { id: '77', name: 'Perm' }, updated_at: srv.now() });
  const hist0 = srv.tbl('hist').size;
  let t = await file('night.json', J);
  H.check('файл принят: дата и пометка «ночная копия»', /ночная копия/.test(t) && !/Восстановить/.test(t.replace(/Восстановление/g, '')), t);
  await o.evaluate(() => { ownRsSel('permanent', false); }); await o.click('.own-rs button.p'); await o.waitForFunction(() => OWN.rs.diff && !OWN.rs.busy);
  const row = (n) => o.evaluate((n) => { const r = [...document.querySelectorAll('.own-rs tbody tr')].find((x) => x.cells[0].textContent.trim() === n); return r ? [...r.cells].slice(1).map((c) => c.textContent).join('/') : '-'; }, n);
  t = await row('Turan: Жильцы');
  H.check('жильцы: добавить 1, изменить 1, удалить 1', t === '1/1/1', t);
  t = [await row('Turan: Комментарии'), await row('Permanent: Жильцы')].join();
  H.check('комментарий изменён; неотмеченный городок не затронут', t === '0/1/0,-', t);
  H.check('сравнение ничего не меняет', calls.length === 0);
  if (process.env.SHOT) await o.locator('.own-rs').screenshot({ path: process.env.SHOT + '/rs.png' });

  H.section('Подтверждение', 'turan');
  ans = ['да'];
  [dl] = await Promise.all([o.waitForEvent('download'), o.click('.own-rs button.p')]); await o.waitForFunction(() => !OWN.rs.busy);
  t = await txt();
  H.check('без слова ВОССТАНОВИТЬ — отмена, данные не изменены', /Отменено/.test(t) && calls.length === 0, t);
  H.check('копия текущих данных скачана до подтверждения, в вопросе — дата и число строк', /ADR_full_backup_/.test(dl.suggestedFilename()) && /Удалить строк, которых нет в копии: \d+/.test(said.at(-1)), said.at(-1));

  H.section('Сбой и повтор', 'turan');
  srv.fail = (op) => op.k === 'rpc' && op.fn === 'owner_restore' && ++failAt > 1;
  ans = ['ВОССТАНОВИТЬ']; await o.click('.own-rs button.p'); await o.waitForFunction(() => !OWN.rs.busy);
  t = await txt(); H.check('обрыв посередине — честно: «Восстановлено не всё»', /Восстановлено не всё: \d+ из \d+/.test(t), t);
  srv.fail = null; await o.click('.own-rs button.p'); await o.waitForFunction(() => OWN.rs.diff && !OWN.rs.busy);
  ans = ['восстановить']; await o.click('.own-rs .own-bar button.p'); await o.waitForFunction(() => OWN.rs && OWN.rs.ok && !OWN.busy);

  H.check('после восстановления результат сверен с копией', /Восстановлено и проверено/.test(await txt()));

  H.section('Результат', 'turan');
  const P = srv.tbl('people');
  t = [P.size === nP, JSON.stringify(P.get(ids[0]).data.comment) === JSON.stringify(was.comment), P.has(ids[1]), ![...P.values()].some((r) => r.data.name === 'Lishniy')].join();
  H.check('жильцы — ровно как в копии', t === 'true,true,true,true', t);
  t = srv.tbl('comments').get('c1').data; H.check('комментарий вернулся с прежним автором', t.text === 'как было' && t.by === 'ed@test.kz', JSON.stringify(t));
  H.check('пользователи и права не тронуты', !srv.tbl('kv').get('roles').data.v['old@test.kz'] && !calls.some((c) => [...c.p_rows.map((r) => r.id), ...c.p_del].includes('roles') || /admins|sys|owner/.test(c.p_table)));
  H.check('Permanent не тронут', srv.tbl('permanent_people').has('77') && !calls.some((c) => c.p_table.startsWith('permanent_')));
  t = srv.dump('hist'); H.check('история не стёрта, восстановление записано', srv.tbl('hist').size > hist0 && t.some((h) => h.d === 'событие после копии') && t.some((h) => h.a === 'Восстановление из полной копии'));
  await p.waitForTimeout(500); await H.settle(p, 300);
  t = await p.evaluate(([n, d]) => [DB.people.length === n, DB.people.some((x) => String(x.id) === d), DB.people.some((x) => x.name === 'Lishniy')].join(), [nP, ids[1]]);
  H.check('открытый сайт другого пользователя обновился сам', t === 'true,true,false', t);
  await p.evaluate(() => __sbTest.boot(true)); await H.settle(p, 300);
  H.check('и после повторной синхронизации ничего не вернулось', P.size === nP, P.size + '/' + nP);

  H.section('Правка во время восстановления', 'turan');
  P.delete(ids[3]); await file('night.json', J); await o.evaluate(() => ownRsCmp()); await o.waitForFunction(() => OWN.rs.diff && !OWN.rs.busy);
  const rst = srv.rpcs.owner_restore; srv.rpcs.owner_restore = (pg, a) => { const r = rst(pg, a); P.get(ids[4]).data = { ...P.get(ids[4]).data, comment: 'правка в эту минуту' }; return r; };
  ans = ['ВОССТАНОВИТЬ']; await o.click('.own-rs .own-bar button.p'); await o.waitForFunction(() => !OWN.rs.busy && (OWN.rs.err || OWN.rs.ok)); srv.rpcs.owner_restore = rst;
  t = await txt(); H.check('не молчит: сказано, сколько строк отличается', /1 снова отличаются от копии/.test(t) && P.has(ids[3]), t);

  H.section('Без скрипта в базе', 'turan');
  await o.evaluate(() => ownRsX());
  delete srv.rpcs.owner_restore; P.delete(ids[2]);
  await file('night.json', J); await o.evaluate(() => ownRsCmp()); await o.waitForFunction(() => OWN.rs.diff); ans = ['ВОССТАНОВИТЬ'];
  await o.click('.own-rs .own-bar button.p'); await o.waitForFunction(() => !OWN.rs.busy && OWN.rs.err); t = await txt();
  H.check('сказано, что выполнить', /Данные не изменены/.test(t) && /owner_mfa_restore\.sql/.test(t), t);
  H.check('нет ошибок JS', errs.length === 0 && C.errors.length === 0, errs.concat(C.errors).join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
