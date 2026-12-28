// Доступ по городкам (supabase/v106.sql) и страница горничных maid.html
const H = require('./harness');
H.XMV = true;
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [], PFX = { '': 'turan', permanent_: 'permanent', kerege_: 'kerege' };
  const now = srv.now(), iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const mail = {}, who = (pg) => pg.context().mail;
  // то же, что делает база
  const roles = (p) => ((srv.tbl(p + 'kv').get('roles') || {}).data || {}).v || {};
  const acc = (e, p) => { const u = roles(p)[e], al = Object.keys(PFX).some((q) => (roles(q)[e] || {}).all); return u && !u.hk && !u.all ? (u.role === 'viewer' ? 'view' : 'full') : al ? 'view' : u ? 'hk' : 'none'; };
  const can = (e, p) => /full|hk/.test(acc(e, p));
  srv.rpcs = {
    camp_access: (pg, a) => acc(who(pg), a.p_prefix),
    session_ok: () => true,
    camp_find: (pg, a) => ({ people: srv.dump(a.p_prefix + 'people'), assign: srv.dump(a.p_prefix + 'assign') }),
    enc_peek: (pg, a) => srv.dump(a.p_prefix + 'enc').filter((e) => a.p_days.includes(e.date)),
    enc_put: (pg, a) => { a.p_rows.forEach((r) => srv.tbl(a.p_prefix + 'enc').set(String(r.id), { id: String(r.id), data: r, updated_at: srv.now() })); return a.p_rows.length; },
    hk_camps: (pg) => Object.keys(PFX).filter((p) => can(who(pg), p)),
    hk_list: (pg, a) => srv.dump(a.p_prefix + 'enc').filter((e) => e.type === 'in' && a.p_days.includes(e.date)).map((e) => ({ id: String(e.id), date: e.date, time: e.time || '', b: e.block, r: e.room, ready: !!e.ready, done: !!e.done, live: 0 })),
    hk_ready: (pg, a) => { const ev = []; a.p_ids.forEach((id) => { const T = srv.tbl(a.p_prefix + 'enc'), o = T.get(id), d = { ...o.data }; if (a.p_on) Object.assign(d, { ready: true, rdBy: who(pg), rdAt: srv.now() }); else delete d.ready; const row = { id, data: d, updated_at: srv.now() }; T.set(id, row); ev.push({ eventType: 'UPDATE', new: row, old: { id } }); }); srv.broadcast(a.p_prefix + 'enc', ev, pg); return ev.length; },
  };
  const setRoles = (p, v) => srv.tbl(p + 'kv').set('roles', { id: 'roles', data: { v }, updated_at: srv.now() });
  setRoles('', { 'ed@test.kz': { role: 'editor', name: 'Тест Редактор' }, 'all@test.kz': { role: 'viewer', all: true, name: 'Тест Обзор' }, 'maid@test.kz': { role: 'viewer', hk: true, name: 'Тест Горничная' } });
  setRoles('permanent_', { 'pm@test.kz': { role: 'editor', name: 'Тест Перманент' } });
  setRoles('kerege_', { 'kg@test.kz': { role: 'editor' } });
  const enc = (id, day, block, room, x) => srv.tbl('enc').set(String(id), { id: String(id), data: { id, n: id, type: 'in', date: iso(day), time: '10:20', name: 'Имя' + id, sur: 'Скрытая' + id, emp: '9' + id, block, room, ...x }, updated_at: now });
  enc(101, 0, 'A1', '101'); enc(102, 0, 'A1', '101', { time: '12:00' }); enc(103, 0, 'A2', '7'); enc(104, 0, 'A2', '9', { done: true }); enc(105, 1, 'A1', '110');
  const comp = async (name, e, vp) => { const c = await H.computer(b, srv, name, vp); c.mail = e; return c; };

  H.section('Доступ к городку', 'turan');
  const A = await comp('A', 'ed@test.kz'), p = await H.open(A, 'turan', 'index', 'board', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  await H.settle(p, 500);
  H.check('свой городок открывается, права полные', await p.evaluate(() => !document.querySelector('#sb-deny') && window.sbRole === 'editor'), await p.evaluate(() => window.sbRole));
  const Bc = await comp('B', 'pm@test.kz'), q = await H.open(Bc, 'turan', 'index', 'board', 'pm@test.kz').catch(() => Bc.pages()[0]);
  await q.waitForSelector('#sb-deny', { timeout: 10000 });
  let t = await q.evaluate(() => [document.querySelector('#sb-deny').textContent, DB.people.length, [...document.querySelectorAll('#sb-deny a.lg-go')].map((a) => a.textContent.trim()).join('|')].join(' / '));
  H.check('чужой городок: «Нет доступа» и переход в свой', /Нет доступа к городку TURAN/i.test(t) && /Перейти в Permanent[^|]*$/.test(t), t);
  H.check('без доступа ничего не отправлено и не удалено в базе', srv.tbl('enc').size === 5 && Object.keys(roles('')).length === 3);
  const V = await comp('V', 'all@test.kz');
  for (const c of ['turan', 'permanent', 'kerege']) { const v = await H.open(V, c, 'index', 'board', 'all@test.kz'); await H.settle(v, 300); H.check('«Просмотр всех трёх городков»: ' + c, await v.evaluate(() => !document.querySelector('#sb-deny') && window.sbRole === 'viewer'), await v.evaluate(() => window.sbRole)); await v.close(); }
  const M0 = await comp('M0', 'maid@test.kz'), m0 = await H.open(M0, 'turan', 'index', 'board', 'maid@test.kz').catch(() => M0.pages()[0]);
  await m0.waitForSelector('#sb-deny', { timeout: 10000 });
  H.check('горничная на основном сайте — только ссылка на «Готовность комнат»', await m0.evaluate(() => /Открыть «Готовность комнат»/.test(document.querySelector('#sb-deny').textContent)));

  H.section('Роли в списке пользователей', 'turan');
  await p.evaluate(() => { window.confirm = () => true; });
  t = await p.evaluate(() => [rolePut('all'), rolePut('hk'), rolePut('editor'), roleOf({ role: 'viewer', hk: true }), roleOf({ role: 'viewer' }), roleOf({})].map((x) => JSON.stringify(x)).join(' '));
  H.check('новые роли хранятся как «просмотр» с отметкой', t === '{"role":"viewer","all":true} {"role":"viewer","hk":true} {"role":"editor"} "hk" "viewer" "editor"', t);

  H.section('Горничные: телефон', 'turan');
  const phone = async (name, e) => { const c = await comp(name, e, { width: 390, height: 780 }); await c.addInitScript((e) => { let on = null; window.__hkSb = { ...window.mockSb, auth: { getSession: async () => ({ data: { session: on } }), signInWithPassword: async ({ email, password }) => (password === 'верный' ? { data: { user: { email } } } : { error: { message: 'Invalid login credentials' } }), signOut: async () => {} } }; }, e); return c; };
  const C = await phone('M', 'maid@test.kz'), m = await C.newPage(); m.on('pageerror', (e) => errs.push(e.message)); m.on('dialog', (d) => d.accept());
  const login = async () => { await m.goto('http://localhost:8765/maid.html'); await m.fill('#e', 'maid@test.kz'); await m.fill('#p', 'верный'); await m.click('#go'); await m.waitForSelector('.c', { timeout: 10000 }); };
  await m.goto('http://localhost:8765/maid.html'); await m.fill('#e', 'maid@test.kz'); await m.fill('#p', 'неверный'); await m.click('#go'); await m.waitForSelector('.msg');
  H.check('неверный пароль — понятное сообщение', /Неверная почта или пароль/.test(await m.textContent('.msg')));
  await login(); const txt = () => m.evaluate(() => document.querySelector('#app').innerText);
  t = await txt();
  H.check('сегодня две комнаты: A1-101 (двое) и A2-7; заселённой и завтрашней нет', /Готово 0 из 2/.test(t) && /A1-101/.test(t) && /приедут: 2/.test(t) && /A2-7/.test(t) && !/A2-9|A1-110/.test(t), t);
  H.check('имён на телефоне нет', !/Скрытая|Имя1/.test(t + await m.evaluate(() => JSON.stringify(localStorage))));
  H.check('на телефоне нет прокрутки вбок', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await m.click('.c button >> nth=0'); await m.waitForFunction(() => /Готово 1 из 2/.test(document.querySelector('#app').innerText) && !/ждёт связи/.test(document.querySelector('#app').innerText));
  H.check('отметка в базе у обоих прибывающих, с указанием кто', [101, 102].every((i) => { const d = srv.tbl('enc').get(String(i)).data; return d.ready && d.rdBy === 'maid@test.kz'; }));
  const E = await H.open(A, 'turan', 'enclosement', null, 'ed@test.kz').catch(() => null);
  if (E) { await H.settle(E, 600); t = await E.evaluate(() => { const e = DB.enc.find((x) => x.id == 101); return e && e.ready + '|' + (document.querySelector('[title^="Отметила горничная"]') || {}).title; }); H.check('в Enclosement видно «комната готова» и кто отметил', /^true\|Отметила горничная: Тест Горничная/.test(t), t); }
  srv.offline.add(C);
  await m.click('.c:not(.ok) button'); await m.waitForFunction(() => /Не отправлено отметок: 1/.test(document.querySelector('#app').innerText));
  H.check('без связи отметка видна и ждёт', /ждёт связи/.test(await txt()) && !srv.tbl('enc').get('103').data.ready);
  srv.offline.delete(C); await login(); await m.waitForFunction(() => /Готово 2 из 2/.test(document.querySelector('#app').innerText) && !/Не отправлено/.test(document.querySelector('#app').innerText));
  H.check('связь вернулась (приложение перезапущено) — отметка ушла сама', srv.tbl('enc').get('103').data.ready === true);
  await m.click('.c.ok button >> nth=1'); await m.waitForFunction(() => /Готово 1 из 2/.test(document.querySelector('#app').innerText)); await m.waitForTimeout(400);
  H.check('отметку можно снять', !srv.tbl('enc').get('103').data.ready);
  await m.click('[data-a=left]'); H.check('«Только неготовые»', !/A1-101/.test(await txt()) && /A2-7/.test(await txt()));
  await m.click('[data-a=left]'); await m.screenshot({ path: __dirname + '/out/Горничные.png' });
  await m.click('[data-a=day] >> nth=1'); H.check('завтра — своя комната', /A1-110/.test(await txt()) && /Готово 0 из 1/.test(await txt()));
  const N = await phone('N', 'kto@test.kz'), n = await N.newPage(); await n.goto('http://localhost:8765/maid.html'); await n.fill('#e', 'kto@test.kz'); await n.fill('#p', 'верный'); await n.click('#go'); await n.waitForFunction(() => /нет доступа/.test(document.body.innerText));
  H.check('посторонняя учётная запись — «нет доступа»', true);
  H.check('без ошибок на страницах', !errs.length, errs.join(' | '));
  await b.close();
  console.log(`Итого: ${H.R.ok} ok / ${H.R.fail} fail`); process.exit(H.R.fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
