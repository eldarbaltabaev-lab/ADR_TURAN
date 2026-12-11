// Смена пароля администратором (supabase/admin_password.sql) — вызов функций базы через sb.rpc
const H = require('./harness');
(async () => { H.makePages();
  const b = await H.launch(); const srv = new H.Server(); const errs = [];
  const now = srv.now();
  srv.tbl('admins').set('boss@test.kz', { id: 'boss@test.kz', data: { name: 'Главный' }, updated_at: now });
  srv.tbl('admins').set('boss2@test.kz', { id: 'boss2@test.kz', data: { name: 'Второй' }, updated_at: now });
  srv.tbl('kv').set('roles', { id: 'roles', data: { v: { 'ed@test.kz': { role: 'editor', name: 'Иванов Пётр' } } }, updated_at: now });
  H.section('Аккаунты и пароли', 'turan');
  const C1 = await H.computer(b, srv, 'A');
  const p = await H.open(C1, 'turan', 'index', 'dashboard', 'boss@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  await H.seedTuran(p); await H.settle(p, 300);
  // функции ещё не выполнены в SQL Editor
  await p.evaluate(() => { window.__calls = []; mockSb.rpc = async (fn, a) => { __calls.push([fn, a]); return { data: null, error: { message: 'Could not find the function public.' + fn } }; }; });
  await p.evaluate(() => go('admin'));
  await p.waitForFunction(() => /admin_password\.sql/.test($('#main').textContent), null, { timeout: 30000 });
  H.check('нет функции в базе — подсказка выполнить admin_password.sql', true, '');
  // функции есть
  await p.evaluate(() => { window.__pw = {}; mockSb.rpc = async (fn, a) => { __calls.push([fn, a]);
    if (fn === 'admin_users') return { data: [{ email: 'boss@test.kz', last_sign_in_at: new Date().toISOString() }, { email: 'boss2@test.kz' }, { email: 'ed@test.kz' }, { email: 'x@test.kz' }], error: null };
    if (fn === 'admin_set_password') { if (a.p_password.length < 8) return { data: null, error: { message: 'Пароль — не короче 8 символов' } }; __pw[a.p_email] = a.p_password; return { data: 'ok', error: null }; }
    return { data: null, error: { message: 'unknown' } }; }; });
  await p.evaluate(() => admLoad()); await p.waitForFunction(() => !ADM.busy && ADM.acc);
  let t = await p.evaluate(() => { const rows = [...document.querySelectorAll('#main .card')].find((c) => /Аккаунты и пароли/.test(c.textContent)); const tr = [...rows.querySelectorAll('tr')].slice(1).map((r) => ({ t: r.textContent, b: !!r.querySelector('button') })); return tr; });
  const by = (e) => t.find((r) => r.t.includes(e));
  H.check('список аккаунтов: 4 строки, имя из ролей', t.length === 4 && /Иванов Пётр/.test(by('ed@test.kz').t), JSON.stringify(t));
  H.check('кнопка у пользователей и у себя; у другого администратора — «только в Supabase»', by('ed@test.kz').b && by('x@test.kz').b && by('boss@test.kz').b && !by('boss2@test.kz').b && /только в Supabase/.test(by('boss2@test.kz').t), '');
  // смена пароля
  const h0 = await p.evaluate(() => DB.hist.length);
  await p.evaluate(() => { admPw(encodeURIComponent('ed@test.kz')); });
  await p.waitForSelector('#adm-pw');
  const gen = await p.$eval('#adm-pw', (i) => i.value);
  H.check('диалог предлагает случайный пароль (10 символов)', /^[A-Za-z0-9]{10}$/.test(gen), gen);
  await p.fill('#adm-pw', 'NewPass2026'); await H.dlg(p, true); await H.settle(p, 300);
  t = await p.evaluate(() => ({ pw: __pw['ed@test.kz'], h: DB.hist.slice(-3), tst: document.body.textContent }));
  H.check('пароль отправлен в admin_set_password', t.pw === 'NewPass2026', JSON.stringify(t.pw));
  const hs = JSON.stringify(t.h);
  H.check('в истории «Пароль … изменён», без самого пароля', /Пароль/.test(hs) && /ed@test\.kz: пароль изменён/.test(hs) && !/NewPass2026/.test(hs) && !/NewPass2026/.test(JSON.stringify(await p.evaluate(() => DB))), hs);
  // короткий пароль — не отправляется
  const n0 = await p.evaluate(() => __calls.filter((c) => c[0] === 'admin_set_password').length);
  await p.evaluate(() => { admPw(encodeURIComponent('x@test.kz')); }); await p.waitForSelector('#adm-pw');
  await p.fill('#adm-pw', 'short'); await H.dlg(p, true); await H.settle(p, 200);
  t = await p.evaluate(() => __calls.filter((c) => c[0] === 'admin_set_password').length);
  H.check('пароль короче 8 символов — не отправляется', t === n0 && !(await p.evaluate(() => __pw['x@test.kz'])), '');
  // отмена
  await p.evaluate(() => { admPw(encodeURIComponent('x@test.kz')); }); await p.waitForSelector('#adm-pw'); await H.dlg(p, false); await H.settle(p, 200);
  t = await p.evaluate(() => __calls.filter((c) => c[0] === 'admin_set_password').length);
  H.check('отмена — ничего не меняется', t === n0, '');
  // другой администратор
  await p.evaluate(() => admPw(encodeURIComponent('boss2@test.kz'))); await H.settle(p, 200);
  t = await p.evaluate(() => ({ d: !!$('#adm-pw'), n: __calls.filter((c) => c[0] === 'admin_set_password').length }));
  H.check('пароль другого администратора с сайта не меняется', !t.d && t.n === n0, JSON.stringify(t));
  // ошибка сервера
  await p.evaluate(() => { const r = mockSb.rpc; mockSb.rpc = async (fn, a) => fn === 'admin_set_password' ? { data: null, error: { message: 'Нет такого аккаунта: zz@test.kz' } } : r(fn, a); window.__al = []; window.alert = (m) => __al.push(m); });
  await p.evaluate(() => { admPw(encodeURIComponent('x@test.kz')); }); await p.waitForSelector('#adm-pw'); await H.dlg(p, true); await H.settle(p, 200);
  t = await p.evaluate(() => ({ al: __al, h: DB.hist.slice(-1)[0] }));
  H.check('ошибка базы — сообщение, в историю не пишется', /Пароль не изменён: Нет такого аккаунта/.test(t.al[0] || '') && !/x@test\.kz: пароль/.test(JSON.stringify(t.h)), JSON.stringify(t));

  H.section('Не администратор', 'turan');
  const C2 = await H.computer(b, srv, 'B');
  const q = await H.open(C2, 'turan', 'index', 'dashboard', 'ed@test.kz'); q.on('pageerror', (e) => errs.push(e.message));
  t = await q.evaluate(async () => { window.__c = 0; mockSb.rpc = async () => { __c++; return { data: 'ok', error: null }; }; await admPw(encodeURIComponent('x@test.kz')); await admAcc(); return { c: __c, d: !!$('#adm-pw') }; });
  H.check('редактор не может вызвать смену пароля', t.c === 0 && !t.d, JSON.stringify(t));
  H.check('нет ошибок JS', errs.length === 0, errs.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
