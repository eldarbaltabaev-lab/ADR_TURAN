// People On Board: общий файл на 3 городка; Перманент: этажи по шапке листа (3-й этаж, сдвинутые крылья)
const H = require('./harness'), fs = require('fs');
const U = H.DATA;
(async () => {
  H.NOW = '2026-12-11T10:00:00'; H.makePages(); fs.copyFileSync(H.DATA + 'ADR_TURAN_11.12.xlsx', H.REPO + '/_t/turan.xlsx');
  fs.copyFileSync(H.DATA + 'POB.xlsx', H.REPO + '/_t/pob.xlsx');
  const b = await H.launch(); const srv = new H.Server(); const errs = [];
  const A = await H.computer(b, srv, 'A'), V = await H.computer(b, srv, 'V');
  const S2 = (p) => H.settle(p, 300);
  const adr = async (pg, f, min) => { await H.importFile(pg, 'importXlsx', f); await H.dlg(pg, true).catch(() => {}); await pg.waitForFunction((m) => DB.people.length > m, min, { timeout: 60000 }); await pg.waitForTimeout(800); await S2(pg); };
  const pob = async (pg, pick = 0, ok = true) => {
    await H.importFile(pg, 'importPob', 'pob.xlsx');
    await pg.waitForSelector('#uidlg button[data-v]', { state: 'visible', timeout: 20000 });
    const t = (await pg.textContent('#uidlg')).replace(/\s+/g, ' ');
    for (let i = 0; i < pick; i++) await pg.click(`#uidlg input[type=checkbox] >> nth=${i}`);
    await pg.click(`#uidlg button[data-v="${ok ? 1 : 0}"]`); await pg.waitForTimeout(500); await S2(pg); return t;
  };
  const st = (pg) => pg.evaluate(() => ({ n: DB.people.length, rooms: Object.keys(DB.rooms).length, in: DB.people.filter((p) => p.in).length, out: DB.people.filter((p) => p.out).length,
    pob: DB.book.filter((x) => x.src === 'pob').length, adrB: DB.book.filter((x) => x.src === 'adr').length, man: DB.book.filter((x) => !x.src).length, h: (uiHistNow(DB)[0] || {}).d || '' }));

  H.section('Перманент: крылья по шапке листа, скрытый шаблон Турана — пропуск', 'permanent');
  const pm = await H.open(A, 'permanent', 'index', 'data'); pm.on('pageerror', (e) => errs.push('P: ' + e.message));
  await adr(pm, 'permanent.xlsx', 500);
  let t = await pm.evaluate(() => ({ n: DB.people.length, r: Object.keys(DB.rooms).length, a4: DB.people.filter((p) => /^A4\|3\d\d$/.test(p.key)).length, a1: Object.keys(DB.rooms).filter((k) => /^A[1457]\|3\d\d$/.test(k)).length,
    b1: DB.people.filter((p) => /^B1\|(2[6-9]|[34]\d|50)$/.test(p.key)).length, b11: Object.keys(DB.rooms).filter((k) => k.startsWith('B1.1|')).length,
    b3: Object.keys(DB.rooms).filter((k) => k.startsWith('B3|')).length, mel: DB.people.find((p) => /@@N9@@/.test(p.sur))?.key, pdol: DB.people.find((p) => /@@N10@@/.test(p.sur))?.key }));
  H.check('скрытые колонки AE–AO A1/A4/A5/A7 (шаблон Турана) не читаются', t.a4 === 0 && t.a1 === 0 && t.pdol === undefined, JSON.stringify(t));
  H.check('B1, B1.1, B3: правое крыло со сдвигом на колонку (B1: комнаты 26–50, B1.1: 30, B3: 50)', t.b1 > 15 && t.b11 === 30 && t.b3 === 50 && t.mel === 'B1|26', JSON.stringify(t));
  H.check('Перманент: 818 комнат, проживающих больше 890 (раньше 875)', t.n > 890 && t.r === 818, t.n + ' / ' + t.r);
  const [dl] = await Promise.all([pm.waitForEvent('download', { timeout: 60000 }), pm.evaluate(() => exportADR())]);
  await dl.saveAs(H.REPO + '/_t/perm_rt.xlsx');
  const n0 = t.n; await adr(pm, 'perm_rt.xlsx', 500);
  t = await pm.evaluate(() => ({ n: DB.people.length, r: Object.keys(DB.rooms).length, pdol: DB.people.find((p) => /@@N10@@/.test(p.sur))?.key, mel: DB.people.find((p) => /@@N9@@/.test(p.sur))?.key }));
  H.check('выгрузка ADR → импорт: сдвинутые крылья на месте', t.n === n0 && t.r === 818 && t.mel === 'B1|26', JSON.stringify(t));

  H.section('People On Board: Перманент', 'permanent');
  await adr(pm, 'permanent.xlsx', 500);
  await pm.evaluate(() => { DB.book.push({ id: newId(), key: 'C1|1', name: 'Ivan', sur: 'Testov', from: '2026-12-20', to: '2026-12-25' }); save(); });
  const t0 = await st(pm); let d = await pob(pm, 0, false);
  t = await st(pm);
  H.check('диалог: строки своего городка из общего файла (899 из 2964)', /Строк Permanent Camp в файле: 899/.test(d) && /всего в файле 2964/.test(d), d.slice(0, 300));
  H.check('«Отмена» — база не изменена', t.in === t0.in && t.out === t0.out && t.pob === t0.pob && t.n === t0.n, JSON.stringify(t0) + ' → ' + JSON.stringify(t));
  const keys0 = await pm.evaluate(() => DB.people.map((p) => p.key).join());
  d = await pob(pm, 0, true); t = await st(pm);
  const pp = await pm.evaluate((k0) => ({ both: DB.people.filter((p) => p.in && p.out).length, same: DB.people.map((p) => p.key).join() === k0 }), keys0);
  H.check('даты заезда/выезда проставлены найденным', t.in > 780 && pp.both > 780, JSON.stringify(t) + JSON.stringify(pp));
  H.check('проживание не тронуто: комнаты жильцов те же (POB — закреплённые комнаты)', pp.same, '');
  H.check('брони POB созданы, ручная бронь осталась', t.pob > 20 && t.man === 1, JSON.stringify(t));
  H.check('в диалоге — сверка с закреплениями, временно в другой, «в ADR их нет», «в POB их нет»', /не совпадает с закреплением в ADR/.test(d) && /временно в другой/.test(d) && /в ADR их нет/.test(d) && /в POB их нет/.test(d) && !/переселить/.test(d), d.slice(0, 400));
  const a13 = /временно\) — \d+ \(закреплены в ([^)]*)\)/.exec(d);
  H.check('A13 (дезинфекция): жильцы видны как «временно в другой», закреплены в A13', a13 && /A13: [3-9]\d/.test(a13[1]), a13 && a13[1]);
  H.check('история: импорт People On Board', /найдено \d+ из 899/.test(t.h) && /закрепление не совпало/.test(t.h), t.h);
  t = await pm.evaluate(() => { const b = DB.book.find((x) => x.src === 'pob'); return { ok: !!DB.rooms[b.key] && b.from >= iso(new Date()) && b.to > b.from && /^SR-/.test(b.cmt || ''), b }; });
  H.check('бронь POB: своя комната, даты, номер заявки', t.ok, JSON.stringify(t.b));
  const p1 = (await st(pm)).pob; await pob(pm, 0, true); t = await st(pm);
  H.check('повторная загрузка POB не дублирует брони', t.pob === p1 && t.man === 1, JSON.stringify(t));

  H.section('People On Board: Кереге и Туран', 'all');
  const kg = await H.open(A, 'kerege', 'index', 'data'); kg.on('pageerror', (e) => errs.push('K: ' + e.message));
  await adr(kg, 'kerege.xlsx', 100); d = await pob(kg, 0, true); t = await st(kg);
  H.check('Кереге: «BLOCK K2.D» → блок 2D, найдено ≥ 190 из 226', /Строк Kerege Camp в файле: 226/.test(d) && /Найдено проживающих: (19\d|2\d\d)/.test(d) && t.in >= 190, d.slice(0, 260));
  const tu = await H.open(A, 'turan', 'index', 'data'); tu.on('pageerror', (e) => errs.push('T: ' + e.message));
  await adr(tu, 'turan.xlsx', 1000); d = await pob(tu, 0, true); t = await st(tu);
  H.check('Туран: «BLOCK NC A7» → A7, найдено ≥ 1700, в той же комнате ≥ 1500', /Строк Turan Camp в файле: 1839/.test(d) && /в закреплённой комнате 1[5-9]\d\d/.test(d) && t.in >= 1700, d.slice(0, 260));
  await adr(tu, 'turan.xlsx', 1000); t = await st(tu);
  H.check('повторный импорт ADR: брони POB сохраняются (кто ещё не живёт)', t.pob > 20, JSON.stringify(t));
  t = await tu.evaluate(() => { const b = DB.book.find((x) => x.src === 'pob' && DB.people.filter((p) => p.key === x.key).length < 2); DB.people.push({ id: newId(), key: b.key, name: b.name, sur: b.sur, emp: '', comp: '', dept: '', shift: '' }); save(); return { n: nm(b), k: b.key }; });
  const [dl2] = await Promise.all([tu.waitForEvent('download', { timeout: 60000 }), tu.evaluate(() => exportADR())]);
  await dl2.saveAs(H.REPO + '/_t/tu_rt.xlsx'); await adr(tu, 'tu_rt.xlsx', 1000);
  const t2 = await tu.evaluate((n) => ({ live: DB.people.some((p) => nm(p) === n), bk: DB.book.some((b) => b.src === 'pob' && nm(b) === n) }), t.n);
  H.check('заселился (есть в ADR) — бронь POB снята при импорте ADR', t2.live && !t2.bk, JSON.stringify(t2));
  await H.importFile(tu, 'importPob', 'turan.xlsx'); const al = await tu.evaluate(() => new Promise((r) => setTimeout(() => r(document.querySelector('#uidlg')?.offsetParent ? 'dlg' : 'ok'), 1500)));
  H.check('не тот файл — отказ, диалога нет', al === 'ok', al);

  H.section('People On Board: просмотр', 'turan');
  const vw = await H.open(V, 'turan', 'index', 'data', 'view@test.kz');
  await vw.evaluate(() => { window.sbRole = 'viewer'; });
  const vb = await vw.evaluate(() => { const n = DB.people.filter((p) => p.in).length; importPob(new File(['x'], 'p.xlsx')); return n; });
  H.check('режим просмотра: импорт POB недоступен', await vw.evaluate(() => !document.querySelector('#uidlg')?.offsetParent), vb);

  H.check('нет ошибок JS', !errs.length && ![A, V].some((c) => c.errors.length), errs.concat(A.errors, V.errors).join('; ').slice(0, 600));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
