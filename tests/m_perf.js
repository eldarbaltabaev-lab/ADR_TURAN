// Скорость: страницы на реальной базе и на базе ×5, импорт/выгрузка, поиск в справочнике 5000+, сохранение, память браузера.
const H = require('./harness');
const fs = require('fs');
const { check, metric, section, settle } = H;
const PAGES = ['dashboard', 'board', 'employees', 'rating', 'assign', 'out', 'book', 'search', 'depts', 'comments', 'data'];
const NAMES = { dashboard: 'Дашборд', board: 'Блоки', employees: 'Сотрудники', rating: 'Рейтинг', assign: 'Закрепления', out: 'Выезды', book: 'Брони', search: 'Поиск мест', depts: 'Департаменты', comments: 'Комментарии', data: 'Данные' };
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
// время до готового кадра (код + отрисовка)
const RENDER = async (p, fnSrc, reps = 5) => p.evaluate(async ([fs, reps]) => { const out = []; for (let i = 0; i < reps; i++) { try { DBV++; } catch (e) {} const a = performance.now(); (0, eval)('(' + fs + ')')(); document.body.offsetHeight; await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); out.push(performance.now() - a); } out.sort((x, y) => x - y); return Math.round(out[Math.floor(out.length / 2)]); }, [fnSrc, reps]);
(async () => {
  H.makePages();
  fs.copyFileSync(H.DATA + 'turan_z.xlsx', H.REPO + '/_t/turan_z.xlsx');
  fs.copyFileSync(H.DATA + 'perm_z.xlsx', H.REPO + '/_t/perm_z.xlsx');
  const b = await H.launch();
  for (const [camp, file] of [['permanent', 'permanent.xlsx'], ['kerege', 'kerege.xlsx'], ['turan', null]]) {
    const srv = new H.Server(); const C = await H.computer(b, srv, camp, { width: 1366, height: 860 });
    const p = await H.open(C, camp, 'index', 'data');
    if (file) {
      section('Скорость: загрузка файла ADR', camp);
      const t0 = Date.now();
      await H.importFile(p, 'importXlsx', file); await p.waitForFunction(() => DB.people.length > 0, null, { timeout: 30000 });
      const tImp = Date.now() - t0; await settle(p, 100); const tAll = Date.now() - t0;
      const n = await p.evaluate(() => [DB.people.length, Object.keys(DB.rooms).length, DB.assign.length]);
      metric(`Импорт ADR (${n[0]} жильцов, ${n[1]} комнат, ${n[2]} закреплений): до готовой базы`, tImp, 'мс', 5000);
      metric('Импорт ADR: вместе с отправкой в облако', tAll, 'мс', 10000);
    } else { await H.seedTuran(p, ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'B1', 'B2', 'C1', 'C2']); await settle(p, 100); }

    section('Скорость: открытие страниц (реальная база)', camp);
    const base = {};
    for (const pg of PAGES) base[pg] = await RENDER(p, `() => go('${pg}')`);
    for (const pg of PAGES) metric(`Страница «${NAMES[pg]}»`, base[pg], 'мс', 300);
    const key = await p.evaluate(() => DB.people[0].key);
    metric('Карточка комнаты (открыть)', await RENDER(p, `() => openRoom('${key}', 'res')`), 'мс', 150);
    await p.evaluate(() => closeM());
    metric('Сохранение изменения (save)', await RENDER(p, '() => save()'), 'мс', 100);
    metric('Поиск в шапке (ФИО)', await RENDER(p, "() => { S.q = 'ab'; go('board'); }"), 'мс', 300);
    await p.evaluate(() => { S.q = ''; });

    section('Скорость: база ×5 (рост на будущее)', camp);
    const big = await p.evaluate(() => {
      const R = { ...DB.rooms }, P = [...DB.people], A = [...DB.assign];
      const keys = Object.keys(R);
      for (let m = 1; m < 5; m++) for (const k of keys) { const r = R[k], nk = r.b + 'x' + m + '|' + r.n; DB.rooms[nk] = { ...r, key: nk, b: r.b + 'x' + m }; }
      for (let m = 1; m < 5; m++) { P.forEach((x) => DB.people.push({ ...x, id: newId(), key: x.key.replace('|', 'x' + m + '|') })); A.forEach((x) => DB.assign.push({ ...x, id: newId(), key: x.key.replace('|', 'x' + m + '|') })); }
      DB.rating = DB.rating || {}; DB.people.slice(0, 2000).forEach((x, j) => (DB.rating[uiRk(x)] = { s: 1 + (j % 5), name: x.name, sur: x.sur, emp: x.emp }));
      save(); return [DB.people.length, Object.keys(DB.rooms).length, DB.assign.length];
    });
    await settle(p, 200);
    check(`База увеличена в 5 раз: ${big[0]} жильцов, ${big[1]} комнат, ${big[2]} закреплений`, big[0] > 0);
    const x5 = {};
    for (const pg of PAGES) x5[pg] = await RENDER(p, `() => go('${pg}')`, 3);
    for (const pg of PAGES) metric(`×5: страница «${NAMES[pg]}»`, x5[pg], 'мс', 1000, { note: `на реальной базе ${base[pg]} мс` });
    const worst = PAGES.reduce((a, pg) => (x5[pg] > x5[a] ? pg : a), PAGES[0]);
    check('×5: все страницы открываются быстрее 1 секунды', x5[worst] <= 1000, `самая медленная — «${NAMES[worst]}» ${x5[worst]} мс`, { sev: 'низкая' });
    metric('×5: сохранение изменения (save)', await RENDER(p, '() => save()', 3), 'мс', 200);
    const lsKb = await p.evaluate(() => Math.round(localStorage.getItem(CAMP.ls).length * 2 / 1024));
    metric('×5: объём данных в памяти браузера (localStorage)', lsKb, 'КБ', 4000, { note: 'лимит браузера ~5 МБ на сайт (Chrome: 5 млн символов)' });
    const heap = await p.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1));
    metric('×5: память страницы (JS heap)', heap, 'МБ', 300);
    const tExp = Date.now();
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }).catch(() => null), p.evaluate(() => exportADR())]);
    metric('×5: выгрузка ADR в Excel', Date.now() - tExp, 'мс', 8000, { note: dl ? 'файл ' + dl.suggestedFilename() : 'файл не получен' });
    await C.close();
  }

  section('Скорость: справочник сотрудников 5000+ (Туран)', 'turan');
  {
    const srv = new H.Server(); const C = await H.computer(b, srv, 'S', { width: 1366, height: 860 });
    const p = await H.open(C, 'turan', 'index', 'data');
    const t0 = Date.now(); await H.importFile(p, 'importStaff', 'turan_z.xlsx'); await H.dlg(p, true); await p.waitForFunction(() => (DB.staff || []).length > 1000, null, { timeout: 30000 });
    const nStaff = await p.evaluate(() => DB.staff.length);
    metric(`Загрузка справочника (${nStaff} сотрудников)`, Date.now() - t0, 'мс', 6000);
    await settle(p, 200);
    await p.evaluate(() => { DB.rooms = {}; DB.people = []; let i = 0; const S2 = DB.staff.filter((s) => s.k); for (const s of S2) { const [bl, r] = s.k.split('|'); DB.rooms[s.k] = DB.rooms[s.k] || { key: s.k, b: bl, n: +r, f: Math.floor(+r / 100), dept: 'ОФ' }; } for (const s of S2) { if (i >= 2100) break; if (DB.people.filter((x) => x.key == s.k).length >= 2) continue; DB.people.push({ id: newId(), key: s.k, name: s.n, sur: s.s, emp: i % 3 ? s.e : '', comp: s.c, dept: 'ОФ', in: '2026-12-01', out: '2026-12-' + String(10 + (i % 18)).padStart(2, '0') }); i++; } save(); });
    await settle(p, 200);
    metric('«Сотрудники» со справочником 5000+: первое открытие', await RENDER(p, "() => go('employees')", 3), 'мс', 600);
    const qs = [['@@N3@@', 'фамилия по-русски'], ['sakha', 'начало фамилии латиницей'], ['12345', 'табельный №'], ['a', 'одна буква (худший случай)'], ['ерлан нурланов', 'имя + фамилия']];
    const lat = [];
    for (const [q, d] of qs) { const ms = await RENDER(p, `() => { S.emp.q = ${JSON.stringify(q)}; listEmp(); }`, 3); lat.push(ms); metric(`Поиск в «Сотрудниках»: «${q}» (${d})`, ms, 'мс', 250); }
    await p.evaluate(() => { S.emp.q = ''; listEmp(); });
    const fms = await p.evaluate(() => { const a = performance.now(); for (let i = 0; i < 200; i++) uiFind('нурлан', 'Nurlan Abenov 12345 KAL'); return +((performance.now() - a) / 200).toFixed(3); });
    metric('Умный поиск: одно сравнение (uiFind)', fms, 'мс', 0.2);
    check('Поиск по справочнику 5000+ отвечает быстрее 0,25 с на всех запросах', Math.max(...lat) <= 250, `худший ${Math.max(...lat)} мс`);
    await C.close();
  }

  section('Скорость: Enclosement и Travel-календарь', 'turan');
  {
    const srv = new H.Server(); const C = await H.computer(b, srv, 'E', { width: 1366, height: 860 });
    const p = await H.open(C, 'turan', 'index', 'data'); await H.seedTuran(p); await settle(p, 150);
    const e = await H.open(C, 'turan', 'enclosement'); await settle(e, 150);
    const t0 = Date.now();
    await e.evaluate(() => { S.tf = '2026-12-09'; S.tt = '2026-12-10'; }); await H.importFile(e, 'importTravel', 'site.xlsx');
    await H.dlg(e, true).catch(() => {}); await e.waitForFunction(() => DB.enc.length > 20, null, { timeout: 20000 }).catch(() => {});
    const tTr = Date.now() - t0; await settle(e, 150);
    const nEnc = await e.evaluate(() => { S.date = '2026-12-10'; render(); return DB.enc.length; });
    metric(`Импорт Travel-календаря (${nEnc} записей, с проверкой других городков)`, tTr, 'мс', 8000, { note: 'включая окно подтверждения' });
    metric('Enclosement: отрисовка дня', await RENDER(e, '() => render()'), 'мс', 200);
    await e.evaluate(() => { const base = DB.enc.slice(); for (let m = 0; m < 9; m++) base.forEach((x) => DB.enc.push({ ...x, id: newId() })); localStorage.setItem(CAMP.ls, JSON.stringify(DB)); });
    metric(`Enclosement ×10 (${await e.evaluate(() => DB.enc.length)} записей): отрисовка дня`, await RENDER(e, '() => render()'), 'мс', 500);
    metric('Enclosement ×10: добавление записи (с чтением/записью всей базы)', await RENDER(e, "() => { openAdd(); $('#fn').value = 'Perf'; $('#fu').value = 'Test'; addEvM(); }", 3), 'мс', 300);
    const tRep = Date.now();
    const [dl] = await Promise.all([e.waitForEvent('download', { timeout: 30000 }).catch(() => null), e.evaluate(() => report())]);
    metric('Enclosement: отчёт за день в Excel', Date.now() - tRep, 'мс', 5000, { note: dl ? dl.suggestedFilename() : 'файл не получен' });
    check('Нет ошибок JavaScript в наборе скорости', !C.errors.length, C.errors.slice(0, 4));
    await C.close();
  }
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`);
  await b.close(); process.exit(0);
})().catch((e) => { H.crash(e); console.error(e); process.exit(1); });
