// Брони: брони на компанию — одной строкой с окном комнат; галочки и массовая отмена (вымышленные данные)
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  H.section('Брони на компанию одной строкой', 'turan');
  const C1 = await H.computer(b, srv, 'A');
  const p = await H.open(C1, 'turan', 'index', 'book', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  await H.seedTuran(p); await H.settle(p, 300);
  await p.evaluate(() => {
    DB.book = []; const K = Object.keys(DB.rooms); let id = 70000;
    const mk = (k, comp, name, sur) => ({ id: id++, key: k, name, sur, comp, co: !name, from: today(), to: addDays(today(), 10) });
    for (let i = 0; i < 5; i++) { DB.book.push(mk(K[i], 'ТОО «Альфа»', '', '')); DB.book.push(mk(K[i], 'ТОО «Альфа»', '', '')); }   // 5 комнат × 2 места
    for (let i = 5; i < 8; i++) DB.book.push(mk(K[i], 'ТОО «Гамма»', '', ''));                                                   // 3 комнаты × 1 место
    for (let i = 8; i < 10; i++) DB.book.push(mk(K[i], 'ТОО «Бета»', 'Ким', 'Тестов' + i));                                       // 2 личные брони
    save(); go('book');
  });
  await H.settle(p, 300);
  let t = await p.evaluate(() => [...document.querySelectorAll('#main tbody tr')].map((r) => r.cells[1].textContent.trim().slice(0, 12) + ':' + r.cells[3].textContent.replace(/\s+/g, ' ').trim()));
  H.check('в списке 4 строки: Альфа (5 комнат · 10 мест), Гамма (3 · 3), две личные брони', t.length === 4 && t.some((x) => /Альфа.*5 комнат · 10 мест/.test(x)) && t.some((x) => /Гамма.*3 комнаты · 3 места/.test(x)), JSON.stringify(t));
  await p.fill('#bk-q', 'гамма'); await H.settle(p, 600);
  t = await p.evaluate(() => [document.querySelectorAll('#main tbody tr').length, $('#main .dt-bar .mu').textContent].join(' | '));
  H.check('поиск по компании: одна строка, найдено 3 места', /^1 \| Броней: 15 · найдено 3/.test(t), t);
  await p.fill('#bk-q', ''); await H.settle(p, 600);

  H.section('Окно компании: отметка комнат и отмена', 'turan');
  await p.click('#main tbody tr.bk-g >> text=Альфа'); await H.settle(p, 300);
  t = await p.evaluate(() => [$('#md h2').textContent, document.querySelectorAll('#md tbody tr').length, $('#md .mh .mu').textContent].join(' | '));
  H.check('окно «ТОО «Альфа»»: 5 комнат, 10 мест', /Альфа/.test(t) && /\| 5 \|/.test(t) && /5 комнат · 10 мест/.test(t), t);
  await p.check('#md tbody tr:nth-child(1) input'); await H.settle(p, 200);
  await p.check('#md tbody tr:nth-child(2) input'); await H.settle(p, 200);
  t = await p.evaluate(() => $('#md .dsel').textContent.replace(/\s+/g, ' '));
  H.check('отмечено 2 комнаты (4 места)', /Отмечено комнат: 2 \(4 места\)/.test(t), t);
  await p.click('#md .dsel .b.d');
  let d = await H.dlg(p, false); await H.settle(p, 200);
  H.check('подтверждение: «4 места в 2 комнатах»; «Не отменять» — ничего не удалено', /4 места в 2 комнатах/.test(d) && (await p.evaluate(() => DB.book.length)) === 15, d);
  await p.click('#md .dsel .b.d'); await H.dlg(p, true); await H.settle(p, 1000);
  t = await p.evaluate(() => [DB.book.length, document.querySelectorAll('#md tbody tr').length, $('#md .mh .mu').textContent, uiHistNow(DB)[0].d].join(' | '));
  H.check('отменено 4 места: в окне 3 комнаты · 6 мест, запись в истории', /^11 \| 3 \| .*3 комнаты · 6 мест \| 4 шт\./.test(t), t);
  await p.screenshot({ path: __dirname + '/out/Брони-компания.png' });
  await p.evaluate(() => closeM()); await H.settle(p, 200);
  t = await p.evaluate(() => [...document.querySelectorAll('#main tbody tr.bk-g')].map((r) => r.cells[3].textContent.replace(/\s+/g, ' ').trim()).join(','));
  H.check('в списке Альфа теперь 3 комнаты · 6 мест', /3 комнаты · 6 мест/.test(t), t);

  H.section('Массовая отмена в списке', 'turan');
  await p.check('#main tbody tr.bk-g:has-text("Гамма") input'); await H.settle(p, 200);
  await p.check('#main tbody tr:has-text("Тестов8") input'); await H.settle(p, 200);
  t = await p.evaluate(() => $('.dsel').textContent.replace(/\s+/g, ' '));
  H.check('галочка компании отмечает все её места: «Отмечено: 4»', /Отмечено: 4/.test(t), t);
  await p.click('#main .dsel .b.d'); d = await H.dlg(p, true); await H.settle(p, 1200);
  t = await p.evaluate(() => [DB.book.length, document.querySelectorAll('#main tbody tr').length].join('|'));
  H.check('отменены Гамма и Ким Тестов8: осталось 7 мест, 2 строки', t === '7|2' && /Гамма» — 3/.test(d) && /Тестов8 — 1/.test(d), t + ' / ' + d);
  H.check('в облаке тоже 7 броней', srv.dump('book').length === 7, String(srv.dump('book').length));
  await p.screenshot({ path: __dirname + '/out/Брони.png' });
  H.check('нет ошибок JS', errs.length === 0, errs.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
