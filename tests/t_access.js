// Доступ по городкам (supabase/v108.sql), страница горничных maid.html и выдача кодов до приезда (supabase/v112.sql)
const H = require('./harness');
H.XMV = true;
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [], PFX = { '': 'turan', permanent_: 'permanent', kerege_: 'kerege' };
  const now = srv.now(), iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const mail = {}, who = (pg) => pg.context().mail;
  // то же, что делает база
  const roles = (p) => ((srv.tbl(p + 'kv').get('roles') || {}).data || {}).v || {};
  const acc = (e, p) => { const u = roles(p)[e], al = Object.keys(PFX).some((q) => (roles(q)[e] || {}).all); return u && !u.all ? (u.role === 'viewer' ? 'view' : 'full') : al ? 'view' : 'none'; };
  // горничные: S — профили { id, code, name, adr: имя в общем виде, toks… }. Имя сравниваем просто строкой: свёртку кириллицы проверяет SQL-тест
  const HKC = { S: [] }, hkS = (t) => HKC.S.find((x) => x.toks.includes(t)), hkN = (y) => y.name + ' ' + y.sur;
  const hkLive = (s) => { for (const p of Object.keys(PFX)) { const x = srv.dump(p + 'people').find((y) => !y.gone && s.adr.includes(hkN(y)) && !(s.emp && y.emp && s.emp !== y.emp)); if (x) return { p, id: String(x.id), k: x.key }; } return null; };
  const hkMe = (t) => { const s = hkS(t); if (!s) return { no: true }; const l = hkLive(s), o = { name: s.name, off: s.off, on: !!l && !s.off }; if (!o.on) return o;
    return { ...o, live: l.p, camp: s.lc !== l.p ? l.p : s.camp, blocks: s.lc !== l.p ? [] : s.blocks, ask: !s.blocks.length || s.lc !== l.p, all: { '': ['A1', 'A2', 'B1'], permanent_: ['C1'], kerege_: ['1A'] } }; };
  srv.rpcs = {
    camp_access: (pg, a) => acc(who(pg), a.p_prefix),
    session_ok: () => true,
    camp_find: (pg, a) => ({ people: srv.dump(a.p_prefix + 'people'), assign: srv.dump(a.p_prefix + 'assign') }),
    enc_peek: (pg, a) => srv.dump(a.p_prefix + 'enc').filter((e) => a.p_days.includes(e.date)),
    enc_put: (pg, a) => { a.p_rows.forEach((r) => srv.tbl(a.p_prefix + 'enc').set(String(r.id), { id: String(r.id), data: r, updated_at: srv.now() })); return a.p_rows.length; },
    // горничные: упрощённая копия правил базы (сами правила проверяются на PostgreSQL)
    hk_login: (pg, a) => { if (HKC.wait) return { err: 'wait' }; const s = HKC.S.find((x) => x.code === a.p_code); if (!s || (s.pre && !hkLive(s))) return { err: 'code' }; if (!s.open && !s.pre && !s.toks.includes(a.p_was)) return { err: 'used' }; s.open = s.pre = false; const tok = 'tok' + s.code + s.toks.length; s.toks.push(tok); return { tok }; },
    hk_me: (pg, a) => hkMe(a.p_tok),
    hk_work: (pg, a) => { const s = hkS(a.p_tok); Object.assign(s, { camp: a.p_prefix, blocks: a.p_blocks, lc: hkLive(s).p }); return hkMe(a.p_tok); },
    hk_list: (pg, a) => { const o = hkMe(a.p_tok); return o.on ? { ...o, rooms: srv.dump(o.camp + 'enc').filter((e) => e.type === 'in' && a.p_days.includes(e.date)).map((e) => ({ id: String(e.id), date: e.date, time: e.time || '', b: e.block, r: e.room, ready: !!e.ready, done: !!e.done, live: 0 })) } : o; },
    hk_ready: (pg, a) => { const o = hkMe(a.p_tok); if (!o.on) throw new Error('Профиль закрыт'); const ev = []; a.p_ids.forEach((id) => { const T = srv.tbl(a.p_prefix + 'enc'), w = T.get(id), d = { ...w.data }; if (a.p_on) Object.assign(d, { ready: true, rdBy: o.name, rdAt: srv.now() }); else delete d.ready; const row = { id, data: d, updated_at: srv.now() }; T.set(id, row); ev.push({ eventType: 'UPDATE', new: row, old: { id } }); }); srv.broadcast(a.p_prefix + 'enc', ev, pg); return ev.length; },
    hk_admin: () => ({ ...(HKC.v ? { v: HKC.v } : {}), wait: !!HKC.wait, bad: HKC.wait ? 31 : 0, rows: HKC.S.map((s) => { const l = hkLive(s); return { id: s.id, code: s.code, name: s.name, off: s.off, open: s.open || (s.pre && l) ? iso(7) + 'T10:00:00Z' : null, pre: !!s.pre, emp: s.emp || null, on: !!l && !s.off, live: l && l.p, pid: l && l.id, k: l && l.k, camp: s.camp, blocks: s.blocks, seen: s.toks.length ? srv.now() : null }; }) }),
    hk_admin_add: (pg, a) => { const y = srv.dump(a.p_prefix + 'people').find((x) => String(x.id) === a.p_person), was = HKC.S.find((s) => s.adr.includes(hkN(y))), id = was ? was.id : 'u' + HKC.S.length;
      if (was) was.open = true; else HKC.S.push({ id, code: '482' + HKC.S.length, open: true, name: hkN(y), adr: [hkN(y)], toks: [], blocks: [], camp: null, lc: null, off: false }); return { ...srv.rpcs.hk_admin(), id, was: !!was }; },
    hk_admin_pre: (pg, a) => { HKC.pre = a; const was = HKC.S.find((s) => s.adr.includes(a.p_name)), id = was ? was.id : 'w' + HKC.S.length;
      if (was) was.pre = true; else HKC.S.push({ id, code: '730' + HKC.S.length, pre: true, emp: a.p_emp || null, name: a.p_name, adr: [a.p_name], toks: [], blocks: [], camp: null, lc: null, off: false }); return { ...srv.rpcs.hk_admin(), id, was: !!was }; },
    hk_admin_set: (pg, a) => { const s = HKC.S.find((x) => x.id === a.p_id); if (a.p_act === 'off' || a.p_act === 'on') s.off = a.p_act === 'off'; if (a.p_act === 'open') s.open = true; if (a.p_act === 'free') HKC.wait = false; if (a.p_act === 'del') HKC.S.splice(HKC.S.indexOf(s), 1); if (a.p_act === 'link') s.adr.push(hkN(srv.dump(a.p_prefix + 'people').find((x) => String(x.id) === a.p_person))); return srv.rpcs.hk_admin(); },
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
  const live = (p, id, name, sur, key, comp = 'ТОО EURASIA SERVICE SOLUTIONS') => srv.tbl(p + 'people').set(String(id), { id: String(id), data: { id, name, sur, key, comp, in: iso(0), out: iso(14) }, updated_at: srv.now() }) && srv.broadcast(p + 'people', [{ eventType: 'INSERT', new: srv.tbl(p + 'people').get(String(id)), old: null }]);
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
  // ресепшен: «Новый код» → нашли по-русски среди жильцов → код
  live('', 800, 'Aigerim', 'Kolleginova', 'A1|101', 'ТОО Тест'); live('', 801, 'Aigerim', 'Testova', 'A1|102'); live('permanent_', 850, 'Gulnara', 'Akhmetova', 'C1|2');
  await p.bringToFront(); await p.evaluate(() => { S.dt = 'users'; go('data'); }); await p.waitForFunction(() => /Кодов пока нет/.test(($('#hkc') || {}).textContent || '') && DB.people.some((x) => x.id === 801));
  await p.click('#hkc button:has-text("Новый код")');
  H.check('пока никто не выбран, «Выдать код» не нажимается', await p.isDisabled('#uidlg button[data-v="1"]'));
  await p.fill('#hkl', 'Айгерим'); t = await p.evaluate(() => HK.f.map((x) => x.n).join('|'));
  H.check('поиск по-русски находит латиницу; одинаково подходят — первой своя компания', t.startsWith('Aigerim Testova|') && t.includes('Kolleginova'), t);
  await p.fill('#hkl', 'Айгерим Тестова'); await p.click('#hkl-r .nf-i >> nth=0'); await p.screenshot({ path: __dirname + '/out/Горничные_поиск.png' });
  t = await H.dlg(p); await p.waitForSelector('#uidlg .hk-c.big'); t = await p.textContent('#uidlg');
  H.check('после выбора показан личный код', /Aigerim Testova/.test(t) && /4820/.test(t), t); await p.screenshot({ path: __dirname + '/out/Горничные_код.png' });
  t = await p.evaluate(async () => { window.CB = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (s) => { window.CB = s; } } }); $('#uidlg button[data-v="1"]').click(); await new Promise((r) => setTimeout(r, 100)); return CB; });
  H.check('сообщение для неё: имя, код и ссылка с кодом', /Aigerim Testova, ваш код: 4820/.test(t) && /\/maid\.html#4820$/.test(t), t);
  await p.click('#hkc button:has-text("Новый код")'); await p.fill('#hkl', 'Тестова'); await p.waitForFunction(() => /код 4820/.test($('#hkl-r').textContent)); await p.press('#hkl', 'Enter'); await p.waitForTimeout(150); H.check('первый Enter только выбирает', /выбрана/.test(await p.textContent('#hkl-r'))); await p.keyboard.press('Enter'); await p.waitForFunction(() => /Код у неё уже есть/.test($('#uidlg').textContent));
  H.check('второй раз — тот же код, а не новый (Enter выбирает первую)', HKC.S.length === 1); await H.dlg(p, false);
  await p.click('#hkc button:has-text("Новый код")'); await p.fill('#hkl', 'Гульнара Ахметова'); await p.waitForFunction(() => /Permanent Camp C1-2/.test($('#hkl-r').textContent)); await p.click('#hkl-r .nf-i'); await H.dlg(p); await p.waitForFunction(() => /4821/.test($('#uidlg').textContent)); await H.dlg(p, false);
  H.check('находит и жильцов других городков', HKC.S[1].name === 'Gulnara Akhmetova');
  t = await p.evaluate(() => JSON.stringify(uiHistNow(DB))) + JSON.stringify(srv.dump('hist'));
  H.check('в истории «выдан код», но самого кода нет', /Aigerim Testova: выдан код/.test(t) && !/482[01]/.test(t.replace(/"(at|id|t|updated_at)":"?[^,}]*/g, '')));
  await p.fill('#hk-q', 'тестова'); t = await p.innerText('#hk-l'); H.check('забыла код: находится по фамилии', /Aigerim Testova/.test(t) && /4820/.test(t) && !/Gulnara/.test(t), t);
  await p.fill('#hk-q', '4821'); t = await p.innerText('#hk-l'); H.check('и по номеру: кто под ним', /Gulnara/.test(t) && !/Aigerim/.test(t), t);
  await p.fill('#hk-q', ''); await p.screenshot({ path: __dirname + '/out/Горничные_сайт.png' });

  // телефон
  await m.bringToFront(); await m.goto(U + '#1112'); await m.waitForSelector('#jc');
  H.check('ссылка из сообщения подставляет код', await m.inputValue('#jc') === '1112'); await m.screenshot({ path: __dirname + '/out/Горничные_вход.png' });
  await m.click('#go'); await has('Код не подошёл'); await m.fill('#jc', '48'); await m.click('#go'); await has('В коде 4 цифры');
  H.check('неверный и неполный код — понятные сообщения', true);
  srv.tbl('people').get('801').data.gone = srv.now();
  await m.fill('#jc', '48 20');
  await m.click('#go'); await has('Профиль закрыт');
  H.check('не живёт ни в одном городке — профиль закрыт, комнат нет', !/A1-101/.test(await txt()));
  delete srv.tbl('people').get('801').data.gone;
  await m.click('[data-a=open]'); await has('Где вы сейчас работаете');
  H.check('заселили — открылся, спрашивает блок (городок, где живёт, выбран)', await m.evaluate(() => document.querySelector('[data-a=wc].on').textContent === 'Туран' && document.querySelector('[data-a=ws]').disabled));
  await m.screenshot({ path: __dirname + '/out/Горничные_блок.png' });
  await m.click('[data-a=wb][data-v=A1]'); await m.click('[data-a=wb][data-v=A2]'); await m.click('[data-a=ws]'); await m.waitForSelector('.c', { timeout: 10000 });
  t = await txt();
  H.check('сегодня две комнаты: A1-101 (двое) и A2-7; заселённой и завтрашней нет', /Готово 0 из 2/.test(t) && /A1-101/.test(t) && /приедут: 2/.test(t) && /A2-7/.test(t) && !/A2-9|A1-110/.test(t), t);
  H.check('имён на телефоне нет', !/Скрытая|Имя1/.test(t + await m.evaluate(() => JSON.stringify(localStorage))));
  H.check('на телефоне нет прокрутки вбок', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await m.click('.c button >> nth=0'); await m.waitForFunction(() => /Готово 1 из 2/.test(document.querySelector('#app').innerText) && !/ждёт связи/.test(document.querySelector('#app').innerText));
  H.check('отметка в базе у обоих прибывающих, с указанием кто', [101, 102].every((i) => { const d = srv.tbl('enc').get(String(i)).data; return d.ready && d.rdBy === 'Aigerim Testova'; }));
  const E = await H.open(A, 'turan', 'enclosement', null, 'ed@test.kz').catch(() => null);
  if (E) { await H.settle(E, 600); t = await E.evaluate(() => { const e = DB.enc.find((x) => x.id == 101); return e && e.ready + '|' + (document.querySelector('[title^="Отметила горничная"]') || {}).title; }); H.check('в Enclosement видно «комната готова» и кто отметил', /^true\|Отметила горничная: Aigerim Testova/.test(t), t); }
  srv.offline.add(C);
  await m.click('.c:not(.ok) button'); await m.waitForFunction(() => /Не отправлено отметок: 1/.test(document.querySelector('#app').innerText));
  H.check('без связи отметка видна и ждёт', /ждёт связи/.test(await txt()) && !srv.tbl('enc').get('103').data.ready);
  await again(); await has('Нет связи');
  H.check('без связи приложение открывается с прежним списком', /A1-101/.test(await txt()));
  srv.offline.delete(C); await again(); await m.waitForFunction(() => /Готово 2 из 2/.test(document.querySelector('#app').innerText) && !/Не отправлено/.test(document.querySelector('#app').innerText));
  H.check('связь вернулась (приложение перезапущено) — отметка ушла сама', srv.tbl('enc').get('103').data.ready === true);
  await m.click('.c.ok button >> nth=1'); await m.waitForFunction(() => /Готово 1 из 2/.test(document.querySelector('#app').innerText)); await m.waitForTimeout(400);
  H.check('отметку можно снять', !srv.tbl('enc').get('103').data.ready);
  await m.setViewportSize({ width: 360, height: 720 }); await m.addStyleTag({ content: 'button{letter-spacing:3px}' });   // широкий или крупный шрифт телефона
  H.check('узкий экран и крупный шрифт: все кнопки видны целиком', await m.evaluate(() => [...document.querySelectorAll('.fl button, .top button, .c button')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && e.scrollWidth <= e.clientWidth; })));
  await m.evaluate(() => document.head.lastElementChild.remove()); await m.setViewportSize({ width: 390, height: 780 });
  await m.evaluate(() => { document.querySelector('.c').dataset.same = 1; }); await m.evaluate(() => dispatchEvent(new Event('online'))); await m.waitForTimeout(500);
  H.check('ничего не изменилось — список не перерисован под пальцем', await m.evaluate(() => !!document.querySelector('.c').dataset.same));
  await m.click('[data-a=re]'); await m.waitForFunction(() => /обновить/.test(document.querySelector('.ft').innerText)); await m.click('[data-a=left]'); H.check('«Неготовые»', !/A1-101/.test(await txt()) && /A2-7/.test(await txt()));
  await m.click('[data-a=left]'); await m.screenshot({ path: __dirname + '/out/Горничные.png' });
  await m.click('[data-a=day] >> nth=1'); H.check('завтра — своя комната', /A1-110/.test(await txt()) && /Готово 0 из 1/.test(await txt()));
  await m.click('[data-a=day] >> nth=0');
  await m.click('[data-a=work]'); await m.click('[data-a=wb][data-v=A1]'); await m.click('[data-a=ws]'); await has('Готово 0 из 1');
  H.check('сменила блок — в списке только он, «Все блоки» показывает всё', !/A1-101/.test(await txt()) && (await m.click('[data-a=mine] >> nth=1'), /A1-101/.test(await txt())));

  // ничего не нажимаем и страницу не обновляем: карточка и телефон меняются сами
  H.section('Всё обновляется само', 'turan');
  const card = (re, ms = 6000) => p.waitForFunction((x) => new RegExp(x).test($('#hkc').innerText.replace(/\s+/g, ' ')), re, { timeout: ms }).then(() => true, () => false);
  await p.bringToFront(); await p.fill('#hk-q', ''); H.check('на сайте обе на вахте', await card('На вахте: 2'), await p.innerText('#hkc'));
  await p.evaluate(() => document.activeElement.blur()); await p.waitForTimeout(1200);         // чтобы карточку не обновил уход курсора из поля
  await p.evaluate(() => { window.TST = []; const t = toast; window.toast = (x) => { TST.push(x); t(x); }; checkout(801); }); await H.dlg(p); let t0 = Date.now();
  H.check('выселили на этом компьютере — в карточке сразу не на вахте', await card('На вахте: 1 · остальные: 1'), await p.innerText('#hkc')); console.log('   карточка через', Date.now() - t0, 'мс');
  t0 = Date.now(); await m.waitForFunction(() => /Профиль закрыт/.test(document.querySelector('#app').innerText), null, { timeout: 14000 }).catch(() => {});
  H.check('на телефоне профиль закрылся сам', /Профиль закрыт/.test(await txt())); console.log('   телефон через', Date.now() - t0, 'мс');
  await p.focus('#hk-q');                                                                    // курсор в поле не мешает
  live('', 802, 'Aigerim', 'Testova', 'A2|4'); H.check('заселили на другом компьютере — снова на вахте', await card('На вахте: 2') && /A2-4/.test(await p.innerText('#hkc')), await p.innerText('#hkc'));
  await m.waitForFunction(() => /Готово|выберите свои блоки/.test(document.querySelector('#app').innerText), null, { timeout: 14000 }).catch(() => {}); t = await txt();
  H.check('на телефоне профиль открылся сам', /Готово|выберите свои блоки/.test(t), t);
  srv.tbl('permanent_people').get('850').data.gone = srv.now(); H.check('выселили в другом городке — видно и здесь', await card('На вахте: 1 · остальные: 1', 18000), await p.innerText('#hkc'));
  delete srv.tbl('permanent_people').get('850').data.gone; const f0 = srv.rpcs.hk_admin; srv.rpcs.hk_admin = () => { throw new Error('network error (test)'); };
  await p.evaluate(() => { TST.length = 0; hkLoad(); }); H.check('связь пропала: в карточке сказано, что список прежний, всплывающих сообщений нет', await card('Нет связи с базой. Список на') && await p.evaluate(() => TST.length === 0));
  srv.rpcs.hk_admin = f0; H.check('связь вернулась — список сам стал свежим', await card('На вахте: 2', 18000) && !/Нет связи/.test(await p.innerText('#hkc')), await p.innerText('#hkc'));
  // живёт в Перманенте, работает в Туране. У ресепшена Турана нет прав на Перманент, у ресепшена Перманента — на Туран.
  // Три действия подряд быстрее 4 секунд: запасная проверка раз в 15 секунд так совпасть не может
  { const D = await comp('D', 'pm@test.kz'), w = await H.open(D, 'permanent', 'index', 'board', 'pm@test.kz'); w.on('pageerror', (e) => errs.push(e.message)); await H.settle(w, 300);
    srv.tbl('rooms').set('A1|102', { id: 'A1|102', data: { n: 2 }, updated_at: srv.now() });      // без комнат «Проживание» показывает «Данных пока нет», а не поиск
    const f = await H.open(A, 'turan', 'index', 'board', 'ed@test.kz'); await f.fill('#q', 'Akhmetova'); const found = (y, ms) => f.waitForFunction((y) => /Gulnara Akhmetova/.test(document.querySelector('#main').textContent) === y, y, { timeout: ms }).then(() => true, () => false);
    H.check('поиск в Туране находит её в Перманенте', await found(true, 8000)); await p.bringToFront(); srv.signals = [];
    const ms = [], quick = async (re) => { const t = Date.now(), ok = await card(re, 4000); ms.push(ok ? Date.now() - t : '—'); return ok; };
    await w.evaluate(() => { checkout(850); }); await H.dlg(w); const o1 = await quick('На вахте: 1 · остальные: 1'), gone = await found(false, 8000);
    await w.evaluate(() => { DB.people.push({ id: 851, name: 'Gulnara', sur: 'Akhmetova', key: 'C1|3', in: today(), comp: 'EURASIA SERVICE SOLUTIONS' }); save(); }); const o2 = await quick('На вахте: 2');
    await w.evaluate(() => { checkout(851); }); await H.dlg(w); const o3 = await quick('На вахте: 1 · остальные: 1');
    H.check('выселили, заселили, выселили на сайте Перманента — карточка в Туране меняется сразу', o1 && o2 && o3, ms.join(', ') + ' мс'); console.log('   другой городок через', ms.join(', '), 'мс');
    H.check('и из поиска в Туране она пропала сама', gone);
    H.check('в сигнале только название городка, без имён', srv.signals.length > 0 && srv.signals.every((x) => JSON.stringify(x.m.payload) === '{"c":"permanent"}'), JSON.stringify(srv.signals).slice(0, 300));
    await D.close(); await f.close(); srv.tbl('permanent_people').delete('851'); delete srv.tbl('permanent_people').get('850').data.gone; await p.evaluate(() => hkLoad()); await card('На вахте: 2'); }
  if (await m.$('[data-a=ws]')) { await m.click('[data-a=wb][data-v=A1]'); await m.click('[data-a=wb][data-v=A2]'); await m.click('[data-a=ws]'); await m.waitForSelector('.c'); }
  const bl = hkS(await m.evaluate(() => JSON.parse(localStorage.hk_tok))); await m.click('[data-a=work]'); await has('Где вы сейчас работаете');
  srv.tbl('people').get('802').data.gone = srv.now(); await m.waitForFunction(() => /Профиль закрыт/.test(document.querySelector('#app').innerText), null, { timeout: 14000 }).catch(() => {});
  H.check('выселили, пока на телефоне открыт выбор блока, — закрылся сам', /Профиль закрыт/.test(await txt()));
  srv.tbl('people').set('801', { id: '801', data: { id: 801, name: 'Aigerim', sur: 'Testova', key: 'A1|102', in: iso(0) }, updated_at: srv.now() }); Object.assign(bl, { lc: '', camp: '', blocks: ['A2'] });
  await m.waitForSelector('.c, .fl', { timeout: 14000 }); await m.waitForFunction(() => /Готово/.test(document.querySelector('#app').innerText)); await m.click('[data-a=mine] >> nth=1');

  H.section('Горничные: вахта закончилась и началась', 'turan');
  srv.tbl('people').get('801').data.gone = srv.now();
  await m.click('.c:not(.ok) button'); await has('Профиль закрыт'); 
  H.check('выселили — профиль закрылся, отметка в базу не прошла', !srv.tbl('enc').get('103').data.ready);
  live('permanent_', 901, 'Aigerim', 'Testova', 'C1|3'); await m.click('[data-a=open]'); await has('Где вы сейчас работаете');
  H.check('заселилась в Перманент — открылся сам, снова спрашивает блок', await m.evaluate(() => document.querySelector('[data-a=wc].on').textContent === 'Перманент' && !document.querySelector('[data-a=wb].on')));
  await m.click('[data-a=wb][data-v=C1]'); await m.click('[data-a=ws]'); await has('заездов на этот день нет|комнат к заезду нет');

  H.section('Горничные: новый телефон', 'turan');
  const N = await phone('N'), n = await N.newPage(); n.on('pageerror', (e) => errs.push(e.message)); await n.goto(U + '#4820'); await n.click('#go'); await has('Разрешить вход', n);
  H.check('введённый код на чужом телефоне не срабатывает', !(await n.evaluate(() => localStorage.hk_tok)));
  await m.bringToFront(); await m.click('[data-a=out]'); await m.waitForSelector('#jc'); await m.fill('#jc', '4820'); await m.click('#go'); await has('комнат к заезду нет|заездов на этот день нет');
  H.check('вышла и вошла на своём телефоне — разрешение не нужно', true);
  await p.bringToFront(); await p.evaluate(() => hkLoad()); await p.click('#hkc .it:has-text("Testova") button:has-text("Разрешить вход")'); await p.waitForFunction(() => /код можно ввести до/.test($('#hkc .it').textContent + $('#hk-l').textContent) && !$('#hkc .it:nth-child(1) button[onclick*="open"]'));
  await n.bringToFront(); await n.click('#go'); await has('комнат к заезду нет|заездов на этот день нет', n);
  H.check('ресепшен разрешил — тот же код работает на новом телефоне', HKC.S[0].toks.length === 3);

  H.section('Горничные: айфон', 'turan');
  const iph = async (nm, st) => { const c = await phone(nm), g = await c.newPage(); g.on('pageerror', (e) => errs.push(e.message)); await g.addInitScript((s) => { Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1' }); Object.defineProperty(navigator, 'standalone', { get: () => s }); }, st); await g.goto(U + '#4820'); return g; };
  const i1 = await iph('I1', false); await has('Поделиться', i1); t = await i1.innerText('#app');
  H.check('в Safari — как поставить значок и код, а поля для кода нет', /На экран/.test(t) && /4820/.test(t) && !(await i1.$('#jc')) && await i1.evaluate(() => location.hash === '#4820'), t); await i1.screenshot({ path: __dirname + '/out/Горничные_айфон.png' });
  H.check('подсказка помещается на экране', await i1.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('[data-a=here]').getBoundingClientRect().bottom <= innerHeight));
  await i1.click('[data-a=here]'); H.check('можно войти и в браузере', await i1.inputValue('#jc') === '4820');
  const i2 = await iph('I2', true); await i2.waitForSelector('#jc'); H.check('открыли со значка — сразу вход, код подставлен', await i2.inputValue('#jc') === '4820');
  H.check('значок и запуск без рамки браузера заданы', await i2.evaluate(async () => { const l = document.querySelector('link[rel=apple-touch-icon]'), r = await fetch(l.href); return r.ok && /png/.test(r.headers.get('content-type')) && !!document.querySelector('meta[name=apple-mobile-web-app-capable]'); }));

  H.section('Горничные: список на сайте', 'turan');
  await p.bringToFront(); await p.evaluate(() => hkLoad()); await p.waitForFunction(() => /работает: C1/.test($('#hk-l').textContent)); t = await p.innerText('#hkc');
  H.check('кто на вахте, где живёт, блок, заходила ли', /На вахте: 2/.test(t) && /Permanent Camp C1-3/.test(t) && /ещё не заходила/.test(t), t);
  await p.click('#hkc .it:has-text("Testova") button:has-text("Отключить")'); await H.dlg(p); await p.waitForFunction(() => /На вахте: 1/.test($('#hkc').textContent));
  await m.waitForTimeout(100); await m.click('[data-a=re]'); await has('Профиль отключён');
  H.check('отключили на сайте — на телефоне закрыто; запись в истории', (JSON.stringify(srv.dump('hist')) + await p.evaluate(() => JSON.stringify(uiHistNow(DB)))).includes('Aigerim Testova: отключена'));
  srv.tbl('permanent_people').get('850').data.gone = srv.now(); live('', 803, 'Gulnar', 'Ahmetovna', 'A1|106');
  await p.waitForFunction(() => DB.people.some((x) => x.id === 803)); await p.evaluate(() => { HK.all = true; hkLoad(); }); await p.click('#hkc .it:has-text("Akhmetova") button:has-text("Привязать")');
  await p.fill('#hkl', 'Гульнар'); await p.click('#hkl-r .nf-i:has-text("Ahmetovna")'); await p.click('#uidlg button[data-v="1"]'); await p.waitForFunction(() => /На вахте: 1/.test($('#hkc').textContent) && /A1-106/.test($('#hkc').textContent));
  H.check('«Привязать»: имя в новой записи другое — код прежний, профиль открыт', HKC.S[1].adr.length === 2 && HKC.S[1].code === '4821');
  HKC.wait = true; await p.evaluate(() => hkLoad()); await p.waitForFunction(() => /неверных кодов за сутки: 31/.test($('#hkc').textContent)); await p.screenshot({ path: __dirname + '/out/Горничные_пауза.png' });
  await p.click('#hkc button:has-text("Снять паузу")'); await p.waitForFunction(() => !/неверных кодов/.test($('#hkc').textContent));
  H.check('кто-то подбирает код — ресепшен видит и снимает паузу', !HKC.wait);
  await p.click('#hkc .it:has-text("Testova") button[title="Удалить"]'); await H.dlg(p); await p.waitForFunction(() => !/Testova/.test($('#hk-l').textContent)); await m.bringToFront(); await m.click('[data-a=open]'); await has('код больше не действует');
  H.check('удалили — телефон просит новый код', HKC.S.length === 1);

  H.section('Горничные: код до приезда', 'turan');
  const dlgT = () => p.evaluate(() => $('#uidlg').innerText.replace(/\s+/g, ' ')), find = async (q, re) => { await p.fill('#hkl', q); await p.waitForFunction((x) => new RegExp(x).test($('#hkl-r').innerText), re, { timeout: 6000 }).catch(() => {}); return (await p.innerText('#hkl-r')).replace(/\s+/g, ' '); };
  enc(201, 2, 'A1', '120', { name: 'Madina', sur: 'Zaezdova', emp: '00777', comp: 'EURASIA SERVICE SOLUTIONS' }); srv.broadcast('enc', [{ eventType: 'INSERT', new: srv.tbl('enc').get('201'), old: null }]);
  await p.bringToFront(); await p.waitForFunction(() => DB.enc.some((e) => e.id === 201)); await p.click('#hkc button:has-text("Новый код")'); t = await find('Мадина Заездова', 'Никого');
  H.check('v112.sql ещё не выполнен: сказано, что сделать, всё остальное по-старому', /Сначала заселите её/.test(t) && /supabase\/v112\.sql/.test(t), t); await H.dlg(p, false);
  HKC.v = 112; await p.evaluate(() => hkCall('hk_admin', undefined, true)); await p.click('#hkc button:has-text("Новый код")');
  t = await find('Тестова', 'Permanent'); H.check('кто уже живёт (в любом городке), показан как жилец, а не как «ещё не приехала»', /Permanent Camp C1-3/.test(t) && await p.evaluate(() => HK.f.length > 0 && !HK.f.some((x) => x.away)), t);
  t = await find('Мадина', 'Zaezdova'); H.check('находит ту, что ещё не приехала: дата заезда, комната, таб. №', /Madina Zaezdova/.test(t) && t.includes('заезд ' + iso(2).split('-').reverse().slice(0, 2).join('.') + ' · A1-120') && /таб\. 777/.test(t) && !/нет в списках/.test(t), t);
  await p.click('#hkl-r .nf-i'); await p.screenshot({ path: __dirname + '/out/Горничные_заранее_поиск.png' }); await H.dlg(p); await p.waitForSelector('#uidlg .hk-c.big'); t = await dlgT();
  H.check('код выдан до заселения, сказано, когда заработает', /7301/.test(t) && /Передать его можно уже сейчас/.test(t) && JSON.stringify(HKC.pre) === '{"p_name":"Madina Zaezdova","p_emp":"777","p_own":true}', t + JSON.stringify(HKC.pre)); await p.screenshot({ path: __dirname + '/out/Горничные_заранее_код.png' });
  await p.click('#uidlg button:has-text("Ещё один код")'); await p.waitForSelector('#hkl');
  t = await find('Айнур', 'Никого'); H.check('«Ещё один код» — сразу следующая; по одному имени код не выдаётся', /Введите имя и фамилию полностью/.test(t) && await p.isDisabled('#uidlg button[data-v="1"]'), t);
  t = await find('Айнур  Новикова', 'нет в списках'); H.check('нет ни в одном списке — можно выдать на введённое имя', /^Айнур Новикова нет в списках/.test(t) && !(await p.isVisible('#hkl-e')), t);
  await p.click('#hkl-r .nf-i'); await p.fill('#hkl-e', ' 888 '); await p.screenshot({ path: __dirname + '/out/Горничные_заранее_вручную.png' }); await H.dlg(p); await p.waitForSelector('#uidlg .hk-c.big');
  t = await p.evaluate(async () => { window.CB = ''; $('#uidlg button[data-v="1"]').click(); await new Promise((r) => setTimeout(r, 100)); return CB; });
  H.check('таб. № передан, в сообщении для неё — что код заработает после заселения', JSON.stringify(HKC.pre) === '{"p_name":"Айнур Новикова","p_emp":"888","p_own":true}' && /ваш код: 7302\nКод заработает после заселения\./.test(t), t + JSON.stringify(HKC.pre));
  t = await p.innerText('#hkc'); H.check('в карточке: «ждут заезда: 2», «Разрешить вход» и «Отключить» у них не нужны', /ждут заезда: 2/.test(t) && (t.match(/ждёт заезда/g) || []).length === 2 && await p.evaluate(() => ![...document.querySelectorAll('#hkc .it')].some((e) => /ждёт заезда/.test(e.textContent) && /Разрешить вход|Отключить/.test(e.textContent))), t); await p.screenshot({ path: __dirname + '/out/Горничные_заранее.png' });
  await p.click('#hkc button:has-text("Новый код")'); t = await find('Мадина', 'код 7301'); H.check('в поиске видно, что код у неё уже есть', /код 7301/.test(t), t); await H.dlg(p, false);
  const K = await phone('K'), k = await K.newPage(); k.on('pageerror', (e) => errs.push(e.message)); await k.goto(U + '#7301'); await k.click('#go'); await has('Код не подошёл', k); t = await k.innerText('#app');
  H.check('до заселения телефон код не принимает и подсказывает почему', /ещё не заселили/.test(t) && !(await k.evaluate(() => localStorage.hk_tok)), t);
  await p.bringToFront(); await p.evaluate(() => document.activeElement.blur()); live('', 810, 'Madina', 'Zaezdova', 'A1|120');
  H.check('заселили — в карточке сама стала «на вахте»', await card('На вахте: 2 · ждут заезда: 1') && /A1-120/.test(await p.innerText('#hkc')), await p.innerText('#hkc'));
  await k.bringToFront(); await k.click('#go'); await has('Где вы сейчас работаете', k); H.check('и тот же код сразу сработал, на ресепшене ничего не нажимали', HKC.S.find((x) => x.code === '7301').toks.length === 1);
  srv.tbl('people').set('811', { id: '811', data: { id: 811, name: 'Айнур', sur: 'Новикова', key: 'A1|121', emp: '889', comp: 'EURASIA SERVICE SOLUTIONS', in: iso(0) }, updated_at: srv.now() }); await p.bringToFront(); srv.broadcast('people', [{ eventType: 'INSERT', new: srv.tbl('people').get('811'), old: null }]);
  H.check('таб. № указан с ошибкой: карточка сама говорит, что заселён человек с таким именем, и предлагает «Привязать»', await card('В ADR живёт Айнур Новикова \\(.*A1-121, таб\\. 889.*а код выдан на таб\\. 888\\. Это она — нажмите «Привязать»') && !/В ADR живёт Madina/.test(await p.innerText('#hkc')), await p.innerText('#hkc')); await p.screenshot({ path: __dirname + '/out/Горничные_заранее_номер.png' });
  t = JSON.stringify(srv.dump('hist')) + await p.evaluate(() => JSON.stringify(uiHistNow(DB))); H.check('в истории — кому выдан код до приезда, без самого кода', /Madina Zaezdova: выдан код до приезда/.test(t) && !/730[12]/.test(t.replace(/"(at|id|t|updated_at)":"?[^,}]*/g, '')));
  const vv = await H.open(V, 'turan', 'index', 'board', 'all@test.kz'); await H.settle(vv, 200);
  H.check('«просмотр» карточку горничных не видит', await vv.evaluate(() => { S.dt = 'users'; go('data'); return !$('#hkc'); }));
  H.check('без ошибок на страницах', !errs.length, errs.join(' | '));
  await b.close();
  console.log(`Итого: ${H.R.ok} ok / ${H.R.fail} fail`); process.exit(H.R.fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
