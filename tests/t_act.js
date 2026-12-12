// Список активных сотрудников: отдельный импорт, хранение вне localStorage, облако частями, поиск при заселении (вымышленные данные)
const H = require('./harness');
// файл как из системы: строка «User Details», шапка, ~20 000 строк (таб. № только у части, «0» — нет номера)
const mk = (n, tag) => {
  const R = [['User Details'], ['Табельный', 'Name', '', 'Surname', 'Имя', 'Фамилия', 'Дата рождения', 'Пол', 'Компания', 'Департамент', 'Должность', 'Национальность']];
  for (let i = 0; i < n; i++) {
    const kaz = i % 4 === 0;
    R.push([kaz ? 70000 + i : 0, 'Тест' + tag + i, '', 'Активный' + i, '', '', '', 'MALE', kaz ? 'KAZ MINERALS AKTOGAY' : 'TOO PODRYAD ' + (i % 37), 'DEPT ' + (i % 9), 'X', 'KZ']);
  }
  R.push([70000, 'Тест' + tag + 0, '', 'Активный0', '', '', '', '', 'KAZ MINERALS AKTOGAY', 'DEPT 0', '', '']);   // повтор таб. №
  R.push([0, 'Иван', '', 'Подрядчиков', 'Иван', 'Подрядчиков', '', '', 'TOO PODRYAD 1', 'Склад', '', '']);
  return R;
};
const give = (p, rows, fn = 'importAct', name = 'Список активных сотрудников.xlsx') => p.evaluate(([rows, fn, name]) => {
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Список активных сотрудников');
  const f = new File([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], name); window[fn](f);
}, [rows, fn, name]);
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  H.section('Список активных сотрудников', 'turan');
  const CA = await H.computer(b, srv, 'A'), CB = await H.computer(b, srv, 'B');
  const p = await H.open(CA, 'turan', 'index', 'dashboard', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  await H.seedTuran(p); await H.settle(p, 300);
  // неверный файл — отказ
  await give(p, [['Имя', 'Фамилия'], ['Иван', 'Петров']]);
  let t = await H.dlg(p, true);
  H.check('файл без «Табельный» и «Компания» — отказ, список не изменён', /Это не список активных сотрудников/.test(t) && (await p.evaluate(() => ACT.L.length)) === 0, t);
  await give(p, mk(20000, 'А'));
  t = await H.dlg(p, true);
  H.check('загружено 20 001 (повтор таб. № пропущен)', /Сотрудников: 20001/.test(t) && /Повторы пропущены: 1/.test(t) && /отправлен в облако/.test(t), t);
  t = await p.evaluate(() => [ACT.L.length, ACT.L.filter((x) => x[0]).length, Object.keys(DB).filter((k) => /act/i.test(k)).length, (localStorage.getItem(CAMP.ls) || '').includes('Активный1999')].join('|'));
  H.check('в памяти 20001 (5000 с таб. №), в DB и localStorage списка нет', t === '20001|5000|0|false', t);
  await H.settle(p, 300);
  const kv = [...srv.tbl('kv').keys()].filter((k) => k.startsWith('~act')).sort();
  H.check('в облаке: описание + 9 частей по 2500', kv.length === 10 && kv.includes('~act:m') && kv.includes('~act:8'), kv.join(','));
  // «Закрепления» не тронуты; файл списка в «Справочнике» — подсказка, справочник не меняется
  const st0 = await p.evaluate(() => (DB.staff || []).length);
  await give(p, mk(50, 'Б'), 'importStaff');
  t = await H.dlg(p, false);
  H.check('тот же файл в «Справочник» — «Это список активных сотрудников», справочник не изменён', /Это список активных сотрудников/.test(t) && (await p.evaluate(() => (DB.staff || []).length)) === st0, t);
  // поиск при заселении
  t = await p.evaluate(() => { const x = findByEmp('070004'); return x ? [x.name, x.sur, x.comp].join(' ') : ''; });
  H.check('таб. № 070004 → Тест А4 Активный4, KAZ MINERALS', t === 'ТестА4 Активный4 KAZ MINERALS AKTOGAY', t);
  t = await p.evaluate(() => { const t0 = performance.now(); const L = nameSearch('Подрядчиков'); return [L[0] && L[0].src, L[0] && nm(L[0]), Math.round(performance.now() - t0)].join('|'); });
  const ms = +t.split('|')[2];
  H.check('поиск по ФИО находит незакреплённого (src act)', /^act\|Иван Подрядчиков\|/.test(t), t);
  H.check('поиск по 20 000 — не дольше 600 мс', ms < 600, ms + ' мс');
  await p.evaluate(() => { const k = Object.keys(DB.rooms).find((k) => !DB.people.some((x) => x.key === k)); openRoom(k); });
  await H.settle(p, 200);
  await p.evaluate(() => { const b = [...document.querySelectorAll('#md button')].find((x) => /Заселить/.test(x.textContent)); b && b.click(); });
  await H.settle(p, 200);
  if (await p.$('#fe')) {
    await p.fill('#fe', '70008'); await p.press('#fe', 'Enter'); await H.settle(p, 300);
    t = await p.evaluate(() => [$('#fn').value, $('#fu').value, $('#fc').value].join('|'));
    H.check('заселение: таб. № + Enter подставляет данные из списка', t === 'ТестА8|Активный8|KAZ MINERALS AKTOGAY', t);
    await p.fill('#nf-in', 'Подрядчиков'); await H.settle(p, 500);
    t = await p.evaluate(() => $('#nf-in-r').textContent);
    H.check('заселение: в поиске по ФИО — «список активных · Склад»', /Иван Подрядчиков/.test(t) && /список активных · Склад/.test(t), t.slice(0, 200));
  } else H.check('окно заселения открылось', false);
  await p.evaluate(() => closeM());
  // страница «Сотрудники»: фильтр «Без закрепления»
  await p.evaluate(() => { S.emp = null; go('employees'); }); await H.settle(p, 300);
  await p.selectOption('#main .bar select >> nth=0', 'none'); await H.settle(p, 300);
  t = await p.evaluate(() => [$('#res h3').textContent, $('#res').textContent.includes('нет закрепления')].join('|'));
  H.check('«Сотрудники» → «Без закрепления»: 20001, «нет закрепления»', /^Найдено ?20001\|true$/.test(t), t);
  await p.screenshot({ path: __dirname + '/out/Список активных.png' });
  // другой компьютер, другой городок: получает список из облака
  const q = await H.open(CB, 'permanent', 'index', 'dashboard', 'ed2@test.kz'); q.on('pageerror', (e) => errs.push(e.message));
  await q.waitForFunction(() => ACT.L.length === 20001, null, { timeout: 30000 }).catch(() => {});
  t = await q.evaluate(() => [ACT.L.length, !!findByEmp('70012'), Object.keys(DB).filter((k) => k.startsWith('~act')).length].join('|'));
  H.check('Permanent на другом компьютере получил список из облака Турана', t === '20001|true|0', t);
  // повторная загрузка на A — B получает обновление в реальном времени
  const v0 = await q.evaluate(() => ACT.v);
  await give(p, mk(12000, 'В')); t = await H.dlg(p, true);
  await q.waitForFunction((v) => ACT.v !== v, v0, { timeout: 30000 }).catch(() => {});
  t = await q.evaluate(() => [ACT.L.length, !!nameSearch('ТестВ11').length].join('|'));
  H.check('новый список (12001) пришёл на B без перезагрузки', t === '12001|true', t);
  // перезагрузка: список из IndexedDB, без облака
  await p.reload(); await p.waitForFunction(() => typeof ACT !== 'undefined' && ACT.L.length > 0, null, { timeout: 20000 }).catch(() => {});
  t = await p.evaluate(() => ACT.L.length);
  H.check('после перезагрузки список на месте (IndexedDB)', t === 12001, t);
  // меньше половины — спрашивает
  await give(p, mk(100, 'Г')); t = await H.dlg(p, false);
  H.check('список меньше вдвое — подтверждение, «Отмена» оставляет прежний', /Список станет намного меньше/.test(t) && (await p.evaluate(() => ACT.L.length)) === 12001, t);
  H.check('нет ошибок JS', errs.length === 0, errs.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
