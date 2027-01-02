// Заморозка отчётов (кабинет разработчика → «Управление»): пока проект не согласован, во всех городках нельзя
// закрыть отчёт и выгрузить отчёты ADR/Enclosement, рабочий день — по календарю. Разморозка — работа с сегодняшнего дня.
// Вымышленные данные.
const H = require('./harness');
const OWN = 'chief@test.kz';
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  const now = srv.now();
  srv.tbl('owner').set(OWN, { id: OWN, data: { name: 'Разработчик' }, updated_at: now });
  srv.tbl('admins').set('boss@test.kz', { id: 'boss@test.kz', data: { name: 'Админ' }, updated_at: now });
  srv.rpcs = { owner_server: () => ({}), owner_stats: () => ({}) };
  const C = await H.computer(b, srv, 'A');
  const p = await H.open(C, 'turan', 'index', 'dashboard', 'boss@test.kz');
  await H.seedTuran(p); await H.settle(p, 400);
  const cal = await p.evaluate(() => uiIso(new Date()));
  const old = await p.evaluate(() => uiAddDays(uiIso(new Date()), -3));
  await p.evaluate((d) => { DB.repDay = { d, closed: {} }; save(); go('dashboard'); }, old);
  await H.settle(p, 300);

  H.section('Отчёты работают (до заморозки)', 'turan');
  let t = await p.evaluate(() => [today(), !!document.querySelector('#main button[onclick="closeReport()"]'), uiFrozen()].join('|'));
  H.check('рабочий день из отчёта, кнопка «Закрыть отчёт» есть', t === old + '|true|false', t);

  H.section('Разработчик замораживает отчёты', 'turan');
  const E = await H.computer(b, srv, 'C');
  const o = await E.newPage(); o.on('pageerror', (e) => errs.push(e.message)); o.on('dialog', (d) => d.accept());
  await o.goto('http://localhost:8765/_t/owner.html'); await o.waitForFunction(() => window.__own);
  await o.evaluate((e) => __own.start(mockSb, e), OWN); await o.waitForFunction(() => OWN.at && !OWN.busy, null, { timeout: 30000 });
  await o.evaluate(() => ownTab('ctl'));
  t = await o.evaluate(() => document.querySelector('.own-frz').textContent.replace(/\s+/g, ' '));
  H.check('«Управление»: карточка «Заморозка отчётов», отчёты работают', /Заморозка отчётов/.test(t) && /Отчёты работают/.test(t) && /Заморозить отчёты/.test(t), t);
  await o.evaluate(() => ownFreeze(true)); await o.waitForTimeout(400);
  const F = srv.tbl('sys').get('freeze');
  H.check('в облаке sys.freeze: on, когда, кто', F && F.data.on === true && F.data.by === OWN && F.data.at, JSON.stringify(F && F.data));
  t = await o.evaluate(() => document.querySelector('.own-frz').textContent.replace(/\s+/g, ' '));
  H.check('карточка: «Отчёты заморожены» и кнопка «Разморозить и начать работу»', /Отчёты заморожены/.test(t) && /Разморозить и начать работу/.test(t), t);
  const hs = ['hist', 'permanent_hist', 'kerege_hist'].map((x) => [...srv.tbl(x).values()].some((r) => /Отчёты заморожены/.test(JSON.stringify(r.data))));
  H.check('запись «Отчёты заморожены» в истории всех трёх городков', hs.every(Boolean), JSON.stringify(hs));
  await o.evaluate(() => { OWN.tab = 'ov'; ownRun(); }); await o.waitForFunction(() => OWN.at && !OWN.busy);
  t = await o.evaluate(() => document.querySelector('#main').textContent.replace(/\s+/g, ' '));
  H.check('«Обзор»: напоминание «Отчёты заморожены», без «отчёт не закрывают»', /Отчёты заморожены с/.test(t) && !/Отчёт дня не закрывают/.test(t));

  H.section('На сайте отчёты заморожены', 'turan');
  await p.evaluate(() => sbNotice()); await H.settle(p, 300);
  t = await p.evaluate(() => [uiFrozen(), today(), !!document.querySelector('#main button[onclick="closeReport()"]'), /Отчёты заморожены/.test(document.querySelector('#main .daybar').textContent)].join('|'));
  H.check('рабочий день — по календарю, «Закрыть отчёт» скрыта, плашка «Отчёты заморожены»', t === 'true|' + cal + '|false|true', t);
  H.check('состояние запомнено на компьютере (на случай входа без связи)', await p.evaluate(() => JSON.parse(localStorage.getItem('adr-freeze')).on === true));
  let dl = 0; p.on('download', () => dl++);
  p.evaluate(() => closeReport()); t = await H.dlg(p);
  H.check('«Закрыть отчёт» — объяснение, рабочий день не меняется', /Отчёты заморожены/.test(t) && /Закрытие отчёта/.test(t) && (await p.evaluate(() => DB.repDay.d)) === old, t);
  p.evaluate(() => exportDashboard()); t = await H.dlg(p);
  p.evaluate(() => report()); const t2 = await H.dlg(p); await p.waitForTimeout(300);
  H.check('выгрузка ADR (дашборд и «Данные») — объяснение, файлов нет', /Выгрузка отчёта ADR/.test(t) && /Выгрузка отчёта ADR/.test(t2) && dl === 0, t + ' | dl=' + dl);
  const q = await H.open(C, 'turan', 'enclosement');
  await H.settle(q, 300);
  q.evaluate(() => report()); t = await H.dlg(q);
  H.check('Enclosement: «Отчёт за день» — объяснение', /Отчёт Enclosement/.test(t), t);
  H.check('Enclosement: рабочий день по календарю', (await q.evaluate(() => today())) === cal);

  H.section('Разморозка: работа с сегодняшнего дня', 'turan');
  await o.evaluate(() => { OWN.tab = 'ctl'; ownRun(); }); await o.waitForFunction(() => OWN.at && !OWN.busy);
  await o.evaluate(() => ownFreeze(false)); await o.waitForTimeout(400);
  const G = srv.tbl('sys').get('freeze').data;
  H.check('в облаке: on=false, d — сегодня', G.on === false && G.d === cal, JSON.stringify(G));
  t = await o.evaluate(() => document.querySelector('.own-frz').textContent.replace(/\s+/g, ' '));
  H.check('карточка: «Отчёты работают», кнопка «Заморозить отчёты»', /Отчёты работают/.test(t) && /Заморозить отчёты/.test(t), t);
  await p.evaluate(() => sbNotice()); await H.settle(p, 300);
  t = await p.evaluate(() => [uiFrozen(), today(), !!document.querySelector('#main button[onclick="closeReport()"]')].join('|'));
  H.check('на сайте: рабочий день — сегодня (старый день отчёта не мешает), «Закрыть отчёт» снова есть', t === 'false|' + cal + '|true', t);
  H.check('выгрузка ADR снова доступна', await p.evaluate(() => uiFrozenStop('x') === false));

  H.check('нет ошибок JS', errs.length === 0 && C.errors.length === 0 && E.errors.length === 0, errs.concat(C.errors, E.errors).join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
