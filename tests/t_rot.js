// Ожидаемый заезд по ротации: день выезда + дни отдыха (вымышленные данные)
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  H.section('Ожидаемый заезд по ротации', 'turan');
  const C1 = await H.computer(b, srv, 'A');
  const p = await H.open(C1, 'turan', 'index', 'dashboard', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  await H.seedTuran(p); await H.settle(p, 300);
  const T = await p.evaluate(() => today());
  // Ротацию 14-14 выбрали при заселении; выселили сегодня — ожидается через 14 дней
  await p.evaluate(() => {
    const k = Object.keys(DB.rooms)[0];
    DB.people.push({ id: 90001, key: k, name: 'Ерлан', sur: 'Ротационный', emp: '4141', comp: 'ТОО Вахта', dept: 'Бурение', in: today(), out: today() });
    staySet(DB, DB.people[DB.people.length - 1], { wk: 'day', rot: '14-14' });
    // выехал 3 дня назад с ротацией 7-7, только в архиве — ожидается через 4 дня
    DB.left = DB.left || []; DB.left.push({ id: 90002, key: k, name: 'Гульнар', sur: 'Архивная', emp: '', comp: 'ТОО Вахта', rot: '7-7', gone: new Date(Date.now() - 3 * 864e5).toISOString() });
    // живёт сейчас — не ожидается, хотя профиль с выездом есть
    DB.people.push({ id: 90003, key: Object.keys(DB.rooms)[1], name: 'Живущий', sur: 'Сейчас', emp: '4343', comp: 'ТОО Вахта', in: today(), out: today() });
    DB.prof = DB.prof || {}; DB.prof[uiRk({ emp: '4343' })] = { rot: '14-14', name: 'Живущий', sur: 'Сейчас', emp: '4343', left: '2026-01-01' };
    save();
  });
  await p.evaluate(() => outNow(90001)); await H.settle(p, 400);
  let t = await p.evaluate(() => { const r = DB.prof[uiRk({ emp: '4141' })]; return r && [r.rot, r.left].join('|'); });
  H.check('при выселении в профиле запомнены ротация и день выезда', t === '14-14|' + T, t);
  t = await p.evaluate(() => rotPlan().map((r) => [nm(r), r.d, r.n].join('/')).join(' ; '));
  const d14 = await p.evaluate(() => uiAddDays(today(), 14)), d4 = await p.evaluate(() => uiAddDays(today(), 4));
  H.check('план: Гульнар через 4 дня, Ерлан через 14, живущий не ожидается', t === `Гульнар Архивная/${d4}/4 ; Ерлан Ротационный/${d14}/14`, t);
  await p.evaluate(() => go('dashboard')); await H.settle(p, 300);
  H.check('дашборд не нагружен списком', await p.evaluate(() => !/Ожидаются по ротации/.test($('#main').textContent)));
  await p.evaluate(() => { S.outTab = ''; go('out'); }); await H.settle(p, 300);
  t = await p.evaluate(() => [...document.querySelectorAll('#main .dt-bar .pill')].map((b) => b.textContent + (b.classList.contains('on') ? '*' : '')).join('|'));
  H.check('«Выезды»: вкладки «Выезды» (открыта), «Заезды 2», «Готовность к заезду» и «Прогноз мест»', /^Выезды\d*\*\|Заезды2\|Готовность к заезду\|Прогноз мест/.test(t), t);
  await p.click('#main .dt-bar .pill >> nth=1'); await H.settle(p, 300);
  t = await p.evaluate(() => $('#main').textContent);
  H.check('вкладка «Заезды»: Гульнар через 4 дн., Ерлан через 14 дн.', /через 14 дн\./.test(t) && /через 4 дн\./.test(t) && !/Живущий/.test(t), t.slice(0, 300));
  await p.screenshot({ path: __dirname + '/out/Ротация.png' });
  await p.evaluate(() => { go('board'); }); await p.fill('#q', 'Ротационный'); await H.settle(p, 700);
  t = await p.evaluate(() => $('#main').textContent);
  H.check('поиск: «заезд … · через 14 дн.»', /Ерлан Ротационный/.test(t) && /через 14 дн\./.test(t), t.slice(0, 300));
  await p.fill('#q', ''); await H.settle(p, 200);
  // через 15 дней — уже просрочен
  t = await p.evaluate(() => { const r = rotPlan()[1]; return rotWhen(r.n - 15); });
  H.check('просроченный заезд: «ожидался 1 дн. назад»', t === 'ожидался 1 дн. назад', t);
  // повторный заезд убирает из плана
  await p.evaluate(() => { DB.people.push({ id: 90004, key: Object.keys(DB.rooms)[2], name: 'Ерлан', sur: 'Ротационный', emp: '4141', in: today(), out: today() }); });
  t = await p.evaluate(() => rotPlan().map((r) => nm(r)).join(','));
  H.check('заехал снова — в плане его больше нет', t === 'Гульнар Архивная', t);
  H.check('нет ошибок JS', errs.length === 0, errs.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
