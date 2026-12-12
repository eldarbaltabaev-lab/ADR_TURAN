// Закрытие рабочего дня: просмотр, отмена, предупреждение о неотмеченных, два компьютера одновременно,
// переход Enclosement (только у тех, кто смотрел текущий день), история закрытий ≤ 30, новый день у заселений.
const H = require('./harness');
const { check, metric, section, settle } = H;
const S2 = (p) => settle(p, 120);
const dls = (ctx) => { const L = []; ctx.on('page', (pg) => pg.on('download', (d) => L.push(d.suggestedFilename()))); ctx.pages().forEach((pg) => pg.on('download', (d) => L.push(d.suggestedFilename()))); return L; };
(async () => {
  H.makePages(); const b = await H.launch(); const srv = new H.Server();
  const A = await H.computer(b, srv, 'A'), B = await H.computer(b, srv, 'B'), V = await H.computer(b, srv, 'V'), E = await H.computer(b, srv, 'E');
  const a = await H.open(A, 'kerege', 'index', 'data');
  await H.importFile(a, 'importXlsx', 'kerege.xlsx'); await a.waitForFunction(() => DB.people.length > 0, null, { timeout: 25000 }); await S2(a);
  await a.evaluate(() => { DB.roles = { 'admin@test.kz': { role: 'editor', name: 'Админ' }, 'b@test.kz': { role: 'editor', name: 'Второй' }, 'viewer@test.kz': { role: 'viewer', name: 'Смотритель' } }; save(); }); await S2(a);
  const bq = await H.open(B, 'kerege', 'index', 'dashboard', 'b@test.kz'); await S2(bq);
  const v = await H.open(V, 'kerege', 'index', 'dashboard', 'viewer@test.kz'); await S2(v);
  const D = await a.evaluate(() => today());
  const N = await a.evaluate(() => uiAddDays(today(), 1));
  const eCur = await H.open(E, 'kerege', 'enclosement'); await S2(eCur);
  const ePast = await H.open(E, 'kerege', 'enclosement'); await S2(ePast);
  await ePast.evaluate(() => { S.date = uiAddDays(S.date, -3); render(); });
  const pastD = await ePast.evaluate(() => S.date);
  // записи дня: 2 прибытия и 1 отправление, не отмечены
  await eCur.evaluate(() => { for (const [t, n] of [['in', 'Первый'], ['in', 'Второй'], ['out', 'Третий']]) { openAdd(); $('#ft').value = t; $('#fn').value = n; $('#fu').value = 'Неотмеченный'; addEvM(); } });
  await S2(eCur); await a.waitForFunction(() => (DB.enc || []).length >= 3, null, { timeout: 4000 }).catch(() => {});

  section('Закрытие отчёта: права и отмена', 'kerege');
  const vBtn = await v.evaluate(() => { go('dashboard'); return !!document.querySelector('[onclick="closeReport()"]') && getComputedStyle(document.querySelector('[onclick="closeReport()"]')).display !== 'none'; });
  await v.evaluate(() => { closeReport(); }); await v.waitForTimeout(200);
  check('Режим просмотра: закрыть отчёт нельзя (сообщение, день не меняется)', (await v.evaluate(() => today())) === D && /просмотра/.test(await v.evaluate(() => $('#toast').textContent)), `кнопка ${vBtn ? 'видна' : 'скрыта'}; ${await v.evaluate(() => $('#toast').textContent)}`);
  const La = dls(A);
  await a.evaluate(() => { go('dashboard'); });
  await a.click('[onclick="closeReport()"]');
  const t1 = await H.dlg(a, false);
  check('Окно подтверждения: какие файлы скачаются и какой день станет рабочим', t1.includes(D.split('-').reverse().join('.')) && t1.includes(N.split('-').reverse().join('.')) && /ADR/.test(t1) && /Enclosement/.test(t1), t1.slice(0, 160));
  check('В окне предупреждение: не отмечены 2 прибытия и 1 отправление', /прибытий: 2/.test(t1) && /отправлений: 1/.test(t1), (t1.match(/Не отмечены[^.]*/) || [''])[0].slice(0, 100));
  await a.waitForTimeout(300);
  check('«Отмена»: рабочий день не изменился, файлы не скачаны', (await a.evaluate(() => today())) === D && !La.length, La);

  section('Закрытие отчёта: два компьютера нажимают одновременно', 'kerege');
  const Lb = dls(B);
  await a.evaluate(() => { closeReport(); }); await bq.evaluate(() => { closeReport(); });
  await a.waitForSelector('#uidlg button[data-v="1"]'); await bq.waitForSelector('#uidlg button[data-v="1"]');
  await Promise.all([a.click('#uidlg button[data-v="1"]'), bq.click('#uidlg button[data-v="1"]')]);
  await a.waitForTimeout(2500); await S2(a); await S2(bq); await a.waitForTimeout(800);
  const dA = await a.evaluate(() => today()), dB = await bq.evaluate(() => today()), cloud = (srv.tbl('kerege_kv').get('repDay') || {}).data?.v;
  check(`Оба нажали «Закрыть»: рабочий день стал ${N} (ровно +1 день, а не +2)`, dA === N && dB === N && cloud && cloud.d === N, `A ${dA}, B ${dB}, облако ${cloud && cloud.d}`);
  check('У каждого скачались ADR и Enclosement за закрытый день', La.filter((f) => f.startsWith(D.split('-').reverse().join('_'))).length === 2 && Lb.filter((f) => f.startsWith(D.split('-').reverse().join('_'))).length === 2, `A: ${La.join(', ')}; B: ${Lb.join(', ')}`);
  check('Время закрытия дня запомнено', !!(cloud && cloud.closed && cloud.closed[D]), cloud && cloud.closed && cloud.closed[D]);
  const vv = await v.waitForFunction((N) => today() === N, N, { timeout: 4000 }).then(() => true).catch(() => false);
  check('Режим просмотра: рабочий день сменился и у смотрителя', vv);

  section('Закрытие отчёта: Enclosement на других вкладках', 'kerege');
  const ec = await eCur.waitForFunction((N) => S.date === N, N, { timeout: 4000 }).then(() => true).catch(() => false);
  check('Вкладка Enclosement, открытая на текущем дне, перешла на новый день', ec, await eCur.evaluate(() => S.date));
  check('Вкладка Enclosement, где смотрели прошлую дату, осталась на ней', (await ePast.evaluate(() => S.date)) === pastD, `${await ePast.evaluate(() => S.date)} (смотрели ${pastD})`);
  const shown = await eCur.evaluate(() => $('#main').innerText.includes('Неотмеченный'));
  check('Неотмеченные записи прошлого дня не переносятся на новый день сами', !shown);

  section('Закрытие отчёта: после закрытия', 'kerege');
  const inD = await a.evaluate(() => { const k = Object.keys(DB.rooms).find((k) => !DB.people.some((p) => p.key === k)); DB.people.push({ id: newId(), key: k, name: 'Новый', sur: 'День', in: today(), out: uiAddDays(today(), 5), at: new Date().toISOString() }); save(); return DB.people[DB.people.length - 1].in; });
  check('Заселение после закрытия получает дату нового рабочего дня', inD === N, inD);
  await a.evaluate(() => { const c = {}; for (let i = 1; i <= 35; i++) c['2026-0' + (1 + (i % 9)) + '-' + String(i % 28 + 1).padStart(2, '0')] = new Date().toISOString(); DB.repDay = { ...DB.repDay, closed: { ...c, ...DB.repDay.closed } }; save(); });
  await a.evaluate(() => { closeReport(); }); let rt = await H.dlg(a, true); await a.waitForTimeout(300);
  check('Повторное нажатие «Закрыть отчёт» в тот же день — отказ, рабочий день не уходит вперёд', /уже закрыт/.test(rt) && (await a.evaluate(() => today())) === N, rt.slice(0, 120));
  await a.clock.setFixedTime(new Date(N + 'T16:00:00'));                       // наступил следующий день — закрыть можно
  await a.evaluate(() => { closeReport(); }); await H.dlg(a, true); await a.waitForTimeout(2500); await S2(a);
  const rd = await a.evaluate(() => DB.repDay);
  check('История закрытий хранит последние 30 дней (не растёт бесконечно)', Object.keys(rd.closed).length <= 30, Object.keys(rd.closed).length + ' записей');
  check(`Повторное закрытие: день ${N} → ${await a.evaluate((N) => uiAddDays(N, 1), N)}`, rd.d === (await a.evaluate((N) => uiAddDays(N, 1), N)), rd.d);
  check('Кто закрыл — записано (имя пользователя)', rd.by === 'Админ', rd.by);
  const hist = await a.evaluate(() => (DB.hist || []).filter((h) => h.a === 'Отчёт закрыт').length);
  check('Каждое закрытие записано в историю действий', hist >= 2, hist + ' записей');

  section('Закрытие отчёта: ошибки JavaScript', 'kerege');
  const errs = [A, B, V, E].flatMap((c) => c.errors);
  check('Нет ошибок JavaScript', !errs.length, errs.slice(0, 4));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`);
  await b.close(); process.exit(0);
})().catch((e) => { H.crash(e); console.error(e); process.exit(1); });
