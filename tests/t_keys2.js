// Журнал ключей, записанный до supabase/keys.sql: после создания таблицы уходит в облако, второй компьютер его видит (вымышленные данные)
const H = require('./harness');
const { check, section, settle } = H;
const S2 = (p) => settle(p, 120);
async function reopen(ctx) {
  const p = await ctx.newPage(); await p.goto('http://localhost:8765/_t/kerege_index.html#keys'); await p.waitForFunction(() => window.__sbTest); await p.evaluate(() => CAMP_STORE.ready);
  await p.evaluate(async () => { __sbTest.setClient(mockSb); __sbTest.setEmail('admin@test.kz'); await __sbTest.boot(true); __sbTest.setEmail('admin@test.kz'); }); await S2(p); return p;
}
(async () => {
  H.makePages(); const b = await H.launch();
  for (const mode of ['clean', 'dirty']) {
    const srv = new H.Server(); srv.missing.add('kerege_keys');
    const A = await H.computer(b, srv, 'A' + mode);
    let a = await H.open(A, 'kerege', 'index', 'keys'); await H.seedTuran(a, ['1A']); await S2(a);
    section('Ключи до keys.sql → после (' + mode + ')', 'kerege');
    await a.evaluate(() => { (DB.keys = DB.keys || []).push({ id: newId(), what: 'LocalKey', name: 'Test', sur: 'Person', at: new Date().toISOString(), q: 1 }); save(); }); await S2(a);
    check('Таблицы нет: запись только локально', srv.dump('kerege_keys').length === 0 && (await a.evaluate(() => DB.keys.length)) === 1);
    if (mode === 'dirty') { srv.offline.add(A); await a.evaluate(() => { DB.rooms[Object.keys(DB.rooms)[0]].dept = 'X'; save(); }); await a.waitForTimeout(800); srv.offline.delete(A); }
    await a.close();
    srv.missing.delete('kerege_keys');                // администратор выполнил keys.sql
    a = await reopen(A); await a.waitForTimeout(1000); await S2(a);
    const loc = await a.evaluate(() => (DB.keys || []).length), cl = srv.dump('kerege_keys').length;
    check(`После keys.sql и перезагрузки (${mode}): запись ключа ушла в облако`, cl === 1, `локально ${loc}, в облаке ${cl}`, { sev: 'important' });
    const B = await H.computer(b, srv, 'B' + mode); const q = await H.open(B, 'kerege', 'index', 'keys'); await S2(q);
    check(`Второй компьютер видит запись (${mode})`, (await q.evaluate(() => (DB.keys || []).length)) === 1);
  }

  section('Журнал ключей: проверки по итогам агентов', 'turan');
  {
    const srv = new H.Server(), errs = [];
    const C = await H.computer(b, srv, 'J');
    const p = await H.open(C, 'turan', 'index', 'dashboard', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
    await H.seedTuran(p, ['A1']); await S2(p);
    const K = await p.evaluate(() => {
      const E = Object.keys(DB.rooms).filter((k) => !DB.people.some((x) => x.key === k)).slice(0, 3);
      DB.people.push({ id: newId(), key: E[0], name: 'Иван', sur: 'Однофамилец', emp: '880002', in: today(), out: '' });
      DB.people.push({ id: newId(), key: E[1], name: 'Иван', sur: 'Однофамилец', emp: '880003', in: today(), out: '' });
      DB.people.push({ id: newId(), key: E[2], name: 'Подряд', sur: 'Безтабелев', emp: '', in: today(), out: '' });
      save(); go('keys'); return E;
    }); await S2(p);
    // XSS через срок
    await p.evaluate(() => { window.__xss = 0; DB.keys = [{ id: 'x1', what: 'Склад', name: 'Тест', at: new Date().toISOString(), to: '<img src=x onerror="window.__xss=1">' }]; save(); go('keys'); });
    await p.waitForTimeout(300);
    check('срок с HTML выводится текстом, код не выполняется', !(await p.evaluate(() => window.__xss)) && (await p.evaluate(() => /&lt;img|<img src=x/.test($('#main').innerHTML) && !document.querySelector('#main img'))));
    await p.evaluate(() => { DB.keys = []; save(); });
    // однофамильцы
    let r = await p.evaluate(() => { $('#ky-n').value = 'Иван'; $('#ky-u').value = 'Однофамилец'; $('#ky-w').value = 'Склад'; kyAdd(); return DB.keys.length; }); await p.waitForTimeout(200);
    check('без таб. № при двух однофамильцах-жильцах ключ не выдаётся (просим таб. №)', r === 0 && /Жильцов с таким ФИО 2/.test(await p.textContent('#toast')));
    await p.evaluate(() => { DB.keys.push({ id: 'k-a', what: 'Склад', name: 'Иван', sur: 'Однофамилец', emp: '880002', at: new Date().toISOString() }); save(); });
    r = await p.evaluate(() => DB.people.filter((x) => x.sur === 'Однофамилец').map((x) => uiKeysOf(DB, x).length).join(','));
    check('ключ с таб. № — только у его владельца, не у однофамильца', r === '1,0', r);
    r = await p.evaluate(() => { DB.keys.push({ id: 'k-b', what: 'Подсобка', name: 'Подряд', sur: 'Безтабелев', at: new Date().toISOString() }); save(); return uiKeysOf(DB, DB.people.find((x) => x.sur === 'Безтабелев')).length; });
    check('подрядчик без таб. № — по ФИО', r === 1);
    // окно «не вернул ключи»: отмена ничего не меняет; ОК — отметка на свежую запись
    const pid = await p.evaluate(() => String(DB.people.find((x) => x.emp === '880002').id));
    let pr = p.evaluate((id) => uiKeysAsk(DB, DB.people.find((x) => String(x.id) === id)).then((k) => !!k), pid);
    await H.dlg(p, false); r = await pr;
    check('«Отмена» в окне ключей — ничего не отмечено', r === false && !(await p.evaluate(() => DB.keys.find((x) => x.id === 'k-a').back)));
    pr = p.evaluate((id) => uiKeysAsk(DB, DB.people.find((x) => String(x.id) === id)).then((k) => { window.__k = k; return true; }), pid);
    await p.waitForSelector('#kya-0'); await p.check('#kya-0');
    await p.evaluate(() => { DB.keys = DB.keys.map((x) => (x.id === 'k-a' ? { ...x, note: 'изменено на другом компьютере' } : x)); });   // запись заменили, пока окно открыто
    await H.dlg(p, true); await pr;
    r = await p.evaluate(() => { const n = uiKeysBack(DB, window.__k).length, x = DB.keys.find((y) => y.id === 'k-a'); return n === 1 && !!x.back && x.note === 'изменено на другом компьютере'; });
    check('«сдал» ложится на свежую запись (её обновили, пока окно было открыто)', r);
    // повторная выдача — спросить
    await p.evaluate(() => { DB.keys.push({ id: 'k-c', what: 'Склад №5', name: 'Кто-то', sur: 'Другой', emp: '1', at: new Date().toISOString() }); save(); $('#ky-e').value = '880003'; $('#ky-n').value = 'Иван'; $('#ky-u').value = 'Однофамилец'; $('#ky-w').value = 'склад №5'; kyAdd(); });
    const t = await H.dlg(p, false);
    check('тот же ключ уже на руках — окно «Этот ключ уже выдан», по «Отмена» не записано', /уже выдан/.test(t) && (await p.evaluate(() => DB.keys.filter((x) => /склад №5/i.test(x.what)).length)) === 1, t.slice(0, 80));
    // штук — целое, длинное имя обрезается
    await p.evaluate(() => { $('#ky-e').value = '880003'; $('#ky-n').value = 'Иван'.repeat(40); $('#ky-u').value = 'Однофамилец'; $('#ky-w').value = 'Ворота'; $('#ky-q').value = '2.4'; kyAdd(); }); await p.waitForTimeout(200);
    r = await p.evaluate(() => { const x = DB.keys.find((y) => y.what === 'Ворота'); return x && [x.n, x.name.length].join(','); });
    check('«Штук» — целое число, имя не длиннее 60 знаков', r === '2,60', r);
    // форма не стирается при поиске в журнале
    await p.evaluate(() => { $('#ky-n').value = 'Черновик'; $('#ky-w').value = 'B-1'; }); await p.fill('#ky-q2', 'склад'); await p.waitForTimeout(500);
    r = await p.evaluate(() => [$('#ky-n').value, $('#ky-w').value, document.activeElement.id].join('|'));
    check('ввод в поиск журнала не стирает заполненную форму', r === 'Черновик|B-1|ky-q2', r);
    // срок — по календарю
    r = await p.evaluate(() => uiKeyLate({ to: uiIso(new Date()) }) === false && uiKeyLate({ to: uiAddDays(uiIso(new Date()), -1) }) === true);
    check('срок «сегодня» не просрочен до конца календарного дня', r);
    // переселение: ключ от прежней комнаты
    await p.evaluate((k) => { DB.keys.push({ id: 'k-m', what: kd(k), rk: k, name: 'Подряд', sur: 'Безтабелев', at: new Date().toISOString() }); save(); }, K[2]);
    const to = await p.evaluate(() => Object.keys(DB.rooms).find((k) => !DB.people.some((x) => x.key === k) && !uiSingle(DB.rooms[k])));
    pr = p.evaluate((to) => askMove(DB.people.find((x) => x.sur === 'Безтабелев'), to), to);
    const mt = await H.dlg(p, true); await pr;
    check('переселение: в окне «Сдал ключ от прежней комнаты», отмечено — ключ возвращён', /Сдал ключ от прежней комнаты/.test(mt) && (await p.evaluate(() => !!DB.keys.find((x) => x.id === 'k-m').back)), mt.slice(0, 100));
    check('нет ошибок JS', !errs.length && !C.errors.length, errs.concat(C.errors).join(' | '));
  }
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`);
  await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
