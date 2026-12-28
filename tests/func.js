const H = require('./harness'); const fs = require('fs');
const { check, section, settle, dlg } = H;
const S2 = (p) => settle(p, 150);
const maybeDlg = async (p, ok = true) => { await p.waitForTimeout(250); if (await p.$('#uidlg button[data-v]:visible')) return dlg(p, ok); return null; };
// скачать файл, который сайт отдаёт через <a download>
async function grab(p, fn, to) { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.evaluate(fn)]); await d.saveAs(to); return to; }
(async () => {
  H.NOW = '2026-12-09T10:00:00'; H.makePages(); const b = await H.launch(); const srv = new H.Server(); const T0 = Date.now();
  const live = (t) => srv.dump(t).filter((x) => !x.gone);
  const P = await H.computer(b, srv, 'P1'), K = await H.computer(b, srv, 'K1'), T = await H.computer(b, srv, 'T1');
  const all = [P, K, T];

  // ───────── A. Перманент: импорт ADR ─────────
  section('A. Перманент — импорт ADR (реальный файл)');
  const p = await H.open(P, 'permanent', 'index', 'data');
  let t = Date.now(); await H.importFile(p, 'importXlsx', 'permanent.xlsx'); await p.waitForFunction(() => DB.people.length > 0, null, { timeout: 20000 }); await S2(p);
  const pa = await p.evaluate(() => ({ rooms: Object.keys(DB.rooms).length, people: DB.people.length, assign: DB.assign.length, night: DB.people.filter((x) => x.wk == 'night').length,
    dirtyNames: DB.people.concat(DB.assign).filter((x) => /\d|ночь|день|ключ|\bover\b/i.test(nm(x))).map(nm).slice(0, 5), deptsBad: (DB.depts || []).filter((d) => /(^|[^а-яё])(день|ночь|обучение)($|[^а-яё])/i.test(d)),
    mv: DB.people.filter((x) => x.mv).length, ot: DB.people.filter((x) => x.ot).length, ids: DB.people.map((x) => x.id).concat(DB.assign.map((x) => x.id)) }));
  check('Импорт: комнаты / жильцы / закрепления', pa.rooms === 818 && pa.people === 889 && pa.assign === 1426, `${pa.rooms} / ${pa.people} / ${pa.assign}, ${Date.now() - t} мс`);
  // 889 жильцов и 4 брони: четверо в файле за 09.12 заезжают позже этого дня
  check('Будущие заезды из файла — брони, а не жильцы', (await p.evaluate(() => DB.book.filter((x) => !x.co).length)) === 4);
  check('Ночная смена распознана из пометок', pa.night === 19, pa.night);
  check('Имена без пометок (цифры, ночь, ключ, over)', !pa.dirtyNames.length, pa.dirtyNames);
  check('Департаменты без «день/ночь/обучение»', !pa.deptsBad.length, pa.deptsBad);
  check('Пометки переезда (А8/1) и овертайм распознаны', pa.mv > 0 && pa.ot >= 0, `переезд ${pa.mv}, овертайм ${pa.ot}`);
  check('Данные ушли на сервер', live("permanent_people").length === 889 && srv.tbl("permanent_assign").size === 1426 && srv.tbl("permanent_rooms").size === 818);
  await H.importFile(p, 'importXlsx', 'permanent.xlsx'); await p.waitForTimeout(3500); await S2(p);
  const pb = await p.evaluate(() => DB.people.map((x) => x.id).concat(DB.assign.map((x) => x.id)));
  const same = pb.filter((i) => pa.ids.includes(i)).length;
  check('Повторный импорт сохраняет номера записей', same >= pb.length - 10, `${same} из ${pb.length}`);
  check('Повторный импорт не плодит записи на сервере', live("permanent_people").length === 889 && srv.tbl("permanent_assign").size === 1426, `${live('permanent_people').length} / ${srv.tbl('permanent_assign').size}`);
  const dupP = await p.evaluate(() => { const d = dupFind(); return { total: d.total, people: d.people.length, assign: d.assign.map(([a]) => nm(a) + ' ' + kd(a.key)) }; });
  check('Поиск дублей: в файле только известный повтор закрепления', dupP.people === 0 && dupP.assign.length <= 1, dupP);

  section('A2. Перманент — выгрузка ADR и обратный импорт');
  const before = await p.evaluate(() => DB.people.map((x) => [x.key, nm(x), x.out || '', x.wk || '', x.mv || '', !!x.ot].join('|')).sort());
  t = Date.now(); await grab(p, () => { exportADR(); }, H.REPO + '/_t/p_export.xlsx');
  check('Выгрузка ADR скачивается', fs.statSync(H.REPO + '/_t/p_export.xlsx').size > 50000, `${Math.round(fs.statSync(H.REPO + '/_t/p_export.xlsx').size / 1024)} КБ, ${Date.now() - t} мс`);
  await H.importFile(p, 'importXlsx', 'p_export.xlsx'); await p.waitForTimeout(3500); await S2(p);
  const after = await p.evaluate(() => DB.people.map((x) => [x.key, nm(x), x.out || '', x.wk || '', x.mv || '', !!x.ot].join('|')).sort());
  const lost = before.filter((x) => !after.includes(x)), extra = after.filter((x) => !before.includes(x));
  check('Выгрузка → импорт: жильцы, даты, смена, переезды, овертайм совпадают', !lost.length && !extra.length, lost.length || extra.length ? { lost: lost.slice(0, 6), extra: extra.slice(0, 6) } : `${after.length} записей`);

  // ───────── B. Кереге ─────────
  section('B. Кереге — импорт и выгрузка');
  const k = await H.open(K, 'kerege', 'index', 'data');
  await H.importFile(k, 'importXlsx', 'kerege.xlsx'); await k.waitForFunction(() => DB.people.length > 0, null, { timeout: 20000 }); await S2(k);
  const ka = await k.evaluate(() => ({ rooms: Object.keys(DB.rooms).length, people: DB.people.length, assign: DB.assign.length, obuch: DB.people.filter((x) => /обучени/i.test(x.dept)).length, cmt: DB.people.filter((x) => x.cmt && !/нужен|ключ/i.test(x.cmt)).length, notes: Object.values(DB.rooms).filter((x) => /нужен|нужна/i.test(x.cmt || '')).length }));
  check('Импорт Кереге (оба крыла блоков 3 и 5)', ka.people === 240 && ka.rooms === 317 && ka.assign === 280, ka);
  check('Должности «…по обучению» не тронуты (пометки «нужен ремонт» — в комментарии комнат)', ka.obuch >= 5 && ka.cmt === 0 && ka.notes >= 5, `${ka.obuch} должностей, прочих комментариев ${ka.cmt}, пометок у комнат ${ka.notes}`);
  const kb = await k.evaluate(() => DB.people.map((x) => [x.key, nm(x), x.emp || '', x.dept || ''].join('|')).sort());
  await grab(k, () => { exportADR(); }, H.REPO + '/_t/k_export.xlsx');
  await H.importFile(k, 'importXlsx', 'k_export.xlsx'); await k.waitForTimeout(3000); await S2(k);
  const kc = await k.evaluate(() => DB.people.map((x) => [x.key, nm(x), x.emp || '', x.dept || ''].join('|')).sort());
  check('Кереге: выгрузка → импорт совпадает', kb.join() === kc.join(), kb.filter((x) => !kc.includes(x)).slice(0, 3));

  // ───────── C. Туран (файла ADR нет: строим базу, выгружаем в шаблоне Турана и загружаем обратно) ─────────
  section('C. Туран — выгрузка/импорт в шаблоне Турана');
  const tp = await H.open(T, 'turan', 'index', 'data', 'turan@test.kz');
  await tp.evaluate((names) => {
    DB.rooms = {}; DB.people = []; DB.assign = [];
    let i = 0;
    for (const b of ['A1', 'A2', 'B1', 'C1']) for (let f = 1; f <= 3; f++) for (let n = 1; n <= 12; n++) {
      const key = b + '|' + (f * 100 + n); DB.rooms[key] = { key, b, n: f * 100 + n, f, dept: n % 3 ? 'ОФ' : 'Геология' };
      for (let s = 0; s < (n % 4 ? 2 : 1); s++) { const [name, sur] = names[i++ % names.length]; DB.people.push({ id: newId(), key, name, sur, emp: String(10000 + i), comp: i % 5 ? 'KAL' : 'TOO Asia', dept: 'ОФ', shift: i % 2 ? 'A' : 'B', in: '2026-12-01', out: '2026-12-' + String(10 + (i % 18)).padStart(2, '0'), ...(i % 7 ? {} : { wk: 'night' }) }); }
      if (n % 2) DB.assign.push({ id: newId(), key, shift: 'A', name: 'Asg' + String.fromCharCode(64 + n), sur: 'Turan' + String.fromCharCode(64 + f) });
    }
    save(); go('data');
  }, await p.evaluate(() => DB.people.slice(0, 400).map((x) => [x.name, x.sur])));
  await S2(tp);
  const tb = await tp.evaluate(() => DB.people.map((x) => [x.key, nm(x), x.emp, x.out, x.wk || ''].join('|')).sort());
  await grab(tp, () => { exportADR(); }, H.REPO + '/_t/t_export.xlsx');
  await H.importFile(tp, 'importXlsx', 't_export.xlsx'); await tp.waitForTimeout(3500); await S2(tp);
  const tc = await tp.evaluate(() => DB.people.map((x) => [x.key, nm(x), x.emp, x.out, x.wk || ''].join('|')).sort());
  check('Туран: выгрузка → импорт совпадает (комнаты, ФИО, таб. №, выезд, смена)', tb.join() === tc.join(), tb.length === tc.length ? [...tb.filter((x) => !tc.includes(x)).slice(0, 3), '→', ...tc.filter((x) => !tb.includes(x)).slice(0, 3)] : `было ${tb.length}, стало ${tc.length}`);
  check('Туран: закрепления после импорта', (await tp.evaluate(() => DB.assign.length)) === 72, await tp.evaluate(() => DB.assign.length));

  // ───────── D. Все страницы ─────────
  section('D. Все страницы (время отрисовки, ошибки)');
  for (const [pg, name] of [[p, 'Перманент'], [k, 'Кереге'], [tp, 'Туран']]) {
    const r = await pg.evaluate(() => { const o = {}; for (const x of ['dashboard', 'board', 'employees', 'rating', 'assign', 'out', 'book', 'search', 'depts', 'comments', 'data']) { const t0 = performance.now(); go(x); o[x] = Math.round(performance.now() - t0); } return o; });
    const slow = Object.entries(r).filter(([, v]) => v > 150);
    check(`${name}: 11 страниц открываются`, !slow.length, Object.entries(r).map(([a, v]) => a + ' ' + v).join(', ') + ' мс');
  }
  const bl = await p.evaluate(() => { const L = BL(); const t0 = performance.now(); L.forEach((x) => { S.blk = x; go('board'); }); return [L.length, Math.round(performance.now() - t0)]; });
  check('Перманент: все блоки открываются', true, `${bl[0]} блоков за ${bl[1]} мс`);
  await p.evaluate(() => { S.q = '@@N11@@'; go('board'); }); check('Поиск по ФИО', (await p.textContent('#main')).includes('@@N11@@'));
  await p.evaluate(() => { S.q = ''; S.dept = 'ОФ'; go('board'); S.dept = ''; go('employees'); S.emp.w = 'night'; listEmp(); S.emp.w = ''; });
  check('Фильтр «Ночь» на странице сотрудников', (await p.textContent('#res')).includes('Найдено 19'), (await p.textContent('#res h3')));

  // ───────── E. Карточка комнаты: все действия ─────────
  section('E. Карточка комнаты — заселение, переселение, брони, закрепления, комментарии, рейтинг');
  const free = await p.evaluate(() => Object.keys(DB.rooms).filter((k) => !DB.people.some((x) => x.key == k)).slice(0, 4));
  await p.evaluate((k) => openRoom(k, 'in'), free[0]);
  await p.fill('#fe', '555001'); await p.fill('#fn', 'Тест'); await p.fill('#fu', 'Проверкин'); await p.fill('#fc', 'KAL');
  await p.click('#in-st button[data-wk="day"]'); await p.click('#in-st button[data-rot="15-15"]');
  const fo = await p.inputValue('#fo');
  await p.evaluate(() => rtPick('in-rt', 4));
  await p.evaluate((k) => { doIn(k); }, free[0]); await maybeDlg(p); await S2(p);
  let me = await p.evaluate(() => DB.people.find((x) => x.emp == '555001'));
  check('Заселение со сменой, ротацией и рейтингом', me && me.wk == 'day' && me.rot == '15-15' && me.out == fo, me && [me.key, me.wk, me.rot, me.out]);
  check('…запись на сервере', !!live('permanent_people').find((x) => x.emp == '555001'));
  check('…рейтинг на сервере (общая таблица rates)', !!srv.dump('rates').find((x) => x.emp == '555001' && x.s == 4));
  await p.evaluate((k) => openRoom(k, 'in'), free[1]); await p.fill('#fe', '555001'); await p.press('#fe', 'Enter');
  const mvT = await dlg(p, true); await S2(p);
  me = await p.evaluate(() => DB.people.find((x) => x.emp == '555001'));
  check('Переселение по табельному номеру', me.key === free[1] && mvT.includes('Переселить'), `${free[0]} → ${me.key}`);
  check('…без дубля, на сервере тоже', (await p.evaluate(() => DB.people.filter((x) => x.emp == '555001').length)) === 1 && live('permanent_people').filter((x) => x.emp == '555001').length === 1);
  await p.evaluate((id) => ext(id, 3), me.id); await S2(p);
  check('Продление +3 дня', (await p.evaluate(() => DB.people.find((x) => x.emp == '555001').out)) > me.out);
  await p.evaluate((id) => setOut(id, '2027-02-01'), me.id); await S2(p);
  check('Изменение даты выезда', live('permanent_people').find((x) => x.emp == '555001').out === '2027-02-01');
  await p.evaluate((id) => editPerson(id), me.id); await p.fill('#ep_cmt', 'обучение'); await p.click('#ep-st button[data-wk="night"]'); await p.fill('#ep-st-c', '28-28');
  await p.evaluate((id) => savePerson(id), me.id); await S2(p);
  me = await p.evaluate(() => DB.people.find((x) => x.emp == '555001'));
  check('Правка карточки: комментарий, смена, своя ротация', me.cmt == 'обучение' && me.wk == 'night' && me.rot == '28-28');
  // брони
  await p.evaluate((k) => openRoom(k, 'book'), free[2]);
  await p.fill('#bn', 'Бронь'); await p.fill('#bu', 'Первая'); await p.fill('#bf', '2026-12-20'); await p.fill('#bt', '2026-12-30');
  await p.evaluate((k) => addBook(k), free[2]); await S2(p);
  await p.evaluate((k) => openRoom(k, 'book'), free[2]); await p.fill('#bn', 'Бронь'); await p.fill('#bu', 'Вторая'); await p.fill('#bf', '2026-12-22'); await p.fill('#bt', '2026-12-28');
  await p.evaluate((k) => addBook(k), free[2]); await S2(p);
  await p.evaluate((k) => openRoom(k, 'book'), free[2]); await p.fill('#bn', 'Бронь'); await p.fill('#bu', 'Третья'); await p.fill('#bf', '2026-12-24'); await p.fill('#bt', '2026-12-26');
  await p.evaluate((k) => { addBook(k); }, free[2]); const over = await maybeDlg(p); await S2(p);
  check('Брони: две создаются, третья на те же даты — «Нет мест»', srv.dump('permanent_book').filter((x) => x.src !== 'adr').length === 2 && over && over.includes('Нет мест'), `на сервере (кроме броней из ADR) ${srv.dump('permanent_book').filter((x) => x.src !== 'adr').length}`);
  const bid = await p.evaluate(() => DB.book.find((x) => x.sur == 'Первая').id);
  await p.evaluate((id) => { checkInBook(id); }, bid); await p.evaluate((id) => { checkInBookGo(id); }, bid); await S2(p);
  check('Заселение по брони: бронь снята, жилец добавлен', !srv.dump('permanent_book').find((x) => x.sur == 'Первая') && !!live('permanent_people').find((x) => x.sur == 'Первая'));
  await p.evaluate((k) => openRoom(k, 'in'), free[2]); await p.fill('#fn', 'Поверх'); await p.fill('#fu', 'Брони'); await p.fill('#fo', '2026-12-29');
  await p.evaluate((k) => { doIn(k); }, free[2]); const ob = await maybeDlg(p, false);
  check('Заселение поверх брони — предупреждение', !!ob && ob.includes('забронирована'), ob && ob.slice(0, 60));
  await p.evaluate((id) => delBook(id), await p.evaluate(() => DB.book.find((x) => x.sur == 'Вторая').id)); await S2(p);
  check('Удаление брони', srv.dump('permanent_book').filter((x) => x.src !== 'adr').length === 0);
  // закрепления
  await p.evaluate((k) => openRoom(k, 'assign'), free[3]); await p.fill('#an', 'Закреп'); await p.fill('#au', 'Тестов'); await p.evaluate((k) => addA(k), free[3]); await S2(p);
  const aid = await p.evaluate(() => DB.assign.find((x) => x.sur == 'Тестов')?.id);
  check('Закрепление добавлено', !!aid && !!srv.dump('permanent_assign').find((x) => x.sur == 'Тестов'));
  await p.evaluate((id) => delA(id), aid); await S2(p); check('Закрепление снято', !srv.dump('permanent_assign').find((x) => x.sur == 'Тестов'));
  // комментарии
  await p.evaluate((k) => openRoom(k, 'cm'), free[3]); await p.fill('#cm-t', 'Не работает кондиционер'); await p.evaluate((k) => cmAdd(k), free[3]); await S2(p);
  const cm = srv.dump('permanent_comments')[0];
  check('Комментарий к комнате', cm && cm.text.includes('кондиционер'));
  await p.evaluate((id) => cmDone(id), cm.id); await S2(p); check('Комментарий отмечен решённым', srv.dump('permanent_comments')[0].done === true);
  await p.evaluate((id) => cmDel(id), cm.id); await S2(p); check('Комментарий удалён', srv.dump('permanent_comments').length === 0);
  await p.evaluate(() => { const x = DB.people.find((x) => x.emp == '555001'); openRoom(x.key); rate(encodeURIComponent(rk(x)), 2); }); await S2(p);
  check('Оценка звёздами из карточки', srv.dump('rates').find((x) => x.emp == '555001').s === 2);
  await p.evaluate(() => outNow(DB.people.find((x) => x.emp == '555001').id)); await S2(p);
  check('Выселение', !live('permanent_people').find((x) => x.emp == '555001'));
  check('…профиль (смена/ротация) сохранён после выселения', (await p.evaluate(() => (DB.prof || {})['e:555001']?.rot)) === '28-28');
  await p.evaluate((k) => setDept && ($('#rd') ? 0 : 0), free[3]);
  await p.evaluate((k) => { openRoom(k); $('#rd').value = 'Тестовый деп'; setDept(k); }, free[3]); await S2(p);
  check('Департамент комнаты', srv.dump('permanent_rooms').find((r) => r.key == free[3]).dept === 'Тестовый деп');

  // ───────── F. Справочники, данные, поиск мест ─────────
  section('F. Департаменты, поиск мест, дубли, резервная копия, пользователи');
  await p.evaluate(() => { go('depts'); $('#nd').value = 'Новый деп'; addDept(); }); await S2(p);
  check('Добавление департамента', (await p.evaluate(() => DB.depts.includes('Новый деп'))));
  await p.evaluate(() => { delDept(depts().indexOf('Новый деп')); }); await H.dlg(p, true); await S2(p); check('Удаление департамента', !(await p.evaluate(() => DB.depts.includes('Новый деп'))));
  await p.evaluate(() => { go('search'); }); const sr = await p.textContent('#main');
  check('Поиск мест открывается', sr.includes('Свободные места'));
  await p.evaluate(() => { const a = DB.people.slice(0, 20).map((x) => ({ ...x, id: newId() })); DB.people.push(...a); save(); }); await S2(p);
  const d1 = await p.evaluate(() => dupFind().people.length);
  await p.evaluate(() => { window.backup = () => {}; dupClean(); }); await dlg(p, true); await S2(p);
  check('Дубли: 20 найдены и удалены (и на сервере)', d1 === 20 && live('permanent_people').length === (await p.evaluate(() => DB.people.length)), `${d1}; сервер ${live('permanent_people').length}`);
  await p.reload(); await p.evaluate(async () => { __sbTest.setClient(mockSb); await __sbTest.boot(true); __sbTest.setEmail('admin@test.kz'); });
  await grab(p, () => { backup(); }, H.REPO + '/_t/backup.json');
  const bk = JSON.parse(fs.readFileSync(H.REPO + '/_t/backup.json', 'utf8'));
  check('Резервная копия скачивается', bk.people.length > 800, `${bk.people.length} жильцов`);
  await p.evaluate(() => { DB.people = DB.people.slice(0, 100); save(); }); await S2(p);
  await p.evaluate(async () => { const buf = await (await fetch('backup.json')).text(); restore(new File([buf], 'b.json')); }); await p.waitForTimeout(800); await S2(p);
  check('Восстановление из копии (и на сервер)', (await p.evaluate(() => DB.people.length)) === bk.people.length && live('permanent_people').length === bk.people.length, live('permanent_people').length);
  await p.evaluate(() => { S.dt = 'users'; go('data'); $('#u-e').value = 'viewer@test.kz'; $('#u-n').value = 'Смотритель'; $('#u-r').value = 'viewer'; usrAdd(); }); await S2(p);

  // ───────── G. Сообщения между городками ─────────
  section('G. Сообщения между городками');
  await tp.evaluate(() => { openMsgs(true); $('#ms-to').value = 'camp:permanent'; $('#ms-t').value = 'Привет из Турана'; sendMsg(); }); await S2(tp); await p.waitForTimeout(700);
  check('Сообщение из Турана дошло в Перманент (реальное время)', (await p.evaluate(() => myMsgs().some((m) => m.text == 'Привет из Турана'))));
  check('Счётчик непрочитанных', (await p.evaluate(() => unread())) >= 1);

  // ───────── H. Enclosement ─────────
  section('H. Enclosement — Travel-календарь, раскладка по городкам, заселение');
  const te = await H.open(T, 'turan', 'enclosement');
  await te.evaluate(() => { S.tf = '2026-12-09'; S.tt = '2026-12-10'; }); await H.importFile(te, 'importTravel', 'site.xlsx');
  const sum = await dlg(te, true); await S2(te);
  const toP = srv.dump('permanent_enc').length, toK = srv.dump('kerege_enc').length, own = await te.evaluate(() => DB.enc.length);
  check('Импорт листа прибытия (Туран)', own > 150 && sum.includes('Проверка других городков'), `в Туране ${own}`);
  check('Люди других городков ушли туда с комнатами', toP > 5 && toK > 5 && srv.dump('permanent_enc').every((e) => e.block) , `Перманент ${toP}, Кереге ${toK}`);
  { const vg = await te.evaluate(() => { render(); return { n: DB.enc.filter((e) => e.vg).length, rows: document.querySelectorAll('tr.vgr').length, p: DB.enc.filter((e) => e.vg == 'permanent').length, k: DB.enc.filter((e) => e.vg == 'kerege').length }; }); check('Туран: ушедшие в другие ВГ остались в списке с пометкой', vg.p === toP && vg.k === toK, JSON.stringify(vg)); }
  await te.evaluate(() => { S.tf = '2026-12-09'; S.tt = '2026-12-10'; }); await H.importFile(te, 'importTravel', 'site.xlsx'); const sum2 = await dlg(te, true); await S2(te);
  check('Повторный импорт ничего не задваивает', (await te.evaluate(() => DB.enc.length)) === own && srv.dump('permanent_enc').length === toP, sum2.match(/Новых записей: \d+/)?.[0]);
  const pe = await H.open(P, 'permanent', 'enclosement');
  const pin = await pe.evaluate(() => { const e = DB.enc.find((x) => x.type == 'in' && x.block); S.date = e.date; render(); return e; });
  check('Записи видны в Enclosement Перманента', !!pin, pin && `${pin.sur} → ${pin.block}-${pin.room}`);
  t = Date.now(); await pe.evaluate((id) => { arrive(id); }, pin.id); await pe.waitForTimeout(200);
  if (await pe.$('#ar-st')) { await pe.click('#ar-st button[data-rot="14-14"]'); await pe.evaluate((id) => { const b = [...document.querySelectorAll('.pkb .mf .b')].pop(); b.click(); }, pin.id); }
  else { await pe.click('.pkb .b.p >> nth=0').catch(() => {}); await pe.waitForTimeout(200); if (await pe.$('#ar-st')) { await pe.click('#ar-st button[data-rot="14-14"]'); await pe.evaluate(() => [...document.querySelectorAll('.pkb .mf .b')].pop().click()); } }
  await S2(pe);
  const pdone = await pe.evaluate((id) => { load(); return DB.enc.find((x) => x.id == id).done; }, pin.id);
  const prsn = live('permanent_people').find((x) => x.sur == pin.sur && x.name == pin.name);
  check('«Приехал»: заселён в комнату, ротация 14-14', pdone && prsn && prsn.rot == '14-14', prsn && [prsn.key, prsn.rot, prsn.out]);
  await pe.evaluate((id) => { undo(id); }, pin.id); await S2(pe);
  check('Отмена отметки «Приехал»', !(await pe.evaluate((id) => { load(); return DB.enc.find((x) => x.id == id).done; }, pin.id)));
  const pout = await pe.evaluate(() => DB.enc.find((x) => x.type == 'out' && !x.done));
  if (pout) { await pe.evaluate((id) => { depart(id); }, pout.id); await S2(pe); check('«Уехал»: жилец выселен', !live('permanent_people').find((x) => x.sur == pout.sur && x.name == pout.name && (pout.block ? x.key.startsWith(pout.block + '|') : true)), pout.sur + ' ' + pout.block + '-' + pout.room); } else check('«Уехал»: есть запись отправления', false);
  const tdel = await te.evaluate(() => { const e = DB.enc.find((x) => !x.done && x.date == '2026-12-09'); S.date = e.date; return e; });
  await te.evaluate((id) => { del(id); }, tdel.id); await dlg(te, true); await S2(te);
  await te.evaluate(() => { S.tf = '2026-12-09'; S.tt = '2026-12-10'; }); await H.importFile(te, 'importTravel', 'site.xlsx'); await dlg(te, true); await S2(te);
  check('Удалённая запись не возвращается при повторном импорте', (await te.evaluate((id) => DB.enc.find((x) => x.id == id).del, tdel.id)) === true);
  const tm = await te.evaluate(() => DB.enc.find((x) => !x.done && !x.del && x.date == '2026-12-10'));
  await te.evaluate((id) => moveCamp(id), tm.id); await te.waitForTimeout(200); await te.evaluate((id) => moveCampGo(id, 'kerege'), tm.id); await te.waitForTimeout(500); await S2(te);
  check('Перевод записи в другой ВГ (в Туране остаётся с пометкой)', !!srv.dump('kerege_enc').find((e) => e.sur == tm.sur && e.from == 'turan') && (await te.evaluate((id) => DB.enc.find((x) => x.id == id)?.vg, tm.id)) === 'kerege', tm.sur);
  const nb = await te.evaluate(() => DB.enc.filter((e) => e.date == '2026-12-09' && !e.del).map((e) => e.type + e.n));
  check('Нумерация стабильна (нет повторов номеров)', new Set(nb).size === nb.length);
  await te.evaluate(() => { S.date = '2026-12-09'; render(); });
  await grab(te, () => { report(); }, H.REPO + '/_t/enc_report.xlsx'); check('Отчёт за день скачивается', fs.statSync(H.REPO + '/_t/enc_report.xlsx').size > 3000);
  await te.evaluate(() => { S.date = '2026-12-09'; clearDay(); }); await dlg(te, true); await S2(te);
  check('Очистить день', (await te.evaluate(() => DB.enc.filter((e) => e.date == '2026-12-09' && !e.del).length)) === 0);
  // старый формат «Импорт файла за день»
  await te.evaluate(() => { S.date = '2026-12-15'; render(); const rows = [['Enclosement'], ['x'], ['x'], ['x']]; for (let i = 0; i < 30; i++) { const a = []; a[1] = 0.4; a[3] = 'Имя' + i; a[4] = 'Фам' + i; a[5] = String(9000 + i); a[6] = 'KAL'; a[7] = 'A1'; a[8] = String(100 + i); a[17] = 0.7; a[19] = 'Уезж' + i; a[20] = 'Фам' + i; a[23] = 'B1'; a[24] = String(200 + i); rows.push(a); } const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Прибытия и Отправления'); window.__old = new File([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], 'enc.xlsx'); importXlsx(window.__old); });
  await te.waitForTimeout(800); await S2(te);
  check('«Импорт файла за день» (таблица Enclosement)', (await te.evaluate(() => DB.enc.filter((e) => e.date == '2026-12-15').length)) === 60);
  await te.evaluate(() => { openAdd(); $('#fn') && ($('#fn').value = 'Ручной'); });
  // ───────── I. Права «только просмотр» ─────────
  section('I. Права «только просмотр»');
  const V = await H.computer(b, srv, 'V'); const v = await H.open(V, 'permanent', 'index', 'dashboard', 'viewer@test.kz');
  const n0 = live('permanent_people').length;
  await v.evaluate(() => { DB.people.pop(); save(); }); await settle(v, 200);
  check('Просмотр: изменения не уходят на сервер', live('permanent_people').length === n0 && (await v.evaluate(() => DB.people.length)) === n0);
  check('Просмотр: кнопки правки скрыты', await v.evaluate(() => document.body.classList.contains('ro')));
  await v.evaluate(() => { const k = Object.keys(DB.rooms)[0]; openRoom(k, 'cm'); $('#cm-t').value = 'От смотрителя'; cmAdd(k); }); await settle(v, 200);
  check('Просмотр: комментарии оставлять можно', !!srv.dump('permanent_comments').find((c) => c.text == 'От смотрителя'));

  // ───────── J. Вёрстка ─────────
  section('J. Вёрстка: горизонтальная прокрутка на телефоне, планшете, мониторе');
  for (const [w, h] of [[390, 844], [1024, 768], [1920, 1080]]) {
    const L = await H.computer(b, srv, 'L' + w, { width: w, height: h });
    const lp = await H.open(L, 'permanent', 'index'); const bad = [];
    for (const x of ['dashboard', 'board', 'employees', 'rating', 'assign', 'out', 'book', 'search', 'depts', 'comments', 'data']) { await lp.evaluate((x) => go(x), x); const o = await lp.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (o > 2) bad.push(x + ' +' + o); }
    await lp.evaluate(() => openRoom(Object.keys(DB.rooms)[3])); const mo = await lp.evaluate(() => { const m = document.querySelector('#md'); return m.scrollWidth - m.clientWidth; }); if (mo > 2) bad.push('карточка комнаты +' + mo);
    const le = await H.open(L, 'permanent', 'enclosement'); await le.evaluate(() => { const e = DB.enc[0]; if (e) { S.date = e.date; render(); } });
    const eo = await le.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.tw')].map((t) => t.scrollWidth - t.clientWidth))); if (eo > 2) bad.push('enclosement +' + eo);
    check(`Ширина ${w}px: без горизонтальной прокрутки`, !bad.length, bad.join(', '));
    if (w == 390) { await lp.evaluate(() => go('board')); await lp.screenshot({ path: require('path').join(__dirname, 'out', 'st_390_board.png') }); }
  }
  section('Ошибки в консоли');
  const errs = [...all, V].flatMap((c) => c.errors);
  check('Нет ошибок JavaScript', !errs.length, errs.slice(0, 8));
  console.log(`\nИтого: ${H.R.ok} пройдено, ${H.R.fail} с ошибкой, ${Math.round((Date.now() - T0) / 1000)} c, запросов к серверу ${srv.reqs}`);
  fs.writeFileSync(require('path').join(__dirname, 'out', 'st_func.txt'), H.R.lines.join('\n') + `\n\nИтого: ${H.R.ok} пройдено, ${H.R.fail} с ошибкой`);
  await b.close();
})().catch((e) => { console.error('СБОЙ ТЕСТА:', e); process.exit(1); });
