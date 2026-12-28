// Журнал выдачи ключей (страница «Ключи»): выдача по умному поиску и по таб. №, срок, возврат,
// плашка «не вернул ключи» при выселении и в Enclosement, дашборд, другой компьютер, просмотр, нет таблицы (вымышленные данные)
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  H.section('Выдача ключа', 'turan');
  const C = await H.computer(b, srv, 'A');
  const p = await H.open(C, 'turan', 'index', 'dashboard', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  await H.seedTuran(p); await H.settle(p, 300);
  const K = await p.evaluate(() => {
    const E = Object.keys(DB.rooms).filter((k) => !uiSingle(DB.rooms[k]) && !DB.people.some((x) => x.key === k)).slice(0, 2);
    DB.people.push({ id: newId(), key: E[0], name: 'Ключемир', sur: 'Выдачин', emp: '771500', comp: 'ТОО Тест', in: today(), out: '' });
    DB.people.push({ id: newId(), key: E[1], name: 'Замкобек', sur: 'Сдавалов', emp: '771501', comp: 'ТОО Тест', in: today(), out: '' });
    save(); return E;
  });
  await H.settle(p, 300);
  await p.evaluate(() => go('keys')); await H.settle(p, 150);
  H.check('пункт меню «Ключи» и форма «Выдать ключ»', await p.evaluate(() => !!document.querySelector('#side nav button[data-p="keys"]') && !!$('#nf-ky') && !!$('#ky-w')));
  // умный поиск по ФИО
  await p.fill('#nf-ky', 'Ключемир Выдачин'); await p.waitForTimeout(400);
  await p.evaluate(() => document.querySelector('#nf-ky-r .nf-i').click()); await H.settle(p, 100);
  let r = await p.evaluate(() => ({ e: $('#ky-e').value, n: $('#ky-n').value, u: $('#ky-u').value, w: $('#ky-w').value }));
  H.check('умный поиск подставил таб. №, имя и ключ от его комнаты', r.e === '771500' && r.n === 'Ключемир' && r.u === 'Выдачин' && r.w === K[0].replace('|', '-'), JSON.stringify(r));
  const due = await p.evaluate(() => uiAddDays(today(), 3));
  await p.fill('#ky-to', due);
  await p.evaluate(() => kyAdd()); await H.settle(p, 300);
  r = await p.evaluate(() => ({ k: DB.keys.map((x) => [x.what, x.emp, x.to || '', x.key || ''].join('|')), h: JSON.stringify(DB.hist).includes('Ключ выдан'), t: $('#main').textContent }));
  H.check('выдача записана: ключ, кому, срок, комната жильца', r.k.length === 1 && r.k[0] === `${K[0].replace('|', '-')}|771500|${due}|${K[0]}`, JSON.stringify(r.k));
  H.check('в истории «Ключ выдан», в списке «на руках»', r.h && /на руках/.test(r.t));
  H.check('ключ от комнаты: записана комната (rk) — по ней инвентаризация ключей снимает ключ с ресепшн', await p.evaluate((k) => DB.keys[0].rk === k, K[0]));
  // по таб. №, без срока
  await p.fill('#ky-e', '771501'); await p.press('#ky-e', 'Enter'); await H.settle(p, 100);
  await p.fill('#ky-w', 'Склад №2');
  await p.evaluate(() => kyAdd()); await H.settle(p, 300);
  r = await p.evaluate(() => { const x = DB.keys.find((y) => y.emp === '771501'); return x && [x.name, x.sur, x.what, x.to || 'нет'].join('|'); });
  H.check('по таб. № + Enter — данные подставлены, срок не обязателен', r === 'Замкобек|Сдавалов|Склад №2|нет', r);
  H.check('«Склад №2» — не комната, rk нет; «a1 1xx» строчными — комната найдена', await p.evaluate((k) => !DB.keys.find((y) => y.emp === '771501').rk && kyRk(kd(k).toLowerCase().replace('-', ' ')) === k, K[0]));
  r = await p.evaluate(() => { const n0 = DB.keys.length; $('#ky-n').value = 'Без'; $('#ky-w').value = ''; kyAdd(); return DB.keys.length === n0; });
  H.check('без ключа запись не создаётся', r);
  await H.settle(p, 400);
  H.check('журнал ушёл в облако (таблица keys)', srv.dump('keys').length === 2, String(srv.dump('keys').length));

  H.section('Другой компьютер', 'turan');
  const C2 = await H.computer(b, srv, 'B');
  const q = await H.open(C2, 'turan', 'index', 'keys', 'ed@test.kz'); q.on('pageerror', (e) => errs.push(e.message));
  await H.settle(q, 300);
  H.check('второй компьютер видит обе выдачи', await q.evaluate(() => (DB.keys || []).length === 2 && /Склад №2/.test($('#main').textContent)));

  H.section('Выселение с несданным ключом', 'turan');
  const pid = await p.evaluate(() => DB.people.find((x) => x.emp === '771500').id);
  // «Отмена» в окне — человек остаётся
  let pr = p.evaluate((id) => checkout(id), pid);
  let t = await H.dlg(p, false); await pr; await H.settle(p, 200);
  H.check('окно «Выселить?» со списком ключей', /^Выселить\?/.test(t) && t.includes(K[0].replace('|', '-')), t.slice(0, 160));
  H.check('«Отмена» — не выселен', await p.evaluate((id) => DB.people.some((x) => x.id === id), pid));
  pr = p.evaluate((id) => checkout(id), pid);
  await p.selectOption('#kya-0', 'no'); await H.dlg(p, true); await pr; await H.settle(p, 300);
  r = await p.evaluate((id) => ({ out: !DB.people.some((x) => x.id === id), st: kyStat(DB.keys.find((x) => x.emp === '771500')), bad: uiKeysBad(DB).length, nb: (document.querySelector('#side nav button[data-p="keys"] .nb') || {}).textContent || '', h: JSON.stringify(DB.hist).includes('Выехал, не вернув ключ') }), pid);
  H.check('отмечено «не сдал» — ключ «выехал — не вернул»', r.out && r.st === 'gone' && r.h, JSON.stringify(r));
  H.check('в меню у «Ключи» красное число', r.nb === '1', r.nb);
  await p.evaluate(() => go('dashboard')); await H.settle(p, 150);
  t = await p.evaluate(() => [...document.querySelectorAll('.kpi')].map((x) => x.textContent).find((x) => /Ключи на руках/.test(x)) || '');
  H.check('дашборд: «Ключи на руках» и «выехали и не вернули: 1»', /выехали и не вернули: 1/.test(t), t.replace(/\s+/g, ' ').slice(0, 120));
  await p.evaluate(() => { KY.f = 'on'; go('keys'); }); await H.settle(p, 150);
  t = await p.evaluate(() => (document.querySelector('.ky-alarm') || {}).textContent || '');
  H.check('страница «Ключи»: красная плашка с именем', /Выехали и не вернули ключи: 1/.test(t) && /Ключемир Выдачин/.test(t), t.slice(0, 120));
  await H.settle(q, 400);
  H.check('второй компьютер видит «выехал — не вернул»', await q.evaluate(() => uiKeysBad(DB).length === 1));

  H.section('Enclosement: отправление', 'turan');
  const e = await H.open(C, 'turan', 'enclosement', '', 'ed@test.kz'); e.on('pageerror', (x) => errs.push(x.message));
  await e.evaluate(() => { DB.enc.push({ id: newId(), type: 'out', date: today(), name: 'Замкобек', sur: 'Сдавалов', emp: '771501', comp: 'ТОО Тест' }); save(); render(); });
  await H.settle(e, 300);
  await e.evaluate(() => { S.tab = 'out'; render(); }).catch(() => {});
  t = await e.evaluate(() => document.body.textContent);
  H.check('в списке отправлений пометка «не сдал ключ»', /не сдал ключ/.test(t));
  const eid = await e.evaluate(() => DB.enc.find((x) => x.emp === '771501').id);
  pr = e.evaluate((id) => depart(id), eid);
  t = await H.dlg(e, true); await pr; await H.settle(e, 300);
  r = await e.evaluate(() => { const x = DB.keys.find((y) => y.emp === '771501'); return { back: !!x.back, out: !DB.people.some((y) => y.emp === '771501'), done: DB.enc.find((y) => y.emp === '771501').done }; });
  H.check('«Уехал»: окно ключей, по умолчанию «сдал» — ключ возвращён, выселен', /сдал/.test(t) && r.back && r.out && r.done, JSON.stringify(r));
  await e.evaluate((id) => undo(id), eid); await H.settle(e, 300);
  r = await e.evaluate(() => { const x = DB.keys.find((y) => y.emp === '771501'); return { back: !!x.back, in: DB.people.some((y) => y.emp === '771501') }; });
  H.check('«Отменить» отметку «уехал» — жилец вернулся и ключ снова на руках', !r.back && r.in, JSON.stringify(r));
  await e.evaluate((id) => { const x = DB.keys.find((y) => y.emp === '771501'); x.back = new Date().toISOString(); save(); }, eid);   // дальше сценарий — как будто сдал
  // «Уехал» без записей в журнале — одним нажатием; кнопка с ключом — отметить «потерял»; «Отменить» убирает запись
  await e.evaluate(() => { const k = Object.keys(DB.rooms).filter((x) => !uiSingle(DB.rooms[x]) && !DB.people.some((y) => y.key === x)); window.K2 = k[0];
    for (const [i, s] of ['Обычнов', 'Теряев'].entries()) { DB.people.push({ id: newId(), key: k[i], name: 'Тест', sur: s, emp: '77160' + i, comp: 'ТОО Тест', in: today(), out: '' }); DB.enc.push({ id: newId(), type: 'out', date: today(), name: 'Тест', sur: s, emp: '77160' + i, comp: 'ТОО Тест' }); } save(); });
  await H.settle(e, 300);
  r = await e.evaluate(async () => { const n = DB.keys.length; await depart(DB.enc.find((y) => y.emp === '771600').id); return !DB.people.some((y) => y.emp === '771600') && DB.keys.length === n; });
  H.check('«Уехал» без записей о ключах — без окна, ключ считается сданным', r);
  pr = e.evaluate(() => depart(DB.enc.find((y) => y.emp === '771601').id, true)); await e.selectOption('#kya-r', 'lost'); await H.dlg(e, true); await pr; await H.settle(e, 300);
  r = await e.evaluate(() => { const x = DB.keys.find((y) => y.emp === '771601'); return x && { lost: x.lost, rk: !!x.rk && x.rk === x.key, gone: uiKeyGone(DB, x) }; });
  H.check('кнопка с ключом → «потерял»: запись на ключ от комнаты', r && r.lost === 1 && r.rk && r.gone, JSON.stringify(r));
  await e.evaluate(() => undo(DB.enc.find((y) => y.emp === '771601').id)); await H.settle(e, 300);
  H.check('«Отменить» — жилец вернулся, запись о ключе убрана', await e.evaluate(() => DB.people.some((y) => y.emp === '771601') && !DB.keys.some((y) => y.emp === '771601')));
  await e.evaluate(() => { DB.people = DB.people.filter((y) => y.emp !== '771601'); save(); }); await H.settle(e, 300);
  await e.close();

  H.section('Обычное выселение и «потерял»', 'turan');
  await p.evaluate(() => { const k = Object.keys(DB.rooms).filter((x) => !uiSingle(DB.rooms[x]) && !DB.people.some((y) => y.key === x)); ['Сдавший', 'Потерявший'].forEach((s, i) => DB.people.push({ id: newId(), key: k[i], name: 'Тест', sur: s, emp: '77170' + i, comp: 'ТОО Тест', in: today(), out: '' })); save(); });
  r = await p.evaluate(async () => { const n = DB.keys.length, x = DB.people.find((y) => y.emp === '771700'); await outNow(x.id); return DB.keys.length === n && !DB.people.some((y) => y.emp === '771700'); });
  H.check('обычное выселение: одно нажатие, в журнал ключей ничего не пишется', r);
  pr = p.evaluate(() => checkout(DB.people.find((y) => y.emp === '771701').id)); await p.selectOption('#kya-r', 'lost'); await H.dlg(p, true); await pr; await H.settle(p, 300);
  await p.evaluate(() => { KY.f = 'gone'; go('keys'); }); await H.settle(p, 100);
  t = await p.evaluate(() => $('#main').textContent);
  H.check('«потерял»: виден на странице «Ключи» и в истории', /Потерявший/.test(t) && /потерял ключ/.test(t) && /из них потеряли: 1/.test(t) && await p.evaluate(() => uiHistNow(DB).some((h) => h.a === 'Выехал, не вернув ключ' && /потерял/.test(h.d))), t.slice(0, 200));
  await p.evaluate(() => { const x = DB.keys.find((y) => y.emp === '771701'); kyBack(encodeURIComponent(x.id)); });
  H.check('ключ нашёлся: «Вернул» закрывает запись', await p.evaluate(() => { const x = DB.keys.find((y) => y.emp === '771701'); return !!x.back && !uiKeyGone(DB, x); }));
  await p.evaluate(() => { DB.keys = DB.keys.filter((y) => y.emp !== '771701'); save(); }); await H.settle(p, 200);

  H.section('Возврат, срок', 'turan');
  await p.evaluate(() => { DB.keys.push({ id: newId(), what: 'Подсобка', n: 2, name: 'Срочный', sur: 'Просрочкин', at: new Date().toISOString(), to: uiAddDays(today(), -1) }); save(); KY.f = 'all'; go('keys'); });
  await H.settle(p, 200);
  r = await p.evaluate(() => kyStat(DB.keys.find((x) => x.what === 'Подсобка')));
  H.check('срок прошёл — «срок вышел»', r === 'late', r);
  const gid = await p.evaluate(() => DB.keys.find((x) => x.emp === '771500').id);
  await p.evaluate((id) => kyBack(id), gid); await H.settle(p, 300);
  r = await p.evaluate((id) => { const x = DB.keys.find((y) => y.id === id); return [!!x.back, x.bu, uiKeysBad(DB).length].join('|'); }, gid);
  H.check('«Вернул» — отмечено, кто принял; проблемных стало меньше', r === 'true|ed@test.kz|1', r);
  H.check('возврат ушёл в облако', !!(srv.dump('keys').find((x) => x.id === gid) || {}).back);

  H.section('Просмотр и нет таблицы', 'turan');
  await p.evaluate(() => { DB.roles = { 'ed@test.kz': { role: 'editor' }, 'view@test.kz': { role: 'viewer' } }; save(); });
  await H.settle(p, 300);
  const v = await H.open(C2, 'turan', 'index', 'keys', 'view@test.kz'); v.on('pageerror', (x) => errs.push(x.message));
  await H.settle(v, 300);
  H.check('«только просмотр»: журнал виден, формы и кнопок нет', await v.evaluate(() => !$('#ky-w') && !/Вернул/.test([...document.querySelectorAll('#main button')].map((x) => x.textContent).join()) && /Подсобка/.test($('#main').textContent)));
  const srv2 = new H.Server(); srv2.missing.add('keys');
  const C3 = await H.computer(b, srv2, 'N');
  let n = await H.open(C3, 'turan', 'index', 'keys', 'ed@test.kz'); n.on('pageerror', (x) => errs.push(x.message));
  await H.seedTuran(n); await H.settle(n, 300);
  await n.evaluate(() => { DB.keys = [{ id: newId(), what: 'A1-101', name: 'Локальный', sur: 'Ключ', at: new Date().toISOString() }]; save(); go('keys'); });
  await H.settle(n, 300);
  H.check('таблицы keys нет — на странице предупреждение', await n.evaluate(() => /нет таблицы журнала ключей/.test($('#main').textContent)));
  await n.evaluate(() => CAMP_STORE.flush()); await n.close();
  n = await H.open(C3, 'turan', 'index', 'keys', 'ed@test.kz'); n.on('pageerror', (x) => errs.push(x.message));
  await H.settle(n, 300);
  H.check('…и запись на этом компьютере не стёрлась при входе', await n.evaluate(() => (DB.keys || []).some((x) => x.name === 'Локальный')));

  H.check('нет ошибок JS', errs.length === 0 && C.errors.length === 0 && C2.errors.length === 0, errs.concat(C.errors, C2.errors).join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
