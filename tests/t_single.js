// Туран и Перманент: блоки B и C, Кереге: классы 1, 2 и 4 — одноместные (мест 2, но «свободна» — только пустая); комментарий при заселении (вымышленные данные)
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  H.section('Одноместные блоки и комментарий при заселении', 'turan');
  const C = await H.computer(b, srv, 'A');
  const p = await H.open(C, 'turan', 'index', 'dashboard', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  await H.seedTuran(p); await H.settle(p, 300);
  // в каждом блоке: комната 101 — 1 жилец, 102 — пусто
  await p.evaluate(() => {
    DB.book = [];
    for (const bl of ['A1', 'B1', 'C1']) {
      DB.people = DB.people.filter((x) => x.key !== bl + '|101' && x.key !== bl + '|102');
      DB.people.push({ id: newId(), key: bl + '|101', name: 'Odin', sur: 'Zhilec' + bl, emp: '', comp: 'KAL', dept: 'ОФ', in: today(), out: addDays(today(), 10) });
      DB.rooms[bl + '|101'].st = ''; DB.rooms[bl + '|102'].st = '';
    }
    save();
  });
  const vis = (blk) => p.evaluate((blk) => { S.q = ''; S.blk = blk; S.free = true; S.dept = ''; go('board'); return [...document.querySelectorAll('#main [onclick*="openRoom"]')].map((e) => e.getAttribute('onclick')).join(' '); }, blk);
  let t = await vis('A1');
  H.check('блок A1, «Только со свободными»: комната с 1 жильцом и пустая — обе видны', t.includes("A1|101") && t.includes("A1|102"), t.slice(0, 120));
  for (const bl of ['B1', 'C1']) {
    t = await vis(bl);
    H.check(`блок ${bl} (одноместный): с 1 жильцом — скрыта, пустая — видна`, !t.includes(bl + '|101') && t.includes(bl + '|102'), t.slice(0, 120));
  }
  t = await p.evaluate(() => { S.free = false; go('board'); return [...document.querySelectorAll('#main [onclick*="openRoom"]')].some((e) => e.getAttribute('onclick').includes('C1|101')); });
  H.check('без галочки комната с 1 жильцом в блоке C видна', t === true);
  // Поиск мест
  t = await p.evaluate(() => { go('search'); runSearch(); return $('#res').textContent.replace(/\s+/g, ' '); });
  H.check('Поиск мест: A1-101 (1 место) есть, B1-101 и C1-101 — нет', /A1-101 1 место/.test(t) && !/B1-101/.test(t) && !/C1-101/.test(t), t.slice(0, 200));
  H.check('Поиск мест: пустая B1-102 — «одноместная»', /B1-102 одноместная/.test(t), t.slice(0, 200));
  // мест в системе по-прежнему 2: второго можно заселить
  t = await p.evaluate(() => { openRoom('B1|101', 'in'); return !!$('#fn') && !/трое|заполнена/.test($('#md').textContent); });
  H.check('в одноместную с 1 жильцом можно заселить второго (мест 2)', t === true);
  // комментарий при заселении
  await p.evaluate(() => { openRoom('A1|102', 'in'); });
  await H.settle(p, 200);
  t = await p.evaluate(() => !!$('#fk') && $('#fk').placeholder);
  H.check('в форме заселения есть «Комментарий» (например: не взял ключи)', /не взял ключи/.test(t), t);
  await p.fill('#fn', 'Klyuch'); await p.fill('#fu', 'Nevzyal'); await p.fill('#fk', 'не взял ключи');
  await p.evaluate(() => doIn('A1|102')); await H.settle(p, 400);
  if (await p.$('#uidlg button[data-v="1"]:visible')) await p.click('#uidlg button[data-v="1"]');
  await H.settle(p, 300);
  t = await p.evaluate(() => { const x = DB.people.find((y) => y.sur === 'Nevzyal'); return x ? x.cmt + '|' + (DB.hist.find((h) => h.a === 'Заселение') || {}).d : ''; });
  H.check('комментарий сохранён у жильца и в истории', /^не взял ключи\|.*комментарий: не взял ключи/.test(t), t);
  t = await p.evaluate(() => { openRoom('A1|102'); return $('#md').textContent; });
  H.check('комментарий виден в карточке жильца', /не взял ключи/.test(t));
  t = await p.evaluate(() => { openRoom('A1|101', 'in'); return $('#fk').value; });
  H.check('новая форма заселения — комментарий пустой', t === '', t);
  H.check('нет ошибок JS', errs.length === 0, errs.join(' | '));
  // Перманент: блоки B и C одноместные
  H.section('Перманент — B и C тоже одноместные', 'permanent');
  const q = await H.open(C, 'permanent', 'index', 'dashboard', 'ed@test.kz');
  t = await q.evaluate(() => uiSingle({ b: 'B1' }) + '|' + uiSingle({ b: 'C2' }) + '|' + uiSingle({ b: 'B1.1' }) + '|' + uiSingle({ b: 'A1' }));
  H.check('в Перманенте B/C одноместные, A — нет', t === 'true|true|true|false', t);
  // Кереге: классы блоков 1, 2 и 4 одноместные, 3 и 5 — обычные
  H.section('Кереге — классы 1, 2 и 4 одноместные', 'kerege');
  const k = await H.open(C, 'kerege', 'index', 'dashboard', 'ed@test.kz'); k.on('pageerror', (e) => errs.push(e.message));
  t = await k.evaluate(() => ['1A', '1E', '2C', '4A', '4F', '3A', '3D', '5B', ''].map((b) => +uiSingle({ b })).join(''));
  H.check('1A, 1E, 2C, 4A, 4F — одноместные; 3A, 3D, 5B — нет', t === '111110000', t);
  // в каждом блоке две комнаты: 1 — один жилец, 2 — пусто
  await k.evaluate(() => {
    DB.rooms = {}; DB.people = []; DB.assign = []; DB.book = [];
    for (const b of ['1A', '2B', '3A', '4F', '5C']) for (const n of [1, 2]) DB.rooms[b + '|' + n] = { key: b + '|' + n, b, n, f: 1, dept: 'ОФ', st: '' };
    for (const b of ['1A', '2B', '3A', '4F', '5C']) DB.people.push({ id: newId(), key: b + '|1', name: 'Odin', sur: 'Zhilec' + b, emp: '', comp: 'KAL', dept: 'ОФ', in: today(), out: addDays(today(), 30) });
    save();
  });
  await H.settle(k, 300);
  t = await k.evaluate(() => ['1A', '2B', '3A', '4F', '5C'].map((b) => { S.q = ''; S.blk = b; S.free = true; S.dept = ''; go('board'); const L = [...document.querySelectorAll('#main [onclick*="openRoom"]')].map((e) => e.getAttribute('onclick')).join(' '); return b + ':' + (L.includes(b + '|1\'') ? 1 : 0) + (L.includes(b + '|2\'') ? 1 : 0); }).join());
  H.check('«Только со свободными»: в 1A, 2B, 4F — только пустая, в 3A и 5C — обе', t === '1A:01,2B:01,3A:11,4F:01,5C:11', t);
  t = await k.evaluate(() => { S.blk = ''; S.free = false; go('search'); runSearch(); return $('#res').textContent.replace(/\s+/g, ' '); });
  H.check('«Поиск мест»: занятых 1A-1, 2B-1, 4F-1 нет, 3A-1 и 5C-1 есть', !/(1A|2B|4F)-1 /.test(t) && /3A-1 1 место/.test(t) && /5C-1 1 место/.test(t) && /4F-2 одноместная/.test(t) && /3A-2 2 места/.test(t), t.slice(0, 300));
  t = await k.evaluate(() => { S.outTab = 'fc'; go('out'); return $('#main').textContent.replace(/\s+/g, ' '); });
  H.check('прогноз: подпись про блоки Кереге, 6 одноместных', /Комнаты блоков 1, 2 и 4 \(6\) считаются одноместными/.test(t), (t.match(/Комнаты блоков[^.]*/) || [''])[0]);
  t = await k.evaluate(() => fcCalc().D[0].free); H.check('прогноз на сегодня: 1A, 2B, 4F по 1 месту, 3A и 5C по 3 — всего 9', t === 9, t);
  t = await k.evaluate(() => { openRoom('1A|1', 'in'); return !!$('#fn') && !/трое|заполнена/.test($('#md').textContent); });
  H.check('второго в одноместную заселить по-прежнему можно', t === true);
  H.check('нет ошибок JS (Перманент, Кереге)', errs.length === 0, errs.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
