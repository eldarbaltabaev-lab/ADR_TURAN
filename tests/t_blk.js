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
  H.check('место заблокировано с причиной, видно в карточке и в истории', r.b && r.b.length === 1 && r.b[0].r === 'держим для сменщика' && /Место заблокировано — держим для сменщика/.test(r.t) && r.h, JSON.stringify(r).slice(0, 200));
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
  await p.evaluate(() => [...document.querySelectorAll('#md button')].find((x) => x.textContent === 'Снять').click()); await H.settle(p, 300);
  r = await p.evaluate((k) => ({ b: DB.rooms[k].blk, fa: freeAt(k, today(), today()) }), K[0]);
  H.check('«Снять» — место снова свободно', !r.b && r.fa === 1, JSON.stringify(r));
  await p.evaluate((k) => { DB.rooms[k].blk = { n: 1, r: 'ремонт кровати', at: new Date().toISOString(), u: '' }; save(); }, K[0]);


  H.section('Блокировка до даты и для сотрудника', 'turan');
  const K2 = await p.evaluate(() => Object.keys(DB.rooms).filter((k) => !uiSingle(DB.rooms[k]) && !uiRoomSt(DB.rooms[k]) && !DB.people.some((x) => x.key === k) && !DB.assign.some((a) => a.key === k) && !DB.book.some((x) => x.key === k) && !DB.rooms[k].blk).slice(0, 3));
  r = await p.evaluate((k) => { const t = today(), y = uiAddDays(t, -1); DB.rooms[k].blk = [{ r: 'старое', to: y }]; return { b: uiBlk(DB.rooms[k]), f: freeAt(k, t, t) }; }, K2[0]);
  H.check('блокировка с прошедшей датой «до» не действует', r.b === 0 && r.f === 2, JSON.stringify(r));
  await p.evaluate((k) => { delete DB.rooms[k].blk; DB.staff = (DB.staff || []).concat([{ e: '772001', n: 'Ждан', s: 'Сменщиков', c: 'ТОО Тест', k: '', w: '' }]); save(); openRoom(k, 'res'); }, K2[0]); await H.settle(p, 200);
  await p.evaluate(() => [...document.querySelectorAll('#md button')].find((x) => /Заблокировать место/.test(x.textContent)).click()); await H.settle(p, 150);
  H.check('в окне блокировки — умный поиск, дата «до», число мест', await p.evaluate(() => !!document.querySelector('#nf-bl') && !!document.querySelector('#bl-to') && !!document.querySelector('#bl-n2')));
  await p.fill('#nf-bl', 'Сменщиков'); await H.settle(p, 500);
  await p.evaluate(() => document.querySelector('#nf-bl-r .nf-i').click()); await H.settle(p, 100);
  r = await p.evaluate(() => ({ e: $('#bl-e').value, n: $('#bl-n').value, u: $('#bl-u').value }));
  H.check('умный поиск подставил сотрудника', r.e === '772001' && r.u === 'Сменщиков', JSON.stringify(r));
  const to = await p.evaluate(() => uiAddDays(today(), 5));
  await p.evaluate((to) => { $('#bl-to').value = to; $('#bl-n2').value = '2'; }, to);
  await H.dlg(p, true); await H.settle(p, 300);
  r = await p.evaluate((k) => ({ b: DB.rooms[k].blk, t: $('#md').textContent.replace(/\s+/g, ' ') }), K2[0]);
  H.check('заблокированы 2 места: одно для сотрудника, оба до даты', r.b && r.b.length === 2 && r.b[0].p && r.b[0].p.emp === '772001' && !r.b[1].p && r.b.every((x) => x.to === to) && /для Сменщиков Ждан/.test(r.t), JSON.stringify(r.b));
  const n1 = await p.evaluate(() => DB.people.length);
  await p.evaluate((k) => { openRoom(k, 'in'); $('#fn').value = 'Чужой'; $('#fu').value = 'Человек'; $('#fe').value = '772002'; doIn(k); }, K2[0]); await H.settle(p, 300);
  H.check('другого человека не заселяет', await p.evaluate((n) => DB.people.length === n && /нельзя заселить/.test($('#toast').textContent), n1));
  await p.evaluate((k) => openRoom(k, 'res'), K2[0]); await H.settle(p, 150);
  await p.evaluate(() => [...document.querySelectorAll('#md .blk-bar button')].find((x) => x.textContent === 'Заселить').click()); await H.settle(p, 200);
  r = await p.evaluate(() => ({ e: $('#fe').value, u: $('#fu').value, warn: /Место держится для/.test($('#md').textContent) }));
  H.check('«Заселить» у блокировки — форма с данными сотрудника', r.e === '772001' && r.u === 'Сменщиков' && r.warn, JSON.stringify(r));
  await p.evaluate((k) => doIn(k), K2[0]); await H.settle(p, 400);
  r = await p.evaluate((k) => ({ k: (DB.people.find((x) => x.emp === '772001') || {}).key, b: DB.rooms[k].blk, h: JSON.stringify(DB.hist).includes('для кого держали место') }), K2[0]);
  H.check('сотрудник заселён, его блокировка снята, вторая осталась', r.k === K2[0] && r.b && r.b.length === 1 && !r.b[0].p && r.h, JSON.stringify(r));
  await p.evaluate((k) => openRoom(k, 'res'), K2[2]); await H.settle(p, 150);
  H.check('в пустой комнате — «Заблокировать место» и «Заблокировать 2 места»', await p.evaluate(() => { const T = [...document.querySelectorAll('#md .blk-bar button')].map((x) => x.textContent); return T.includes('Заблокировать место') && T.includes('Заблокировать 2 места'); }));
  await p.evaluate(() => [...document.querySelectorAll('#md .blk-bar button')].find((x) => x.textContent === 'Заблокировать 2 места').click()); await H.settle(p, 150);
  H.check('«Заблокировать 2 места» — в окне выбрано 2', await p.evaluate(() => $('#bl-n2').value === '2'));
  await H.dlg(p, true); await H.settle(p, 300);
  r = await p.evaluate((k) => ({ n: uiBlk(DB.rooms[k]), f: freeAt(k, today(), today()) }), K2[2]);
  H.check('вся комната заблокирована', r.n === 2 && r.f === 0, JSON.stringify(r));
  await p.evaluate((k) => { DB.rooms[k].blk = [{ r: '', p: { name: 'Энкл', sur: 'Держимов', emp: '772100', comp: '' } }]; save(); }, K2[1]);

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

  await e.evaluate(() => { mut(() => DB.enc.push({ id: 9402, n: 2, type: 'in', date: uiOpDay(), name: 'Энкл', sur: 'Держимов', emp: '772100', comp: 'ТОО Тест' })); }); await H.settle(e, 200);
  H.check('Enclosement: в строке видно, что для него держат место', await e.evaluate((k) => document.body.textContent.includes('место держится для него') && document.body.textContent.includes(k.replace('|', '-')), K2[1]));
  await e.evaluate(() => arrive(9402)); await H.settle(e, 300);
  H.check('«Приехал» — сразу окно заселения в комнату, где держат место', await e.evaluate((k) => !!document.querySelector('#ar-cmt') && document.querySelector('.pkb').textContent.includes(k.replace('|', '-')), K2[1]));
  await e.evaluate(() => [...document.querySelectorAll('.pkb button')].find((x) => /Заселить/.test(x.textContent)).click()); await H.settle(e, 300);
  r = await e.evaluate((k) => ({ k: (DB.people.find((q) => q.emp === '772100') || {}).key, b: DB.rooms[k].blk }), K2[1]);
  H.check('Enclosement заселил его, блокировка снята', r.k === K2[1] && !r.b, JSON.stringify(r));

  H.check('нет ошибок JS', errs.length === 0 && C.errors.length === 0, errs.concat(C.errors).join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
