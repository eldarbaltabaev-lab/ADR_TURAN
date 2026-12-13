// Поиск в шапке: индекс не пересобирается без нужды, но видит свои и чужие изменения; ввод не ждёт синхронизации (вымышленные данные)
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  H.section('Поиск и синхронизация', 'turan');
  const CA = await H.computer(b, srv, 'A'), CB = await H.computer(b, srv, 'B');
  const a = await H.open(CA, 'turan', 'index', 'dashboard', 'ed@test.kz'); a.on('pageerror', (e) => errs.push(e.message));
  await H.seedTuran(a); await H.settle(a, 600);
  await a.evaluate(() => { const L = []; for (let i = 0; i < 16000; i++) L.push([String(600000 + i), 'Name' + i, 'Surn' + (i * 7919 % 100000), 'TOO Z', 'D', '']); return actSet({ v: '1', at: new Date().toISOString(), by: '', file: 'a.xlsx', L }, false); });
  const pb = await H.open(CB, 'turan', 'index', 'dashboard', 'ed@test.kz'); pb.on('pageerror', (e) => errs.push(e.message));
  await H.settle(pb, 800);
  const find = (p, q) => p.evaluate((q) => { S.q = q; go('board'); return document.querySelector('#main').textContent; }, q);
  let t = await find(a, 'Abenov');
  H.check('поиск находит жильца', /Abenov/.test(t));
  t = await a.evaluate(() => { const c = NS_C; S.q = 'Bekov'; go('board'); DB.hist = DB.hist || []; DB.hist.unshift({ a: 'x', d: 'y', at: new Date().toISOString() }); onSbData(); S.q = 'Petrov'; go('board'); return c === NS_C; });
  H.check('событие синхронизации без изменения людей — индекс не пересобирается', t === true);
  // другой компьютер заселяет человека
  await pb.evaluate(() => { const k = Object.keys(DB.rooms).find((k) => !DB.people.some((x) => x.key === k)); DB.people.push({ id: newId(), key: k, name: 'Zhoramir', sur: 'Kvintov', emp: '', comp: 'TOO Q', dept: 'ОФ', in: today(), out: '2027-01-10' }); save(); });
  await H.settle(a, 1500);
  t = await find(a, 'Kvintov');
  H.check('заселённый на другом компьютере сразу находится в поиске', /Zhoramir Kvintov/.test(t) && /Проживают 1/.test(t.replace(/\s+/g, ' ')), t.slice(0, 120));
  // другой компьютер выселяет
  await pb.evaluate(() => { const p = DB.people.find((x) => x.sur === 'Kvintov'); DB.people = DB.people.filter((x) => x !== p); (DB.left = DB.left || []).push({ ...p, gone: new Date().toISOString() }); save(); });
  await H.settle(a, 1500);
  t = (await find(a, 'Kvintov')).replace(/\s+/g, ' ');
  H.check('после выселения на другом компьютере — «Проживают 0»', /Проживают 0/.test(t), t.slice(0, 160));
  // своё изменение: переименование
  t = await a.evaluate(() => { const p = DB.people[0]; p.name = 'Uniqname'; save(); S.q = 'Uniqname'; go('board'); return document.querySelector('#main').textContent; });
  H.check('своё изменение (ФИО) сразу видно в поиске', /Uniqname/.test(t) && /Проживают\s*1/.test(t));
  // список активных обновился
  t = await a.evaluate(async () => { await actSet({ v: '2', at: new Date().toISOString(), by: '', file: 'b.xlsx', L: [...ACT.L, ['777777', 'Brandnew', 'Activov', 'TOO N', 'D', '']] }, false); S.q = 'Activov'; go('board'); return document.querySelector('#main').textContent; });
  H.check('новый список активных — сразу в поиске', /Brandnew Activov/.test(t));
  // справочник изменили на другом компьютере
  await pb.evaluate(() => { DB.staff = [...(DB.staff || []), { e: '888888', n: 'Staffy', s: 'Novenkiy', c: 'KAL', k: '', f: '' }]; save(); });
  await H.settle(a, 1500);
  t = await find(a, 'Novenkiy');
  H.check('справочник с другого компьютера — сразу в поиске', /Staffy Novenkiy/.test(t), t.slice(0, 120));
  // пока печатают в поиске, синхронизация не перерисовывает страницу
  t = await a.evaluate(async () => {
    go('dashboard'); const q = document.querySelector('#q'); q.focus(); q.value = 'Abe'; q.dispatchEvent(new Event('input'));
    let n = 0; const g0 = window.go; window.go = (...x) => { n++; return g0(...x); };
    onSbData(); const n1 = n; await new Promise((r) => setTimeout(r, 2600)); window.go = g0; q.blur();
    return n1 + '|' + n;
  });
  H.check('синхронизация во время ввода ждёт паузы (без перерисовки между нажатиями)', /^0\|[1-9]/.test(t), t);
  // скорость: поиск по 16 тыс. + жильцы
  t = await a.evaluate(() => { const r = []; for (const q of ['ab', 'abeno', 'Abenov Aid', 'kvintv']) { S.q = q; const t0 = performance.now(); go('board'); r.push(performance.now() - t0); } return Math.max(...r); });
  H.check('поиск в шапке по 16 тыс. — не дольше 300 мс', t < 300, Math.round(t) + ' мс');
  H.check('нет ошибок JS', errs.length === 0, errs.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
