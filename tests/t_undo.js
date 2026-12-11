// Состояние комнаты (уборка / ремонт / неисправно) и отмена действия из истории
const H = require('./harness');
const ROLES = { 'admin@test.kz': { role: 'editor', name: 'Эльдар' }, 'b@test.kz': { role: 'editor', name: 'Айгерим' }, 'view@test.kz': { role: 'viewer', name: 'Админ' } };
const addD = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
(async () => {
  H.makePages();
  const b = await H.launch(); const srv = new H.Server(); const errs = [];
  const A = await H.computer(b, srv, 'A'), B = await H.computer(b, srv, 'B'), V = await H.computer(b, srv, 'V');
  const watch = (p, n) => p.on('pageerror', (e) => errs.push(n + ': ' + e.message));
  const S2 = (p) => H.settle(p, 300);
  const p = await H.open(A, 'permanent', 'index', 'data'); watch(p, 'A');
  await p.evaluate((R) => { DB.roles = R; save(); }, ROLES); await S2(p);
  await H.importFile(p, 'importXlsx', 'permanent.xlsx'); await p.waitForFunction(() => DB.people.length > 0, null, { timeout: 20000 }); await S2(p);
  const room = (k) => srv.dump('permanent_rooms').find((r) => r.key === k);

  H.section('Состояние комнаты: уборка, ремонт, неисправно', 'permanent');
  const K = await p.evaluate(() => { const L = Object.values(DB.rooms).filter((r) => !DB.people.some((x) => x.key === r.key)).sort(roomSort); return L[0].key; });
  await p.evaluate((k) => { go('board'); S.blk = DB.rooms[k].b; openRoom(k); $('#rst').value = 'repair'; $('#rsr').value = 'течёт кран'; saveRoom(k); }, K); await S2(p);
  H.check('в карточке комнаты выбрано «Ремонт» с причиной — сохранено и ушло в облако', room(K).st && room(K).st.s === 'repair' && room(K).st.r === 'течёт кран', JSON.stringify(room(K).st));
  H.check('в шапке карточки видно состояние и причину', /Ремонт/.test(await p.innerText('#md')) && /течёт кран/.test(await p.innerText('#md')));
  let h = await p.evaluate(() => uiHistNow(DB)[0]);
  H.check('записано в историю: «Состояние комнаты», кто', h.a === 'Состояние комнаты' && /Ремонт — течёт кран/.test(h.d) && h.u === 'admin@test.kz', h.a + ': ' + h.d);
  const q = await H.open(B, 'permanent', 'index', 'board', 'b@test.kz'); watch(q, 'B'); await S2(q);
  const onB = await q.evaluate((k) => { S.blk = DB.rooms[k].b; board(); const el = document.querySelector(`.rc[onclick="openRoom('${k}')"]`); return { ns: el && el.classList.contains('ns'), t: el && el.innerText }; }, K);
  H.check('второй компьютер: на «Блоках» комната помечена («Ремонт», штриховка)', onB.ns && /Ремонт/.test(onB.t), JSON.stringify(onB));
  const fr = await q.evaluate((k) => { S.free = true; board(); const r = !!document.querySelector(`.rc[onclick="openRoom('${k}')"]`); S.free = false; return r; }, K);
  H.check('«Только со свободными местами» — комната на ремонте не показана', !fr);
  const se = await q.evaluate((k) => { go('search'); return { has: $('#res').innerHTML.includes(`openRoom('${k}')`), t: $('#res').innerText }; }, K);
  H.check('«Поиск мест»: комната не предлагается, написано сколько скрыто', !se.has && /Не показаны комнаты на уборке или ремонте: 1/.test(se.t), se.t.slice(0, 120));
  const da = await q.evaluate(() => { go('dashboard'); return $('#main').innerText; });
  H.check('дашборд: строка «Не готовы к заселению» со списком комнат', /Не готовы к заселению: 1/.test(da) && /Ремонт/.test(da), (da.match(/Не готовы[^\n]*\n[^\n]*\n[^\n]*/) || [''])[0]);

  H.section('Заселение в неготовую комнату — с предупреждением', 'permanent');
  const fillIn = (k, n) => p.evaluate(([k, n]) => { openRoom(k, 'in'); $('#fn').value = n; $('#fu').value = 'Ремонтов'; $('#fe').value = ''; doIn(k); }, [k, n]);
  await fillIn(K, 'Первый'); let t = await H.dlg(p, false);
  H.check('предупреждение «Комната … ремонт» с причиной', /ремонт/i.test(t) && /течёт кран/.test(t), t.slice(0, 160));
  await S2(p);
  H.check('«Отмена» — не заселён', !(await p.evaluate(() => DB.people.some((x) => x.name === 'Первый'))));
  await fillIn(K, 'Второй'); await H.dlg(p, true); await S2(p);
  H.check('«Всё равно заселить» — заселён', await p.evaluate(() => DB.people.some((x) => x.name === 'Второй')));
  const mv = await p.evaluate(async (k) => {
    const free = Object.values(DB.rooms).filter((r) => !DB.people.some((x) => x.key === r.key) && r.key !== k).sort(roomSort)[0].key;
    DB.rooms[free].st = { s: 'clean', r: '', at: new Date().toISOString(), u: sbEmail }; save();
    const P = DB.people.find((x) => x.key !== k && x.key !== free);
    const pr = askMove(P, free); await new Promise((r) => setTimeout(r, 300));
    const txt = document.querySelector('#uidlg').innerText; document.querySelector('#uidlg button[data-v="0"]').click(); await pr;
    return { txt, free };
  }, K);
  H.check('переселение в комнату на уборке — тоже предупреждает', /Уборка/.test(mv.txt) && /Всё равно переселить/.test(mv.txt), mv.txt.slice(0, 160));

  H.section('Повторный импорт ADR не сбрасывает состояние', 'permanent');
  await H.importFile(p, 'importXlsx', 'permanent.xlsx'); await H.dlg(p, true).catch(() => {}); await p.waitForTimeout(1500); await S2(p);
  H.check('после повторного импорта «Ремонт» на месте', await p.evaluate((k) => DB.rooms[k].st?.s === 'repair', K) && room(K).st?.s === 'repair', JSON.stringify(room(K).st));

  H.section('Enclosement: неготовая комната не предлагается', 'permanent');
  const e = await H.open(A, 'permanent', 'enclosement'); watch(e, 'E'); await S2(e);
  const pk = await e.evaluate((k) => { P.for = null; P.mode = 'all'; P.blk = k.split('|')[0]; openPicker(); const h = $('#pk').innerHTML; closePicker(); return { has: h.includes(`pick('${k}')`), note: /уборке и ремонте не показаны/.test(h) }; }, K);
  H.check('в выборе комнаты её нет, есть пояснение', !pk.has && pk.note, JSON.stringify(pk));

  H.section('Смотритель видит состояние, но не меняет', 'permanent');
  const v = await H.open(V, 'permanent', 'index', 'board', 'view@test.kz'); watch(v, 'V'); await S2(v);
  const vv = await v.evaluate((k) => { openRoom(k); const b = [...document.querySelectorAll('#md button')].find((x) => /Сохранить/.test(x.textContent)); return { t: $('#md').innerText, btn: b ? getComputedStyle(b).display : 'none' }; }, K);
  H.check('видит «Ремонт», кнопки «Сохранить» нет', /Ремонт/.test(vv.t) && vv.btn === 'none', vv.btn);

  H.section('Комната снова готова', 'permanent');
  await p.evaluate((k) => { go('board'); openRoom(k); $('#rst').value = ''; saveRoom(k); }, K); await S2(p);
  h = await p.evaluate(() => uiHistNow(DB)[0]);
  H.check('состояние снято, в облаке тоже; в истории «готова к заселению (было: …)»', !room(K).st && /готова к заселению \(было: Ремонт — течёт кран\)/.test(h.d), h.d);

  // ───────── ОТМЕНА ─────────
  const histTab = (pg) => pg.evaluate(() => { closeM(); S.dt = 'hist'; HS.q = ''; HS.u = ''; go('data'); });
  const undoBtn = (pg, re) => pg.evaluate((src) => { const re = new RegExp(src); const tr = [...document.querySelectorAll('#hist-l tr')].find((x) => re.test(x.innerText)); return tr ? !!tr.querySelector('.undo') : null; }, re.source);
  const clickUndo = (pg, re) => pg.evaluate((src) => { const re = new RegExp(src); const tr = [...document.querySelectorAll('#hist-l tr')].find((x) => re.test(x.innerText) && x.querySelector('.undo')); tr.querySelector('.undo').click(); }, re.source);

  H.section('Отмена: выселение, переселение, заселение, состояние комнаты', 'permanent');
  const out = await p.evaluate(() => { const P = DB.people.find((x) => x.name !== 'Второй'); window.confirm = () => true; checkout(P.id); return { id: P.id, n: nm(P), key: P.key }; }); await S2(p);
  await histTab(p);
  H.check('у своего свежего события — кнопка «Отменить»', await undoBtn(p, new RegExp('Выселение[\\s\\S]*' + out.n.split(' ')[0])));
  await clickUndo(p, /Выселение/); t = await H.dlg(p, true); await S2(p);
  const pr = srv.dump('permanent_people').find((x) => String(x.id) === String(out.id));
  H.check('после отмены выселения человек снова живёт в комнате (и в облаке)', await p.evaluate((id) => DB.people.some((x) => x.id === id), out.id) && pr && !pr.gone && pr.key === out.key, JSON.stringify(pr && { gone: pr.gone, key: pr.key }));
  h = await p.evaluate(() => uiHistNow(DB)[0]);
  H.check('отмена записана в историю: «Отмена: Выселение …»', h.a === 'Отмена' && /^Выселение/.test(h.d), h.a + ': ' + h.d);
  await histTab(p);
  H.check('у самой «Отмены» кнопки нет, у отменённого выселения — тоже', !(await undoBtn(p, /^[^\n]*\n?.*Отмена/)) && !(await undoBtn(p, new RegExp('Выселение[\\s\\S]*' + out.n.split(' ')[0] + '[^\\n]*$'))));

  const mv2 = await p.evaluate(async () => {
    const P = DB.people.find((x) => x.name !== 'Второй' && !uiRoomSt(DB.rooms[x.key])), from = P.key;
    const to = Object.values(DB.rooms).filter((r) => !DB.people.some((x) => x.key === r.key) && !uiRoomSt(r)).sort(roomSort)[1].key;
    const pr = askMove(P, to); await new Promise((r) => setTimeout(r, 300)); document.querySelector('#uidlg button[data-v="1"]').click(); await pr;
    return { id: P.id, from, to };
  }); await S2(p);
  await histTab(p); await clickUndo(p, /Переселение/); await H.dlg(p, true); await S2(p);
  const pm = srv.dump('permanent_people').find((x) => String(x.id) === String(mv2.id));
  H.check('отмена переселения — снова в прежней комнате (и в облаке)', pm.key === mv2.from && (await p.evaluate((id) => DB.people.find((x) => x.id === id).key, mv2.id)) === mv2.from, pm.key + ' / ' + mv2.from);

  const nIn = await p.evaluate(() => DB.people.length);
  const K2 = await p.evaluate(() => Object.values(DB.rooms).filter((r) => !DB.people.some((x) => x.key === r.key) && !uiRoomSt(r)).sort(roomSort)[2].key);
  await p.evaluate((k) => { openRoom(k, 'in'); $('#fn').value = 'Лишний'; $('#fu').value = 'Заселённый'; $('#fe').value = ''; doIn(k); }, K2); await S2(p);
  await histTab(p); await clickUndo(p, /Заселение[\s\S]*Лишний/); await H.dlg(p, true); await S2(p);
  H.check('отмена ошибочного заселения — человека нет ни здесь, ни в облаке', (await p.evaluate(() => DB.people.length)) === nIn && !srv.dump('permanent_people').some((x) => x.name === 'Лишний'));

  await p.evaluate((k) => { go('board'); openRoom(k); $('#rst').value = 'broken'; $('#rsr').value = 'нет света'; saveRoom(k); }, K); await S2(p);
  await histTab(p); await clickUndo(p, /Состояние комнаты[\s\S]*нет света/); await H.dlg(p, true); await S2(p);
  H.check('отмена состояния комнаты — снова готова (и в облаке)', !room(K).st && !(await p.evaluate((k) => DB.rooms[k].st, K)));

  H.section('Отмена: чужие и устаревшие события, конфликт', 'permanent');
  const oo = await p.evaluate(() => { const P = DB.people.find((x) => x.out > today() && x.name !== 'Второй'); setOut(P.id, uiAddDays(P.out, 5)); return { id: P.id, n: nm(P), out: P.out }; }); await S2(p); await S2(q);
  await histTab(q); await q.waitForTimeout(300);
  H.check('у другого пользователя кнопки «Отменить» на чужом событии нет', (await undoBtn(q, /Дата выезда/)) === false);
  await q.evaluate((id) => { const P = DB.people.find((x) => x.id === id); setOut(P.id, uiAddDays(P.out, 1)); }, oo.id); await S2(q); await S2(p);
  await histTab(p); await clickUndo(p, new RegExp('Дата выезда[\\s\\S]*' + oo.n.split(' ')[0] + '[^\\n]*' + oo.out.split('-').reverse().slice(0, 2).join('\\.')));
  t = await H.dlg(p, true).catch((x) => 'нет окна');
  const after = await p.evaluate((id) => DB.people.find((x) => x.id === id).out, oo.id);
  H.check('запись уже изменил другой — «Отменить нельзя», данные не тронуты', /Отменить нельзя/.test(t) && /проживающий/.test(t) && after === addD(oo.out, 1), t.slice(0, 160) + ' / ' + after);
  await p.evaluate(() => { const k = CAMP.ls + '_undo', M = JSON.parse(localStorage.getItem(k) || '{}'); Object.values(M).forEach((u) => (u.at -= 11 * 60000)); localStorage.setItem(k, JSON.stringify(M)); });
  await histTab(p);
  H.check('через 10 минут кнопок «Отменить» больше нет', !(await p.evaluate(() => !!document.querySelector('#hist-l .undo'))));
  await histTab(v);
  H.check('у смотрителя кнопок «Отменить» нет', !(await v.evaluate(() => !!document.querySelector('#hist-l .undo'))));

  H.section('Отмена действия из вкладки Enclosement — на вкладке «Проживание»', 'permanent');
  await e.evaluate(() => mut(() => DB.enc.push({ id: newId(), date: S.date, dir: 'in', name: 'Тест', sur: 'Отменович', emp: '999001' }))); await S2(e); await S2(p);
  H.check('запись Enclosement в облаке', srv.dump('permanent_enc').some((x) => x.sur === 'Отменович'));
  await histTab(p);
  H.check('у события из вкладки Enclosement есть «Отменить»', await undoBtn(p, /Отменович/));
  await clickUndo(p, /Отменович/); await H.dlg(p, true); await S2(p); await S2(e);
  H.check('запись удалена: здесь, во вкладке Enclosement и в облаке', !(await p.evaluate(() => DB.enc.some((x) => x.sur === 'Отменович'))) && !(await e.evaluate(() => DB.enc.some((x) => x.sur === 'Отменович'))) && !srv.dump('permanent_enc').some((x) => x.sur === 'Отменович'));

  H.check('нет ошибок JS', !errs.length && ![A, B, V].some((c) => c.errors.length), errs.concat(A.errors, B.errors, V.errors).join('; ').slice(0, 600));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
