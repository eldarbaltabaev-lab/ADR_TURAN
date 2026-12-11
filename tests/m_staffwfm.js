// Справочник сотрудников (реальные файлы «Закрепления» 3 городков) и WFM (реальная выгрузка на все городки):
// загрузка, повтор без дублей, поиск по таб. №, синхронизация; точность сопоставления WFM, применение дат.
const H = require('./harness');
const fs = require('fs');
const { check, metric, section, settle } = H;
const S2 = (p) => settle(p, 150);
const UP = H.DATA;
(async () => {
  H.makePages();
  for (const f of ['turan_z', 'kerege_z', 'perm_z']) fs.copyFileSync(UP + f + '.xlsx', H.REPO + '/_t/' + f + '.xlsx');
  fs.copyFileSync(UP + 'wfm_all.json', H.REPO + '/_t/wfm.json');
  const WFM = JSON.parse(fs.readFileSync(UP + 'wfm_all.json', 'utf8')).data;
  const b = await H.launch(); const srv = new H.Server();
  for (const [camp, adr, z, code] of [['permanent', 'permanent.xlsx', 'perm_z.xlsx', 2], ['kerege', 'kerege.xlsx', 'kerege_z.xlsx', 4], ['turan', null, 'turan_z.xlsx', 5]]) {
    const C = await H.computer(b, srv, camp), C2 = await H.computer(b, srv, camp + '2');
    const p = await H.open(C, camp, 'index', 'data');
    if (adr) { await H.importFile(p, 'importXlsx', adr); await p.waitForFunction(() => DB.people.length > 0, null, { timeout: 25000 }); await S2(p); }
    const q = await H.open(C2, camp, 'index', 'employees'); await S2(q);

    section('Справочник сотрудников: загрузка файла «Закрепления»', camp);
    const t0 = Date.now(); await H.importFile(p, 'importStaff', z); const msg = await H.dlg(p, true); await S2(p);
    const n1 = await p.evaluate(() => (DB.staff || []).length);
    metric('Загрузка справочника', Date.now() - t0, 'мс', 8000, { note: n1 + ' записей' });
    check(`Справочник загружен: ${n1} сотрудников, окно с итогами`, n1 > 50 && /\d/.test(msg), msg.replace(/\s+/g, ' ').slice(0, 160));
    const qual = await p.evaluate(() => { const S = DB.staff, m = {}; S.forEach((s) => { if (s.e) (m[normEmp(s.e)] = m[normEmp(s.e)] || []).push(s); }); const d = Object.values(m).filter((L) => L.length > 1); const diff = d.filter((L) => new Set(L.map((x) => nmK(x.n + ' ' + x.s))).size > 1);
      const g = {}; S.forEach((s) => (g[normEmp(s.e) + '|' + nmK(s.n + ' ' + s.s)] ||= []).push(s));
      const fits = (x, y) => ['k', 'w', 'c'].every((p) => !x[p] || !y[p] || x[p] === y[p]);
      const compat = Object.values(g).filter((L) => L.some((x, i) => L.some((y, j) => j > i && fits(x, y)))).length;
      return { noName: S.filter((s) => !s.n && !s.s).length, digits: S.filter((s) => /\d/.test((s.n || '') + (s.s || ''))).length, compat, dupDiff: diff.length, dupDiffEx: diff.slice(0, 3).map((L) => L[0].e + ': ' + L.map((x) => x.n + ' ' + x.s).join(' / ')), withE: S.filter((s) => s.e).length, withK: S.filter((s) => s.k).length, badK: S.filter((s) => s.k && !DB.rooms[s.k]).length, badKEx: S.filter((s) => s.k && !DB.rooms[s.k]).slice(0, 4).map((s) => s.k.replace('|', '-')) }; });
    const M = msg.replace(/\s+/g, ' '), num = (re) => +((re.exec(M) || [])[1] || 0);
    check('Нет пустых записей и «имён» с цифрами (мусор из шапки и заметок не попал)', !qual.noName && !qual.digits, qual);
    check('Один человек — одна запись (повторы строк в файле схлопываются, в окне сказано сколько)', !qual.compat, `повторов в справочнике: ${qual.compat}; в окне: «${(/Повторы[^.]*\./.exec(M) || ['повторов в файле нет'])[0]}»`);
    check('Разные люди с одним табельным № — перечислены в окне итогов', qual.dupDiff === num(/один табельный № у разных людей: (\d+)/i) && (!qual.dupDiff || qual.dupDiff > 5 || qual.dupDiffEx.every((x) => M.includes(x.split(':')[0] + ':'))), qual.dupDiff ? `в файле ${qual.dupDiff}: ${qual.dupDiffEx.join('; ')}; в окне: ${num(/один табельный № у разных людей: (\d+)/i)}` : 'в файле таких нет');
    if (adr) check('Комнаты из справочника, которых нет в ADR, — показаны в окне итогов', qual.badK === num(/Комнат из файла нет в проживании: (\d+)/) && qual.badKEx.slice(0, 2).every((k) => M.includes(k)), qual.badK ? `нет в ADR у ${qual.badK} из ${qual.withK} сотрудников (например ${qual.badKEx.join(', ')}) — расхождение исходных файлов; в окне: ${num(/Комнат из файла нет в проживании: (\d+)/)}` : 'все комнаты есть в ADR');
    await H.importFile(p, 'importStaff', z); await H.dlg(p, true); await S2(p);
    const n2 = await p.evaluate(() => DB.staff.length);
    check('Повторная загрузка того же файла не создаёт дублей', n2 === n1, `${n1} → ${n2}`);
    const syncd = await q.waitForFunction((n) => (DB.staff || []).length === n, n1, { timeout: 6000 }).then(() => true).catch(() => false);
    check('Справочник виден на другом компьютере', syncd, await q.evaluate(() => (DB.staff || []).length));
    const s = await p.evaluate(() => DB.staff.find((x) => x.e && x.n && x.s && !DB.people.some((y) => y.emp == x.e)));
    if (s) {
      const got = await p.evaluate((e) => { if (!Object.keys(DB.rooms).length) { DB.rooms['T1|1'] = { key: 'T1|1', b: 'T1', n: 1, f: 1, dept: '' }; } const k = Object.keys(DB.rooms).find((k) => DB.people.filter((x) => x.key === k).length < 2); openRoom(k, 'in'); const fe = $('#fe'); fe.value = e; lookupEmp({ key: 'Enter', preventDefault() {}, target: fe }); return { n: ($('#fn') || {}).value, s: ($('#fu') || {}).value }; }, s.e);
      check(`Заселение: табельный № ${s.e} + Enter подставляет ФИО из справочника`, (got.n || '').length > 0 && [got.n, got.s].join(' ').toLowerCase().includes(String(s.s).toLowerCase().split(' ')[0]), `${got.n} ${got.s} (в справочнике: ${s.n} ${s.s})`);
      await p.evaluate(() => closeM());
      const found = await p.evaluate((x) => { go('employees'); S.emp.q = x.s; listEmp(); return $('#main').innerText.includes(x.s); }, s);
      check('Страница «Сотрудники»: сотрудник из справочника находится поиском', found, s.s);
    }

    section('WFM: даты выезда из общего файла на все городки', camp);
    if (!adr) {
      // Туран: реального ADR нет — жильцы = справочник, у трети таб. № стёрт (как у подрядчиков)
      const r = await p.evaluate((rows) => { const P = DB.staff.map((s, i) => ({ id: i + 1, name: s.n, sur: s.s, emp: i % 3 ? s.e : '', comp: s.c, key: s.k || 'X|1' })); const t = performance.now(); const m = wfmMatch(rows, P); const ms = Math.round(performance.now() - t); const how = {}; m.hit.forEach((v) => (how[v.how] = (how[v.how] || 0) + 1)); let wrong = 0; m.hit.forEach((v, id) => { const s = DB.staff[id - 1]; if (v.how !== 'emp' && v.x.e && s.e && normEmp(s.e) !== v.x.e) wrong++; }); return { ms, hit: m.hit.size, how, wrong, P: P.length, rows: rows.length }; }, WFM.filter((x) => x.camp == code));
      check(`Туран (модель: ${r.P} жильцов, у трети нет таб. №): ни одного неверного сопоставления`, r.wrong === 0, `сопоставлено ${r.hit} из ${r.rows} строк WFM Турана; ${JSON.stringify(r.how)}; неверных ${r.wrong}`);
      metric(`WFM: сопоставление ${r.rows} строк с ${r.P} жильцами`, r.ms, 'мс', 3000);
    } else {
      const pre = await p.evaluate((rows) => { const persons = DB.people.filter(wfmIsPerson); const t = performance.now(); const m = wfmMatch(rows, persons); const ms = Math.round(performance.now() - t); const how = {}; m.hit.forEach((v) => (how[v.how] = (how[v.how] || 0) + 1)); let wrong = 0; const wl = []; m.hit.forEach((v, id) => { const pp = DB.people.find((y) => y.id === id); const pe = normEmp(pp.emp || ''); if (v.how !== 'emp' && v.x.e && pe && pe !== v.x.e) { wrong++; wl.push(pp.sur); } }); return { ms, hit: m.hit.size, how, wrong, wl, persons: persons.length, junk: DB.people.length - persons.length, amb: m.amb.length }; }, WFM.filter((x) => x.camp == code));
      check(`Сопоставлено ${pre.hit} из ${pre.persons} проживающих по строкам WFM своего городка`, pre.hit >= pre.persons * (camp === 'permanent' ? 0.9 : 0.8), `${Math.round(100 * pre.hit / pre.persons)}%; ${JSON.stringify(pre.how)}; неоднозначных ${pre.amb}; не люди (заметки в ADR): ${pre.junk}`);
      check('Нет неверных сопоставлений (где у обоих есть таб. №, он совпадает)', pre.wrong === 0, pre.wrong ? pre.wl.slice(0, 5) : 'неверных 0');
      metric(`WFM: сопоставление ${WFM.filter((x) => x.camp == code).length} строк с ${pre.persons} жильцами`, pre.ms, 'мс', 3000);
      const before = await p.evaluate(() => DB.people.map((x) => x.id + '|' + (x.out || '')).join());
      await H.importFile(p, 'importWfmJson', 'wfm.json');
      const t = await H.dlg(p, true).catch(() => ''); await S2(p);
      const res = await p.evaluate(([before, rows, code]) => { const B = new Map(before.split(',').map((x) => x.split('|'))); const chg = DB.people.filter((x) => (x.out || '') !== (B.get(String(x.id)) || '')).length; const R = rows.filter((r) => r.camp == code && wfmEmp(r.emp)); let ok = 0, bad = 0; R.forEach((r) => { const pp = DB.people.find((x) => wfmEmp(x.emp) === wfmEmp(r.emp)); if (pp) (pp.out === wfmDate(r.out) ? ok++ : bad++); }); return { chg, ok, bad }; }, [before, WFM, code]);
      check('Окно итогов WFM: сколько найдено, сколько дат изменено, кто не найден', /Проживающих найдено/.test(t) && /Дата выезда изменена/.test(t), t.replace(/\s+/g, ' ').slice(0, 200));
      check('После применения у всех совпавших по таб. № дата выезда = дате из WFM', res.bad === 0 && res.ok > 0, `верно ${res.ok}, не совпало ${res.bad}; изменено дат всего ${res.chg}`);
      await S2(p);
      const cloudOk = await p.evaluate(() => DB.people.filter((x) => x.out).length);
      const cloud = srv.dump((camp === 'turan' ? '' : camp + '_') + 'people').filter((x) => !x.gone && x.out).length;
      check('Новые даты выезда ушли в облако', cloud === cloudOk, `в облаке ${cloud}, на компьютере ${cloudOk}`);
    }
    check('Нет ошибок JavaScript', ![...C.errors, ...C2.errors].length, [...C.errors, ...C2.errors].slice(0, 4));
    await C.close(); await C2.close();
  }
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`);
  await b.close(); process.exit(0);
})().catch((e) => { H.crash(e); console.error(e); process.exit(1); });
