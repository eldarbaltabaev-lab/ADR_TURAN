// История комнаты: последние 3 жильца и дата выезда (данные вымышленные)
const H = require('./harness'), path = require('path');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server();
  H.section('История комнаты', 'turan');
  const C = await H.computer(b, srv, 'A', { width: 1366, height: 900 }), C2 = await H.computer(b, srv, 'B');
  const p = await H.open(C, 'turan', 'index', 'board', 'ed@test.kz');
  await p.evaluate(() => { DB.rooms = {}; ['A1|101', 'A1|102'].forEach((k) => (DB.rooms[k] = { key: k, b: 'A1', n: +k.split('|')[1], f: 1, dept: '' }));
    DB.people = [['Aidar', 'Abenov', '1001'], ['Olga', 'Kim', '1002'], ['Timur', 'Tsoy', '1003'], ['Dana', 'Omarova', '']].map(([name, sur, emp], i) => ({ id: newId(), key: 'A1|101', name, sur, emp, comp: 'KAL', in: '2026-12-0' + (i + 1), out: '2026-12-30' }));
    save(); });
  const out = (sur) => p.evaluate((s) => { window.confirm = () => true; checkout(DB.people.find((x) => x.sur === s).id); }, sur);
  await out('Abenov'); await H.settle(p, 200);
  let L = await p.evaluate(() => DB.rooms['A1|101'].last);
  H.check('выселение → в истории комнаты: ФИО, таб. №, заезд, дата выезда', L.length === 1 && L[0].sur === 'Abenov' && L[0].emp === '1001' && L[0].in === '2026-12-01' && L[0].gone && L[0].how === 'out', L);
  await out('Kim'); await out('Tsoy'); await out('Omarova'); await H.settle(p, 300);
  L = await p.evaluate(() => DB.rooms['A1|101'].last.map((x) => x.sur).join(','));
  H.check('хранятся последние 3, новые сверху', L === 'Omarova,Tsoy,Kim', L);
  await p.evaluate(() => openRoom('A1|101')); let t = await p.textContent('#md');
  H.check('вкладка «Жильцы» не растянута историей, есть вкладка «История 3»', !/Dana Omarova/.test(t) && /История\s*3/.test(t), t.slice(0, 300));
  await p.evaluate(() => setMT('hist')); t = await p.textContent('#md');
  H.check('вкладка «История»: последние жильцы с датой выезда', /Последние жильцы/.test(t) && /Dana Omarova/.test(t) && /выселен/.test(t) && !/Aidar Abenov/.test(t) && /01\.12\.2026|02\.12\.2026|03\.12\.2026/.test(t), t.slice(0, 300));
  await p.screenshot({ path: path.join(__dirname, 'out', 'room_hist.png') });
  // переселение: в истории старой комнаты «переселён в A1-102»
  await p.evaluate(() => { closeM(); DB.people.push({ id: newId(), key: 'A1|101', name: 'Ruslan', sur: 'Sadykov', emp: '1005', comp: 'KAL', in: '2026-12-05', out: '2026-12-30' }); save(); });
  await p.evaluate(() => { askMove(DB.people.find((x) => x.sur === 'Sadykov'), 'A1|102'); }); await H.dlg(p, true); await H.settle(p, 300);
  L = await p.evaluate(() => DB.rooms['A1|101'].last[0]);
  H.check('переселение → «переселён в A1-102»', L.sur === 'Sadykov' && L.how === 'mv' && L.to === 'A1|102', L);
  await p.evaluate(() => openRoom('A1|102', 'hist')); t = await p.textContent('#md');
  H.check('у A1-102 истории пока нет — подсказка', /Пока никто не выезжал/.test(t));
  await p.evaluate(() => { closeM(); openRoom('A1|101', 'hist'); }); t = await p.textContent('#md');
  H.check('A1-101: «переселён в A1-102»', /переселён в A1-102/.test(t));
  // сервер и другой компьютер
  const sv = (srv.tbl('rooms').get('A1|101') || {}).data;
  H.check('история комнаты на сервере', sv && sv.last && sv.last.length === 3 && sv.last[0].sur === 'Sadykov', sv && sv.last);
  const q = await H.open(C2, 'turan', 'index', 'board', 'ed2@test.kz'); await H.settle(q, 500);
  await q.evaluate(() => openRoom('A1|101', 'hist'));
  H.check('другой компьютер видит историю', /Последние жильцы/.test(await q.textContent('#md')) && /Ruslan Sadykov/.test(await q.textContent('#md')));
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
  H.check('без ошибок', !C.errors.length && !C2.errors.length, C.errors.concat(C2.errors).join('\n'));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(H.R.fail ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
