// Сверка ФИО с списком активных сотрудников и WFM: опечатки в ADR исправляются по эталону (вымышленные данные)
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  H.section('Сверка ФИО', 'turan');
  const C = await H.computer(b, srv, 'A');
  const p = await H.open(C, 'turan', 'index', 'dashboard', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  await H.seedTuran(p); await H.settle(p, 300);
  // эталон: 16 000 вымышленных сотрудников с разнообразными ФИО + нужные для проверки
  await p.evaluate(async () => {
    const S1 = ['ka', 'ba', 'mu', 'to', 'se', 'ra', 'zhu', 'dy', 'lo', 've', 'gri', 'fe', 'cho', 'pa', 'ni', 'ul', 'ost', 'yer', 'ham', 'qi'], S2 = ['rin', 'lan', 'bek', 'tov', 'sha', 'mir', 'gul', 'den', 'zar', 'kov'];
    const w = (i, k) => { const a = S1[(i * 7 + k) % 20], c = S1[(i * 3 + k * 5) % 20], d = S2[(i + k) % 10]; const s = a + c + d + (i % 97); return s[0].toUpperCase() + s.slice(1); };
    const L = [];
    for (let i = 0; i < 16000; i++) L.push([i % 3 ? String(500000 + i) : '', w(i, 1), w(i, 2), 'TOO X' + (i % 40), 'D', '']);
    L.push(['10001', 'Nurlan', 'Abenov', 'KAL', 'ОФ', '']);                 // таб. № совпал — проверим, что ФИО совпадает
    L.push(['77001', 'Erlan', 'Akhmetov', 'KAL', 'ОФ', 'Ахметов Ерлан']);   // в ADR — «Ахмедов Ерлан» (кириллица)
    L.push(['', 'Nurlan', 'Saparov', 'TOO Y', 'Склад', 'Сапаров Нурлан']);  // в ADR без таб. №: «Сапаров Нурланн»
    L.push(['', 'Ivan', 'Petrovskiy', 'TOO Y', 'Склад', 'Петровский Иван']); // в ADR — «Иван Петровский» (другой порядок)
    L.push(['', 'Oleg', 'Kimov', 'TOO Y', 'Склад', 'Кимов Олег Сергеевич']); // в ADR без отчества
    L.push(['77002', 'Sergey', 'Ivanenko', 'KAL', 'ОФ', 'Иваненко Сергей']); // в ADR с этим таб. № совсем другой человек
    L.push(['77003', 'Marat', 'Bekmukhanov', 'KAL', 'ОФ', '']);             // в ADR латиницей с опечаткой «Bekmuhanov Marat»
    await actSet({ v: '1', at: new Date().toISOString(), by: '', file: 'act.xlsx', L }, false);
    const k = Object.keys(DB.rooms), add = (o) => { const x = { id: newId(), comp: 'KAL', dept: 'ОФ', shift: 'A', in: '2026-12-01', out: '2026-12-20', ...o }; DB.people.push(x); return x; };
    add({ key: k[1], name: 'Ахмедов', sur: 'Ерлан', emp: '77001' });
    add({ key: k[2], name: 'Сапаров', sur: 'Нурланн', emp: '' });
    add({ key: k[3], name: 'Иван', sur: 'Петровский', emp: '' });
    add({ key: k[4], name: 'Кимов', sur: 'Олег', emp: '' });
    add({ key: k[5], name: 'Совсем', sur: 'Другой', emp: '77002' });
    add({ key: k[6], name: 'Bekmuhanov', sur: 'Marat', emp: '77003' });
    DB.assign.push({ id: newId(), key: k[2], shift: 'B', name: 'Сапаров', sur: 'Нурланн' });
    DB.rating = { 'n:сапаров нурланн': { s: 4, n: 'хорошо' } };
    save(); go('data');
  });
  await p.evaluate(() => { S.dt = 'out'; pData(); }); await H.settle(p, 200);
  let t = await p.evaluate(() => document.querySelector('#main').textContent);
  H.check('Данные → Отчёт и копии: карточка «Сверка ФИО», эталон — список активных', /Сверка ФИО/.test(t) && /Эталон: список активных сотрудников \(16007\)/.test(t), t.slice(0, 0));
  const t0 = Date.now();
  await p.evaluate(() => [...document.querySelectorAll('#main button')].find((x) => /Сверить ФИО/.test(x.textContent)).click());
  await p.waitForSelector('#uidlg button[data-v]', { state: 'visible', timeout: 10000 });
  const ms = Date.now() - t0;
  H.check('сверка 16 000 эталонных × ~150 записей — быстрее 3 с', ms < 3000, ms + ' мс');
  t = (await p.textContent('#uidlg')).replace(/\s+/g, ' ');
  H.check('найдено: «Ахмедов Ерлан» → «Ахметов Ерлан» по таб. №', /Ахмедов Ерлан → Ахметов Ерлан проживающий [^·]+· по таб\. № 77001/.test(t), t);
  H.check('без таб. №: «Сапаров Нурланн» → «Сапаров Нурлан» (проживающий и закрепление)', (t.match(/Сапаров Нурланн → Сапаров Нурлан/g) || []).length === 2 && /закрепление/.test(t), t);
  H.check('латиница: «Bekmuhanov Marat» → «Bekmukhanov Marat» (порядок слов как в ADR)', /Bekmuhanov Marat → Bekmukhanov Marat/.test(t), t);
  H.check('другой порядок слов и нет отчества — не расхождение', !/Петровский/.test(t) && !/Кимов/.test(t), t);
  H.check('таб. № тот же, а ФИО совсем другое — не трогаем', !/Совсем Другой/.test(t), t);
  H.check('совпадающие ФИО (Aidar/Nurlan… из ADR) не попали', (t.match(/→/g) || []).length === 4, (t.match(/→/g) || []).length);
  // снять отметку с латиницы и применить
  await p.evaluate(() => { const L = [...document.querySelectorAll('#uidlg label')]; const x = L.find((l) => /Bekmuhanov/.test(l.textContent)); x.querySelector('input').click(); });
  await p.click('#uidlg button[data-v="1"]'); await H.settle(p, 300);
  t = await p.evaluate(() => {
    const f = (n) => DB.people.find((x) => x.name === n || x.sur === n);
    return [nm(f('Ахметов') || {}), nm(f('Сапаров') || {}), (f('Сапаров') || {}).emp, DB.assign.some((a) => nm(a) === 'Сапаров Нурлан'), !!f('Bekmuhanov'), JSON.stringify(DB.rating), DB.hist[0] && DB.hist[0].a, /Ахмедов Ерлан → Ахметов Ерлан/.test(DB.hist[0] && DB.hist[0].d)].join('|');
  });
  H.check('исправлено: проживающие, закрепление; снятая отметка — без изменений', /^Ахметов Ерлан\|Сапаров Нурлан\|\|true\|true\|/.test(t), t);
  H.check('рейтинг без таб. № перенесён на новое написание', t.includes('"n:сапаров нурлан":{"s":4'), t);
  H.check('в истории «Сверка ФИО» со списком исправлений', /\|Сверка ФИО\|true$/.test(t), t);
  // повторная сверка: осталась только снятая
  await p.evaluate(() => { fioCheck(); }); t = await H.dlg(p, false);
  H.check('повторная сверка: осталось одно (снятая отметка)', (t.match(/→/g) || []).length === 1 && /Bekmuhanov/.test(t), t);
  // WFM: ФИО по WFM в окне импорта
  await p.evaluate(() => {
    const k = Object.keys(DB.rooms); DB.people.push({ id: newId(), key: k[7], name: 'Жумабеков', sur: 'Таалайбек', emp: '88001', comp: 'KAL', dept: 'ОФ', in: '2026-12-01', out: '2026-12-20' });
    save();
    const rows = [{ emp: '88001', fio: 'Жумабеков, Талайбек', out: '25.12.2026', start: '01.12.2026', comp: 'KAL', camp: 5 }];
    importWfmJson(new File([JSON.stringify({ data: rows })], 'wfm.json'));
  });
  await p.waitForSelector('#uidlg button[data-v]', { state: 'visible', timeout: 5000 });
  t = (await p.textContent('#uidlg')).replace(/\s+/g, ' ');
  H.check('WFM: «ФИО написано не как в WFM» с исправлением', /ФИО написано не как в WFM — 1/.test(t) && /Жумабеков Таалайбек → Жумабеков Талайбек/.test(t), t);
  await p.click('#uidlg button[data-v="1"]'); await H.settle(p, 300);
  t = await p.evaluate(() => { const x = DB.people.find((y) => y.emp === '88001'); return nm(x) + '|' + x.out; });
  H.check('WFM: ФИО исправлено, дата выезда поставлена', t === 'Жумабеков Талайбек|2026-12-25', t);
  // просмотр: кнопка не меняет данные
  H.check('нет ошибок JS', errs.length === 0, errs.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
