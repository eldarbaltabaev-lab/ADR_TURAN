// Пустые строки в печати Enclosement; число броней на пункте меню; выгрузка закреплений в Excel (вымышленные данные)
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server();
  const C = await H.computer(b, srv, 'A');
  // ── печать: пустые строки
  H.section('Печать Enclosement: пустые строки', 'turan');
  const e = await H.open(C, 'turan', 'enclosement', '', 'ed@test.kz');
  await e.evaluate(() => { DB.enc = DB.enc.filter((x) => x.date !== S.date); ['in', 'out'].forEach((t) => { for (let i = 0; i < 6; i++) DB.enc.push({ id: newId(), n: i + 1, type: t, date: S.date, time: '08:00', sur: 'Тестов' + i, name: 'Иван', emp: String(5000 + i), comp: 'KAL', done: false }); DB.enc.push({ id: newId(), n: 1, type: t, date: S.date, time: '08:00', sur: 'Еусов', name: 'Пётр', emp: '', comp: 'Eurasia Service Solutions', done: false }); }); save(); prSetRows(''); });
  const nums = (h) => [...h.matchAll(/<tr[^>]*>\s*<td[^>]*>(\d+)<\/td>/g)].map((m) => +m[1]);
  const sec = (h) => h.split('<section').slice(1);
  await e.evaluate(() => { openPrint(); });
  let t = await e.evaluate(() => [!!$('#pr-b'), $('#pr-b') && $('#pr-b').value].join('|'));
  H.check('окно печати: «Пустых строк», по умолчанию «Нет»', t === 'true|0', t);
  await e.evaluate(() => { const s = $('#pr-b'); s.value = '5'; s.dispatchEvent(new Event('change')); });
  t = await e.evaluate(() => $('#pk').textContent.replace(/\s+/g, ' '));
  H.check('кнопки показывают «+ 5»', /Прибытие \(7 \+ 5\)/.test(t) && /Отправление \(7 \+ 5\)/.test(t), t.slice(-80));
  await e.evaluate(() => closePicker());
  for (const tp of ['in', 'out']) {
    const h = await e.evaluate((tp) => encPrintHtml(tp), tp), S2 = sec(h), main = S2.filter((x) => !/EURASIA/.test(x)), eu = S2.filter((x) => /EURASIA/.test(x));
    const n = nums(main.join(''));
    H.check(`${tp === 'in' ? 'акт ключей' : 'Жөнелту'}: 6 по списку + 5 пустых с номерами 7–11`, n.join(',') === '1,2,3,4,5,6,7,8,9,10,11', n.join(','));
    const rows = [...main.join('').matchAll(/<tr style="height:([\d.]+)pt">\s*<td[^>]*>(\d+)<\/td>/g)];
    H.check(`${tp === 'in' ? 'акт' : 'Жөнелту'}: пустые строки той же высоты и с рамками, как строки списка`, new Set(rows.map((m) => m[1])).size === 1 && (main.join('').match(/border:1px solid #000/g) || []).length >= 11 * 4, rows.map((m) => m[1]).join(','));
    H.check(`${tp === 'in' ? 'акт' : 'Жөнелту'}: лист EUSS без пустых строк`, eu.length === 1 && nums(eu[0]).join(',') === '1', eu.map(nums).join('|'));
  }
  // «Целый лист» — отдельный лист со своей шапкой, пустые строки до конца страницы
  await e.evaluate(() => { openPrint(); const s = $('#pr-b'); s.value = 'page'; s.dispatchEvent(new Event('change')); });
  t = await e.evaluate(() => [$('#pr-b').value, $('#pk').textContent.replace(/\s+/g, ' ')].join('|'));
  H.check('окно печати: «Целый лист», на кнопках «+ лист»', /^page\|/.test(t) && /Прибытие \(7 \+ лист\)/.test(t), t.slice(-90));
  await e.evaluate(() => closePicker());
  const pdfPages = async (h) => { const q = await C.newPage(); await q.setContent(h); const pdf = await q.pdf({ preferCSSPageSize: true, printBackground: true }); await q.close(); return (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length; };
  for (const tp of ['in', 'out']) {
    const h = await e.evaluate((tp) => encPrintHtml(tp), tp), S2 = sec(h).filter((x) => !/EURASIA/.test(x));
    const a = nums(S2[0]), bl = S2[1] ? nums(S2[1]) : [];
    H.check(`${tp === 'in' ? 'акт' : 'Жөнелту'}: список (1–6) и отдельный лист пустых строк с шапкой, номера с 7`, S2.length === 2 && a.join(',') === '1,2,3,4,5,6' && bl[0] === 7 && bl.length >= 12 && (tp === 'in' ? /АКТ ПРИЕМА/.test(S2[1]) : /ЖӨНЕЛТУ/.test(S2[1])), `${a.join(',')} / ${bl[0]}…${bl[bl.length - 1]} (${bl.length})`);
    const pg = await pdfPages(h);
    H.check(`${tp === 'in' ? 'акт' : 'Жөнелту'}: лист пустых строк — ровно одна страница`, pg === 3, pg + ' стр. (список + пустой лист + EUSS)');
  }
  await e.evaluate(() => prSetRows(15)); await e.evaluate(() => closePicker());
  t = await e.evaluate(() => encPrintHtml('in'));
  H.check('«Строк на листе» 15 — на пустом листе 15 строк', nums(sec(t).filter((x) => !/EURASIA/.test(x)).pop()).length === 15);
  await e.evaluate(() => { prSetRows(''); prSetBlank(5); closePicker(); });
  // пустой день — печатается только бланк
  await e.evaluate(() => { DB.enc = DB.enc.filter((x) => x.date !== S.date); save(); render(); });
  t = await e.evaluate(() => [!!document.querySelector('button[onclick="openPrint()"]'), encPrintHtml('in')]);
  t = t[0] + '|' + nums(t[1]).join(',');
  H.check('день без записей: кнопка «Печать» есть, печатается бланк из 5 пустых строк', t === 'true|1,2,3,4,5', t);
  await e.evaluate(() => { prSetBlank('page'); closePicker(); });
  t = await e.evaluate(() => encPrintHtml('in'));
  H.check('день без записей, «Целый лист» — один лист пустых строк с № 1', sec(t).length === 1 && nums(t)[0] === 1 && nums(t).length >= 12, nums(t).length);
  await e.evaluate(() => prSetBlank(0)); await e.evaluate(() => closePicker());
  t = await e.evaluate(() => encPrintHtml('in'));
  H.check('«Нет» — без пустых строк (пустой день — печатать нечего)', t === '', t.slice(0, 40));
  // ── бейдж броней
  H.section('Число броней на пункте меню', 'turan');
  const p = await H.open(C, 'turan', 'index', 'dashboard', 'ed@test.kz');
  await H.seedTuran(p); await H.settle(p, 300);
  const badge = () => p.evaluate(() => { const x = document.querySelector('#side nav button[data-p="book"] .nb'); return x ? x.textContent + (x.classList.contains('late') ? ' late' : '') : ''; });
  H.check('броней нет — значка нет', (await badge()) === '');
  await p.evaluate(() => { const k = Object.keys(DB.rooms); for (let i = 0; i < 3; i++) bk().push({ id: newId(), key: k[i], name: 'Bron', sur: 'Testov' + i, emp: '', comp: 'KAL', from: addDays(today(), 2), to: addDays(today(), 10) }); save(); });
  H.check('3 брони — «3» на пункте «Брони»', (await badge()) === '3', await badge());
  await p.evaluate(() => { const k = Object.keys(DB.rooms); bk().push({ id: newId(), key: k[5], name: 'Old', sur: 'Bron', emp: '', comp: 'KAL', from: addDays(today(), -5), to: addDays(today(), 3) }); save(); });
  H.check('есть просроченная — «4», красный', (await badge()) === '4 late', await badge());
  await p.evaluate(() => { DB.book = bk().slice(1); save(); go('book'); });
  t = await p.evaluate(() => [document.querySelector('#side nav button[data-p="book"] .nb').textContent, document.querySelector('#side nav button[data-p="book"]').title].join('|'));
  H.check('удалили бронь — «3», подсказка с просроченными', /^3\|Броней сейчас: 3, из них просрочено: 1$/.test(t), t);
  // ── Excel закреплений
  H.section('Закрепления в Excel', 'turan');
  await p.evaluate(() => {
    const k = Object.keys(DB.rooms).filter((x) => x.startsWith('A1|'));
    DB.assign = [{ id: newId(), key: k[0], shift: 'A', name: 'Aidar', sur: 'Kassymov', emp: '41001' }, { id: newId(), key: k[0], shift: 'B', name: 'Pod', sur: 'Ryadchikov' },
      { id: newId(), key: 'B1|101', shift: 'A', name: 'Olga', sur: 'Kimova', emp: '41002' }];
    DB.people.push({ id: newId(), key: k[3], name: 'Olga', sur: 'Kimova', emp: '41002', comp: 'KAL', dept: 'ОФ', in: today(), out: addDays(today(), 5) });
    DB.rooms[k[0]].dept = 'Геология'; save();
    S.aq = ''; S.ae = ''; S.af = { s: '', b: '', d: '', st: '' }; go('assign');
    window.XL = null; window.uiSaveFile = (buf, name) => { window.XL = { buf, name }; };
  });
  t = await p.evaluate(() => !!document.querySelector('#res button[onclick="asgXlsx()"]'));
  H.check('на вкладке «Закрепления» есть «Скачать Excel»', t === true);
  await p.evaluate(() => asgXlsx()); await p.waitForFunction(() => window.XL, null, { timeout: 15000 });
  t = await p.evaluate(async () => {
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(XL.buf);
    const ws = wb.getWorksheet('Закрепления'), s = wb.getWorksheet('По блокам'), v = (r) => ws.getRow(r).values.slice(1).map((x) => (x == null ? '' : String(x)));
    return { name: XL.name, title: ws.getCell('A1').value, head: v(4).join('|'), r: [v(5), v(6), v(7)].map((x) => x.join('|')), af: !!ws.autoFilter, frozen: ws.views[0].state, bold: ws.getCell('F5').font.bold, fill: ws.getCell('A4').fill.fgColor.argb, tot: s.getRow(s.rowCount).values.slice(1).join('|'), sum: ws.getCell('A2').value };
  });
  H.check('файл «Закрепления_TURAN_дата.xlsx»', /^Закрепления_TURAN_\d{4}-\d\d-\d\d\.xlsx$/.test(t.name), t.name);
  H.check('шапка: №, блок, комната, вахта, ФИО, таб. №, компания, департамент, где живёт', t.head === '№|Блок|Комната|Вахта|ФИО|Таб. №|Компания|Департамент|Сейчас живёт', t.head);
  H.check('строки по блокам и комнатам; таб. № есть у кого он есть; департамент комнаты', /^1\|A1\|\d+\|A\|Aidar Kassymov\|41001\|.*\|Геология\|не проживает$/.test(t.r[0]) && /^2\|A1\|\d+\|B\|Pod Ryadchikov\|—\|/.test(t.r[1]) && /^3\|B1\|101\|A\|Olga Kimova\|41002\|KAL\|.*\|живёт в A1-\d+$/.test(t.r[2]), t.r.join(' / '));
  H.check('оформление: тёмная шапка, закреплённая строка, автофильтр, таб. № жирным', t.af && t.frozen === 'frozen' && t.bold === true && t.fill === 'FF1F3A5F', JSON.stringify([t.af, t.frozen, t.bold, t.fill]));
  H.check('сводка и лист «По блокам» с итогом', /Всего: 3 · с таб\. №: 2 · без таб\. №: 1/.test(t.sum) && t.tot === 'Итого|3|2|2|1', t.sum + ' / ' + t.tot);
  // по фильтру блока
  await p.evaluate(() => { window.XL = null; S.af.b = 'B1'; listA(); asgXlsx(); }); await p.waitForFunction(() => window.XL, null, { timeout: 15000 });
  t = await p.evaluate(async () => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(XL.buf); const ws = wb.getWorksheet('Закрепления'); return XL.name + '|' + (ws.rowCount - 4) + '|' + ws.getCell('A2').value; });
  H.check('с фильтром «блок B1» — только его закрепления, фильтр в шапке и в имени файла', /_B1\.xlsx\|1\|.*фильтр: блок B1/.test(t), t);
  H.check('без ошибок', !C.errors.length, C.errors.join('\n'));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(H.R.fail ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
