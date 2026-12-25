// История по комнатам: «Данные → История → По комнатам» — блок, комната, поиск; из окна комнаты история убрана (данные вымышленные)
const H = require('./harness'), path = require('path');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server();
  H.section('История комнаты', 'turan');
  const C = await H.computer(b, srv, 'A', { width: 1366, height: 900 }), C2 = await H.computer(b, srv, 'B');
  const p = await H.open(C, 'turan', 'index', 'board', 'ed@test.kz');
  await p.evaluate(() => { DB.rooms = {}; ['A1|101', 'A1|102'].forEach((k) => (DB.rooms[k] = { key: k, b: 'A1', n: +k.split('|')[1], f: 1, dept: '' }));
    DB.people = [['Aidar', 'Abenov', '1001'], ['Olga', 'Kim', '1002'], ['Timur', 'Tsoy', '1003'], ['Dana', 'Omarova', '']].map(([name, sur, emp], i) => ({ id: newId(), key: 'A1|101', name, sur, emp, comp: 'KAL', in: '2026-12-0' + (i + 1), out: '2026-12-30' }));
    save(); }); await H.settle(p, 300);
  const out = (sur) => p.evaluate((s) => { window.confirm = () => true; checkout(DB.people.find((x) => x.sur === s).id); }, sur);
  await out('Abenov'); await H.settle(p, 200);
  let L = await p.evaluate(() => DB.rooms['A1|101'].last);
  H.check('выселение → в истории комнаты: ФИО, таб. №, заезд, дата выезда', L.length === 1 && L[0].sur === 'Abenov' && L[0].emp === '1001' && L[0].in === '2026-12-01' && L[0].gone && L[0].how === 'out', L);
  await out('Kim'); await out('Tsoy'); await out('Omarova'); await H.settle(p, 300);
  L = await p.evaluate(() => DB.rooms['A1|101'].last.map((x) => x.sur).join(','));
  H.check('хранятся последние 3, новые сверху', L === 'Omarova,Tsoy,Kim', L);
  const tab = (x, k) => x.evaluate((k) => { closeM(); HS.v = 'rooms'; Object.assign(RH, { b: k ? k.split('|')[0] : '', k: k || '', t: '', q: '', from: '', to: '', c: {} }); S.dt = 'hist'; go('data'); }, k);
  const rows = (x) => x.evaluate(() => [...document.querySelectorAll('#rh-l tbody tr')].map((r) => r.innerText.replace(/\s+/g, ' ')));
  await p.evaluate(() => openRoom('A1|101')); let t = await p.textContent('#md .mtabs');
  H.check('в окне комнаты вкладки «История» больше нет', !/История/.test(t) && /Комментарии/.test(t), t);
  await p.evaluate(() => { closeM(); HS.v = ''; S.dt = 'hist'; go('data'); });
  H.check('в «Истории» два вида: «Все изменения» и «По комнатам»; предел 2000', await p.evaluate(() => /Все изменения/.test($('#main').innerText) && /По комнатам/.test($('#main').innerText) && /из 2000/.test($('#main').innerText)));
  await p.click('text=По комнатам');
  H.check('комнату нельзя выбрать, пока не выбран блок', await p.evaluate(() => $('#rh-k').disabled));
  await p.selectOption('#rh-b', 'A1'); await p.selectOption('#rh-k', 'A1|101'); await H.settle(p, 300);
  let R = await rows(p);
  H.check('A1-101: все четыре выезда (а не последние 3), новые сверху', R.filter((x) => /Выселен/.test(x)).length === 4 && /Dana Omarova/.test(R[0]) && R.some((x) => /Aidar Abenov.*1001 · KAL.*01\.12\.2026 — 30\.12\.2026/.test(x)), R);
  await p.fill('#rh-q', 'olga 1002'); R = await rows(p);
  H.check('поиск внутри комнаты: по имени и таб. №', R.length === 2 && R.every((x) => /Olga Kim/.test(x)), R);
  await p.fill('#rh-q', ''); await p.screenshot({ path: path.join(__dirname, 'out', 'room_hist.png') });
  // переселение: в истории старой комнаты «переселён в A1-102»
  await p.evaluate(() => { closeM(); DB.people.push({ id: newId(), key: 'A1|101', name: 'Ruslan', sur: 'Sadykov', emp: '1005', comp: 'KAL', in: '2026-12-05', out: '2026-12-30' }); save(); });
  await p.evaluate(() => { askMove(DB.people.find((x) => x.sur === 'Sadykov'), 'A1|102'); }); await H.dlg(p, true); await H.settle(p, 300);
  L = await p.evaluate(() => DB.rooms['A1|101'].last[0]);
  H.check('переселение → «переселён в A1-102»', L.sur === 'Sadykov' && L.how === 'mv' && L.to === 'A1|102', L);
  await tab(p, 'A1|102'); await H.settle(p, 300); R = await rows(p);
  H.check('переселение видно и в новой комнате', R.some((x) => /Переселён/.test(x) && /A1-101 → A1-102/.test(x) && /Ruslan Sadykov/.test(x)), R);
  H.check('сверху — кто живёт сейчас', /сейчас живут: Ruslan Sadykov/.test(await p.textContent('#rh-l')));
  await tab(p, 'A1|101'); await p.selectOption('#rh-t', 'mv'); R = await rows(p);
  H.check('A1-101, фильтр «Переселения» — одно', R.length === 1 && /A1-101 → A1-102/.test(R[0]), R);
  const ev = srv.dump('hist').find((h) => h.a === 'Переселение');
  H.check('движение записано в событие в облаке (mv)', ev && ev.mv && ev.mv.length === 1 && ev.mv[0].k === 'A1|101' && ev.mv[0].o === 'A1|102' && ev.mv[0].e === '1005', ev);
  // сервер и другой компьютер
  const sv = (srv.tbl('rooms').get('A1|101') || {}).data;
  H.check('история комнаты на сервере', sv && sv.last && sv.last.length === 3 && sv.last[0].sur === 'Sadykov', sv && sv.last);
  const q = await H.open(C2, 'turan', 'index', 'board', 'ed2@test.kz'); await H.settle(q, 500);
  await tab(q, 'A1|101'); await H.settle(q, 300); R = await rows(q);
  H.check('другой компьютер видит историю комнаты', R.some((x) => /Ruslan Sadykov/.test(x)) && R.some((x) => /Aidar Abenov/.test(x)), R);
  // через 10 дней архив выселенных чистится, история комнаты остаётся
  await p.evaluate(() => { closeM(); DB.left = []; save(); });
  H.check('архив выселенных очищен — история комнаты на месте', await p.evaluate(() => DB.rooms['A1|101'].last.length === 3));
  // Enclosement «Уехал» — тоже в историю
  await p.evaluate(() => { DB.people.push({ id: newId(), key: 'A1|102', name: 'Marat', sur: 'Ospanov', emp: '1006', comp: 'KAL', in: '2026-12-06', out: '2026-12-12' });
    (DB.enc = DB.enc || []).push({ id: newId(), n: 1, type: 'out', date: today(), time: '20:00', name: 'Marat', sur: 'Ospanov', emp: '1006', comp: 'KAL', block: '', room: '', done: false }); save(); });
  await H.settle(p, 300);
  const e = await H.open(C, 'turan', 'enclosement', '', 'ed@test.kz'); await H.settle(e, 400);
  await e.evaluate(() => depart(DB.enc.find((x) => x.sur === 'Ospanov').id)); await H.settle(e, 500);
  H.check('Enclosement «Уехал» → история A1-102', await e.evaluate(() => (DB.rooms['A1|102'].last || [])[0]?.sur === 'Ospanov'));
  await e.evaluate(() => undo(DB.enc.find((x) => x.sur === 'Ospanov').id)); await H.settle(e, 400);
  H.check('отмена «Уехал» — из истории убран', await e.evaluate(() => !(DB.rooms['A1|102'].last || []).some((x) => x.sur === 'Ospanov')));
  H.section('Импорт, прочие события, старые и архивные записи', 'turan');
  // импорт заменяет всех жильцов записями с новыми номерами: один остался, один переехал, одного нет, один новый
  await p.evaluate(() => { const P = (key, name, sur, emp) => ({ id: newId(), key, name, sur, emp, comp: 'KAL', in: '2026-12-08', out: '2026-12-30' });
    DB.rooms['A1|103'] = { key: 'A1|103', b: 'A1', n: 103, f: 1, dept: '' };
    DB.people = [P('A1|101', 'Ostalsya', 'Test', '2001'), P('A1|101', 'Pereehal', 'Test', '2002'), P('A1|102', 'Propal', 'Test', '')]; log('Проверка', 'подготовка'); save(); }); await H.settle(p, 300);
  await p.evaluate(() => { const P = (key, name, sur, emp) => ({ id: newId(), key, name, sur, emp, comp: 'KAL', in: '2026-12-08', out: '2026-12-31' });
    DB.people = [P('A1|101', 'Test', 'Ostalsya', '2001'), P('A1|103', 'Pereehal', 'Test', '2002'), P('A1|102', 'Noviy', 'Test', '2004')]; log('Импорт ADR', 'test.xlsx'); save(); }); await H.settle(p, 300);
  let M = srv.dump('hist').find((h) => h.a === 'Импорт ADR').mv.map((m) => [m.t, m.n, m.k, m.o || ''].join(' ')).sort();
  H.check('импорт: записаны переехавший, пропавший и новый; оставшийся — нет', M.join(';') === 'adr Propal Test A1|102 ;in Noviy Test A1|102 ;mv Pereehal Test A1|101 A1|103', M);
  // бронь и состояние комнаты — «Остальное»
  await p.evaluate(() => { DB.rooms['A1|103'].st = { s: 'repair', r: 'кран' }; log('Состояние комнаты', 'A1-103: Ремонт — кран'); save(); }); await H.settle(p, 300);
  await tab(p, 'A1|103'); await H.settle(p, 300); await p.selectOption('#rh-t', 'etc'); R = await rows(p);
  H.check('состояние комнаты — в «Остальном»', R.length === 1 && /Ремонт — кран/.test(R[0]), R);
  // старые события (без mv) — из текста; A1-1010 — другая комната; архивные и далёкие — из облака
  const old = (i, a, d) => srv.tbl('hist').set('old' + i, { id: 'old' + i, data: { id: 'old' + i, at: '2025-01-0' + i + 'T08:00:00.000Z', u: 'ed@test.kz', a, d }, updated_at: '2025-01-0' + i + 'T08:00:00.000Z' });
  old(1, 'Заселение', 'Stariy Zhilec → A1|101, до 2025-01-20'); old(2, 'Переселение', 'Stariy Zhilec: A1-101 → A1-102'); old(3, 'Выселение', 'Chuzhoy Zhilec из A1-1010'); old(4, 'Заселение по брони (списком)', 'KAL: 2 чел. — Spisok Odin → A1-101, Spisok Dva → A1-102');
  await tab(p, 'A1|101'); await H.settle(p, 400); R = await rows(p);
  H.check('старая история комнаты загружена из облака и разобрана', R.some((x) => /A1-101 Заселён.*Stariy Zhilec/.test(x)) && R.some((x) => /A1-101 → A1-102 Переселён.*Stariy Zhilec/.test(x)) && R.some((x) => /Spisok Odin/.test(x)) && !R.some((x) => /Spisok Dva/.test(x)), R);
  H.check('похожий номер (A1-1010) не попал', !R.some((x) => /Chuzhoy/.test(x)));
  await p.evaluate(() => { DB.histCut = { at: new Date().toISOString(), old: '', ids: DB.hist.map((h) => h.id), n: DB.hist.length, by: '' }; save(); }); await tab(p, 'A1|101'); await H.settle(p, 300);
  H.check('архив истории скачан — по комнате всё равно видно всё', (await rows(p)).length >= R.length, (await rows(p)).length + ' из ' + R.length);
  // выехавшие до появления вкладки: хранились только в комнате
  await p.evaluate(() => { DB.rooms['A1|103'].last = [{ pid: 1, name: 'Do', sur: 'Vkladki', emp: '9', comp: 'KAL', in: '2025-02-01', gone: '2025-02-10T08:00:00.000Z', how: 'out' }]; save(); }); await tab(p, 'A1|103'); await H.settle(p, 300);
  H.check('прежние «последние жильцы» комнаты не потеряны', (await rows(p)).some((x) => /Do Vkladki/.test(x)));
  // имена с разметкой не исполняются
  await p.evaluate(() => { DB.people.push({ id: newId(), key: 'A1|103', name: '<img src=x onerror=window.__x=1>', sur: 'X', emp: '', comp: 'KAL', in: '2026-12-08', out: '2026-12-31' }); log('Заселение', 'x → A1|103'); save(); }); await tab(p, 'A1|103'); await H.settle(p, 300);
  H.check('разметка в имени не исполняется', await p.evaluate(() => !window.__x && !document.querySelector('#rh-l img')));
  // большая история: новый компьютер получает 2000 последних, а не 1000
  for (let i = 0; i < 2300; i++) srv.tbl('hist').set('big' + i, { id: 'big' + i, data: { id: 'big' + i, at: new Date(Date.UTC(2025, 5, 1) + i * 6e4).toISOString(), u: 'ed@test.kz', a: 'Тест', d: 'n' + i }, updated_at: new Date(Date.UTC(2025, 5, 1) + i * 6e4).toISOString() });
  const C3 = await H.computer(b, srv, 'C'), z = await H.open(C3, 'turan', 'index', 'data', 'ed3@test.kz'); await H.settle(z, 600);
  H.check('на новом компьютере — последние 2000 событий', (await z.evaluate(() => DB.hist.length)) >= 1990, await z.evaluate(() => DB.hist.length));
  H.check('без ошибок', !C.errors.length && !C2.errors.length, C.errors.concat(C2.errors).join('\n'));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(H.R.fail ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
