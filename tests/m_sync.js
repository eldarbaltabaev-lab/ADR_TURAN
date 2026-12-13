// Синхронизация (глубоко): каждый вид данных между компьютерами, удаление, вход после отсутствия, изоляция городков, просмотр, вкладки.
const H = require('./harness');
const { check, metric, section, settle } = H;
const S2 = (p) => settle(p, 120);
async function until(p, fn, arg, ms = 6000) { const t = Date.now(); for (;;) { if (await p.evaluate(fn, arg)) return Date.now() - t; if (Date.now() - t > ms) return -1; await p.waitForTimeout(50); } }
(async () => {
  H.makePages(); const b = await H.launch(); const srv = new H.Server();
  const A = await H.computer(b, srv, 'A'), B = await H.computer(b, srv, 'B');
  const a = await H.open(A, 'permanent', 'index', 'data');
  await H.importFile(a, 'importXlsx', 'permanent.xlsx'); await a.waitForFunction(() => DB.people.length > 0, null, { timeout: 20000 }); await S2(a);
  srv.bytes = 0; const tf0 = Date.now();
  const q = await H.open(B, 'permanent', 'index', 'dashboard'); await S2(q);
  const fullKb = Math.round(srv.bytes / 1024), fullMs = Date.now() - tf0;

  section('Синхронизация: каждый вид данных доходит до второго компьютера', 'permanent');
  const k = await a.evaluate(() => Object.keys(DB.rooms).filter((k) => !DB.people.some((x) => x.key == k))[3]);
  const kinds = [
    ['Заселение (жильцы)', (k) => { DB.people.push({ id: newId(), key: k, name: 'Sync', sur: 'People', emp: '660001', in: today(), out: '2027-01-01' }); save(); }, () => DB.people.some((x) => x.emp == '660001')],
    ['Департамент комнаты (комнаты)', (k) => { DB.rooms[k].dept = 'SyncDept'; save(); }, (k) => DB.rooms[k].dept === 'SyncDept'],
    ['Закрепление', (k) => { DB.assign.push({ id: newId(), key: k, shift: 'A', name: 'Sync', sur: 'Assign' }); save(); }, () => DB.assign.some((x) => x.sur == 'Assign')],
    ['Бронь', (k) => { DB.book.push({ id: newId(), key: k, name: 'Sync', sur: 'Book', from: '2027-02-01', to: '2027-02-05' }); save(); }, () => DB.book.some((x) => x.sur == 'Book')],
    ['Enclosement', () => { (DB.enc = DB.enc || []).push({ id: newId(), n: 1, type: 'in', date: today(), name: 'Sync', sur: 'Enc', emp: '', block: '', room: '', done: false }); save(); }, () => (DB.enc || []).some((x) => x.sur == 'Enc')],
    ['Справочник департаментов (kv)', () => { DB.depts.push('SyncDep2'); save(); }, () => DB.depts.includes('SyncDep2')],
    ['Справочник сотрудников (kv)', () => { DB.staff = [...(DB.staff || []), { e: '660009', n: 'Sync', s: 'Staff', c: 'X', k: '', w: '', x: '', m: 1 }]; save(); }, () => (DB.staff || []).some((x) => x.e == '660009')],
    ['Смена и ротация сотрудника (kv prof)', () => { (DB.prof = DB.prof || {})['e:660001'] = { rot: '21-21', wk: 'night', name: 'Sync', sur: 'People', emp: '660001' }; save(); }, () => (DB.prof || {})['e:660001']?.rot === '21-21'],
    ['Компании Enclosement (kv)', () => { DB.companies = ['SyncComp']; save(); }, () => (DB.companies || []).includes('SyncComp')],
    ['Комментарий к комнате', (k) => { (DB.comments = DB.comments || []).push({ id: newId(), key: k, text: 'sync comment', by: 'a', at: new Date().toISOString(), done: false }); save(); }, () => (DB.comments || []).some((x) => x.text == 'sync comment')],
    ['Сообщение', () => { (DB.msgs = DB.msgs || []).push({ id: newId(), from: 'admin@test.kz', to: 'all', camp: 'permanent', text: 'sync msg', at: new Date().toISOString(), read: [] }); save(); }, () => (DB.msgs || []).some((x) => x.text == 'sync msg')],
    ['Оценка (рейтинг, общая таблица)', () => { DB.rating['e:660001'] = { s: 3, name: 'Sync', sur: 'People', emp: '660001' }; save(); }, () => DB.rating['e:660001']?.s === 3],
    ['Рабочий день (закрытие отчёта)', () => { DB.repDay = { d: '2030-01-02', closed: { '2030-01-01': new Date().toISOString() }, by: 'a' }; save(); }, () => DB.repDay && DB.repDay.d === '2030-01-02'],
  ];
  const lat = [];
  for (const [n, fa, fb] of kinds) {
    await a.evaluate(fa, k);
    const ms = await until(q, fb, k);
    if (ms >= 0) lat.push(ms);
    check(`${n}: изменение на A видно на B`, ms >= 0, ms >= 0 ? `${ms} мс` : 'не дошло за 6 с');
  }
  metric('Задержка доставки изменения на другой компьютер (среднее по 13 видам)', Math.round(lat.reduce((x, y) => x + y, 0) / Math.max(1, lat.length)), 'мс', 1500);
  metric('Задержка доставки (худший случай)', Math.max(...lat), 'мс', 3000);
  await a.evaluate(() => { delete DB.repDay; save(); }); await S2(a);

  section('Синхронизация: удаление доходит до второго компьютера', 'permanent');
  const dels = [
    ['Выселение', () => { const x = DB.people.find((y) => y.emp == '660001'); uiGone(DB, x); save(); }, () => !DB.people.some((x) => x.emp == '660001') && (DB.left || []).some((x) => x.emp == '660001')],
    ['Снятие закрепления', () => { DB.assign = DB.assign.filter((x) => x.sur != 'Assign'); save(); }, () => !DB.assign.some((x) => x.sur == 'Assign')],
    ['Удаление брони', () => { DB.book = DB.book.filter((x) => x.sur != 'Book'); save(); }, () => !DB.book.some((x) => x.sur == 'Book')],
    ['Удаление комментария', () => { DB.comments = DB.comments.filter((x) => x.text != 'sync comment'); save(); }, () => !(DB.comments || []).some((x) => x.text == 'sync comment')],
    ['Удаление оценки', () => { delete DB.rating['e:660001']; save(); }, () => !DB.rating['e:660001']],
    ['Удаление департамента из справочника', () => { DB.depts = DB.depts.filter((x) => x != 'SyncDep2'); save(); }, () => !DB.depts.includes('SyncDep2')],
  ];
  for (const [n, fa, fb] of dels) { await a.evaluate(fa); const ms = await until(q, fb); check(`${n}: на B тоже удалено`, ms >= 0, ms >= 0 ? `${ms} мс` : 'не дошло'); }
  check('Выселенный хранится в облаке с отметкой «gone» (для отчёта за прошлый день)', !!srv.dump('permanent_people').find((x) => x.emp == '660001' && x.gone));

  section('Синхронизация: вход после отсутствия (быстрая загрузка только изменений)', 'permanent');
  await q.close(); await settle(a, 150);
  // B не заходил час: все записи в облаке «старше» его последней синхронизации (сдвигаем отметки времени на 1 час назад)
  const iso6 = (ms) => new Date(ms).toISOString().replace('Z', '000+00:00');
  for (const T of Object.values(srv.t)) for (const r of T.values()) r.updated_at = iso6(new Date(r.updated_at.slice(0, 23) + 'Z').getTime() - 3600e3);
  // пока B закрыт: на A 40 изменений, 10 выселений, 5 заселений
  await a.evaluate(() => { for (let i = 0; i < 40; i++) DB.people[100 + i].out = '2027-05-' + String(1 + (i % 28)).padStart(2, '0'); const g = DB.people.slice(200, 210); g.forEach((x) => uiGone(DB, x)); const fr = Object.keys(DB.rooms).filter((k) => !DB.people.some((x) => x.key == k)); for (let i = 0; i < 5; i++) DB.people.push({ id: newId(), key: fr[i + 10], name: 'Away', sur: 'N' + i, in: today(), out: '2027-01-09' }); save(); }); await S2(a);
  srv.reqs = 0; srv.bytes = 0; const t0 = Date.now();
  const q2 = await H.open(B, 'permanent', 'index', 'dashboard'); await S2(q2);
  const bootMs = Date.now() - t0, reqs = srv.reqs, kb = Math.round(srv.bytes / 1024);
  const same = await q2.evaluate(() => DB.people.map((x) => x.id + '|' + x.key + '|' + x.out).sort().join());
  const ref = await a.evaluate(() => DB.people.map((x) => x.id + '|' + x.key + '|' + x.out).sort().join());
  check('B после отсутствия совпадает с A (40 правок, 10 выселений, 5 заселений)', same === ref);
  metric('Первый вход на новом компьютере: время загрузки всей базы', fullMs, 'мс', 5000);
  metric('Первый вход: скачано из облака (вся база)', fullKb, 'КБ', null, { note: '891 жильцов, 818 комнат, 1426 закрепления, справочники' });
  metric('Повторный вход: время загрузки', bootMs, 'мс', 3000);
  metric('Повторный вход: скачано из облака (только изменения + списки номеров)', kb, 'КБ', Math.round(fullKb * 0.4), { note: `запросов ${reqs}; при полной загрузке ${fullKb} КБ; порог — 40% от полной` });
  check('Повторный вход скачивает меньше половины базы (быстрый вход работает)', kb < fullKb / 2, `${kb} КБ из ${fullKb} КБ`);

  section('Синхронизация: изоляция городков', 'all');
  const K = await H.computer(b, srv, 'K'); const kk = await H.open(K, 'kerege', 'index', 'data');
  await H.importFile(kk, 'importXlsx', 'kerege.xlsx'); await kk.waitForFunction(() => DB.people.length > 0, null, { timeout: 20000 }); await S2(kk);
  const pk = srv.dump('kerege_people').length, pp = srv.dump('permanent_people').filter((x) => !x.gone).length;
  const kHasP = await kk.evaluate(() => DB.people.some((x) => x.emp == '660001' || /^Away/.test(x.name)));
  const pHasK = await a.evaluate((n) => DB.people.length, pk);
  check('Импорт Кереге не трогает таблицы Перманента', pp === (await a.evaluate(() => DB.people.length)), `Перманент: облако ${pp}, A ${pHasK}`);
  check('Данные Перманента не попадают в Кереге', !kHasP && pk === (await kk.evaluate(() => DB.people.length)), `Кереге: облако ${pk}`);
  await a.evaluate(() => { DB.rating['e:777777'] = { s: 5, name: 'Shared', sur: 'Rate', emp: '777777' }; save(); });
  const sh = await until(kk, () => (DB.rating || {})['e:777777']?.s === 5);
  check('Рейтинг общий для всех городков (оценка в Перманенте видна в Кереге)', sh >= 0, sh >= 0 ? sh + ' мс' : 'не дошло');
  const tables = Object.keys(srv.t).sort();
  check('Таблицы в облаке разделены по городкам (префиксы permanent_/kerege_, общие rates и msgs)', tables.every((t) => t === "admins" || t === "owner" || t === "sys" || /^(permanent_|kerege_)?(rooms|people|assign|book|enc|kv|comments|msgs|rates|hist)$/.test(t)) && !tables.includes('kerege_rates'), tables.join(', '));

  section('Синхронизация: режим «только просмотр» ничего не отправляет', 'permanent');
  await a.evaluate(() => { DB.roles = { 'admin@test.kz': { role: 'editor', name: 'Админ' }, 'viewer@test.kz': { role: 'viewer', name: 'Смотритель' } }; save(); }); await S2(a);
  const V = await H.computer(b, srv, 'V'); const v = await H.open(V, 'permanent', 'index', 'dashboard', 'viewer@test.kz'); await S2(v);
  const before = JSON.stringify(['permanent_people', 'permanent_rooms', 'permanent_assign', 'permanent_book', 'permanent_kv', 'permanent_enc'].map((t) => srv.dump(t).length));
  const vr = await v.evaluate(() => { const r = {}; const k = Object.keys(DB.rooms)[0];
    const tries = { people: () => DB.people.pop(), rooms: () => (DB.rooms[k].dept = 'VIEW'), assign: () => DB.assign.pop(), book: () => DB.book.push({ id: 1, key: k, name: 'V', sur: 'V', from: '2027-01-01', to: '2027-01-02' }), kv: () => DB.depts.push('VIEWDEP'), enc: () => (DB.enc = DB.enc || []).push({ id: 2, type: 'in', date: today(), name: 'V', sur: 'V' }) };
    for (const t in tries) { tries[t](); save(); r[t] = t === 'people' ? DB.people.length : t === 'rooms' ? DB.rooms[k].dept : t === 'kv' ? DB.depts.includes('VIEWDEP') : 0; } return r; });
  await settle(v, 200); await v.waitForTimeout(800);
  const after = JSON.stringify(['permanent_people', 'permanent_rooms', 'permanent_assign', 'permanent_book', 'permanent_kv', 'permanent_enc'].map((t) => srv.dump(t).length));
  const deptSrv = srv.dump('permanent_rooms').some((r) => r.dept === 'VIEW'), depSrv = (srv.tbl('permanent_kv').get('depts')?.data.v || []).includes('VIEWDEP');
  check('Просмотр: 6 видов изменений не ушли в облако', before === after && !deptSrv && !depSrv, `до ${before}, после ${after}`);
  check('Просмотр: изменения отменяются и на самом компьютере', vr.rooms !== 'VIEW' && !vr.kv, vr);
  await v.evaluate(() => { const k = Object.keys(DB.rooms)[1]; (DB.comments = DB.comments || []).push({ id: newId(), key: k, text: 'от смотрителя', by: 'viewer@test.kz', at: new Date().toISOString(), done: false }); saveSoc ? saveSoc() : save(); });
  const vc = await until(a, () => (DB.comments || []).some((c) => c.text == 'от смотрителя'));
  check('Просмотр: комментарии отправляются (разрешено)', vc >= 0, vc >= 0 ? vc + ' мс' : 'не дошло');

  section('Синхронизация: несколько вкладок в одном браузере (Проживание + Enclosement)', 'permanent');
  await a.evaluate(() => { DB.roles = {}; save(); }); await S2(a);
  const C = await H.computer(b, srv, 'C'), O = await H.computer(b, srv, 'O');
  const ci = await H.open(C, 'permanent', 'index', 'dashboard'); await S2(ci);
  const ce = await H.open(C, 'permanent', 'enclosement'); await S2(ce);
  const other = await H.open(O, 'permanent', 'index', 'dashboard'); await S2(other);
  const race = async (label, tabs, n, otherOps, idxOps = Math.round(otherOps / 2)) => {
    const tag = label.replace(/\W/g, '').slice(0, 6) + Date.now() % 1000;
    const oIds = await other.evaluate(([m, off]) => DB.people.slice(off, off + m).map((x) => x.id), [otherOps, 300 + tabs * 25]);
    const mon = '2027-' + String(6 + tabs).padStart(2, '0') + '-';
    const iIds = await ci.evaluate(([m, off, o]) => DB.people.slice(off).filter((x) => !o.includes(x.id)).slice(0, m).map((x) => x.id), [idxOps, 420 + tabs * 15, oIds]);
    const busy = other.evaluate(async ([ids, mon]) => { for (let i = 0; i < ids.length; i++) { DB.people.find((x) => x.id === ids[i]).out = mon + String(1 + (i % 28)).padStart(2, '0'); save(); await new Promise((r) => setTimeout(r, 120)); } }, [oIds, mon]);
    const work = ce.evaluate(async ([n, tag]) => { for (let i = 0; i < n; i++) { openAdd(); $('#fn').value = tag; $('#fu').value = 'R' + String.fromCharCode(65 + (i % 26)) + String.fromCharCode(65 + Math.floor(i / 26)); addEvM(); await new Promise((r) => setTimeout(r, 150 + (i * 37) % 200)); } }, [n, tag]);
    const idx = ci.evaluate(async ([ids, tag]) => { for (let i = 0; i < ids.length; i++) { DB.people.find((x) => x.id === ids[i]).cmt = tag + ' ' + i; save(); await new Promise((r) => setTimeout(r, 170)); } }, [iIds, tag]);
    await Promise.all([busy, work, idx]);
    for (const x of [ci, ce, other]) await settle(x, 200);
    await ce.waitForTimeout(2500);
    const cloud = srv.dump('permanent_enc').filter((x) => x.name === tag).length;
    const P = srv.dump('permanent_people');
    const cmt = iIds.filter((id, i) => P.some((x) => x.id === id && x.cmt === tag + ' ' + i)).length;
    const out = oIds.filter((id, i) => P.some((x) => x.id === id && x.out === mon + String(1 + (i % 28)).padStart(2, '0'))).length;
    const oSelf = await other.evaluate(([ids, mon]) => ids.filter((id, i) => DB.people.some((x) => x.id === id && x.out === mon + String(1 + (i % 28)).padStart(2, '0'))).length, [oIds, mon]);
    return { cloud, cmt, out, oSelf, tag, nI: iIds.length, nO: oIds.length };
  };
  const r0 = await race('контроль', 0, 0, 20, 0);
  check('Контроль: вкладки открыты, но в них ничего не меняют — 20 правок с другого компьютера сохранились', r0.out === r0.nO, `сохранилось ${r0.out} из ${r0.nO}`, { exp: '20 из 20 (проверка самого теста)' });
  const r1 = await race('2 вкладки', 2, 30, 20);
  check('Вкладки «Проживание» и Enclosement + активность другого компьютера: все 30 записей Enclosement дошли до облака', r1.cloud === 30, `дошло ${r1.cloud} из 30`, { sev: 'высокая' });
  check('Там же: все 10 правок из вкладки «Проживание» дошли до облака', r1.cmt === r1.nI, `дошло ${r1.cmt} из ${r1.nI}`, { sev: 'высокая' });
  check('Там же: все 20 правок с другого компьютера сохранились', r1.out === r1.nO, `сохранилось в облаке ${r1.out} из ${r1.nO}; на самом другом компьютере осталось ${r1.oSelf} из ${r1.nO}`, { sev: 'высокая' });
  const ce2 = await H.open(C, 'permanent', 'enclosement'); await S2(ce2);
  const r2 = await race('3 вкладки', 3, 30, 20);
  check('Три вкладки (Проживание + 2 Enclosement): все 30 записей дошли до облака', r2.cloud === 30, `дошло ${r2.cloud} из 30`, { sev: 'высокая' });
  check('Там же: все 10 правок из вкладки «Проживание» дошли до облака', r2.cmt === r2.nI, `дошло ${r2.cmt} из ${r2.nI}`, { sev: 'высокая' });
  check('Там же: все 20 правок с другого компьютера сохранились', r2.out === r2.nO, `сохранилось в облаке ${r2.out} из ${r2.nO}; на самом другом компьютере осталось ${r2.oSelf} из ${r2.nO}`, { sev: 'высокая' });
  // сценарий, найденный при проверке: новая вкладка Enclosement открыта, пока другие вкладки сохраняют данные
  let lost = 0; const NF = 8;
  for (let i = 0; i < NF; i++) {
    await ci.evaluate((i) => { DB.people[500 + i].cmt = 'x' + i; save(); }, i);
    const e3 = await H.open(C, 'permanent', 'enclosement');
    await e3.evaluate((i) => { openAdd(); $('#fn').value = 'Fresh'; $('#fu').value = 'Tab' + String.fromCharCode(65 + i); addEvM(); }, i);
    await settle(e3, 200); await e3.waitForTimeout(1500);
    if (!srv.dump('permanent_enc').some((x) => x.name === 'Fresh' && x.sur === 'Tab' + String.fromCharCode(65 + i))) lost++;
    await e3.close();
  }
  check(`Только что открытая вкладка Enclosement: запись сразу после открытия не теряется (${NF} попыток)`, !lost, lost ? `потеряно ${lost} из ${NF} — другая вкладка записала свою старую копию базы поверх` : `${NF} из ${NF} дошли`, { sev: 'высокая' });
  // потеря окончательная? ждём 16 с (повторная отправка раз в 15 с) и ищем пропавшие записи везде
  await ci.waitForTimeout(16000);
  const want = [r1.tag, r2.tag];
  const cloud2 = srv.dump('permanent_enc').filter((x) => want.includes(x.name)).length + srv.dump('permanent_enc').filter((x) => x.name === 'Fresh').length;
  const inTabs = [];
  for (const x of [ci, ce, ce2]) inTabs.push(await x.evaluate((w) => { let d = {}; try { d = JSON.parse(localStorage.getItem(CAMP.ls)); } catch (e) {} return [(DB.enc || []).filter((e) => w.includes(e.name) || e.name === 'Fresh').length, (d.enc || []).filter((e) => w.includes(e.name) || e.name === 'Fresh').length]; }, want));
  const total = 60 + NF, cloud1 = r1.cloud + r2.cloud + (NF - lost);
  check('Через 16 с (после повторной отправки) в облаке все записи Enclosement — задержавшиеся дошли', cloud2 === total, `в облаке ${cloud2} из ${total} (было ${cloud1}); найдено во вкладках (память/браузер): ${inTabs.map((x) => x.join('/')).join(', ')}${cloud2 === total ? '' : ' — потерянные записи исчезли отовсюду'}`, { sev: 'высокая', exp: `все ${total} записей в облаке` });

  section('Синхронизация: одна вкладка Enclosement, на другом компьютере в это время правят «Проживание»', 'permanent');
  const E = await H.computer(b, srv, 'E'); const eo = await H.open(E, 'permanent', 'enclosement'); await S2(eo);
  const solo = async (label, n, encGap, m, oGap, off) => {
    const ids = await other.evaluate(([m, off]) => DB.people.slice(off, off + m).map((x) => x.id), [m, off]);
    const tag = 'S' + off, mon = '2028-0' + (1 + (off % 9)) + '-';
    const t0 = Date.now();
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let sd1 = 11, sd2 = 5; const r1_ = () => (sd1 = (sd1 * 16807) % 2147483647) / 2147483647, r2_ = () => (sd2 = (sd2 * 48271) % 2147483647) / 2147483647;
    await Promise.all([
      (async () => { for (let i = 0; i < ids.length; i++) { await other.evaluate(([id, v]) => { DB.people.find((x) => x.id === id).out = v; save(); }, [ids[i], mon + String(1 + (i % 28)).padStart(2, '0')]); await sleep(oGap[0] + r1_() * (oGap[1] - oGap[0])); } })(),
      (async () => { await sleep(r2_() * encGap[0]); for (let i = 0; i < n; i++) { await eo.evaluate(([tag, i]) => { openAdd(); $('#fn').value = tag; $('#fu').value = 'Q' + String.fromCharCode(65 + (i % 26)) + (i >= 26 ? i : ''); addEvM(); }, [tag, i]); await sleep(encGap[0] + r2_() * (encGap[1] - encGap[0])); } })(),
    ]);
    for (const x of [eo, other]) await settle(x, 200);
    await eo.waitForTimeout(2000);
    const P = srv.dump('permanent_people');
    const kept = ids.filter((id, i) => P.some((x) => x.id === id && x.out === mon + String(1 + (i % 28)).padStart(2, '0'))).length;
    const enc = srv.dump('permanent_enc').filter((x) => x.name === tag).length;
    return { kept, m, enc, n, sec: Math.round((Date.now() - t0) / 1000) };
  };
  const s1 = await solo('быстро', 30, [200, 300], 20, [100, 140], 600);
  check('Быстрый темп (запись Enclosement каждые ~0,25 с, правка на другом компьютере каждые ~0,12 с): правки другого компьютера не откатываются', s1.kept === s1.m, `сохранилось ${s1.kept} из ${s1.m}; записей Enclosement в облаке ${s1.enc} из ${s1.n}`, { sev: 'высокая' });
  const s2 = await solo('как человек', 18, [1500, 3000], 40, [700, 1500], 650);
  check('Обычный темп со случайными паузами (запись Enclosement раз в 1,5–3 с, правка на другом компьютере раз в 0,7–1,5 с, ~45 с): правки не откатываются', s2.kept === s2.m, `сохранилось ${s2.kept} из ${s2.m} за ${s2.sec} с (откатилось ${s2.m - s2.kept}); записей Enclosement в облаке ${s2.enc} из ${s2.n}`, { sev: 'высокая' });
  metric('Доля чужих правок, откатившихся при обычном темпе работы (одна вкладка Enclosement)', Math.round(100 * (s2.m - s2.kept) / s2.m), '%', 0, { note: `${s2.m - s2.kept} из ${s2.m} правок за ${s2.sec} с` });

  section('Синхронизация: ошибки JavaScript', 'all');
  const errs = [A, B, K, V, C, O, E].flatMap((c) => c.errors);
  check('Нет ошибок JavaScript', !errs.length, errs.slice(0, 5));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`);
  await b.close(); process.exit(0);
})().catch((e) => { H.crash(e); console.error(e); process.exit(1); });
