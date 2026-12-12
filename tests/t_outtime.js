// Enclosement: массовое изменение времени отбытия; карточка комнаты: смена Д / Н (данные вымышленные)
const H = require('./harness'), path = require('path');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server();
  H.section('Время отбытия', 'turan');
  const C = await H.computer(b, srv, 'A', { width: 1440, height: 900 }), C2 = await H.computer(b, srv, 'B');
  const p = await H.open(C, 'turan', 'enclosement', '', 'ed@test.kz');
  await p.evaluate(() => mut(() => {
    DB.enc.push({ id: newId(), n: 1, type: 'in', date: S.date, time: '08:00', name: 'Aidar', sur: 'Abenov', emp: '', comp: 'KAL', block: '', room: '', done: false });
    [['Marat', 'Ospanov', '20:00', null], ['Olga', 'Kim', '20:00', null], ['Timur', 'Tsoy', '21:15', { turan: '18:30' }], ['Dana', 'Omarova', '22:00', null]].forEach(([name, sur, time, bus], i) =>
      DB.enc.push({ id: newId(), n: i + 1, type: 'out', date: S.date, time, ...(bus ? { bus } : {}), name, sur, emp: '', comp: 'KAL', block: '', room: '', done: false })); }));
  await H.settle(p, 300);
  H.check('без отметок кнопки нет', !(await p.$('button:has-text("Время отбытия")')));
  // отметить прибытие — кнопки времени отбытия нет
  await p.click('table.enc >> nth=0 >> tbody tr >> nth=0 >> td.ck input'); await H.settle(p, 200);
  H.check('отмечено только прибытие — кнопки нет', !(await p.$('button:has-text("Время отбытия")')));
  for (const i of [0, 1, 2]) { await p.click(`table.enc >> nth=1 >> tbody tr >> nth=${i} >> td.ck input`); await H.settle(p, 150); }
  const bt = await p.textContent('button:has-text("Время отбытия")');
  H.check('кнопка «Время отбытия (3)» — считает только отправления', /\(3\)/.test(bt), bt);
  await p.click('button:has-text("Время отбытия")'); await H.settle(p, 200);
  const dl = await p.textContent('#uidlg');
  H.check('окно показывает, что время сейчас разное', /разное время/.test(dl) && /20:00/.test(dl) && /18:30/.test(dl), dl);
  await p.fill('#ot-t', '19:45'); await p.click('#uidlg button[data-v="1"]'); await H.settle(p, 400);
  const E = await p.evaluate(() => Object.fromEntries(DB.enc.filter((e) => e.type === 'out').map((e) => [e.sur, [e.time, (e.bus || {}).turan || '', !!e.tmE]])));
  H.check('у отмеченных без автобуса изменено время', E.Ospanov[0] === '19:45' && E.Kim[0] === '19:45' && E.Ospanov[2], E);
  H.check('у кого автобус из городка — меняется время автобуса (оно видно в строке), поезд не трогаем', E.Tsoy[1] === '19:45' && E.Tsoy[0] === '21:15', E.Tsoy);
  H.check('неотмеченное не изменилось', E.Omarova[0] === '22:00' && !E.Omarova[2]);
  const rowT = await p.evaluate(() => [...document.querySelectorAll('table.enc')[1].querySelectorAll('tbody tr')].map((r) => r.children[2].textContent.trim()));
  H.check('в таблице видно новое время', rowT.filter((t) => t.startsWith('19:45')).length === 3, rowT);
  H.check('отметки сняты после сохранения', await p.evaluate(() => ESEL.size === 0));
  H.check('в истории «Время отбытия»', await p.evaluate(() => /Время отбытия/.test(JSON.stringify(DB.hist.slice(-3)))));
  const sv = srv.dump('enc').map((x) => x.data || x).find((e) => e.sur === 'Kim');
  H.check('ушло на сервер', sv && sv.time === '19:45');
  await p.evaluate(() => { const D = S.date; mergeEnc(DB.enc, [{ type: 'out', date: D, name: 'Olga', sur: 'Kim', emp: '', time: '20:00', comp: 'KAL' }, { type: 'out', date: D, name: 'Dana', sur: 'Omarova', emp: '', time: '23:00', comp: 'KAL' }]); });
  const E2 = await p.evaluate(() => Object.fromEntries(DB.enc.filter((e) => e.type === 'out').map((e) => [e.sur, e.time])));
  H.check('повторная загрузка файла не перезаписывает исправленное время, остальное обновляет', E2.Kim === '19:45' && E2.Omarova === '23:00', E2);
  // неверное время
  await p.evaluate(() => { ESEL.add(+DB.enc.find((e) => e.sur === 'Omarova').id); render(); }); await H.settle(p, 100);
  await p.click('button:has-text("Время отбытия")'); await H.settle(p, 150);
  H.check('одинаковое время подставлено в окно', (await p.inputValue('#ot-t')) === '23:00');
  await p.fill('#ot-t', ''); await p.click('#uidlg button[data-v="1"]'); await H.settle(p, 200);
  H.check('пустое время не сохраняется', await p.evaluate(() => DB.enc.find((e) => e.sur === 'Omarova').time === '23:00' && !DB.enc.find((e) => e.sur === 'Omarova').tmE));
  await p.screenshot({ path: path.join(__dirname, 'out', 'enc_outtime.png') });

  H.section('Смена на карточке комнаты', 'turan');
  const q = await H.open(C2, 'turan', 'index', 'board', 'ed2@test.kz');
  await q.evaluate(() => { DB.rooms = {}; ['A1|101', 'A1|102'].forEach((k) => (DB.rooms[k] = { key: k, b: 'A1', n: +k.split('|')[1], f: 1, dept: '' }));
    DB.people = [['Aidar', 'Abenov', '1001', 'day', 'A1|101'], ['Olga', 'Kim', '1002', 'night', 'A1|101'], ['Timur', 'Tsoy', '1003', '', 'A1|102'], ['Dana', 'Omarova', '1004', '', 'A1|102']]
      .map(([name, sur, emp, wk, key], i) => ({ id: newId(), key, name, sur, emp, comp: 'KAL', shift: i % 2 ? 'B' : 'A', in: '2026-12-01', out: '2026-12-30', ...(wk ? { wk } : {}) }));
    DB.prof = { 'e:1004': { wk: 'night', name: 'Dana', sur: 'Omarova', emp: '1004' } };
    save(); go('board'); });
  await H.settle(q, 300);
  const beds = await q.evaluate(() => [...document.querySelectorAll('.rc .bed')].map((b) => ({ t: b.textContent.trim(), w: (b.querySelector('.wkb') || {}).textContent || '', ti: (b.querySelector('.wkb') || { title: '' }).title })));
  const f = (s) => beds.find((x) => x.t.includes(s)) || {};
  H.check('дневная смена — «Д»', f('Abenov').w === 'Д' && /Дневная/.test(f('Abenov').ti), beds);
  H.check('ночная смена — «Н»', f('Kim').w === 'Н' && /Ночная/.test(f('Kim').ti));
  H.check('смена не указана — без значка', f('Tsoy').w === '');
  H.check('запомненная смена человека тоже показывается', f('Omarova').w === 'Н');
  await q.screenshot({ path: path.join(__dirname, 'out', 'room_wk.png'), clip: { x: 0, y: 0, width: 1280, height: 500 } });
  H.check('без ошибок', !C.errors.length && !C2.errors.length, C.errors.concat(C2.errors).join('\n'));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(H.R.fail ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
