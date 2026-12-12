// Проживание: заселение и переселение третьим в полную комнату (данные вымышленные)
const H = require('./harness'), path = require('path');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server();
  H.section('Третьим', 'turan');
  const C = await H.computer(b, srv, 'A', { width: 1366, height: 900 });
  const p = await H.open(C, 'turan', 'index', 'board', 'ed@test.kz');
  await p.evaluate(() => { DB.rooms = {}; ['A1|101', 'A1|102'].forEach((k) => (DB.rooms[k] = { key: k, b: 'A1', n: +k.split('|')[1], f: 1, dept: '' }));
    DB.people = [['Aidar', 'Abenov', '1001', 'A1|101'], ['Olga', 'Kim', '1002', 'A1|101'], ['Timur', 'Tsoy', '1003', 'A1|102'], ['Dana', 'Omarova', '1004', 'A1|102']]
      .map(([name, sur, emp, key]) => ({ id: newId(), key, name, sur, emp, comp: 'KAL', in: '2026-12-01', out: '2026-12-30' }));
    save(); go('board'); });
  await H.settle(p, 200);
  // вкладка «Заселить» в полной комнате
  await p.evaluate(() => openRoom('A1|101', 'in')); await H.settle(p, 200);
  const tab = await p.textContent('#md');
  H.check('полная комната: форма заселения есть, с предупреждением и кнопкой «Заселить третьим»', /Комната заполнена/.test(tab) && /Заселить третьим/.test(tab), tab.slice(0, 300));
  await p.evaluate(() => { $('#fn').value = 'Bolat'; $('#fu').value = 'Serikov'; $('#fe').value = '2001'; $('#fo').value = '2026-12-25'; });
  await p.click('button:has-text("Заселить третьим")'); await H.settle(p, 200);
  H.check('спрашивает подтверждение «Заселить третьим?»', /Заселить третьим\?/.test(await p.textContent('#uidlg')));
  await p.click('#uidlg button[data-v="1"]'); await H.settle(p, 300);
  let P = await p.evaluate(() => DB.people.filter((x) => x.key === 'A1|101').map((x) => [x.sur, !!x.third]));
  H.check('заселён третьим, отметка third', P.length === 3 && P.find((x) => x[0] === 'Serikov')[1], P);
  await p.evaluate(() => openRoom('A1|101', 'in')); await H.settle(p, 200);
  H.check('трое — больше не заселить', /уже трое/.test(await p.textContent('#md')));
  await p.evaluate(() => { closeM(); go('board'); }); await H.settle(p, 200);
  const card = await p.evaluate(() => [...document.querySelectorAll('.rc')].find((r) => /101/.test(r.querySelector('.t').textContent)).textContent);
  H.check('на карточке комнаты — три жильца и пометка «3-й»', /Serikov/.test(card) && /3-й/.test(card), card);
  await p.screenshot({ path: path.join(__dirname, 'out', 'third_card.png'), clip: { x: 0, y: 0, width: 1366, height: 600 } });
  // выезд одного — отметка снимается
  await p.evaluate(() => { window.confirm = () => true; checkout(DB.people.find((x) => x.sur === 'Kim').id); }); await H.settle(p, 200);
  H.check('кто-то выехал — отметка «3-й» снята', await p.evaluate(() => !DB.people.find((x) => x.sur === 'Serikov').third));
  // переселение третьим: Tsoy из 102 в 101 (там 2)
  await p.evaluate(() => { askMove(DB.people.find((x) => x.sur === 'Tsoy'), 'A1|101'); }); await H.settle(p, 200);
  const dl = await p.textContent('#uidlg');
  H.check('переселение в полную комнату: «Переселить третьим?»', /Переселить третьим\?/.test(dl) && /Комната заполнена/.test(dl), dl);
  await p.click('#uidlg button[data-v="1"]'); await H.settle(p, 300);
  P = await p.evaluate(() => Object.fromEntries(DB.people.map((x) => [x.sur, [x.key, !!x.third]])));
  H.check('переселён третьим', P.Tsoy[0] === 'A1|101' && P.Tsoy[1], P);
  H.check('в истории «Переселение … (третьим)»', await p.evaluate(() => DB.hist.some((h) => h.a === "Переселение" && /третьим/.test(h.d))));
  // в комнату с тремя — нельзя
  const r = await p.evaluate(() => askMove(DB.people.find((x) => x.sur === 'Omarova'), 'A1|101'));
  H.check('в комнату, где уже трое, переселить нельзя', r === false && (await p.evaluate(() => DB.people.find((x) => x.sur === 'Omarova').key)) === 'A1|102');
  // выезд из комнаты с тремя: остаётся двое — отметки нет ни у кого
  await p.evaluate(() => { window.confirm = () => true; checkout(DB.people.find((x) => x.sur === 'Abenov').id); }); await H.settle(p, 200);
  H.check('после выезда отметки «3-й» в комнате нет', await p.evaluate(() => !DB.people.some((x) => x.key === 'A1|101' && x.third)));
  const sv = srv.dump('people').map((x) => x.data || x);
  H.check('ушло на сервер', sv.some((x) => x.sur === 'Tsoy' && x.key === 'A1|101'));
  H.check('без ошибок', !C.errors.length, C.errors.join('\n'));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(H.R.fail ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
