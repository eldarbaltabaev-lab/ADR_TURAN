// Блокировка мест в комнате и пометки справочника («декрет») в закреплениях (вымышленные данные)
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  H.section('Блокировка места', 'turan');
  const C = await H.computer(b, srv, 'A');
  const p = await H.open(C, 'turan', 'index', 'dashboard', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  await H.seedTuran(p); await H.settle(p, 300);
  const K = await p.evaluate(() => {
    const E = Object.keys(DB.rooms).filter((k) => !uiSingle(DB.rooms[k]) && !uiRoomSt(DB.rooms[k]) && !DB.people.some((x) => x.key === k) && !DB.assign.some((a) => a.key === k) && !DB.book.some((x) => x.key === k)).slice(0, 2);
    DB.people.push({ id: newId(), key: E[0], name: 'Первый', sur: 'Жилец', emp: '771001', in: today(), out: '' });
    save(); return E;
  });
  await p.evaluate((k) => openRoom(k, 'res'), K[0]); await H.settle(p, 200);
  H.check('во вкладке «Жильцы» есть «Заблокировать место»', await p.evaluate(() => [...document.querySelectorAll('#md button')].some((x) => /Заблокировать место/.test(x.textContent))));
  await p.evaluate(() => [...document.querySelectorAll('#md button')].find((x) => /Заблокировать место/.test(x.textContent)).click()); await H.settle(p, 150);
  await p.evaluate(() => { const i = document.querySelector('#blk-why'); i.value = 'держим для сменщика'; });
  await H.dlg(p, true); await H.settle(p, 300);
  let r = await p.evaluate((k) => ({ b: DB.rooms[k].blk, t: $('#md').textContent, h: JSON.stringify(DB.hist).includes('Блокировка места'), fa: freeAt(k, today(), today()) }), K[0]);
  H.check('место заблокировано с причиной, видно в карточке и в истории', r.b && r.b.n === 1 && r.b.r === 'держим для сменщика' && /Место заблокировано — держим для сменщика/.test(r.t) && r.h, JSON.stringify(r).slice(0, 200));
  H.check('свободных мест по датам: 0', r.fa === 0, String(r.fa));
  await p.evaluate((k) => { openRoom(k, 'in'); }, K[0]); await H.settle(p, 150);
  H.check('вкладка «Заселить» — запрет с причиной', await p.evaluate(() => /Заселить нельзя/.test($('#md').textContent)));
  const n0 = await p.evaluate(() => DB.people.length);
  await p.evaluate((k) => { openRoom(k, 'res'); setMT('in'); }, K[1]); await H.settle(p, 150);
  await p.evaluate((k) => { $('#fn').value = 'Второй'; $('#fu').value = 'Новый'; $('#fe').value = '771002'; doIn(k); }, K[0]); await H.settle(p, 300);
  r = await p.evaluate(() => ({ n: DB.people.length, t: $('#toast').textContent }));
  H.check('doIn в заблокированное место — отказ', r.n === n0 && /нельзя заселить/.test(r.t), JSON.stringify(r));
  await p.evaluate((k) => { DB.people.push({ id: newId(), key: k, name: 'Живёт', sur: 'Другой', emp: '771003', in: today(), out: '' }); save(); }, K[1]);
  const pid = await p.evaluate(() => DB.people.find((x) => x.emp === '771003').id);
  const ok = await p.evaluate(async (a) => { const x = DB.people.find((q) => q.id === a.pid); return askMove(x, a.k); }, { pid, k: K[0] });
  H.check('переселение в заблокированное место — отказ', ok === false && await p.evaluate((k) => DB.people.filter((x) => x.key === k).length === 1, K[0]));
  H.check('фильтр «Только пустые»/плитка: место отмечено «Заблокировано»', await p.evaluate((k) => { go('board'); return [...document.querySelectorAll('.rc')].some((x) => x.getAttribute('onclick') === `openRoom('${k}')` && /Заблокировано/.test(x.textContent)); }, K[0]));
  await p.evaluate((k) => openRoom(k, 'res'), K[0]); await H.settle(p, 150);
  await p.evaluate(() => [...document.querySelectorAll('#md button')].find((x) => /Снять блокировку/.test(x.textContent)).click()); await H.settle(p, 300);
  r = await p.evaluate((k) => ({ b: DB.rooms[k].blk, fa: freeAt(k, today(), today()) }), K[0]);
  H.check('«Снять блокировку» — место снова свободно', !r.b && r.fa === 1, JSON.stringify(r));
  await p.evaluate((k) => { DB.rooms[k].blk = { n: 1, r: 'ремонт кровати', at: new Date().toISOString(), u: '' }; save(); }, K[0]);

  H.section('Пометка «декрет» в закреплениях', 'turan');
  await p.evaluate((k) => {
    DB.staff = (DB.staff || []).concat([{ e: '771099', n: 'Декретная', s: 'Тестова', c: 'ТОО Тест', k, w: CAMP.id, x: 'декрет' }]);
    DB.assign.push({ id: newId(), key: k, name: 'Декретная', sur: 'Тестова', emp: '771099', shift: 'A' });
    DB.assign.push({ id: newId(), key: k, name: 'Тестова', sur: 'Декретная', shift: 'B' });   // без таб. №, имя в другом порядке
    save();
  }, K[1]);
  await p.evaluate((k) => openRoom(k, 'assign'), K[1]); await H.settle(p, 200);
  let t = await p.evaluate(() => [...document.querySelectorAll('#md .lst .it')].map((x) => x.textContent.replace(/\s+/g, ' ')));
  H.check('карточка комнаты: у закреплённого видна пометка «декрет»', t.length === 2 && t.every((x) => /декрет/.test(x)), JSON.stringify(t));
  await p.evaluate(() => { closeM(); go('assign'); }); await H.settle(p, 300);
  t = await p.evaluate(() => [...document.querySelectorAll('#res tbody tr')].filter((x) => /Декретная/.test(x.textContent)).map((x) => x.textContent.replace(/\s+/g, ' ')));
  H.check('страница «Закрепления»: пометка «декрет» в строке', t.length === 2 && t.every((x) => /декрет/.test(x)), JSON.stringify(t));

  H.section('Enclosement: заблокированное место', 'turan');
  const e = await H.open(C, 'turan', 'enclosement', '', 'ed@test.kz'); e.on('pageerror', (x) => errs.push(x.message));
  await e.evaluate((k) => { mut(() => DB.enc.push({ id: 9401, n: 1, type: 'in', date: uiOpDay(), name: 'Энк', sur: 'Блоков', emp: '771200', comp: 'ТОО Тест' })); doArrive(9401, k, false); }, K[0]);
  await H.settle(e, 300);
  r = await e.evaluate(() => ({ n: DB.people.filter((q) => q.emp === '771200').length, t: $('#toast').textContent, pk: !!document.querySelector('#ar-cmt'), fb: 0 }));
  r.fb = await e.evaluate((k) => freeBeds(k), K[0]);
  H.check('Enclosement не заселяет на заблокированное место', r.n === 0 && /нельзя заселить/.test(r.t) && !r.pk && r.fb === 0, JSON.stringify(r));

  H.check('нет ошибок JS', errs.length === 0 && C.errors.length === 0, errs.concat(C.errors).join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
