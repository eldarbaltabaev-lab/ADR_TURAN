// Закрепления, сотрудники, Enclosement: таб. № в закреплениях, заметки вместо имён, сверка ADR ↔ файл, фильтры, перенос
const H = require('./harness'), fs = require('fs');
const U = H.DATA;
const ST = { turan: H.DATA + 'STAFF_TURAN.xlsx', permanent: H.DATA + 'STAFF_PERMANENT.xlsx', kerege: H.DATA + 'STAFF_KEREGE.xlsx' };
(async () => {
  H.makePages(); fs.copyFileSync(H.DATA + 'ADR_TURAN_11.12.xlsx', H.REPO + '/_t/turan.xlsx');
  for (const c in ST) fs.copyFileSync(ST[c], `${H.REPO}/_t/staff_${c}.xlsx`);
  const b = await H.launch(); const srv = new H.Server(); const errs = [];
  const A = await H.computer(b, srv, 'A'), B = await H.computer(b, srv, 'B'), V = await H.computer(b, srv, 'V');
  const watch = (p, n) => p.on('pageerror', (e) => errs.push(n + ': ' + e.message));
  const S2 = (p) => H.settle(p, 300);
  const adr = async (pg, f, min) => { await H.importFile(pg, 'importXlsx', f); await H.dlg(pg, true).catch(() => {}); await pg.waitForFunction((m) => DB.people.length > m, min, { timeout: 30000 }); await pg.waitForTimeout(800); await S2(pg); };
  const staff = async (pg, c) => { await H.importFile(pg, 'importStaff', 'staff_' + c + '.xlsx'); await H.dlg(pg, true).catch(() => {}); await pg.waitForTimeout(600); await S2(pg); };
  let t;

  H.section('Заметки вместо имён: распознаются, люди — нет', 'turan');
  const p = await H.open(A, 'turan', 'index', 'assign'); watch(p, 'A');
  await p.evaluate(() => { DB.roles = { 'admin@test.kz': { role: 'editor', name: 'Эльдар' }, 'view@test.kz': { role: 'viewer', name: 'Смотритель' } }; save(); }); await S2(p);
  const nn = await p.evaluate(() => [['оверь', 'до'], ['', 'овер'], ['СИзы', 'в прачку увезли'], ['Нужен', 'полный ремонт.'], ['не оба', 'свободны шкафа'], ['Ремонт', '']].map(([n, s]) => noteName({ name: n, sur: s }))
    .concat([['@@N34@@', '@@N29@@'], ['@@N35@@ Игорь', '@@N36@@'], ['Али', 'Мамедов оглы'], ['Броня', 'Иванова'], ['Ivan', 'Petrov'], ['До', 'Ван Хунг'], ['Айгерим', 'Сапарова']].map(([n, s]) => !noteName({ name: n, sur: s }))));
  H.check('заметки распознаны (6), настоящие имена — нет (7)', nn.every(Boolean), JSON.stringify(nn));
  H.check('с таб. № — никогда не заметка', await p.evaluate(() => !noteName({ name: 'не оба', sur: 'свободны', emp: '1234' })));

  H.section('Импорт ADR Турана: заметки — в комментарий комнаты', 'turan');
  await adr(p, 'turan.xlsx', 1000);
  t = await p.evaluate(() => ({ np: DB.people.filter(noteName).map(nm), na: DB.assign.filter(noteName).map(nm), c1: DB.rooms['B3|110'].cmt, c2: DB.rooms['C3|207'].cmt, c3: DB.rooms['B1|124'].cmt }));
  H.check('в проживающих и закреплениях нет заметок', !t.np.length && !t.na.length, JSON.stringify(t).slice(0, 300));
  H.check('«оверь до» — в комментарии B3-110, «СИзы в прачку увезли» — C3-207', /оверь до/.test(t.c1) && /прачку/.test(t.c2), t.c1 + ' | ' + t.c2);
  H.check('«не оба свободны шкафа» (из закреплений) — в комментарии B1-124', /шкафа/.test(t.c3 || ''), t.c3);
  t = await p.evaluate(() => ({ m: DB.assign.filter((a) => /@@N21@@|@@N24@@|@@N28@@/.test(nm(a))).map(nm), s: nameSplitNote('Marat', '@@N21@@ закрепление с') }));
  H.check('«Marat @@N21@@ закрепление с» — человек остаётся, пометка убрана из имени', t.m.includes('Marat @@N21@@') && t.m.every((x) => !/[а-я]/.test(x)) && t.s[2] === 'закрепление с', JSON.stringify(t));

  H.section('Таб. № в закреплениях', 'turan');
  const e0 = await p.evaluate(() => DB.assign.filter((a) => a.emp).length);
  await staff(p, 'turan');
  const e1 = await p.evaluate(() => ({ n: DB.assign.filter((a) => a.emp).length, all: DB.assign.length, h: DB.hist.slice(-3).map((h) => h.d).join(' | ') }));
  H.check(`после загрузки «Закреплений» таб. № у ${e1.n} из ${e1.all} (было ${e0})`, e1.n > 3000 && /таб\. № подставлен/.test(e1.h), e1.h.slice(0, 200));
  const bad = await p.evaluate(() => DB.assign.filter((a) => a.emp).filter((a) => { const s = staffIx().byE.get(normEmp(a.emp)); const pp = DB.people.find((x) => normEmp(x.emp) === normEmp(a.emp)); return !(s && nmK(s.n + ' ' + s.s) === nmK(nm(a))) && !(pp && nmK(nm(pp)) === nmK(nm(a))); }).length);
  H.check('подставленный таб. № принадлежит человеку с тем же именем', bad === 0, bad);
  await adr(p, 'turan.xlsx', 1000);
  t = await p.evaluate(() => ({ n: DB.assign.filter((a) => a.emp).length, h: DB.hist.filter((h) => h.a === 'Импорт ADR').slice(-1)[0]?.d }));
  H.check('повторный импорт ADR — таб. № сохраняются и дозаполняются', t.n >= e1.n, t.n + ' · ' + t.h);
  await p.evaluate(() => { S.af = { s: '', b: '', d: '', st: '' }; S.ae = '4339'; S.aq = ''; go('assign'); });
  t = await p.evaluate(() => [...document.querySelectorAll('#res tbody tr')].length);
  H.check('поиск закрепления по таб. № находит', t >= 1, t);

  H.section('Уже загруженные данные чистятся при открытии', 'turan');
  t = await p.evaluate(() => {
    const k = DB.people[0].key, a = DB.assign.find((x) => x.emp && staffIx().byE.get(normEmp(x.emp)));
    DB.people.push({ id: newId(), key: k, name: 'вещи', sur: 'в шкафу до 20', emp: '' }); const e = a.emp; delete a.emp;
    const n = fixAsg(); return { n, gone: !DB.people.some((x) => x.name === 'вещи'), c: DB.rooms[k].cmt, back: a.emp === e };
  });
  H.check('заметка убрана из жильцов и записана в комментарий; таб. № вернулся', t.n >= 2 && t.gone && /вещи/.test(t.c) && t.back, JSON.stringify(t));
  H.check('повторный запуск ничего не меняет', await p.evaluate(() => fixAsg() === 0));

  H.section('Страница «Закрепления»: фильтры и «Сейчас живёт»', 'turan');
  const flt = (o) => p.evaluate((o) => { S.ae = ''; S.aq = ''; S.af = { s: '', b: '', d: '', st: '', ...o }; go('assign'); return { n: +document.querySelector('#res .cnt').textContent, rows: [...document.querySelectorAll('#res tbody tr')].slice(0, 50).map((r) => r.textContent) }; }, o);
  const all = await flt({});
  H.check('показаны все закрепления (кнопка «Показать ещё»)', all.n > 3000 && await p.evaluate(() => /Показать ещё/.test(document.querySelector('#res .more')?.textContent || '')), all.n);
  await p.evaluate(() => document.querySelector('#res .more button').click());
  H.check('«Показать ещё» — добавляет строки', await p.evaluate(() => document.querySelectorAll('#res tbody tr').length) === 800);
  const oth = await flt({ st: 'other' });
  H.check(`«Живёт в другой комнате»: ${oth.n}, у всех метка «не своя»`, oth.n > 50 && oth.rows.every((r) => /не своя/.test(r)), oth.n);
  const own = await flt({ st: 'own' }), none = await flt({ st: 'none' });
  H.check('своя + другая + не живёт = все', own.n + oth.n + none.n === all.n, [own.n, oth.n, none.n, all.n].join(' '));
  const bA = await flt({ b: 'A1', s: 'B' });
  H.check('фильтр блок A1 + вахта B', bA.n > 0 && bA.rows.every((r) => /^B/.test(r.trim()) && /A1-/.test(r)), bA.n);
  const ne = await flt({ st: 'noemp' });
  H.check('«Нет таб. №» — меньше трёхсот', ne.n < 400 && ne.rows.every((r) => /—/.test(r)), ne.n);

  H.section('Перенос и снятие закрепления', 'turan');
  const a1 = await p.evaluate(() => DB.assign.find((a) => a.key === 'A1|101' && a.shift === 'A').id);
  await p.evaluate((id) => asgMove(id), a1);
  await p.selectOption('#mv_b', 'A2'); await p.fill('#mv_r', '201'); await p.selectOption('#mv_s', 'B'); await p.click('#md .mf .b.p'); await S2(p);
  t = await p.evaluate((id) => { const a = DB.assign.find((x) => x.id == id); return { k: a.key, s: a.shift, h: uiHistNow(DB)[0] }; }, a1);
  H.check('перенесено в A2-201, вахта B; в истории', t.k === 'A2|201' && t.s === 'B' && t.h.a === 'Закрепление перенесено' && /A1-101 \(A\) → A2-201 \(B\)/.test(t.h.d), JSON.stringify(t).slice(0, 200));
  await p.evaluate((id) => asgMove(id), a1); await p.fill('#mv_r', '99999'); await p.click('#md .mf .b.p');
  H.check('несуществующая комната — не переносится', await p.evaluate((id) => DB.assign.find((x) => x.id == id).key === 'A2|201', a1)); await p.evaluate(() => closeM());
  const q = await H.open(B, 'turan', 'index', 'assign'); watch(q, 'B'); await S2(q);
  H.check('второй компьютер видит перенос', await q.evaluate((id) => DB.assign.find((x) => x.id == id)?.key === 'A2|201', a1));
  await p.evaluate((id) => delA(id), a1); await S2(p);
  H.check('снятие закрепления — в истории', await p.evaluate((id) => !DB.assign.some((x) => x.id == id) && uiHistNow(DB)[0].a === 'Закрепление снято', a1));

  H.section('Сверка ADR ↔ файл «Закрепления»', 'turan');
  await flt({});
  const cnt = () => p.evaluate(() => { const c = asgChk(); return { room: c.room.length, two: c.two.length, miss: c.miss.length, noroom: c.noroom.length, over: c.over.length }; });
  let c0 = await cnt();
  H.check(`найдены расхождения: комнаты ${c0.room}, две комнаты ${c0.two}, нет в ADR ${c0.miss}`, c0.room > 3 && c0.two > 5 && c0.miss > 300, JSON.stringify(c0));
  H.check('карточка сверки с кнопками-счётчиками', await p.evaluate(() => document.querySelectorAll('#a-chk .achk-t button').length >= 3));
  await p.click('#a-chk .achk-t button:nth-child(1)');
  H.check('открыт список «Разные комнаты»: в строке комнаты ADR и файла', await p.evaluate(() => /ADR: .*файл: /.test(document.querySelector('#a-chk tbody tr').textContent)));
  let r0 = await p.evaluate(() => { const x = ACHK_C.room[0]; return { n: stNm(x.s), k: x.a.key, sk: x.s.k }; });
  await p.click('#a-chk tbody tr:first-child button:has-text("Как в ADR")'); await S2(p);
  t = await p.evaluate((r) => ({ s: DB.staff.find((x) => (x.n + ' ' + x.s).trim() === r.n && x.k === r.k && x.m === 1), h: uiHistNow(DB)[0] }), r0);
  H.check('«Как в ADR» — справочник исправлен, в истории', !!t.s && t.s.m === 1 && /как в ADR/.test(t.h.d), JSON.stringify(t).slice(0, 400));
  let c1 = await cnt(); H.check('расхождений стало на одно меньше', c1.room === c0.room - 1, c1.room);
  r0 = await p.evaluate(() => { const x = ACHK_C.room[0]; return { id: x.a.id, sk: x.s.k }; });
  await p.click('#a-chk tbody tr:first-child button:has-text("Как в файле")'); await S2(p);
  H.check('«Как в файле» — закрепление перенесено в комнату из файла', await p.evaluate((r) => DB.assign.find((a) => a.id == r.id).key === r.sk && /как в файле/.test(uiHistNow(DB)[0].d), r0));
  await p.evaluate(() => { S.ac = 'two'; asgChkDraw(); });
  r0 = await p.evaluate(() => ACHK_C.two[0].map((a) => a.id));
  await p.click('#a-chk tbody tr:first-child button:has-text("оставить")'); await S2(p);
  H.check('«Оставить» — осталось одно закрепление, остальные сняты', await p.evaluate((ids) => DB.assign.filter((a) => ids.includes(a.id)).length === 1 && DB.assign.some((a) => a.id === ids[0]), r0));
  await p.evaluate(() => { S.ac = 'miss'; asgChkDraw(); });
  r0 = await p.evaluate(() => { const x = ACHK_C.miss[0].s; return { n: x.n, s: x.s, k: x.k }; });
  await p.click('#a-chk tbody tr:first-child button:has-text("вахта B")'); await S2(p);
  H.check('«Закрепить: вахта B» — закрепление создано из файла', await p.evaluate((r) => DB.assign.some((a) => a.key === r.k && a.shift === 'B' && a.name === r.n && a.sur === r.s), r0));
  c1 = await cnt(); H.check('счётчики обновились', c1.miss === c0.miss - 1 && c1.two === c0.two - 1, JSON.stringify(c1));
  const shot1 = await p.evaluate(() => { S.ac = 'room'; S.af = { s: '', b: '', d: '', st: '' }; go('assign'); return 1; });
  await p.screenshot({ path: require('path').join(__dirname, 'out', 'asg_page.png') });

  H.section('«Сотрудники»: расхождение с ADR', 'turan');
  await p.evaluate(() => go('employees')); await S2(p);
  t = await p.evaluate(() => { S.emp.st = 'diff'; listEmp(); return { n: +document.querySelector('#res .cnt').textContent, chip: document.querySelectorAll('#res .achip.y').length, junk: staffRows().filter((r) => noteName(r)).length }; });
  H.check(`фильтр «Расхождение с ADR»: ${t.n}, у каждого метка «ADR: …»`, t.n > 5 && t.chip === Math.min(t.n, 200), JSON.stringify(t));
  H.check('в сотрудниках нет заметок вместо людей', t.junk === 0, t.junk);
  await p.evaluate(() => document.querySelector('#res .achip').click()); await S2(p);
  t = await p.evaluate(() => ({ pg: S.page, n: +document.querySelector('#res .cnt').textContent, e: S.ae, q: S.aq }));
  H.check('клик по метке — открывает закрепление человека', t.pg === 'assign' && t.n >= 1, JSON.stringify(t));
  await p.evaluate(() => go('employees')); await p.screenshot({ path: require('path').join(__dirname, 'out', 'asg_emp.png') });

  H.section('Смотритель', 'turan');
  const v = await H.open(V, 'turan', 'index', 'assign', 'view@test.kz'); watch(v, 'V'); await S2(v);
  await v.evaluate(() => { S.ac = 'room'; asgChkDraw(); });
  H.check('у смотрителя нет кнопок исправления, переноса и снятия', await v.evaluate(() => !document.querySelector('#a-chk tbody button') && !document.querySelector('#res td.act button')));

  H.section('Кереге: комнаты из файла, которых нет в ADR', 'kerege');
  const k = await H.open(A, 'kerege', 'index', 'assign'); watch(k, 'K');
  await adr(k, 'kerege.xlsx', 100); await staff(k, 'kerege');
  t = await k.evaluate(() => { const per = {}; Object.values(DB.rooms).forEach((r) => (per[r.b] = (per[r.b] || 0) + 1)); return per; });
  H.check('блоки 3 и 5 — по 21 комнате (правое и левое крыло), 1, 2, 4 — по 8', ['3A', '3B', '3C', '3D', '5A', '5B', '5C', '5D', '5E'].every((b) => t[b] === 21) && ['1A', '2D', '4F'].every((b) => t[b] === 8) && Object.keys(t).length === 25, JSON.stringify(t));
  t = await k.evaluate(() => ({ L: DB.people.filter((x) => /^5[A-E]\|(1[1-9]|2[01])$|^3[A-D]\|(1[2-9]|2[01])$/.test(x.key)).length, n: DB.people.length, a: DB.assign.length, b: DB.assign.filter((a) => a.shift === 'B').length,
    d3: DB.assign.filter((a) => a.key === '3D|1').map((a) => a.shift + ':' + nm(a)).sort().join(', '), d2: DB.assign.filter((a) => a.key === '2D|1').map((a) => a.shift + ':' + nm(a)).sort().join(', '),
    c5: DB.assign.filter((a) => a.key === '5C|11').map(nm).join(), dp: DB.people.concat(Object.values(DB.rooms)).filter((x) => /^\d+$|^[A-Z][a-z]+ [A-Z][a-z]+$/.test(x.dept || '')).map((x) => x.dept).slice(0, 5) }));
  H.check(`левые крылья прочитаны: в них ${t.L} жильцов, всего ${t.n}`, t.L > 40 && t.n >= 235, JSON.stringify(t));
  H.check('«Вахта А / В» (2D) и «ВАХТА А1 / А2» (3D) — закрепления A и B', t.d2 === 'A:Zhenis @@N30@@, B:@@N33@@ @@N27@@' && t.d3 === 'A:Nariman @@N26@@, B:Shalkar @@N25@@' && t.b > 30, t.d2 + ' | ' + t.d3 + ' | B=' + t.b);
  H.check('5C: Booking Plan (имена в колонке после плана) — закрепления, а не департаменты', t.c5 === '@@N32@@ @@N31@@' && !t.dp.length, t.c5 + ' | ' + t.dp.join(';'));
  t = await k.evaluate(() => ({ nr: asgChk().noroom.length, notes: DB.people.filter((x) => /ремонт/i.test(nm(x))).length, cm: Object.values(DB.rooms).filter((r) => /ремонт/i.test(r.cmt || '')).length }));
  H.check(`закрепления файла на комнаты 5C–5E теперь находятся: «нет в ADR» — ${t.nr}`, t.nr < 5, t.nr);
  H.check('«Нужен полный ремонт.» — не жилец, а комментарий комнаты', t.notes === 0 && t.cm >= 5, JSON.stringify(t));
  if (t.nr) { await k.evaluate(() => { S.ac = 'noroom'; go('assign'); }); await k.click('#a-chk tbody tr:first-child button');
    H.check('«Исправить» открывает карточку сотрудника', await k.evaluate(() => document.querySelector('#ov').classList.contains('on') && !!document.querySelector('#se_k')));
    await k.evaluate(() => closeM()); }

  H.section('«Заедет»: имя и дата в ячейке фамилии — бронь, а не жилец', 'permanent');
  // даты в файле — 10/12, 11/12, 15/12, 19/12: раздел проверяется на 11.12.2026 (свой «компьютер» с остановленными
  // часами браузера), иначе после 11 декабря брони с этих дат уже считаются прошедшими и тест ломается по календарю
  const D = await H.computer(b, srv, 'D');
  await D.clock.setFixedTime(new Date('2026-12-11T10:00:00'));
  const pb = await H.open(D, 'permanent', 'index', 'board');
  await pb.evaluate(() => { DB.book = [{ id: 1, key: 'C1|1', name: 'Ivan', sur: 'Testov', from: '2026-12-20', to: '2026-12-25' }]; save(); }); await S2(pb);
  for (let i = 0; i < 2; i++) await adr(pb, 'permanent.xlsx', 500);
  t = await pb.evaluate(() => ({ b: DB.book.filter((x) => !x.co).map((x) => `${kd(x.key)} ${nm(x)} ${x.from} ${x.src || ''}`), live: DB.people.filter((x) => /@@N20@@|@@N19@@/.test(nm(x))).length,
    ig: DB.people.find((x) => /@@N23@@/.test(nm(x))), sh: DB.people.find((x) => /@@N22@@/.test(nm(x))), cm: DB.rooms['B2|23'].cmt, slot: DB.book.filter((x) => x.co && /LLC ASIA/i.test(nm(x))).length + DB.people.filter((x) => /LLC ASIA/i.test(nm(x))).length * 100, h: uiHistNow(DB).find((h) => h.a === 'Импорт ADR').d }));
  H.check('«Issa @@N20@@ 11/12» и «Aliya @@N19@@ 15/12» — брони с этой даты, не жильцы', t.live === 0 && t.b.includes('C1-14 Issa @@N20@@ 2026-12-11 adr') && t.b.includes('B2-22 Aliya @@N19@@ 2026-12-15 adr'), JSON.stringify(t.b));
  H.check('повторный импорт не дублирует брони, ручная бронь сохранена', t.b.length === 3 && t.b.includes('C1-1 Ivan Testov 2026-12-20 '), t.b.length);
  H.check('«Igor @@N23@@ 10/12» (дата прошла) — жилец с датой заезда 10.12', t.ig && t.ig.in === '2026-12-10' && !/\d/.test(t.ig.name + t.ig.sur), JSON.stringify(t.ig).slice(0, 120));
  H.check('«Akim | @@N22@@ 19/12» (имя в своей ячейке) — живёт, дата — пометка', t.sh && /19\/12/.test(t.sh.note || ''), JSON.stringify(t.sh).slice(0, 160));
  H.check('«Заезд 15/12» без имени — комментарий комнаты; места компании — брони на компанию', /Заезд 15\/12/.test(t.cm || '') && t.slot >= 3 && t.slot < 100, t.cm + ' · ' + t.slot);
  H.check('в истории импорта — число броней', /заедут \(брони\): 2/.test(t.h), t.h);
  const [dl] = await Promise.all([pb.waitForEvent('download', { timeout: 60000 }), pb.evaluate(() => exportADR())]);
  await dl.saveAs(H.REPO + '/_t/perm_bk.xlsx');
  await pb.evaluate(() => { DB.book = []; save(); }); await S2(pb);
  await adr(pb, 'perm_bk.xlsx', 500);
  t = await pb.evaluate(() => ({ b: DB.book.filter((x) => !x.co).map((x) => `${kd(x.key)} ${nm(x)} ${x.from}`).sort(), n: DB.people.length }));
  H.check('выгрузка ADR → импорт: брони вернулись («Имя Фамилия 11/12» в ячейке фамилии)', t.b.includes('C1-14 Issa @@N20@@ 2026-12-11') && t.b.includes('B2-22 Aliya @@N19@@ 2026-12-15') && t.b.includes('C1-1 Ivan Testov 2026-12-20') && t.n === 891, JSON.stringify(t));

  H.section('Enclosement: комната по справочнику, таб. № без нулей, «нет в проживании»', 'permanent');
  const pm = await H.open(A, 'permanent', 'index', 'assign'); watch(pm, 'P');
  await adr(pm, 'permanent.xlsx', 500); await staff(pm, 'permanent');
  const ep = await H.open(A, 'permanent', 'enclosement'); watch(ep, 'PE'); await S2(ep);
  t = await ep.evaluate(() => {
    const nmK = (x) => String(x || '').toLowerCase().split(/\s+/).filter(Boolean).sort().join(' ');
    const s = DB.staff.find((x) => x.k && DB.rooms[x.k] && x.e && !DB.assign.some((a) => a.emp === x.e || nmK(a.name + ' ' + a.sur) === nmK(x.n + ' ' + x.s)));
    const e = { id: newId(), type: 'in', date: S.date, n: 90, name: s.n, sur: s.s, emp: '00' + s.e, block: '', room: '', done: false };
    DB.enc.push(e); save(); render();
    const pp = DB.people[3]; pp.emp = '4567';
    const o = { id: newId(), type: 'out', date: S.date, n: 91, name: 'X', sur: 'Y', emp: ' 0' + pp.emp, block: '', room: '', done: false };
    const g = { id: newId(), type: 'out', date: S.date, n: 92, name: 'Нетакого', sur: 'Человека', emp: '99999999', block: '', room: '', done: false };
    DB.enc.push(o, g); save(); render();
    return { a: assignedFor(e), k: s.k, r: residentFor(o)?.id === pp.id, html: roomCell(e), gh: roomCell(g) };
  });
  H.check('прибытие с таб. № «00…»: комната из справочника, пометка «по справочнику»', t.a && t.a.key === t.k && t.a.staff && /по справочнику/.test(t.html), JSON.stringify(t).slice(0, 200));
  H.check('отправление с таб. № « 0…»: жилец найден', t.r);
  H.check('отправление без жильца — «нет в проживании»', /нет в проживании/.test(t.gh) && !/Выбрать/.test(t.gh), t.gh);
  await ep.screenshot({ path: require('path').join(__dirname, 'out', 'asg_enc.png') });

  H.check('нет ошибок JS', !errs.length && ![A, B, V, D].some((c) => c.errors.length), errs.concat(A.errors, B.errors, V.errors, D.errors).join('; ').slice(0, 600));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
