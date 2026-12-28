// Доступ по городкам (supabase/v107.sql) и страница горничных maid.html
const H = require('./harness');
H.XMV = true;
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [], PFX = { '': 'turan', permanent_: 'permanent', kerege_: 'kerege' };
  const now = srv.now(), iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const mail = {}, who = (pg) => pg.context().mail;
  // то же, что делает база
  const roles = (p) => ((srv.tbl(p + 'kv').get('roles') || {}).data || {}).v || {};
  const acc = (e, p) => { const u = roles(p)[e], al = Object.keys(PFX).some((q) => (roles(q)[e] || {}).all); return u && !u.all ? (u.role === 'viewer' ? 'view' : 'full') : al ? 'view' : 'none'; };
  const HKC = { code: '482193', S: [] }, hkS = (t) => HKC.S.find((x) => x.tok === t);
  const hkLive = (s) => { for (const p of Object.keys(PFX)) { const x = srv.dump(p + 'people').find((y) => !y.gone && (y.name === (s.adr || s.name) || String(y.id) === s.link)); if (x) return { p, k: x.key }; } return null; };
  const hkMe = (t) => { const s = hkS(t); if (!s) return { no: true }; const l = hkLive(s), o = { name: s.name, sur: s.sur, off: s.off, on: !!l && !s.off }; if (s.off) return o;
    if (!l) return { ...o, like: s.name === 'Гульнар' ? [{ p: '', id: '802', n: 'Гульнара Ахметова', k: 'A1-104' }] : [] };
    return { ...o, live: l.p, camp: s.lc !== l.p ? l.p : s.camp, blocks: s.lc !== l.p ? [] : s.blocks, ask: !s.blocks.length || s.lc !== l.p, all: { '': ['A1', 'A2', 'B1'], permanent_: ['C1'], kerege_: ['1A'] } }; };
  srv.rpcs = {
    camp_access: (pg, a) => acc(who(pg), a.p_prefix),
    session_ok: () => true,
    camp_find: (pg, a) => ({ people: srv.dump(a.p_prefix + 'people'), assign: srv.dump(a.p_prefix + 'assign') }),
    enc_peek: (pg, a) => srv.dump(a.p_prefix + 'enc').filter((e) => a.p_days.includes(e.date)),
    enc_put: (pg, a) => { a.p_rows.forEach((r) => srv.tbl(a.p_prefix + 'enc').set(String(r.id), { id: String(r.id), data: r, updated_at: srv.now() })); return a.p_rows.length; },
    // горничные: упрощённая копия правил базы (сами правила проверяются на PostgreSQL)
    hk_join: (pg, a) => { if (a.p_code.replace(/\D/g, '') !== HKC.code) return { err: 'code' }; if (!a.p_name.trim() || !a.p_sur.trim()) return { err: 'name' }; const tok = 'tok' + (HKC.S.length + 1); HKC.S.push({ id: tok, tok, name: a.p_name, sur: a.p_sur, blocks: [], camp: null, lc: null, off: false }); return { tok }; },
    hk_me: (pg, a) => hkMe(a.p_tok),
    hk_iam: (pg, a) => { hkS(a.p_tok).adr = 'Гульнара'; return hkMe(a.p_tok); },
    hk_work: (pg, a) => { const s = hkS(a.p_tok); Object.assign(s, { camp: a.p_prefix, blocks: a.p_blocks, lc: hkLive(s).p }); return hkMe(a.p_tok); },
    hk_list: (pg, a) => { const o = hkMe(a.p_tok); return o.on ? { ...o, rooms: srv.dump(o.camp + 'enc').filter((e) => e.type === 'in' && a.p_days.includes(e.date)).map((e) => ({ id: String(e.id), date: e.date, time: e.time || '', b: e.block, r: e.room, ready: !!e.ready, done: !!e.done, live: 0 })) } : o; },
    hk_ready: (pg, a) => { const o = hkMe(a.p_tok); if (!o.on) throw new Error('Профиль закрыт'); const ev = []; a.p_ids.forEach((id) => { const T = srv.tbl(a.p_prefix + 'enc'), w = T.get(id), d = { ...w.data }; if (a.p_on) Object.assign(d, { ready: true, rdBy: o.name + ' ' + o.sur, rdAt: srv.now() }); else delete d.ready; const row = { id, data: d, updated_at: srv.now() }; T.set(id, row); ev.push({ eventType: 'UPDATE', new: row, old: { id } }); }); srv.broadcast(a.p_prefix + 'enc', ev, pg); return ev.length; },
    hk_admin: () => ({ code: HKC.code, boss: true, rows: HKC.S.map((s) => { const l = hkLive(s); return { id: s.id, name: s.name, sur: s.sur, off: s.off, on: !!l && !s.off, live: l && l.p, k: l && l.k, camp: s.camp, blocks: s.blocks, seen: srv.now() }; }) }),
    hk_admin_set: (pg, a) => { const s = HKC.S.find((x) => x.id === a.p_id); if (a.p_act === 'off' || a.p_act === 'on') s.off = a.p_act === 'off'; if (a.p_act === 'del') HKC.S.splice(HKC.S.indexOf(s), 1); if (a.p_act === 'link') s.link = a.p_person; return srv.rpcs.hk_admin(); },
    hk_code_new: () => { HKC.code = '654321'; return srv.rpcs.hk_admin(); },
  };
  const setRoles = (p, v) => srv.tbl(p + 'kv').set('roles', { id: 'roles', data: { v }, updated_at: srv.now() });
  setRoles('', { 'ed@test.kz': { role: 'editor', name: 'Тест Редактор' }, 'all@test.kz': { role: 'viewer', all: true, name: 'Тест Обзор' } });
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
  H.check('без доступа ничего не отправлено и не удалено в базе', srv.tbl('enc').size === 5 && Object.keys(roles('')).length === 2);
  const V = await comp('V', 'all@test.kz');
  for (const c of ['turan', 'permanent', 'kerege']) { const v = await H.open(V, c, 'index', 'board', 'all@test.kz'); await H.settle(v, 300); H.check('«Просмотр всех трёх городков»: ' + c, await v.evaluate(() => !document.querySelector('#sb-deny') && window.sbRole === 'viewer'), await v.evaluate(() => window.sbRole)); await v.close(); }

  H.section('Роли в списке пользователей', 'turan');
  await p.evaluate(() => { window.confirm = () => true; });
  t = await p.evaluate(() => [rolePut('all'), rolePut('editor'), roleOf({ role: 'viewer', all: true }), roleOf({ role: 'viewer' }), roleOf({})].map((x) => JSON.stringify(x)).join(' '));
  H.check('«Просмотр всех трёх городков» хранится как «просмотр» с отметкой', t === '{"role":"viewer","all":true} {"role":"editor"} "all" "viewer" "editor"', t);

  H.section('Горничные: телефон', 'turan');
  const live = (p, id, name, sur, key) => srv.tbl(p + 'people').set(String(id), { id: String(id), data: { id, name, sur, key, comp: 'ТОО EURASIA SERVICE SOLUTIONS' }, updated_at: srv.now() });
  // телефон: запросы приложения (обычный fetch) отвечает тестовый сервер
  const phone = async (name) => { const c = await comp(name, '', { width: 390, height: 780 });
    await c.route(/supabase\.co\/rest\/v1\/rpc\//, async (r) => { if (srv.offline.has(c)) return r.abort(); const fn = r.request().url().split('/').pop(), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: h });
      const js = (status, b) => r.fulfill({ status, headers: h, contentType: 'application/json', body: JSON.stringify(b) });
      try { return js(200, srv.rpcs[fn](null, r.request().postDataJSON())); } catch (e) { return js(400, { code: 'P0001', message: e.message }); } });
    return c; };
  const C = await phone('M'), m = await C.newPage(); m.on('pageerror', (e) => errs.push(e.message)); m.on('dialog', (d) => d.accept());
  const txt = () => m.evaluate(() => document.querySelector('#app').innerText), has = (re, pg = m) => pg.waitForFunction((x) => new RegExp(x).test(document.querySelector('#app').innerText), re, { timeout: 8000 });
  const U = 'http://localhost:8765/maid.html', again = async () => { await m.goto('about:blank'); await m.goto(U); };
  await m.goto(U + '#111111'); await m.waitForSelector('#jc');
  H.check('ссылка-приглашение подставляет код', await m.inputValue('#jc') === '111111');
  await m.fill('#jn', 'Айгерим'); await m.fill('#js', 'Тестова'); await m.click('#go'); await has('Код не подошёл');
  H.check('неверный код — понятное сообщение, имя не стирается', await m.inputValue('#jn') === 'Айгерим');
  await m.fill('#jc', '482 193'); await m.click('#go'); await has('Профиль закрыт');
  H.check('не живёт ни в одном городке — профиль закрыт, комнат нет', !/A1-101/.test(await txt()));
  live('', 801, 'Айгерим', 'Тестова', 'A1|102');
  await m.click('[data-a=open]'); await has('Где вы сейчас работаете');
  H.check('заселили — открылся, спрашивает блок (городок, где живёт, выбран)', await m.evaluate(() => document.querySelector('[data-a=wc].on').textContent === 'Туран' && document.querySelector('[data-a=ws]').disabled));
  await m.screenshot({ path: __dirname + '/out/Горничные_блок.png' });
  await m.click('[data-a=wb][data-v=A1]'); await m.click('[data-a=wb][data-v=A2]'); await m.click('[data-a=ws]'); await m.waitForSelector('.c', { timeout: 10000 });
  t = await txt();
  H.check('сегодня две комнаты: A1-101 (двое) и A2-7; заселённой и завтрашней нет', /Готово 0 из 2/.test(t) && /A1-101/.test(t) && /приедут: 2/.test(t) && /A2-7/.test(t) && !/A2-9|A1-110/.test(t), t);
  H.check('имён на телефоне нет', !/Скрытая|Имя1/.test(t + await m.evaluate(() => JSON.stringify(localStorage))));
  H.check('на телефоне нет прокрутки вбок', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await m.click('.c button >> nth=0'); await m.waitForFunction(() => /Готово 1 из 2/.test(document.querySelector('#app').innerText) && !/ждёт связи/.test(document.querySelector('#app').innerText));
  H.check('отметка в базе у обоих прибывающих, с указанием кто', [101, 102].every((i) => { const d = srv.tbl('enc').get(String(i)).data; return d.ready && d.rdBy === 'Айгерим Тестова'; }));
  const E = await H.open(A, 'turan', 'enclosement', null, 'ed@test.kz').catch(() => null);
  if (E) { await H.settle(E, 600); t = await E.evaluate(() => { const e = DB.enc.find((x) => x.id == 101); return e && e.ready + '|' + (document.querySelector('[title^="Отметила горничная"]') || {}).title; }); H.check('в Enclosement видно «комната готова» и кто отметил', /^true\|Отметила горничная: Айгерим Тестова/.test(t), t); }
  srv.offline.add(C);
  await m.click('.c:not(.ok) button'); await m.waitForFunction(() => /Не отправлено отметок: 1/.test(document.querySelector('#app').innerText));
  H.check('без связи отметка видна и ждёт', /ждёт связи/.test(await txt()) && !srv.tbl('enc').get('103').data.ready);
  await again(); await has('Нет связи');
  H.check('без связи приложение открывается с прежним списком', /A1-101/.test(await txt()));
  srv.offline.delete(C); await again(); await m.waitForFunction(() => /Готово 2 из 2/.test(document.querySelector('#app').innerText) && !/Не отправлено/.test(document.querySelector('#app').innerText));
  H.check('связь вернулась (приложение перезапущено) — отметка ушла сама', srv.tbl('enc').get('103').data.ready === true);
  await m.click('.c.ok button >> nth=1'); await m.waitForFunction(() => /Готово 1 из 2/.test(document.querySelector('#app').innerText)); await m.waitForTimeout(400);
  H.check('отметку можно снять', !srv.tbl('enc').get('103').data.ready);
  await m.setViewportSize({ width: 360, height: 720 }); H.check('фильтры помещаются на узком экране (360)', await m.evaluate(() => { const f = document.querySelector('.fl'); return f.scrollWidth <= f.clientWidth; })); await m.setViewportSize({ width: 390, height: 780 });
  await m.click('[data-a=left]'); H.check('«Неготовые»', !/A1-101/.test(await txt()) && /A2-7/.test(await txt()));
  await m.click('[data-a=left]'); await m.screenshot({ path: __dirname + '/out/Горничные.png' });
  await m.click('[data-a=day] >> nth=1'); H.check('завтра — своя комната', /A1-110/.test(await txt()) && /Готово 0 из 1/.test(await txt()));
  await m.click('[data-a=day] >> nth=0');
  await m.click('[data-a=work]'); await m.click('[data-a=wb][data-v=A1]'); await m.click('[data-a=ws]'); await has('Готово 0 из 1');
  H.check('сменила блок — в списке только он, «Все блоки» показывает всё', !/A1-101/.test(await txt()) && (await m.click('[data-a=mine] >> nth=1'), /A1-101/.test(await txt())));

  H.section('Горничные: вахта закончилась и началась', 'turan');
  srv.tbl('people').get('801').data.gone = srv.now();
  await m.click('.c:not(.ok) button'); await has('Профиль закрыт'); 
  H.check('выселили — профиль закрылся, отметка в базу не прошла', !srv.tbl('enc').get('103').data.ready);
  live('permanent_', 901, 'Айгерим', 'Тестова', 'C1|3'); await m.click('[data-a=open]'); await has('Где вы сейчас работаете');
  H.check('заселилась в Перманент — открылся сам, снова спрашивает блок', await m.evaluate(() => document.querySelector('[data-a=wc].on').textContent === 'Перманент' && !document.querySelector('[data-a=wb].on')));
  await m.click('[data-a=wb][data-v=C1]'); await m.click('[data-a=ws]'); await has('заездов на этот день нет|комнат к заезду нет');
  const N = await phone('N'), n = await N.newPage(); n.on('pageerror', (e) => errs.push(e.message)); live('', 802, 'Гульнара', 'Ахметова', 'A1|104');
  await n.goto(U + '#482193'); await n.fill('#jn', 'Гульнар'); await n.fill('#js', 'Ахметова'); await n.click('#go'); await has('Это вы, но имя записано иначе', n);
  await n.click('[data-a=iam]'); await has('Где вы сейчас работаете', n);
  H.check('имя в ADR записано иначе — «Это вы?» и профиль открыт', true);

  H.section('Горничные: карточка на сайте', 'turan');
  await p.bringToFront(); await p.evaluate(() => { S.dt = 'users'; go('data'); }); await p.waitForFunction(() => /На вахте: 2/.test(($('#hkc') || {}).textContent || ''));
  t = await p.evaluate(() => $('#hkc').innerText);
  H.check('код, кто на вахте, где живёт и какой блок', /482193/.test(t) && /Айгерим Тестова/.test(t) && /Permanent Camp C1-3/.test(t) && /работает: C1/.test(t) && /блок ещё не выбрала/.test(t), t);
  await p.screenshot({ path: __dirname + '/out/Горничные_сайт.png' });
  t = await p.evaluate(async () => { let x = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (s) => { x = s; } } }); await hkCopy(); return x; });
  H.check('приглашение: код и ссылка с кодом', /Код для регистрации: 482193/.test(t) && /\/maid\.html#482193$/.test(t), t);
  await p.click('#hkc .it:has-text("Айгерим") button:has-text("Отключить")'); await H.dlg(p); await p.waitForFunction(() => /На вахте: 1/.test($('#hkc').textContent));
  await m.waitForTimeout(100); await m.click('[data-a=re]'); await has('Профиль отключён');
  H.check('отключили на сайте — на телефоне закрыто; запись в истории', srv.dump('hist').some((h) => h.a === 'Горничные' && /Айгерим Тестова: отключена/.test(h.d)) || await p.evaluate(() => JSON.stringify(uiHistNow(DB)).includes('Айгерим Тестова: отключена')));
  HKC.S.push({ id: 'z', tok: 'z', name: 'Мария', sur: 'Иначе', blocks: [], camp: null, lc: null, off: false }); live('', 803, 'Mariya', 'Drugaya', 'A1|106');
  await p.evaluate(async () => { DB.people.push({ id: 803, name: 'Mariya', sur: 'Drugaya', key: 'A1|106', comp: 'ТОО Тест' }); HK.all = true; await hkLoad(); });
  await p.click('#hkc .it:has-text("Мария") button:has-text("Привязать")'); await p.fill('#hkl', 'Друг'); await p.click('#hkl-r .nf-i >> nth=0'); await p.click('#uidlg button[data-v="1"]'); await p.waitForFunction(() => /На вахте: 2/.test($('#hkc').textContent));
  H.check('«Привязать»: другое имя в ADR — профиль открыт', HKC.S.find((x) => x.id === 'z').link === '803');
  const vv = await H.open(V, 'turan', 'index', 'board', 'all@test.kz'); await H.settle(vv, 200);
  H.check('«просмотр» карточку горничных не видит', await vv.evaluate(() => { S.dt = 'users'; go('data'); return !$('#hkc'); }));
  H.check('без ошибок на страницах', !errs.length, errs.join(' | '));
  await b.close();
  console.log(`Итого: ${H.R.ok} ok / ${H.R.fail} fail`); process.exit(H.R.fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
