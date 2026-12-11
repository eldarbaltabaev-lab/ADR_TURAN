const H = require('./harness'); const fs = require('fs');
const { check, section, settle, dlg } = H;
const S2 = (p) => settle(p, 150);
async function relogin(p) { await p.reload(); await p.waitForFunction(() => window.__sbTest); await p.evaluate(async () => { __sbTest.setClient(mockSb); await __sbTest.boot(true); }); }
const snap = (p) => p.evaluate(() => ({ people: DB.people.map((x) => x.id + '|' + x.key + '|' + (x.out || '')).sort(), book: (DB.book || []).map((x) => x.id).sort(), assign: DB.assign.length }));
const srvSnap = (srv, pre) => ({ people: srv.dump(pre + 'people').map((x) => x.id + '|' + x.key + '|' + (x.out || '')).sort(), book: srv.dump(pre + 'book').map((x) => x.id).sort(), assign: srv.tbl(pre + 'assign').size });
const eq = (a, b) => a.people.join() === b.people.join() && a.book.join() === b.book.join() && a.assign === b.assign;
(async () => {
  H.makePages(); const b = await H.launch(); const srv = new H.Server(); const T0 = Date.now();
  const A = await H.computer(b, srv, 'A'), B = await H.computer(b, srv, 'B');
  const a = await H.open(A, 'permanent', 'index', 'data');
  await H.importFile(a, 'importXlsx', 'permanent.xlsx'); await a.waitForFunction(() => DB.people.length > 0, null, { timeout: 20000 }); await S2(a);
  const bb = await H.open(B, 'permanent', 'index');

  section('S1. Два компьютера одновременно (реальное время)');
  let t = Date.now();
  const free = await a.evaluate(() => Object.keys(DB.rooms).filter((k) => !DB.people.some((x) => x.key == k)));
  await a.evaluate((k) => { DB.people.push({ id: newId(), key: k, name: 'Rt', sur: 'Test', emp: '700001', in: today(), out: '2027-01-01' }); save(); }, free[0]);
  await bb.waitForFunction(() => DB.people.some((x) => x.emp == '700001'), null, { timeout: 5000 }).catch(() => {});
  check('Заселение на A видно на B', await bb.evaluate(() => DB.people.some((x) => x.emp == '700001')), `${Date.now() - t} мс`);
  const [i1, i2] = await a.evaluate(() => [DB.people[10].id, DB.people[11].id]);
  await Promise.all([a.evaluate((id) => { DB.people.find((x) => x.id == id).out = '2027-03-01'; save(); }, i1), bb.evaluate((id) => { DB.people.find((x) => x.id == id).out = '2027-03-02'; save(); }, i2)]);
  await S2(a); await S2(bb); await a.waitForTimeout(800);
  check('Одновременные правки разных людей — обе сохранились везде', eq(await snap(a), srvSnap(srv, 'permanent_')) && eq(await snap(bb), srvSnap(srv, 'permanent_')) && srv.dump('permanent_people').find((x) => x.id == i2).out == '2027-03-02');
  await Promise.all([a.evaluate((id) => { DB.people.find((x) => x.id == id).out = '2027-04-01'; save(); }, i1), bb.evaluate((id) => { DB.people.find((x) => x.id == id).out = '2027-04-09'; save(); }, i1)]);
  await S2(a); await S2(bb); await a.waitForTimeout(800);
  const v1 = await a.evaluate((id) => DB.people.find((x) => x.id == id).out, i1), v2 = await bb.evaluate((id) => DB.people.find((x) => x.id == id).out, i1), vs = srv.dump('permanent_people').find((x) => x.id == i1).out;
  check('Правка одного человека с двух компьютеров — все пришли к одному значению', v1 == v2 && v2 == vs, `A ${v1}, B ${v2}, сервер ${vs}`);

  section('S2. Компьютер без интернета, потом снова в сети');
  srv.offline.add(B);
  const bid = await bb.evaluate(() => { const x = DB.people[20]; x.out = '2027-05-05'; save(); return x.id; });
  await bb.waitForTimeout(1200);
  check('Без сети: правка сохранена у себя, флаг «не отправлено»', await bb.evaluate(() => localStorage.getItem(CAMP.ls + '_dirty') === '1'));
  // тем временем на A: повторный импорт ADR, выселение 10 человек, новая бронь
  await H.importFile(a, 'importXlsx', 'permanent.xlsx'); await a.waitForTimeout(3500); await S2(a);
  const gone = await a.evaluate(() => { const g = DB.people.slice(100, 110).map((x) => x.id); DB.people = DB.people.filter((x) => !g.includes(x.id)); DB.book.push({ id: newId(), key: Object.keys(DB.rooms)[5], name: 'Бронь', sur: 'Онлайн', from: '2027-01-10', to: '2027-01-20' }); save(); return g; });
  await S2(a);
  srv.offline.delete(B); await relogin(bb); await S2(bb); await bb.waitForTimeout(500);
  const bs = await snap(bb), ss = srvSnap(srv, 'permanent_');
  check('Своя правка B дошла после возврата в сеть', srv.dump('permanent_people').find((x) => x.id == bid)?.out === '2027-05-05');
  check('Выселенные на A не вернулись (нет «воскрешения»)', !gone.some((id) => srv.tbl('permanent_people').has(String(id))));
  check('Бронь с A появилась на B', bs.book.length === ss.book.length && ss.book.length >= 1);
  check('B и сервер совпадают, дублей нет', eq(bs, ss) && (await bb.evaluate(() => dupFind().people.length)) === 0, `${bs.people.length} / ${ss.people.length}`);

  section('S3. Нагрузка: 4 компьютера, 3 городка, случайные действия');
  srv.lat = 25;                         // задержка сети 25 мс
  const C = await H.computer(b, srv, 'C'), KK = await H.computer(b, srv, 'K'), TT = await H.computer(b, srv, 'T');
  const c = await H.open(C, 'permanent', 'index'), k = await H.open(KK, 'kerege', 'index', 'data');
  await H.importFile(k, 'importXlsx', 'kerege.xlsx'); await k.waitForFunction(() => DB.people.length > 0, null, { timeout: 20000 }); await S2(k);
  const te = await H.open(TT, 'turan', 'enclosement');
  const OPS = 150;
  const work = (pg, seed) => pg.evaluate(async ([OPS, seed]) => {
    let r = seed; const rnd = (n) => { r = (r * 1103515245 + 12345) % 2147483648; return r % n; };
    const st = { in: 0, out: 0, ext: 0, book: 0, unbook: 0, cm: 0, mv: 0, err: 0 }, t0 = performance.now();
    for (let i = 0; i < OPS; i++) {
      try {
        const keys = Object.keys(DB.rooms), op = rnd(7);
        if (op === 0) { const k = keys[rnd(keys.length)]; if (DB.people.filter((x) => x.key == k).length < 2) { DB.people.push({ id: newId(), key: k, name: 'Load' + seed, sur: 'N' + i, emp: String(seed * 100000 + i), in: today(), out: '2027-01-15' }); st.in++; } }
        if (op === 1 && DB.people.length) { const x = DB.people[rnd(DB.people.length)]; DB.people = DB.people.filter((y) => y !== x); st.out++; }
        if (op === 2 && DB.people.length) { const x = DB.people[rnd(DB.people.length)]; x.out = '2027-0' + (1 + rnd(8)) + '-1' + rnd(9); st.ext++; }
        if (op === 3) { (DB.book = DB.book || []).push({ id: newId(), key: keys[rnd(keys.length)], name: 'B' + seed, sur: 'N' + i, from: '2027-02-01', to: '2027-02-10' }); st.book++; }
        if (op === 4 && (DB.book || []).length) { DB.book.splice(rnd(DB.book.length), 1); st.unbook++; }
        if (op === 5) { (DB.comments = DB.comments || []).push({ id: newId(), key: keys[rnd(keys.length)], text: 'load ' + i, by: 'x', at: new Date().toISOString(), done: false }); st.cm++; }
        if (op === 6 && DB.people.length) { const x = DB.people[rnd(DB.people.length)], k = keys[rnd(keys.length)]; if (DB.people.filter((y) => y.key == k).length < 2) { x.key = k; st.mv++; } }
        save(); if (i % 10 === 0) go(S.page);
        await new Promise((res) => setTimeout(res, 20 + rnd(40)));
      } catch (e) { st.err++; console.error('op', e.message); }
    }
    st.ms = Math.round(performance.now() - t0); return st;
  }, [OPS, seed]);
  t = Date.now(); srv.reqs = 0; srv.bytes = 0;
  const res = await Promise.all([work(a, 11), work(bb, 22), work(c, 33), work(k, 44), te.evaluate(async () => { const t0 = performance.now(); for (let i = 0; i < 40; i++) { mut(() => DB.enc.push({ id: newId(), n: i + 1, type: i % 2 ? 'in' : 'out', date: '2026-12-20', name: 'E' + i, sur: 'Load', emp: '', block: '', room: '', done: false })); await new Promise((r) => setTimeout(r, 30)); } return { enc: 40, ms: Math.round(performance.now() - t0) }; })]);
  for (const pg of [a, bb, c, k, te]) await S2(pg);
  await a.waitForTimeout(1500);
  console.log('   действия:', JSON.stringify(res));
  check('Действия выполнены без ошибок', res.every((x) => !x.err), res.map((x) => x.err || 0));
  check('Нагрузка: запросов к серверу', true, `${srv.reqs} запросов, ${Math.round(srv.bytes / 1024)} КБ за ${Math.round((Date.now() - t) / 1000)} с`);
  const ssP = srvSnap(srv, 'permanent_');
  const sa = await snap(a), sb2 = await snap(bb), sc = await snap(c);
  check('Перманент: 3 компьютера и сервер совпадают после нагрузки (реальное время)', eq(sa, ssP) && eq(sb2, ssP) && eq(sc, ssP), `A ${sa.people.length}, B ${sb2.people.length}, C ${sc.people.length}, сервер ${ssP.people.length}`);
  check('Кереге: компьютер и сервер совпадают', eq(await snap(k), srvSnap(srv, 'kerege_')));
  check('Туран Enclosement: 40 записей на сервере', srv.dump('enc').filter((e) => e.sur == 'Load').length === 40);
  // свежий вход каждого — должен совпасть с сервером
  for (const pg of [a, bb, c]) await relogin(pg);
  check('Повторный вход (быстрая загрузка) совпадает с сервером', eq(await snap(a), ssP) && eq(await snap(bb), ssP) && eq(await snap(c), ssP));
  const occ = await a.evaluate(() => { const m = {}; DB.people.forEach((x) => (m[x.key] = (m[x.key] || 0) + 1)); return Object.entries(m).filter(([, n]) => n > 2).map(([k, n]) => kd(k) + ':' + n); });
  // одновременное заселение в одну комнату с разных компьютеров возможно — сайт должен это показать
  const shown = await a.evaluate(() => { go('dashboard'); return overFull().map(([k, n]) => kd(k) + ':' + n); });
  const ban = await a.evaluate(() => $('#main').textContent.includes('Переполненные комнаты'));
  check('Комнаты, переполненные гонкой, показаны на главной', !occ.length || (occ.sort().join() === shown.sort().join() && ban), `гонок ${occ.length}, все показаны: ${shown.join(', ')}`);
  check('Нет дублей после нагрузки', (await a.evaluate(() => dupFind().people.length)) === 0);

  section('S4. Поток изменений из облака и большая база');
  srv.lat = 0;
  t = Date.now(); const tB0 = await bb.evaluate(() => performance.now());
  await H.importFile(a, 'importXlsx', 'permanent.xlsx'); await a.waitForTimeout(3500); await S2(a);
  await bb.waitForTimeout(1500);
  check('Импорт ADR на A (2300 строк) пришёл на B', eq(await snap(bb), srvSnap(srv, 'permanent_')), `${Date.now() - t} мс`);
  const resp = await bb.evaluate(() => { const t0 = performance.now(); go('board'); return Math.round(performance.now() - t0); });
  check('B после потока изменений отвечает быстро', resp < 200, resp + ' мс');
  const big = await a.evaluate(() => { const L = []; for (let i = 0; i < 4000; i++) { const x = DB.people[i % DB.people.length]; L.push({ ...x, id: newId(), emp: String(800000 + i) }); } DB.people = DB.people.concat(L); const o = {}; for (const x of ['dashboard', 'board', 'employees', 'rating', 'assign', 'out', 'search']) { const t0 = performance.now(); go(x); o[x] = Math.round(performance.now() - t0); } const t0 = performance.now(); localStorage.setItem('__t', JSON.stringify(DB)); o.save = Math.round(performance.now() - t0); o.mb = +(JSON.stringify(DB).length / 1048576).toFixed(1); localStorage.removeItem('__t'); return o; });
  check('База в 5 раз больше (≈4900 жильцов): страницы', Object.entries(big).filter(([k2, v]) => !['mb'].includes(k2) && v > 400).length === 0, Object.entries(big).map(([k2, v]) => k2 + ' ' + v).join(', '));
  await a.evaluate(async () => { load ? 0 : 0; }).catch(() => {});

  section('Ошибки в консоли');
  const errs = [A, B, C, KK, TT].flatMap((x) => x.errors);
  check('Нет ошибок JavaScript', !errs.length, errs.slice(0, 8));
  console.log(`\nИтого: ${H.R.ok} пройдено, ${H.R.fail} с ошибкой, ${Math.round((Date.now() - T0) / 1000)} c`);
  fs.writeFileSync(require('path').join(__dirname, 'out', 'st_stress.txt'), H.R.lines.join('\n') + `\n\nИтого: ${H.R.ok} пройдено, ${H.R.fail} с ошибкой`);
  await b.close();
})().catch((e) => { console.error('СБОЙ ТЕСТА:', e); process.exit(1); });
