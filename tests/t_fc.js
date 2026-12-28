// Прогноз мест на 14 дней («Выезды» → «Прогноз мест»): выезды, брони, ротация, одноместные B и C, ремонт (вымышленные данные)
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  for (const camp of ['turan', 'permanent']) {
    H.section('Прогноз мест', camp);
    const C = await H.computer(b, srv, 'A' + camp);
    const p = await H.open(C, camp, 'index', 'dashboard', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
    await H.seedTuran(p, ['A1', 'B1']); await H.settle(p, 300);
    // 6 комнат: A1|101, 102 — обычные, 103 — ремонт, 104 — уборка; B1|101, 102 — одноместные
    const run = (fn) => p.evaluate((src) => {
      DB.people = []; DB.book = []; DB.left = []; DB.prof = {}; DB.assign = [];
      const all = Object.keys(DB.rooms), A = all.filter((k) => k.startsWith('A1|')).slice(0, 4), B = all.filter((k) => k.startsWith('B1|')).slice(0, 2);
      DB.rooms = Object.fromEntries([...A, ...B].map((k) => [k, { ...DB.rooms[k], st: null, blk: undefined }]));
      const t = today(), man = (key, out, sur, o) => DB.people.push({ id: newId(), key, name: 'Тест', sur, emp: '', comp: 'ТОО', in: t, out: out == null ? '' : addDays(t, out), ...o });
      const book = (key, a, b, o) => DB.book.push({ id: newId(), key, name: 'Бронь', sur: 'Бронев', from: addDays(t, a), to: addDays(t, b), ...o });
      eval(src)(A, B, man, book, t); const F = fcCalc();
      return { free: F.D.map((x) => x.free), left: F.D.map((x) => x.left), rot: F.D.map((x) => x.rot.length), out: F.D.map((x) => x.out.length), bk: F.D.map((x) => x.bk.length), b1: F.D.map((x) => x.blk.B1), late: F.late, no: F.no, off: F.off, n: F.D.length };
    }, String(fn));
    let r = await run(() => {});
    H.check('пусто: 4 обычные по 2 и 2 одноместные по 1 — 10 мест, 14 дней', r.n === 14 && r.free.every((x) => x === 10) && r.b1.every((x) => x === 2), r.free.join());
    r = await run((A, B, man) => { man(B[0], 3, 'Один'); });
    H.check('в одноместной живёт один — второе место не показано; после выезда свободна', r.b1.slice(0, 4).every((x) => x === 1) && r.b1.slice(4).every((x) => x === 2) && r.out[3] === 1, r.b1.join());
    r = await run((A, B, man) => { man(A[0], 2, 'Вы'); man(A[0], -1, 'Опоздал'); man(A[1], null, 'Бездаты'); });
    H.check('выезд через 2 дня — место с 3-го; просроченный и без даты держат место', r.free[2] === 7 && r.free[3] === 8 && r.free[13] === 8 && r.late === 1 && r.no === 1, r.free.join());
    r = await run((A, B, man, book) => { book(A[0], 5, 8); book(B[0], 0, 1); book(A[1], -2, 1); book(A[1], 20, 25); });
    H.check('брони занимают место на свои дни', r.free.join() === '8,8,10,10,10,9,9,9,9,10,10,10,10,10' && r.bk[0] === 2 && r.bk[5] === 1, r.free.join());
    r = await run((A) => { DB.rooms[A[2]].st = { s: 'repair' }; DB.rooms[A[3]].st = { s: 'clean' }; DB.rooms[A[0]].blk = [{ r: 'х', to: addDays(today(), 1) }]; });
    H.check('ремонт — мест нет, уборка — только сегодня, блокировка — до своей даты', r.free.slice(0, 4).join() === '5,7,8,8' && r.off === 1, r.free.join());
    r = await run((A, B, man, book, t) => {
      const back = (sur, emp, rot, d) => (DB.prof[uiRk({ emp })] = { rot, name: 'Рот', sur, emp, comp: 'ТОО', left: addDays(t, d) });
      back('Первый', '9001', '3-7', -3); back('Второй', '9002', '14-14', -10); back('Сброней', '9003', '14-14', -10); back('Давно', '9004', '7-7', -60);
      book(A[0], 4, 13, { name: 'Рот', sur: 'Сброней', emp: '9003' });
    });
    H.check('ротация: двое на 4-й день, у кого бронь — не дважды, давно не вернувшийся не считается', r.rot.join() === '0,0,0,0,2,0,0,0,0,0,0,0,0,0' && r.left.join() === '10,10,10,10,7,7,7,7,8,8,8,8,8,8', r.left.join());
    await p.evaluate(() => { S.outTab = 'fc'; S.fcD = addDays(today(), 4); go('out'); }); await H.settle(p, 100);
    let t = await p.evaluate(() => $('#main').textContent.replace(/\s+/g, ' '));
    H.check('на экране: 14 строк, кто приедет в выбранный день, пояснение про одноместные', /Меньше всего мест/.test(t) && /Рот Первый/.test(t) && /одноместными/.test(t) && await p.evaluate(() => document.querySelectorAll('#main .tw')[0].querySelectorAll('tbody tr').length === 14), t.slice(0, 200));
    r = await run((A, B, man) => { A.forEach((k) => { man(k, 30, 'а'); man(k, 30, 'б'); }); B.forEach((k) => man(k, 30, 'в')); DB.prof[uiRk({ emp: '9001' })] = { rot: '14-14', name: 'Рот', sur: 'Первый', emp: '9001', left: addDays(today(), -10) }; });
    await p.evaluate(() => { S.fcD = ''; pOut(); });
    H.check('мест не хватает — предупреждение', r.free.every((x) => x === 0) && r.left[4] === -1 && /Мест не хватит/.test(await p.evaluate(() => $('#main').textContent)), r.left.join());
    await p.evaluate(() => go('dashboard')); await H.settle(p, 100);
    t = await p.evaluate(() => [...document.querySelectorAll('.kpi')].map((x) => x.textContent).find((x) => /Свободно мест/.test(x)));
    H.check('дашборд: «без вторых мест одноместных» и ссылка на прогноз', /без вторых мест одноместных: 0/.test(t) && /прогноз на 14 дней/.test(t), t);
  }
  H.check('нет ошибок JS', errs.length === 0, errs.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
