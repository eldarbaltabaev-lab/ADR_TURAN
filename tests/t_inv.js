// Инвентаризация ключей — страница ADR: вход общий с сайтом, городок по учётной записи, «просмотр» не видит номера замков,
// подсчёт и отправка, два компьютера, выдача ключа в ADR, работа без связи, учёт, задания, перенос из старого сайта.
// Все данные вымышленные.
const H = require('./harness');
const ADM = 'boss@test.kz', ED = 'ed@test.kz', ED2 = 'ed2@test.kz', KG = 'kg@test.kz', VW = 'vw@test.kz';
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  const now = srv.now(), P = { turan: '', permanent: 'permanent_', kerege: 'kerege_' };
  srv.tbl('admins').set(ADM, { id: ADM, data: { name: 'Админ' }, updated_at: now });
  const role = { '': { [ED]: { role: 'editor', name: 'Первый' }, [ED2]: { role: 'editor', name: 'Второй' }, [VW]: { role: 'viewer', name: 'Смотрящий' } }, permanent_: { 'pm@test.kz': { role: 'editor' } }, kerege_: { [KG]: { role: 'editor', name: 'Кереге' } } };
  Object.entries(role).forEach(([p, v]) => srv.tbl(p + 'kv').set('roles', { id: 'roles', data: { v }, updated_at: now }));
  const who = new Map();                                              // компьютер → почта (в базе это делает пропуск входа)
  srv.rpcs = { camp_is_viewer: (pg, a) => { const e = who.get(pg.context()); return e !== ADM && (role[a.prefix][e] || {}).role !== 'editor'; }, session_ok: () => true };
  const comp = async (name, email, vp) => { const C = await H.computer(b, srv, name, vp); who.set(C, email); return C; };
  const inv = async (C, camp) => { const p = await H.open(C, camp, 'inventory', '', who.get(C)); return p; };
  const ready = (p) => p.waitForFunction(() => window.__inv && __inv.S && !/Загрузка/.test(document.querySelector('#sy').textContent) && document.querySelector('#nav button, .card'));
  const saved = async (p) => { await p.waitForTimeout(100); await p.waitForFunction(() => !__inv.busy()); };
  const c = (p, id) => p.evaluate((id) => (__inv.S.c[id] || []).join(), id);
  const act = (p, a) => p.evaluate((a) => document.querySelector(`[data-a="${a}"]`).click(), a);
  const go = (p, v) => p.evaluate((v) => document.querySelector(`#nav [data-v="${v}"]`).click(), v);
  const T = srv.tbl('inv');
  const shot = async (p, n) => { if (process.env.SHOT) { await p.waitForTimeout(1300); await p.screenshot({ path: process.env.SHOT + '/inv_' + n + '.png' }); } };

  H.section('Вход общий с сайтом', 'turan');
  const A = await comp('A', ADM), s1 = await H.open(A, 'turan', 'index', 'dashboard', ADM);
  await H.seedTuran(s1, ['A1', 'B1']); await H.settle(s1);
  let t = await s1.evaluate(() => { const b = document.querySelector('#side nav button[data-p="inv"]'); return b ? b.textContent.trim() : ''; });
  H.check('в меню сайта есть «Инвентаризация ключей»', /Инвентаризация ключей/.test(t), t);
  let a = await inv(A, 'turan'); await ready(a);
  H.check('страница открылась без второго входа', await a.evaluate(() => !document.querySelector('#sb-login')));
  t = await a.textContent('#main');
  H.check('пустой городок: перенести или начать по комнатам ADR', /пока нет/.test(t) && /по комнатам ADR \(72\)/.test(t), t.slice(0, 200));
  await act(a, 'addrooms'); await saved(a);
  H.check('комнаты взяты из ADR и отправлены в облако', T.get('base') && T.get('base').data.blocks.length === 2 && [...T.keys()].filter((k) => k.startsWith('r:')).length === 72, [...T.keys()].length);

  H.section('До первой инвентаризации', 'turan');
  const g0 = await s1.evaluate(() => DB.people.filter((p) => p.key === 'A1|101').length);
  await a.waitForFunction((n) => String(__inv.S.c['A1-101']) === [n, 0, 1, 1].join(), g0); await saved(a);
  H.check('горничные и аварийный — по 1, гости — по проживанию ADR, ничего не нажимали', String(T.get('r:A1-101').data.c) === [g0, 0, 1, 1].join(), T.get('r:A1-101').data.c);
  await s1.evaluate(() => { for (let i = 0; i < 2; i++) DB.people.push({ id: newId(), key: 'A1|108', name: 'Novyi', sur: 'Zhilec' + i, emp: '9' + i, in: today() }); save(); }); await H.settle(s1);
  const g8 = await s1.evaluate(() => DB.people.filter((p) => p.key === 'A1|108').length);
  await a.waitForFunction((n) => __inv.S.c['A1-108'][0] === n, g8); await saved(a);
  H.check('после импорта/заселения в ADR гости записались сами', T.get('r:A1-108').data.c[0] === g8, g8);
  t = await a.evaluate(() => { document.querySelector('#nav [data-v="data"]').click(); const x = document.querySelector('#main').textContent; document.querySelector('#nav [data-v="home"]').click(); return x + document.querySelector('#main').textContent; });
  H.check('«Файл проживания» убран', !/Файл проживания/i.test(t) && await a.evaluate(() => !document.querySelector('[data-a="adr"], #adr')));

  H.section('Доступ по учётной записи', 'kerege');
  const V = await comp('V', VW), v = await inv(V, 'turan'); await v.waitForFunction(() => /только просмотр/.test(document.querySelector('#main').textContent));
  H.check('«просмотр»: данные не показаны, написано почему', await v.evaluate(() => !__inv.S || !Object.keys(__inv.S.c).length));
  H.check('«просмотр»: на сайте пункта меню нет', await (await H.open(V, 'turan', 'index', 'dashboard', VW)).evaluate(() => getComputedStyle(document.querySelector('#side nav button[data-p="inv"]')).display === 'none'));
  const K = await comp('K', KG), k = await K.newPage(); let went = '';
  await k.route(/inventory\.html\?camp=kerege$/, (r) => { went = r.request().url(); r.fulfill({ body: 'ok', contentType: 'text/html' }); });
  await k.goto('http://localhost:8765/_t/turan_inventory.html?camp=turan'); await k.waitForFunction(() => window.__sbTest);
  await k.evaluate(() => CAMP_STORE.ready); k.evaluate(async (e) => { __sbTest.setClient(mockSb); __sbTest.setEmail(e); await __sbTest.boot(true); }, KG).catch(() => {});
  await k.waitForURL(/camp=kerege/);
  H.check('учётная запись Кереге с адреса Турана попадает в Кереге', true, k.url().split('/').pop());

  H.section('Отдельная вкладка браузера', 'turan');
  const [w1] = await Promise.all([A.waitForEvent('page'), s1.evaluate(() => { window.MARK = 1; uiNav('inv'); })]); await w1.waitForFunction(() => window.__inv && document.querySelector('#side nav'));
  H.check('инвентаризация открылась рядом, «Проживание» осталось открытым', /inventory\.html\?camp=turan/.test(w1.url()) && /turan_index/.test(s1.url()), w1.url());
  await w1.evaluate(() => { window.MARK = 7; }); const nT = A.pages().length;
  await w1.evaluate(() => uiNav('book')); await s1.waitForFunction(() => location.hash === '#book');
  H.check('из инвентаризации «Брони» открываются в прежней вкладке без перезагрузки', await s1.evaluate(() => window.MARK === 1 && S.page === 'book') && A.pages().length === nT);
  await s1.evaluate(() => uiNav('inv')); await w1.waitForTimeout(500);
  H.check('повторное нажатие — та же вкладка, без перезагрузки', await w1.evaluate(() => window.MARK === 7) && A.pages().length === nT);
  await A.route('**/_t/enclosement.html', (r) => r.fulfill({ path: `${H.REPO}/_t/turan_enclosement.html`, contentType: 'text/html' }));
  const [w2] = await Promise.all([A.waitForEvent('page'), s1.evaluate(() => uiNav('enc'))]); await w2.waitForURL(/enclosement\.html/); await w2.waitForFunction(() => document.body && document.body.dataset.page === 'enc' && window.uiNav);
  await w2.evaluate(() => { window.MARK = 9; }); const nE = A.pages().length; await s1.evaluate(() => uiNav('enc')); await w2.waitForTimeout(500);
  H.check('Enclosement — так же: своя вкладка, повторно без перезагрузки', await w2.evaluate(() => window.MARK === 9) && A.pages().length === nE, w2.url());
  await w2.close();
  await w1.close();

  H.section('Подсчёт и два компьютера', 'turan');
  const B = await comp('B', ED), e1 = await inv(B, 'turan'); await ready(e1);
  const C2 = await comp('C', ED2), e2 = await inv(C2, 'turan'); await ready(e2);
  H.check('«Контроль» — только у администратора', await a.evaluate(() => !!document.querySelector('#nav [data-v="adm"]')) && await e1.evaluate(() => !document.querySelector('#nav [data-v="adm"]')) && await e2.evaluate(() => !document.querySelector('#nav [data-v="adm"]')));
  H.check('городок открыт сразу, выбора городков нет', await e1.evaluate(() => document.querySelector('#camps').hidden));
  H.check('у администратора — выбор из трёх городков', await a.evaluate(() => !document.querySelector('#camps').hidden && document.querySelector('#camps').options.length === 3));
  await act(e1, 'start'); await saved(e1); await e2.waitForFunction(() => __inv.S.ses);
  H.check('начатая инвентаризация видна на втором компьютере', true);
  const block = (p, id) => p.evaluate((id) => { document.querySelector('#nav [data-v="home"]').click(); document.querySelector(`.bc[data-go="${id}"]`).click(); }, id);
  await block(e1, 'A1'); await block(e2, 'A1');
  const type = async (p, id, i, n) => { const s = `[data-q="${id}|${i}"]`; await p.click(s); await p.fill(s, String(n)); };
  await type(e1, 'A1-101', 1, 3); await type(e2, 'A1-102', 1, 2); await saved(e1); await saved(e2); await e1.waitForTimeout(600);
  H.check('разные комнаты: у обоих обе правки', (await c(e1, 'A1-102')).split(',')[1] === '2' && (await c(e2, 'A1-101')).split(',')[1] === '3', [await c(e1, 'A1-102'), await c(e2, 'A1-101')].join(' | '));
  await Promise.all([type(e1, 'A1-103', 1, 4), type(e2, 'A1-103', 2, 1)]); await saved(e1); await saved(e2); await e1.waitForTimeout(1200); await saved(e1); await saved(e2);
  t = [T.get('r:A1-103').data.c, await c(e1, 'A1-103'), await c(e2, 'A1-103')].map(String);
  H.check('одна комната одновременно, разные поля: обе правки целы везде', t[0].split(',').slice(1, 3).join() === '4,1' && t[0] === t[1] && t[0] === t[2], t.join(' | '));
  await e1.click('.top'); await shot(e1, 'block');
  await e1.click('[data-q="A1-106|1"]'); await e1.keyboard.press('1');
  H.check('курсор: после цифры на ресепшн — в следующую комнату, минуя гостя, горничных и аварийный', await e1.evaluate(() => { const x = document.activeElement; return (x.dataset.bn || x.dataset.c || x.dataset.q || '').split('|')[0] === 'A1-107' && !x.dataset.q; }), await e1.evaluate(() => JSON.stringify(document.activeElement.dataset)));
  // марка и номер замка
  await e1.fill('[data-bn="A1-101"]', '1'); await e1.waitForTimeout(100); await e1.fill('[data-c="A1-101"]', 'TST-77'); await saved(e1); await e2.waitForFunction(() => (__inv.S.m['A1-101'] || {}).code === 'TST-77');
  H.check('марка и номер замка сохранены и дошли до второго', T.get('r:A1-101').data.code === 'TST-77' && T.get('r:A1-101').data.lock === 'KALE', JSON.stringify(T.get('r:A1-101').data));
  H.check('номера замков не попадают в обычную базу сайта на компьютере', await s1.evaluate(() => !JSON.stringify(DB).includes('TST-77') && !String(CAMP_STORE.get(CAMP.ls)).includes('TST-77')));

  H.section('Ключ выдан в ADR', 'turan');
  const w = (await c(e1, 'A1-101')).split(',').map(Number);
  await s1.evaluate(() => { DB.keys = DB.keys || []; DB.keys.push({ id: 'ky1', what: 'A1-101', rk: 'A1|101', n: 1, name: 'Тест', sur: 'Тестов', at: new Date().toISOString() }); save(); }); await H.settle(s1);
  await e1.waitForFunction((x) => __inv.S.c['A1-101'][1] === x, w[1] - 1); await e1.waitForTimeout(1500); await saved(e1); await saved(e2);
  t = await c(e1, 'A1-101');
  H.check('с ресепшн к гостю — сразу и один раз (открыто три страницы)', t.split(',')[1] == w[1] - 1 && t.split(',')[0] == w[0] + 1 && t === String(T.get('r:A1-101').data.c), w + ' → ' + t);
  await s1.evaluate(() => { DB.keys.find((r) => r.id === 'ky1').back = new Date().toISOString(); save(); }); await H.settle(s1);
  await e1.waitForFunction((x) => __inv.S.c['A1-101'][1] === x, w[1]); await e1.waitForTimeout(1500); await saved(e1);
  H.check('возврат — обратно на ресепшн', (await c(e1, 'A1-101')) === w.join() && String(T.get('r:A1-101').data.c) === w.join(), await c(e1, 'A1-101'));

  H.section('Без связи', 'turan');
  srv.offline.add(B); await type(e1, 'A1-105', 1, 5); await e1.waitForFunction(() => /Не сохранено/.test(document.querySelector('#sy').textContent), null, { timeout: 5000 });
  H.check('об отсутствии связи написано сразу', true, await e1.textContent('#sy'));
  H.check('в облаке правки нет, она лежит на компьютере', T.get('r:A1-105').data.c[1] !== 5 && await e1.evaluate(() => /A1-105/.test(localStorage.getItem('adr_inv_pend_turan') || '')));
  await e1.close(); srv.offline.delete(B);
  const e3 = await inv(B, 'turan'); await ready(e3); await e3.waitForFunction(() => __inv.S.c['A1-105'][1] === 5); await e3.waitForTimeout(900); await saved(e3);
  H.check('вкладку закрыли без связи — после входа правка отправлена', T.get('r:A1-105').data.c[1] === 5);

  H.section('Завершение, история, учёт, задания', 'turan');
  await act(e3, 'finish'); await saved(e3);
  t = [...T.values()].filter((r) => r.id.startsWith('h:'));
  H.check('завершено: снимок в истории, инвентаризация закрыта', t.length === 1 && t[0].data.snap['A1-105'][1] === 5 && !(T.get('ses') || { data: {} }).data.v, t.length);
  await go(e3, 'reg'); await e3.fill('#lsr', 'A1-105'); await e3.selectOption('#lsk', '1'); await e3.fill('#lsq', '1'); await act(e3, 'lostadd'); await saved(e3);
  t = [...T.values()].filter((r) => r.id.startsWith('l:'));
  H.check('утеря записана', t.length === 1 && t[0].data.room === 'A1-105', JSON.stringify(t.map((x) => x.data)));
  await go(a, 'adm'); await a.selectOption('#nc', 'turan'); await a.fill('#nt', '<img src=x onerror=window.XSS=1>Проверить блок'); await act(a, 'sendnote');
  await e3.waitForFunction(() => /Проверить блок/.test(document.querySelector('#main').textContent), null, { timeout: 4000 }).catch(() => {});
  t = await e3.textContent('#main');
  H.check('задание администратора пришло в городок сразу, текст безопасен', /Проверить блок/.test(t) && !(await e3.evaluate(() => window.XSS)), t.slice(0, 120));
  await shot(a, 'adm'); await go(e3, 'home'); await shot(e3, 'home');
  H.check('журнал: кто и что менял', [...T.values()].some((r) => r.id.startsWith('g:')) || (await e3.evaluate(() => invFlush()), [...T.values()].some((r) => r.id.startsWith('g:'))));
  for (const x of ['issues', 'hist', 'reg', 'br', 'data', 'all']) { await go(e3, x); await e3.waitForTimeout(80); await shot(e3, x); }
  H.check('все разделы открываются', !B.errors.length, B.errors.join(' | '));

  H.section('Перенос из старого сайта', 'all');
  const old = (pre, n) => ({ D: [{ id: pre, rooms: Array.from({ length: n }, (_, i) => ({ n: 101 + i, name: i ? '' : 'Склад <b>' })) }, { id: 'MF', mf: true, rooms: [{ n: 1, name: 'Щитовая' }] }],
    S: { c: Object.fromEntries(Array.from({ length: n }, (_, i) => [pre + '-' + (101 + i), [1, 2, 1, 1]])), m: { [pre + '-101']: { lock: 'KALE', code: 'OLD-1' } }, n: { [pre + '-102']: 'заметка' }, br: ['KALE'],
      hist: [{ id: 'h1', due: '2026-10-01', at: '2026-10-01T10:00:00Z', snap: { [pre + '-101']: [1, 1, 1, 1] }, m: {}, have: 4, exp: 5, un: 0, by: 'x', issues: [] }], lost: [{ id: 'l1', at: '2026-10-02', room: pre + '-101', kind: 1, qty: 1, why: 'Утерян' }], mv: [], ak: {}, ses: null },
    log: [{ t: '2026-10-01T10:00:00Z', u: 'u1', k: 'ses', x: 'Начата', r: '' }], notes: [] });
  const file = { kind: 'inv-move', at: '2026-12-01T00:00:00Z', camps: { turan: old('A1', 12), permanent: old('P1', 700), kerege: old('K1', 5) } };
  const put = (p, j, name = 'ключи_для_ADR.json') => p.setInputFiles('#mvf', { name, mimeType: 'application/json', buffer: Buffer.from(typeof j === 'string' ? j : JSON.stringify(j)) });
  await go(a, 'data'); await put(a, '{"kind":"x"}', 'other.json'); await a.waitForTimeout(300);
  H.check('чужой файл отклонён, данные на месте', /не выгрузка/.test(await a.textContent('#main')) && T.has('r:B1-101'));
  // данные уже есть — окно просит ввести слово; Playwright-обработчик стенда отвечает пусто → отмена
  await put(a, file); await a.waitForTimeout(600);
  H.check('поверх имеющихся данных — только после слова ЗАМЕНИТЬ', /Отменено/.test(await a.textContent('#main')) && T.has('r:B1-101') && !srv.tbl('permanent_inv').size);
  await a.evaluate(() => { window.prompt = () => 'заменить'; }); await put(a, file);
  await a.waitForFunction(() => /всё совпало/.test(document.querySelector('#main').textContent), null, { timeout: 15000 });
  t = await a.evaluate(() => [...document.querySelectorAll('#main table')].find((x) => /Сверка/.test(x.textContent)).innerText.replace(/\s+/g, ' '));
  await shot(a, 'move');
  H.check('три городка перенесены и сверены', (t.match(/всё совпало/g) || []).length === 3, t);
  H.check('строк в облаке: Перманент 701 комната, лишнего в Туране нет', [...srv.tbl('permanent_inv').keys()].filter((x) => x.startsWith('r:')).length === 701 && !T.has('r:B1-101') && T.get('r:A1-101').data.code === 'OLD-1');
  await e3.waitForFunction(() => __inv.R.length === 13); H.check('открытая у коллеги страница показала перенесённое сама', true);
  who.set(K, KG); const k2 = await inv(K, 'kerege'); await ready(k2);
  H.check('Кереге видит свои перенесённые данные', await k2.evaluate(() => CAMP.id === 'kerege' && __inv.S.m['K1-101'].code === 'OLD-1' && __inv.S.hist.length === 1));

  // лёгкий перенос: только блоки, комнаты и марки; блок MF — служебный, даже если файл этого не отметил
  const lite = old('P1', 3); lite.D[1] = { id: 'MF', rooms: [{ n: 1, name: 'Щитовая' }] }; Object.assign(lite.S, { c: { 'P1-101': [0, 0, 0, 0], 'MF-1': [0, 0, 0, 0] }, hist: [], lost: [], n: {} }); lite.S.m['P1-101'].code = '';
  await put(a, { ...file, camps: { permanent: lite } }); await a.waitForTimeout(1500);
  const PM = await comp('PM', 'pm@test.kz'), pm = await inv(PM, 'permanent'); await ready(pm); await pm.waitForTimeout(600); await saved(pm);
  H.check('перенесены только марки: в комнатах по умолчанию 0/0/1/1, в служебных 0, марка на месте', await pm.evaluate(() => String(__inv.S.c['P1-101']) === '0,0,1,1' && String(__inv.S.c['MF-1']) === '0,0,0,0' && __inv.S.m['P1-101'].lock === 'KALE' && __inv.D.find((b) => b.id === 'MF').mf), await pm.evaluate(() => JSON.stringify(__inv.S.c)));

  H.section('Скорость открытия', 'turan');
  srv.lat = 150; const t1 = Date.now(), sp = await inv(C2, 'turan'); await ready(sp); H.metric('страница открыта повторно (ответ сервера 150 мс)', Date.now() - t1, 'мс', 3000); srv.lat = 0;
  H.check('повторное открытие быстрее 3 секунд', Date.now() - t1 < 3000, Date.now() - t1 + ' мс'); await sp.close();

  H.section('Скрипт в базе не выполнен', 'turan');
  srv.missing.add('inv'); const m = await comp('M', ED), mp = await inv(m, 'turan'); await mp.waitForFunction(() => /v104\.sql/.test(document.querySelector('#main').textContent));
  H.check('написано, что выполнить; сайт работает', true); srv.missing.delete('inv');

  if (process.env.SHOT) {
    await a.evaluate(() => { document.documentElement.dataset.theme = 'dark'; localStorage.setItem('adr_theme', 'dark'); }); await go(a, 'home'); await shot(a, 'dark');
    const X = await comp('X', ED, { width: 390, height: 844 }), x = await inv(X, 'turan'); await ready(x); await shot(x, 'mob'); await x.evaluate(() => document.querySelector('.bc').click()); await shot(x, 'mob_block');
  }
  const E = [A, B, C2, V, K].flatMap((z) => z.errors).filter((x) => !/network error|Failed to load/.test(x));
  H.check('нет ошибок JS', E.length === 0, E.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
