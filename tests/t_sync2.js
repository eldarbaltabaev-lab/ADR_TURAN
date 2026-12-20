// Синхронизация: работа без связи на двух компьютерах — слияние по полям и спискам, одновременная правка списка, удаление последней записи (вымышленные данные)
const H = require('./harness');
const { check, section, settle } = H;
const S2 = (p) => settle(p, 120);
async function until(p, fn, arg, ms = 5000) { const t = Date.now(); for (;;) { if (await p.evaluate(fn, arg)) return Date.now() - t; if (Date.now() - t > ms) return -1; await p.waitForTimeout(50); } }
(async () => {
  H.makePages(); const b = await H.launch(); const srv = new H.Server();
  const A = await H.computer(b, srv, 'A'), B = await H.computer(b, srv, 'B');
  const a = await H.open(A, 'turan', 'index', 'dashboard'); await H.seedTuran(a, ['A1']);
  await a.evaluate(() => { DB.depts = ['D0']; DB.companies = ['C0']; save(); }); await S2(a);
  const q = await H.open(B, 'turan', 'index', 'dashboard'); await S2(q);
  check('B получил базу', (await q.evaluate(() => DB.people.length)) > 0);

  section('Офлайн: оба добавляют департамент (kv depts — один массив)');
  srv.offline.add(A);
  await a.evaluate(() => { DB.depts.push('DeptA'); save(); }); await a.waitForTimeout(800);
  await q.evaluate(() => { DB.depts.push('DeptB'); save(); }); await S2(q);
  check('В облаке есть DeptB', srv.dump('kv').some((r) => Array.isArray(r.v) && r.v.includes('DeptB')));
  srv.offline.delete(A);
  await a.evaluate(() => __sbTest.boot(true)); await S2(a); await S2(q); await a.waitForTimeout(500);
  const cloud = srv.tbl('kv').get('depts').data.v;
  check('После выхода A в сеть в облаке есть и DeptA, и DeptB', cloud.includes('DeptA') && cloud.includes('DeptB'), JSON.stringify(cloud), { sev: 'important' });

  section('Офлайн: A правит имя жильца, B — дату выезда того же жильца');
  const pid = await a.evaluate(() => String(DB.people[0].id));
  srv.offline.add(A);
  await a.evaluate((id) => { const p = DB.people.find((x) => String(x.id) === id); p.name = 'OfflineName'; save(); }, pid); await a.waitForTimeout(800);
  await q.evaluate((id) => { const p = DB.people.find((x) => String(x.id) === id); p.out = '2031-01-01'; save(); }, pid); await S2(q);
  srv.offline.delete(A);
  await a.evaluate(() => __sbTest.boot(true)); await S2(a); await S2(q); await a.waitForTimeout(500);
  await a.waitForTimeout(32000); await S2(q); await S2(a);
  const row = srv.tbl('people').get(pid).data;
  const av = await a.evaluate((id) => { const p = DB.people.find((x) => String(x.id) === id); return p && [p.name, p.out]; }, pid);
  console.log('   B state:', JSON.stringify(await q.evaluate((id) => ({ st: __sbTest.state(), peer: [...__sbTest.peer().keys()], snap: __sbTest.snap().people.get(id), loc: __sbTest.local().people.get(id), stat: sbStatus() }), pid)), q.context().errors);
  console.log('   A видит:', JSON.stringify(av), ' dirty B:', await q.evaluate(() => sbStatus().pending));
  check('Поля слиты: имя от A и выезд от B', row.name === 'OfflineName' && row.out === '2031-01-01', JSON.stringify({ name: row.name, out: row.out }), { sev: 'important' });
  const bv = await q.evaluate((id) => { const p = DB.people.find((x) => String(x.id) === id); return p && [p.name, p.out]; }, pid);
  check('B видит итог слияния', bv && bv[0] === 'OfflineName' && bv[1] === '2031-01-01', JSON.stringify(bv));

  section('Онлайн одновременно: оба добавляют компанию (kv) в пределах секунды');
  await Promise.all([a.evaluate(() => { DB.companies = [...DB.companies, 'CA']; save(); }), q.evaluate(() => { DB.companies = [...DB.companies, 'CB']; save(); })]);
  await S2(a); await S2(q); await a.waitForTimeout(1500);
  const cc = srv.tbl('kv').get('companies').data.v;
  check('Обе компании сохранились', cc.includes('CA') && cc.includes('CB'), JSON.stringify(cc), { warn: true });

  section('Быстрый вход: другой компьютер удалил ВСЕ брони, пока A был закрыт');
  await a.evaluate(() => { DB.book = [{ id: newId(), key: 'A1|101', name: 'Bk', sur: 'One', from: '2030-01-01', to: '2030-01-05' }]; save(); }); await S2(a);
  await until(q, () => (DB.book || []).length === 1);
  await a.close();
  await q.evaluate(() => { DB.book = []; save(); }); await S2(q);
  check('В облаке броней нет', srv.dump('book').length === 0);
  const a2 = await A.newPage(); await a2.goto('http://localhost:8765/_t/turan_index.html'); await a2.waitForFunction(() => window.__sbTest); await a2.evaluate(() => CAMP_STORE.ready);
  await a2.evaluate(async () => { __sbTest.setClient(mockSb); __sbTest.setEmail('admin@test.kz'); await __sbTest.boot(true); }); await S2(a2);
  const nb = await a2.evaluate(() => (DB.book || []).length);
  check('После быстрого входа удалённая на другом компьютере последняя бронь пропала', nb === 0, 'броней на A: ' + nb, { sev: 'important' });

  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`);
  await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
