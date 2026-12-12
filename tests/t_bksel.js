// Брони: брони на компанию — одной строкой с окном комнат; галочки и массовая отмена (вымышленные данные)
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  H.section('Брони на компанию одной строкой', 'turan');
  const C1 = await H.computer(b, srv, 'A');
  const p = await H.open(C1, 'turan', 'index', 'book', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  await H.seedTuran(p); await H.settle(p, 300);
  await p.evaluate(() => {
    DB.book = []; const K = Object.keys(DB.rooms).filter((k) => !DB.people.some((x) => x.key === k)); let id = 70000;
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
  t = await p.evaluate(() => [document.querySelectorAll('#main tbody tr').length, $('#main .dt-bar .mu').textContent.trim()].join(' | '));
  H.check('поиск по компании: одна строка, найдено 3 места', /^1 \| найдено 3/.test(t), t);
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
  t = await p.evaluate(() => [!!document.querySelector('.dsel.float'), getComputedStyle(document.querySelector('details.bk-new')).display, document.querySelector('details.bk-new').open].join('|'));
  H.check('ничего не отмечено — плавающей панели нет; форма брони свёрнута в кнопку', t === 'false|block|false', t);

  H.section('Окно компании: изменить даты', 'turan');
  const A = await p.evaluate(() => bkCoK({ comp: 'ТОО «Альфа»' }));
  await p.evaluate(() => { const K = Object.keys(DB.rooms).filter((k) => !DB.people.some((x) => x.key === k)); K[30] = K[10]; DB.book.push({ id: 71000, key: K[30], name: 'Чужая', sur: 'Бронь', comp: 'ТОО «Дельта»', from: addDays(today(), 20), to: addDays(today(), 25) }, { id: 71001, key: K[30], name: 'Ещё', sur: 'Одна', comp: 'ТОО «Дельта»', from: addDays(today(), 20), to: addDays(today(), 25) }); DB.book.push({ id: 71002, key: K[30], name: 'ТОО «Альфа»', sur: '', comp: 'ТОО «Альфа»', co: true, from: today(), to: addDays(today(), 5) }); save(); pBook(); });
  await p.evaluate((A) => bkCo(A), A); await H.settle(p, 300);
  await p.click('#md button:has-text("Изменить даты")'); await p.waitForSelector('#bkd-t');
  const T25 = await p.evaluate(() => addDays(today(), 22)); await p.fill('#bkd-t', T25);
  await p.click('#uidlg button[data-v="1"]'); d = await H.dlg(p, true); await H.settle(p, 800);
  t = await p.evaluate((T) => [DB.book.filter((b) => b.comp === 'ТОО «Альфа»' && b.to === T).length, DB.book.find((b) => b.id === 71002).to === T].join('|'), T25);
  H.check('продление всех мест компании: где комната занята другой бронью — предупреждение, остальные продлены', /Не везде хватает мест|уже живут или забронировали/.test(d) && t === '6|false', t + ' / ' + d.slice(0, 120));

  H.section('Окно компании: заселить по списку', 'turan');
  await p.evaluate(() => { DB.staff = [{ e: '55501', n: 'Асет', s: 'Справочный', c: 'ТОО «Альфа»' }]; save(); });
  await p.evaluate((A) => { BS.msel.clear(); bkCo(A, 1); }, A); await H.settle(p, 300);
  const live0 = await p.evaluate(() => DB.people.length);
  await p.click('#md button:has-text("Заселить по списку")'); await p.waitForSelector('#bkl-t');
  await p.fill('#bkl-t', '1. 55501\nТестовая Айгерим\t\nКим Нурлан 10001\nЛишний Человек\nЕщё Лишний\nСовсем Лишний');
  await p.click('#uidlg button[data-v="1"]'); await p.waitForSelector('#uidlg .tw');
  d = await p.evaluate(() => $('#uidlg').textContent);
  await p.click('#uidlg button[data-v="1"]'); await H.settle(p, 1500);
  while (await p.evaluate(() => !!document.querySelector('#uidlg') && document.querySelector('#uidlg').style.display === 'block')) { await p.click('#uidlg button[data-v="0"]').catch(() => {}); await H.settle(p, 300); }
  t = await p.evaluate(() => { const a = DB.people.find((x) => x.emp === '55501'), b = DB.people.find((x) => x.sur === 'Тестовая'); return [a && nm(a), a && a.comp, b && b.name, DB.book.filter((x) => x.comp === 'ТОО «Альфа»').length].join('|'); });
  const live1 = await p.evaluate(() => DB.people.length);
  H.check('по таб. № — ФИО из справочника; «Фамилия Имя» разобрано; живущий (таб. 10001) пропущен', /^Асет Справочный\|ТОО «Альфа»\|Айгерим\|/.test(t) && /уже живёт/.test(d), t + ' / ' + d.slice(0, 200));
  H.check('заселено 5 человек (живущий пропущен), их места брони сняты: у Альфы осталось 2 из 7', live1 - live0 === 5 && t.split('|')[3] === '2' && (await p.evaluate(() => uiHistNow(DB)[0].d)).includes('Асет Справочный'), `${live0}→${live1} / ${t}`);
  await p.evaluate(() => closeM());

  H.section('Просроченные брони', 'turan');
  await p.evaluate(() => { const K = Object.keys(DB.rooms).filter((k) => !DB.people.some((x) => x.key === k) && !DB.book.some((b) => b.key === k)); K[40] = K[0]; K[41] = K[1]; DB.book.push({ id: 72000, key: K[40], name: 'Опоздавший', sur: 'Гость', comp: 'ТОО Х', from: addDays(today(), -3), to: addDays(today(), 5) }, { id: 72001, key: K[41], name: 'Вчерашний', sur: 'Гость', comp: 'ТОО Х', from: addDays(today(), -1), to: addDays(today(), 5) }); save(); pBook(); });
  await H.settle(p, 300);
  t = await p.evaluate(() => [...document.querySelectorAll('#main .dt-bar .pill')].map((b) => b.textContent).join('|'));
  H.check('вкладка «Просроченные 1» (заезд 3 дня назад; вчерашний — ещё нет)', /Просроченные1/.test(t), t);
  await p.click('#main .dt-bar .pill:has-text("Просроченные")'); await H.settle(p, 300);
  t = await p.evaluate(() => [...document.querySelectorAll('#main tbody tr')].map((r) => r.cells[1].textContent.trim()).join(','));
  H.check('в фильтре только Опоздавший Гость', /^Опоздавший Гость/.test(t) && !/Вчерашний/.test(t), t);
  await p.evaluate(() => { BS.f = 'all'; pBook(); });

  H.section('Тёмная тема', 'turan');
  await p.click('.theme-b'); await H.settle(p, 200);
  t = await p.evaluate(() => [document.documentElement.dataset.theme, localStorage.getItem('adr-theme'), getComputedStyle(document.body).backgroundColor].join('|'));
  H.check('переключатель включает тёмную тему и запоминает её', /^dark\|dark\|rgb\(14, 19, 26\)/.test(t), t);
  await p.reload(); await H.settle(p, 800);
  t = await p.evaluate(() => document.documentElement.dataset.theme + '|' + document.querySelector('.theme-b').title);
  H.check('после перезагрузки тема сохранилась', t === 'dark|Светлая тема', t);
  await p.click('.theme-b'); await H.settle(p, 200);
  t = await p.evaluate(() => (document.documentElement.dataset.theme || '') + '|' + localStorage.getItem('adr-theme'));
  H.check('повторное нажатие — светлая тема', t === '|null', t);
  H.check('нет ошибок JS', errs.length === 0, errs.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
