// История изменений: всё, что происходит, и кто это сделал (несколько компьютеров, вкладки, просмотр, старая история)
const H = require('./harness');
const ROLES = { 'admin@test.kz': { role: 'editor', name: 'Эльдар' }, 'b@test.kz': { role: 'editor', name: 'Айгерим' }, 'view@test.kz': { role: 'viewer', name: 'Админ' } };
const hist = (p) => p.evaluate(() => uiHistFix(DB).map((h) => ({ ...h })));
(async () => {
  H.makePages();
  const b = await H.launch(); const srv = new H.Server(); const errs = [];
  const A = await H.computer(b, srv, 'A'), B = await H.computer(b, srv, 'B'), V = await H.computer(b, srv, 'V');
  const watch = (p, n) => p.on('pageerror', (e) => errs.push(n + ': ' + e.message));

  H.section('Кто менял: имя из «Пользователи и доступ»', 'permanent');
  const p = await H.open(A, 'permanent', 'index', 'data'); watch(p, 'A');
  await p.evaluate((R) => { DB.roles = R; save(); }, ROLES); await H.settle(p, 300);
  await H.importFile(p, 'importXlsx', 'permanent.xlsx'); await p.waitForFunction(() => DB.people.length > 0, null, { timeout: 20000 }); await H.settle(p, 500);
  let h = await hist(p);
  const imp = h.filter((x) => x.a === 'Импорт ADR');
  H.check('импорт ADR записан один раз, с файлом и числами', imp.length === 1 && /permanent\.xlsx: \d+ комнат, \d+ проживающих/.test(imp[0].d), imp.map((x) => x.d).join(' | '));
  H.check('у события есть автор — почта аккаунта', imp[0] && imp[0].u === 'admin@test.kz', imp[0] && imp[0].u);
  H.check('лишних «Изменение данных» при импорте нет', !h.some((x) => /Изменение данных/.test(x.a) && !/Пользователи и доступ/.test(x.d)), h.map((x) => x.a + ': ' + x.d.slice(0, 60)).join(' | '));
  H.check('изменение списка доступа тоже записано', h.some((x) => /Пользователи и доступ: добавлено/.test(x.d)));
  await p.evaluate(() => { S.dt = 'hist'; go('data'); });
  let txt = await p.innerText('#hist-l');
  H.check('в таблице истории «Кто» — имя (Эльдар) и почта', /Эльдар/.test(txt) && /admin@test\.kz/.test(txt), txt.slice(0, 200));

  H.section('Заселение, переселение, выселение, выезд, бронь — всё в истории', 'permanent');
  const n0 = (await hist(p)).length;
  const acts = await p.evaluate(async () => {
    const free = Object.keys(DB.rooms).filter((k) => !DB.people.some((x) => x.key === k));
    const P = DB.people.find((x) => x.out > today());
    const from = P.key;
    setOut(P.id, uiAddDays(P.out, 2));
    const okM = askMove(P, free[0]); await new Promise((r) => setTimeout(r, 300)); document.querySelector('#uidlg button[data-v="1"]')?.click(); await okM;
    const Q = DB.people.find((x) => x.id !== P.id);
    checkout(Q.id);
    await new Promise((r) => setTimeout(r, 150));          // следующее действие человека — отдельно
    // правка без своей записи в истории (например, комментарий жильца в карточке)
    const W = DB.people.find((x) => x.id !== P.id); W.cmt = 'проверка истории'; save();
    return { who: nm(P), from: kd(from), to: kd(free[0]), out: nm(Q), w: nm(W) };
  });
  await H.settle(p, 400);
  h = await hist(p);
  const top = h.slice(0, h.length - n0);
  const has = (a, re) => top.some((x) => x.a === a && re.test(x.d) && x.u === 'admin@test.kz');
  H.check('продление выезда записано', has('Дата выезда', new RegExp(acts.who.split(' ')[0])), top.map((x) => x.a + ': ' + x.d).join(' | ').slice(0, 400));
  H.check('переселение записано (откуда → куда)', has('Переселение', new RegExp(acts.from + ' → ' + acts.to)));
  H.check('выселение записано', has('Выселение', new RegExp(acts.out.split(' ')[0])));
  H.check('правка без своей записи — описана автоматически (что было → что стало)', top.some((x) => x.a === 'Изменение данных' && /комментарий: — → проверка истории/.test(x.d)), top.find((x) => x.a === 'Изменение данных')?.d);

  H.section('Два компьютера одновременно — ни одно событие не теряется', 'permanent');
  const q = await H.open(B, 'permanent', 'index', 'data', 'b@test.kz'); watch(q, 'B');
  await H.settle(q, 400);
  await Promise.all([p, q].map((x, i) => x.evaluate(async (i) => {
    for (let k = 0; k < 15; k++) { const P = DB.people[(k * 7 + i * 3) % DB.people.length]; P.cmt = `c${i}-${k}`; save(); await new Promise((r) => setTimeout(r, 40 + Math.random() * 60)); }
  }, i)));
  await H.settle(p, 500); await H.settle(q, 500); await p.waitForTimeout(1500); await H.settle(p, 300); await H.settle(q, 300);
  const cloud = srv.dump('permanent_hist');
  const hp = await hist(p), hq = await hist(q);
  const mk = (L, u) => L.filter((x) => x.u === u && /комментарий: .* → c\d-\d+/.test(x.d)).length;
  H.check('в облаке все события обоих (15 + 15) с авторами', mk(cloud, 'admin@test.kz') === 15 && mk(cloud, 'b@test.kz') === 15, `${mk(cloud, 'admin@test.kz')} + ${mk(cloud, 'b@test.kz')}`);
  H.check('компьютер A видит события B, B — события A', mk(hp, 'b@test.kz') === 15 && mk(hq, 'admin@test.kz') === 15, `A: ${mk(hp, 'b@test.kz')}, B: ${mk(hq, 'admin@test.kz')}`);
  H.check('у обоих одинаковая история', JSON.stringify(hp.map((x) => x.id).sort()) === JSON.stringify(hq.map((x) => x.id).sort()), hp.length + ' / ' + hq.length);
  await q.evaluate(() => { S.dt = 'hist'; go('data'); }); txt = await q.innerText('#hist-l');
  H.check('на втором компьютере видно, кто менял: Эльдар и Айгерим', /Эльдар/.test(txt) && /Айгерим/.test(txt));

  H.section('Enclosement рядом в том же браузере', 'permanent');
  const e = await H.open(A, 'permanent', 'enclosement'); watch(e, 'A-enc');
  await H.settle(e, 300);
  await e.evaluate(() => { openAdd(); $('#ft').value = 'in'; ['fn', 'fu', 'fe', 'fc'].forEach((i, k) => ($('#' + i).value = ['Test', 'Histov', '777001', 'KAL'][k])); });
  await e.evaluate(() => addEv());
  await H.settle(e, 500); await p.waitForTimeout(600);
  h = await hist(p);
  const ee = h.find((x) => /Test|Histov/.test(x.d));
  H.check('запись Enclosement сразу видна во вкладке «Проживание», с автором', !!ee && ee.u === 'admin@test.kz', ee ? ee.a + ': ' + ee.d : h.slice(0, 3).map((x) => x.a + ': ' + x.d).join(' | '));

  H.section('Только просмотр', 'permanent');
  const v = await H.open(V, 'permanent', 'index', 'data', 'view@test.kz'); watch(v, 'V');
  await H.settle(v, 400);
  const nv = (await hist(v)).length;
  await v.evaluate(() => { const P = DB.people[0]; P.out = '2030-01-01'; save(); });
  await H.settle(v, 300);
  H.check('попытка правки в просмотре в историю не попадает', (await hist(v)).length === nv);
  await v.evaluate(() => { const k = Object.keys(DB.rooms)[0]; openRoom(k, 'cm'); $('#cm-t').value = 'Не работает кондиционер'; cmAdd(k); });
  await H.settle(v, 400); await p.waitForTimeout(600);
  h = await hist(p);
  const cm = h.find((x) => x.a === 'Комментарий' && /кондиционер/.test(x.d));
  H.check('комментарий «только просмотра» записан, автор — Админ', !!cm && cm.u === 'view@test.kz', cm && cm.u);
  await p.evaluate(() => { S.dt = 'hist'; go('data'); }); txt = await p.innerText('#hist-l');
  H.check('в истории видно имя «Админ»', /Админ/.test(txt));

  H.section('Фильтры и выгрузка', 'permanent');
  const f = await p.evaluate(() => { HS.u = 'b@test.kz'; histDraw(); const a = histList().length, ok = histList().every((x) => x.u === 'b@test.kz'); HS.u = ''; HS.q = 'кондиционер'; histDraw(); const c = histList().length; HS.q = ''; histDraw(); return { a, ok, c }; });
  H.check('фильтр «Кто» показывает только события этого человека', f.a >= 15 && f.ok, JSON.stringify(f));
  H.check('поиск по тексту находит событие', f.c === 1, JSON.stringify(f));
  const dl = []; p.on('download', (d) => dl.push(d.suggestedFilename()));
  await p.evaluate(() => histXlsx()); await p.waitForTimeout(800);
  H.check('история скачивается в Excel', dl.some((n) => /History_/.test(n)), dl.join(','));

  H.section('Открытие страницы ничего не пишет в историю', 'permanent');
  const c0 = srv.dump('permanent_hist').length;
  const p2 = await H.open(A, 'permanent', 'index', 'dashboard'); watch(p2, 'A2');
  for (const pg of ['board', 'people', 'rating', 'data', 'dashboard']) await p2.evaluate((pg) => go(pg), pg);
  await H.settle(p2, 600); await p2.waitForTimeout(800);
  const e2 = await H.open(A, 'permanent', 'enclosement'); await H.settle(e2, 600);
  H.check('без действий новых событий нет', srv.dump('permanent_hist').length === c0, c0 + ' → ' + srv.dump('permanent_hist').length);
  await p2.close(); await e2.close();

  H.section('Старая история (до обновления) переносится', 'kerege');
  // в облаке — прежняя история одной записью kv, таблицы истории нет; потом таблицу создали
  srv.missing.add('kerege_hist');
  const old = [{ t: '09.12.2026, 10:15:00', a: 'Заселение', d: 'Иванов Иван → 1A-101' }, { t: '09.12.2026, 09:00:05', a: 'Импорт', d: '200 комнат' }];
  srv.tbl('kerege_kv').set('hist', { id: 'hist', data: { v: old }, updated_at: srv.now() });
  const k1 = await H.open(A, 'kerege', 'index', 'data'); watch(k1, 'K1');
  await H.settle(k1, 400);
  await k1.evaluate(() => { DB.roles = { 'admin@test.kz': { role: 'editor', name: 'Эльдар' }, 'b@test.kz': { role: 'editor', name: 'Айгерим' } }; Object.values(DB.rooms)[0] || (DB.rooms['1A|101'] = { key: '1A|101', b: '1A', n: 101 }); log('Проверка', 'без таблицы'); save(); });
  await H.settle(k1, 400);
  const kv = (srv.tbl('kerege_kv').get('hist') || {}).data;
  H.check('пока таблицы нет — история пишется как раньше (kv), с автором', kv && kv.v.some((x) => x.a === 'Проверка' && x.u === 'admin@test.kz'), kv && kv.v.length);
  // два компьютера пишут одновременно, таблицы истории ещё нет: события объединяются
  const kb = await H.open(B, 'kerege', 'index', 'data', 'b@test.kz'); watch(kb, 'KB'); await H.settle(kb, 400); await H.settle(k1, 300);
  await Promise.all([k1, kb].map((x, i) => x.evaluate(async (i) => { for (let k = 0; k < 6; k++) { log('Параллельно', `${i}-${k}`); save(); await new Promise((r) => setTimeout(r, 30 + Math.random() * 80)); } }, i)));
  for (let i = 0; i < 3; i++) { await H.settle(k1, 400); await H.settle(kb, 400); await k1.waitForTimeout(700); }
  const kv2 = ((srv.tbl('kerege_kv').get('hist') || {}).data || { v: [] }).v.filter((x) => x.a === 'Параллельно').length;
  H.check('без таблицы: одновременные события двух компьютеров объединяются (12 из 12)', kv2 === 12, kv2 + ' / A ' + await k1.evaluate(() => DB.hist.filter((x) => x.a === 'Параллельно').length) + ' / B ' + await kb.evaluate(() => DB.hist.filter((x) => x.a === 'Параллельно').length) + ' avail ' + await kb.evaluate(() => JSON.stringify(Object.keys(__sbTest.snap()))));
  await kb.close();
  await k1.close();
  srv.missing.delete('kerege_hist');
  const k2 = await H.open(A, 'kerege', 'index', 'data'); const k3 = await H.open(B, 'kerege', 'index', 'data', 'b@test.kz');
  watch(k2, 'K2'); watch(k3, 'K3');
  await H.settle(k2, 500); await H.settle(k3, 500); await k2.waitForTimeout(800); await H.settle(k2, 300); await H.settle(k3, 300);
  const kh = srv.dump('kerege_hist');
  const leg = kh.filter((x) => x.a === 'Заселение' && /Иванов/.test(x.d));
  H.check('после создания таблицы прежние события перенесены в неё, без повторов', leg.length === 1 && kh.some((x) => x.a === 'Проверка'), kh.map((x) => x.a).join(', '));
  H.check('время прежних событий сохранено', leg[0] && leg[0].at && new Date(leg[0].at).getDate() === 9, leg[0] && leg[0].at);
  await k2.evaluate(() => { S.dt = 'hist'; go('data'); }); txt = await k2.innerText('#hist-l');
  H.check('прежние события показаны (автор неизвестен — «—»)', /Иванов Иван/.test(txt), txt.slice(0, 160));

  H.section('Больше 2000 событий: на компьютере последние, остальное — из облака', 'kerege');
  const T0 = Date.parse('2026-11-01T00:00:00Z');
  for (let i = 0; i < 2600; i++) srv.tbl('kerege_hist').set('hx' + i, { id: 'hx' + i, data: { id: 'hx' + i, at: new Date(T0 + i * 60000).toISOString(), u: 'b@test.kz', a: 'Старое', d: 'событие ' + i }, updated_at: new Date(T0 + i * 60000).toISOString() });
  const C3 = await H.computer(b, srv, 'C');
  const k4 = await H.open(C3, 'kerege', 'index', 'data'); watch(k4, 'K4'); await H.settle(k4, 500);
  const loc = await k4.evaluate(() => DB.hist.length);
  H.check('на новом компьютере загружено не больше 2000 последних', loc <= 2010 && loc >= 1990, loc);
  await k4.evaluate(() => { S.dt = 'hist'; go('data'); });
  for (let i = 0; i < 4; i++) { await k4.evaluate(async () => { HS.n = 1e9; await histOlder(); }); }
  const all = await k4.evaluate(() => histAll().length);
  H.check('кнопка «Показать более ранние» догружает всё из облака', all >= 2600, all + ' из ' + srv.dump('kerege_hist').length);
  const s0 = await k4.evaluate(() => { const L = histAll(); return L.every((x, i) => !i || L[i - 1].at >= x.at); });
  H.check('события идут от новых к старым', s0);
  await k4.evaluate(() => { log('Новое', 'после загрузки'); save(); }); await H.settle(k4, 400);
  H.check('удалённые с компьютера старые события в облаке остались', srv.dump('kerege_hist').length >= 2600 + 1, srv.dump('kerege_hist').length);

  H.section('300 событий: архив в Excel и история заново', 'turan');
  const t1 = await H.open(A, 'turan', 'index', 'data'); watch(t1, 'T1'); await H.seedTuran(t1); await H.settle(t1, 400);
  const t2 = await H.open(B, 'turan', 'index', 'data', 'b@test.kz'); watch(t2, 'T2'); await H.settle(t2, 400);
  await t1.evaluate(() => { HIST_LIM = 300; });                  // на сайте 2000; здесь меньше, чтобы не ждать
  await t1.evaluate(async () => { for (let i = 0; i < 305 && uiHistNow(DB).length < 299; i++) { DB.people[i % DB.people.length].cmt = 'a' + i; save(); await new Promise((r) => setTimeout(r, 30)); } });
  await H.settle(t1, 400); await t1.waitForTimeout(2000);
  const shownEarly = await t1.evaluate(() => document.getElementById('uidlg')?.style.display === 'block');
  H.check('до 300 событий окно не появляется', !shownEarly, await t1.evaluate(() => uiHistNow(DB).length));
  await t1.evaluate(() => { DB.people[0].cmt = 'последнее'; save(); }); await H.settle(t1, 300);
  let dtxt = ''; try { await t1.waitForSelector('#uidlg button[data-v]', { state: 'visible', timeout: 6000 }); dtxt = (await t1.textContent('#uidlg')).replace(/\s+/g, ' '); } catch (e) {}
  H.check('на 300-м событии появилось окно «История изменений заполнена»', /История изменений заполнена/.test(dtxt), dtxt.slice(0, 160));
  const d2 = await t2.evaluate(() => document.getElementById('uidlg')?.style.display === 'block');
  H.check('на другом компьютере окно не появляется', !d2);
  const cloudBefore = srv.dump('hist').length;
  const [dlA] = await Promise.all([t1.waitForEvent('download', { timeout: 20000 }), t1.click('#uidlg button[data-v="1"]')]);
  const fA = __dirname + '/out/out_hist_archive.xlsx'; await dlA.saveAs(fA);
  const XL = require('xlsx'); const wbA = XL.readFile(fA); const rows = XL.utils.sheet_to_json(wbA.Sheets['История'], { header: 1 });
  H.check('скачан архив: листы «История» и «Итоги», все 300 событий с авторами', wbA.SheetNames.join() === 'История,Итоги' && rows.length - 4 >= 300 && rows.slice(4).every((r) => r[2] === 'Эльдар' || r[2] === 'Айгерим' || r[2] === '—' || r[2]), dlA.suggestedFilename() + ': ' + (rows.length - 4) + ' строк');
  await H.settle(t1, 400); await t2.waitForTimeout(1200); await H.settle(t2, 300);
  const after = await Promise.all([t1, t2].map((x) => x.evaluate(() => uiHistNow(DB).map((h) => h.a))));
  H.check('история начата заново на обоих компьютерах (только запись об архиве)', after.every((L) => L.length === 1 && L[0] === 'Архив истории'), JSON.stringify(after));
  H.check('в облаке события остались (запасная копия)', srv.dump('hist').length >= cloudBefore, cloudBefore + ' → ' + srv.dump('hist').length);
  await t2.evaluate(() => { S.dt = 'hist'; go('data'); }); const tt = await t2.innerText('#main');
  H.check('в «Данных» видно, кто и когда скачал прошлый архив', /Прошлый архив: .*(Эльдар|admin@test\.kz) \(300 событий\)/.test(tt), (tt.match(/Событий:[^\n]*/) || [''])[0]);
  await t2.evaluate(async () => { HS.n = 1e9; await histOlder(); });
  H.check('«Показать более ранние» не возвращает архивные события', await t2.evaluate(() => histAll().length) <= 2);
  const t3 = await H.open(V, 'turan', 'index', 'data', 'view@test.kz'); await H.settle(t3, 400);
  H.check('новый компьютер тоже видит историю с начала', (await t3.evaluate(() => uiHistNow(DB).length)) <= 2);

  H.check('нет ошибок JS', !errs.length && ![A, B, V, C3].some((c) => c.errors.length), errs.concat(A.errors, B.errors, V.errors, C3.errors).join('; ').slice(0, 600));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
