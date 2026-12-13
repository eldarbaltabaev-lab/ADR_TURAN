// Enclosement → вкладка «EUSS · перевахтовка»: разбор файла компании, ФИО как в ADR, раскладка по городкам (данные вымышленные).
// Реальный файл tests/data/EUSS_*.xlsx (в репозиторий не попадает) — только сверка числа строк, без имён.
const H = require('./harness'), fs = require('fs'), path = require('path');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const now = srv.now();
  srv.tbl('kerege_people').set('5001', { id: '5001', data: { id: 5001, key: 'A|12', name: 'Aigerim', sur: 'Testova', emp: '9001', comp: 'TOO EURASIA SERVICE SOLUTIONS', in: '2026-12-01', out: '2026-12-30' }, updated_at: now });
  srv.tbl('permanent_assign').set('6001', { id: '6001', data: { id: 6001, key: 'B1|204', name: 'Daniyar', sur: 'Primerov', emp: '9002', shift: 'A' }, updated_at: now });
  H.section('EUSS: перевахтовка', 'turan');
  const C = await H.computer(b, srv, 'A');
  const p = await H.open(C, 'turan', 'enclosement', '', 'ed@test.kz');
  await p.evaluate(() => mut(() => {
    DB.assign = [{ id: 1, key: 'A1|101', name: 'Zhanbolat', sur: 'Tamashov', emp: '9003', shift: 'A' },
      { id: 2, key: 'A1|102', name: 'Bolat', sur: 'Dvoinov', emp: '9010', comp: 'KAL' }, { id: 3, key: 'A1|103', name: 'Bolat', sur: 'Dvoinov', emp: '9011', comp: 'Eurasia Service Solutions' }];
    DB.staff = [{ n: 'Kamila', s: 'Bazarova', e: '9004', c: 'Eurasia Service Solutions', f: 'Базарова Камила Төлебекқызы' }];
    S.date = '2026-12-12';
    DB.enc.push({ id: newId(), n: 1, type: 'in', date: '2026-12-12', time: '10:00', name: 'Ivan', sur: 'Kalov', emp: '1234', comp: 'KAL', block: '', room: '', done: false });
  }));
  await H.settle(p, 300);
  // файл как у компании: шапка блока, автобус, время по городкам, таблица
  await p.evaluate(async () => {
    const hd = ['№', 'ФИО', 'Контакты', 'Номер поезда', 'Направление', 'Время отправления', 'Должность', 'Вахтовый городок'];
    const ws = XLSX.utils.aoa_to_sheet([['12.12.2026 - Отправление'], ['Борт№ 06 Автобус'], ['Отправление :   Перманент  19:50   Туран  20:00'], hd,
      [1, 'Тамашов Жанболат Ерланұлы', 7700, '021Ц', 'АКТОГАЙ - АЛМАТЫ', '21:43', 'Кухонный работник', 'Туран'],
      [2, 'Тестова Айгерим Болатовна', 7701, '021Ц', 'АКТОГАЙ - АЛМАТЫ', '21:43', 'Горничная', 'Туран'],
      [3, 'Неизвестнов Пётр Иванович', 7702, '021Ц', 'АКТОГАЙ - АЛМАТЫ', '21:43', 'Горничная', 'Перманент'],
      [], ['12.12.2026 - ПРИБЫТИЕ'], ['Toyota Hilux'], hd.map((x) => x.replace('отправления', 'прибытия')),
      [1, 'Примеров Данияр Серикович', 7703, '022Ц', 'АЛМАТЫ - АКТОГАЙ', '06:10', 'Повар', 'Перманент'],
      [2, 'Базарова Камила Төлебекқызы', 7704, '022Ц', 'АЛМАТЫ - АКТОГАЙ', '06:10', 'Повар', ''],
      [3, 'Двоинов Болат Асанович', 7705, '022Ц', 'АЛМАТЫ - АКТОГАЙ', '06:10', 'Повар', 'Туран'],
      [], ['13.12.2026 - Отправление'], ['Crafter'], ['Отправление :    Кереге  01:40  Перманент  01:50   Туран  02:00'], hd,
      [1, 'Ещёодин Олег', 7706, '023Ц', 'АКТОГАЙ - АСТАНА', '02:43', 'Повар', 'Туран']]);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '12 Dec 26');
    window._f = new File([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], 'euss.xlsx');
    window._rows = euParse(XLSX.read(await window._f.arrayBuffer(), { type: 'array' }));
  });
  const rows = await p.evaluate(() => _rows.map((r) => [r.type, r.date, r.time, r.fvg, r.bus ? r.bus.turan : '', r.train].join('/')));
  H.check('разбор: 7 человек, тип и дата по блокам', rows.length === 7 && rows.filter((r) => r.startsWith('out')).length === 4 && rows[6].includes('2026-12-13'), rows.join(' '));
  H.check('время автобуса из Турана и поезд', rows[0] === 'out/2026-12-12/21:43/turan/20:00/021Ц' && rows[6].includes('/02:00/'), rows[0] + ' · ' + rows[6]);
  await p.evaluate(() => { setTab('euss'); S.tf = S.tt = '2026-12-12'; importEuss(_f); });
  const d1 = await H.dlg(p, true);
  H.check('13.12 из файла — на выбранный день 12.12', /13\.12\.2026 в файле — 1/.test(d1), d1.slice(0, 160));
  const d2 = await H.dlg(p, true); await H.settle(p, 500);
  H.check('итог: найдено в ADR / справочнике 5 из 7', /Найдено в ADR \/ справочнике: 5 из 7/.test(d2), d2.slice(0, 400));
  const E = await p.evaluate(() => DB.enc.filter((e) => e.date === '2026-12-12' && !e.del).map((e) => ({ t: e.type, n: e.name, s: e.sur, emp: e.emp, c: e.comp, vg: e.vg || '', nf: !!e.nf, ru: e.ru || '' })));
  const f = (s) => E.find((e) => e.s === s) || {};
  H.check('Туран (закрепление ADR): ФИО и таб. № как в ADR, компания EUSS', f('Tamashov').n === 'Zhanbolat' && f('Tamashov').emp === '9003' && /eurasia/i.test(f('Tamashov').c) && !f('Tamashov').vg, f('Tamashov'));
  H.check('Справочник (по русскому ФИО): написание и таб. № из справочника', f('Bazarova').emp === '9004' && f('Bazarova').n === 'Kamila' && !f('Bazarova').vg, f('Bazarova'));
  H.check('Тёзки: выбран сотрудник EUSS', f('Dvoinov').emp === '9011', f('Dvoinov'));
  H.check('Живёт в Кереге → в Туране с пометкой «Кереге»', f('Testova').vg === 'kerege' && f('Testova').emp === '9001', f('Testova'));
  H.check('Закреплён в Перманенте → пометка «Перманент»', f('Primerov').vg === 'permanent' && f('Primerov').n === 'Daniyar', f('Primerov'));
  const nfP = E.find((e) => /neizvestnov/i.test(e.s)) || {}, nfT = E.find((e) => e.nf && !e.vg) || {};
  H.check('Нет нигде, в файле «Перманент» → уходит в Перманент латиницей', nfP.vg === 'permanent' && nfP.nf, nfP);
  H.check('Нет нигде, в файле «Туран» → остаётся здесь с пометкой «нет в ADR»', nfT.ru === 'Ещёодин Олег' && nfT.nf, nfT);
  const ke = srv.dump('kerege_enc').map((x) => x.data || x), pe = srv.dump('permanent_enc').map((x) => x.data || x);
  H.check('Кереге получил запись с ФИО как в ADR и комнатой', ke.some((e) => e.sur === 'Testova' && e.name === 'Aigerim' && e.block === 'A' && e.room === '12'), ke.map((e) => e.sur + ' ' + e.block + '-' + e.room));
  H.check('Перманент получил 2 записи', pe.length === 2 && pe.some((e) => e.sur === 'Primerov' && e.block === 'B1'), pe.map((e) => e.sur));
  // вкладки
  let t = await p.textContent('#main');
  H.check('вкладка EUSS: только EUSS, есть кнопка импорта', /EUSS · перевахтовка/.test(t) && /Импорт перевахтовки EUSS/.test(t) && /Tamashov/.test(t) && !/Kalov/.test(t) && !/Очистить день/.test(t), t.slice(0, 200));
  H.check('в строке — ФИО из файла по-русски и «нет в ADR»', /Тамашов Жанболат Ерланұлы/.test(t) && /нет в ADR/.test(t));
  await p.evaluate(() => setTab('all')); t = await p.textContent('#main');
  H.check('вкладка «Все»: как раньше — все записи, Travel и импорт за день', /Kalov/.test(t) && /Tamashov/.test(t) && /Travel-календарь/.test(t) && /Импорт файла за день/.test(t));
  const no = await p.evaluate(() => { const L = DB.enc.filter((e) => e.date === S.date && !e.del && e.type === 'in' && !vgOf(e)); return L.filter((e) => !isEuss(e)).map(encNo).join(',') + '|' + L.filter(isEuss).map(encNo).join(','); });
  H.check('нумерация: обычные 1, у EUSS своя — 1, 2', no === '1|1,2', no);
  // повторная загрузка того же файла — без дублей
  await p.evaluate(() => { setTab('euss'); importEuss(_f); }); await H.dlg(p, true); await H.dlg(p, true); await H.settle(p, 400);
  const n2 = await p.evaluate(() => DB.enc.filter((e) => e.date === '2026-12-12' && !e.del).length);
  H.check('повторный импорт — без дублей', n2 === E.length, `${E.length} → ${n2}`);
  // реальный файл (если есть): все строки с № и ФИО прочитаны
  for (const fn of (fs.existsSync(path.join(__dirname, 'data')) ? fs.readdirSync(path.join(__dirname, 'data')) : []).filter((x) => /^EUSS_.*\.xlsx$/.test(x))) {
    fs.copyFileSync(path.join(__dirname, 'data', fn), path.join(H.REPO, '_t', 'eu_' + fn));
    const r = await p.evaluate(async (u) => { const wb = XLSX.read(await (await fetch(u)).arrayBuffer(), { type: 'array' }); let n = 0;
      wb.SheetNames.forEach((s) => XLSX.utils.sheet_to_json(wb.Sheets[s], { header: 1, defval: '' }).forEach((r) => { if (/^\d+$/.test(String(r[0]).trim()) && String(r[1]).trim()) n++; }));
      const R = euParse(wb); return { n, p: R.length, out: R.filter((x) => x.type === 'out').length, vg: R.filter((x) => x.fvg).length, t: R.filter((x) => x.time).length }; }, 'eu_' + fn);
    H.check(`${fn}: прочитаны все (${r.n})`, r.n === r.p && r.t === r.p, r);
  }
  // страница городка без euss.js в списке скриптов — вкладка всё равно работает (enclosement.js догружает euss.js)
  fs.writeFileSync(path.join(H.REPO, '_t', 'kerege_encnoeu.html'), fs.readFileSync(path.join(H.REPO, '_t', 'kerege_enclosement.html'), 'utf8').replace(/<script src="[^"]*euss\.js[^"]*"><\/script>/, ''));
  const k = await H.open(C, 'kerege', 'encnoeu', '', 'ed@test.kz'); await H.settle(k, 600);
  const ok2 = await k.evaluate(() => typeof openEuss === 'function' && document.querySelectorAll('script[src*="euss.js"]').length === 1 && /EUSS · перевахтовка/.test(document.body.textContent));
  H.check('Кереге без euss.js в странице: скрипт догружен, вкладка есть', ok2);
  H.check('без ошибок', !C.errors.length, C.errors.join('\n'));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(H.R.fail ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
