// «Выезды» → «Готовность к заезду»: что попадает в список, порядок, причины, завтра, обновление с другого компьютера, окно комнаты,
// переход к человеку в Enclosement (вымышленные данные)
const H = require('./harness');
H.NOW = '2026-12-11T10:00:00';                              // пятница, 10:00: рабочий день ещё не закрыт
(async () => { H.makePages(); const b = await H.launch(), srv = new H.Server();
  const C = await H.computer(b, srv, 'A', { width: 1366, height: 860 }), C2 = await H.computer(b, srv, 'B');
  const p = await H.open(C, 'turan', 'index', 'dashboard', 'ed@test.kz');
  await H.seedTuran(p);
  await p.evaluate(() => {
    DB.people = []; DB.book = []; DB.assign = []; DB.enc = []; Object.values(DB.rooms).forEach((r) => { delete r.st; delete r.blk; });
    const T = uiIso(new Date()), N = uiAddDays(T, 1), Y = uiAddDays(T, -1);
    const live = (key, name, out) => DB.people.push({ id: newId(), key, name, sur: 'Zhivet', emp: '', comp: 'KAL', dept: '', in: Y, out });
    const inn = (sur, time, k, x = {}) => { const [block, room] = k ? k.split('|') : ['', '']; DB.enc.push({ id: newId(), n: 1, type: 'in', date: T, time, name: 'Edet', sur, emp: '', comp: 'KAL', block, room, done: false, ...x }); };
    inn('Gotov', '11:00', 'A1|101', { ready: true });                                   // всё готово — в список не попадает
    inn('Bezotmetki', '20:00', 'A1|102');
    inn('Remont', '12:30', 'A1|103', { ready: true }); DB.rooms['A1|103'].st = { s: 'repair', r: 'течёт кран' };
    inn('Uborka', '10:40', 'A1|104'); DB.rooms['A1|104'].st = { s: 'clean', r: '' };
    inn('Zanyato', '08:00', 'A1|105'); live('A1|105', 'Pervyi', T); live('A1|105', 'Vtoroi', '');
    inn('Odnomest', '14:00', 'B1|101', { ready: true }); live('B1|101', 'Tretii', T);
    inn('Dvoe1', '16:00', 'A1|106', { ready: true }); inn('Dvoe2', '15:00', 'A1|106');  // двое в одну комнату — одна строка
    inn('Bezvremeni', 'NIGHT SHIFT', 'A1|107');
    inn('Bezkomnaty', '13:00', ''); inn('Netkomnaty', '13:00', 'Z9|999');
    inn('Zakreplen', '17:00', ''); DB.assign.push({ id: newId(), key: 'A2|101', shift: 'A', name: 'Edet', sur: 'Zakreplen' });
    inn('Uehal', '09:00', 'A1|108', { done: true }); inn('Udalen', '09:00', 'A1|108', { del: true }); inn('Drugoi', '09:00', 'A1|108', { vg: 'kerege' }); inn('Vchera', '09:00', 'A1|108', { date: Y });
    DB.enc.push({ id: newId(), n: 1, type: 'out', date: T, time: '09:00', name: 'A', sur: 'Otpravlenie', emp: '', comp: 'KAL', block: 'A1', room: '108', done: false });
    live('A1|109', 'Edet', ''); DB.people[DB.people.length - 1].sur = 'Uzhezhivet'; inn('Uzhezhivet', '09:00', 'A1|109');
    inn('Zavtra', '06:00', 'A1|110', { date: N });
    DB.book.push({ id: newId(), key: 'A1|111', name: 'Bron', sur: 'Svobodno', emp: '', from: T, to: N }, { id: newId(), key: 'A1|112', name: 'Bron', sur: 'Vremont', emp: '', from: T, to: N });
    DB.rooms['A1|112'].st = { s: 'broken', r: 'замок' };
    save(); S.outTab = 'rd'; go('out');
  });
  await H.settle(p, 400);
  const rows = () => p.evaluate(() => [...document.querySelectorAll('#arr-l .tw')].filter((t) => /Почему/.test(t.innerText)).flatMap((t) => [...t.querySelectorAll('tbody tr')]).map((r) => r.innerText.replace(/\s+/g, ' ').trim())), txt = () => p.evaluate(() => document.getElementById('arr-l').innerText.replace(/\s+/g, ' '));
  const go = (pg = 'out') => p.evaluate((pg) => { save(); window.go(pg); }, pg);

  H.section('Место на сайте', 'turan');
  await go('dashboard'); H.check('на дашборде списка нет', await p.evaluate(() => !document.getElementById('arr-l') && !/Скоро заезд/.test(document.getElementById('main').innerText)));
  await p.evaluate(() => { S.outTab = ''; }); await p.click('#side nav button[data-p="out"]'); let tab = await p.textContent('.dt-bar .pill:has-text("Готовность к заезду")');
  H.check('«Выезды» → вкладка «Готовность к заезду» с числом неготовых', /Готовность к заезду\s*9/.test(tab), tab); await p.click('.dt-bar .pill:has-text("Готовность к заезду")');

  H.section('Что в списке', 'turan');
  let t = await txt(), R = await rows();
  H.check('не готово 9, к заезду 9 комнат, готова 1', /комната не готова: 9/.test(t) && /комнат к заезду: 9, готово: 1/.test(t) && R.length === 9, t.slice(0, 160));
  const ord = R.map((r) => (/(A\d|B1)-\d+/.exec(r) || [''])[0]).join();
  H.check('сначала ближайшие по времени, без времени — в конце', /^A1-105,A1-104,A1-103,B1-101,A1-106,A2-101,A1-102,A1-107,A1-112$/.test(ord), ord);
  const row = (k) => R.find((r) => r.includes(k)) || '';
  H.check('готовая комната, отправления, заселённые, удалённые, другой городок и вчерашние — не в списке', !/Gotov|A1-101|A1-108|Otpravlenie/.test(R.join()), '');
  H.check('уже живёт в этой комнате — не в списке', !/Uzhezhivet/.test(t));
  H.check('вместо времени текст — показан как есть', /^NIGHT SHIFT A1-107/.test(row('A1-107')), row('A1-107'));
  H.check('причины: ремонт с причиной, уборка, нет отметки', /Ремонт — течёт кран/.test(row('A1-103')) && /Уборка/.test(row('A1-104')) && /нет отметки «Готова»/.test(row('A1-102')), row('A1-103'));
  H.check('прежние жильцы не выехали: кто и когда выезжает', /ещё живут: Pervyi Zhivet, выезд 11\.12; Vtoroi Zhivet/.test(row('A1-105')), row('A1-105'));
  H.check('одноместная с жильцом — предупреждение', /одноместная, ещё живёт: Tretii Zhivet/.test(row('B1-101')), row('B1-101'));
  H.check('двое в одну комнату — одна строка, время — ближайшее', /^15:00/.test(row('A1-106')) && /Dvoe1/.test(row('A1-106')) && /Dvoe2/.test(row('A1-106')), row('A1-106'));
  H.check('комната по закреплению, если в Enclosement не выбрана', /Zakreplen/.test(row('A2-101')), row('A2-101'));
  H.check('время: прошло; через 40 мин; через 2 ч 30 мин; дальше трёх часов — без подписи', /время прошло/.test(row('A1-105')) && /через 40 мин/.test(row('A1-104')) && /через 2 ч 30 мин/.test(row('A1-103')) && !/через|прошло/.test(row('A1-102')), row('A1-104'));
  H.check('бронь: свободная комната не показана, неисправная — показана', !/Svobodno/.test(R.join()) && /Vremont бронь Неисправно — замок/.test(row('A1-112')), row('A1-112'));
  H.check('комната не выбрана или её нет в базе — отдельная таблица', /Комната не выбрана: 2/.test(t) && /Bezkomnaty KAL не выбрана/.test(t) && /Netkomnaty KAL Z9-999 — такой комнаты нет в базе/.test(t), t.slice(-200));
  H.check('кнопки «Готова» нет: здесь только смотрят', await p.evaluate(() => ![...document.querySelectorAll('#arr-l button')].some((x) => /^\s*Готова\s*$/.test(x.textContent))));

  H.section('Комната — окно комнаты', 'turan');
  await p.click('#arr-l tbody button:has-text("A1-104")');
  H.check('нажали на комнату — открылось её окно', await p.evaluate(() => S.open === 'A1|104' && document.getElementById('ov').classList.contains('on')));
  await p.evaluate(() => { document.querySelector('#ov #rd').value = 'Отдел теста'; }); await p.evaluate(() => saveRoom('A1|104')); await H.settle(p, 300);
  H.check('сохранение из этого окна работает: департамент записан', await p.evaluate(() => DB.rooms['A1|104'].dept === 'Отдел теста') && !C.errors.length, C.errors.join());
  await p.evaluate(() => { document.getElementById('rst').value = ''; saveRoom('A1|104'); closeM(); }); await H.settle(p, 300); R = await rows();
  H.check('сняли «Уборку» в окне комнаты — причина в списке сменилась, вкладка та же', /нет отметки/.test(row('A1-104')) && !/Уборка/.test(row('A1-104')), row('A1-104'));

  H.section('Имя — Enclosement', 'turan');
  await C.route('**/_t/enclosement.html*', (r) => r.fulfill({ path: `${H.REPO}/_t/turan_enclosement.html`, contentType: 'text/html' }));
  const cp = (sur) => p.click(`#arr-l div:has-text("${sur}") > button.cp`), onScr = (q, sur) => q.waitForFunction((sur) => { const r = document.querySelector('tr.hl'); if (!r || !r.innerText.includes(sur)) return false; const b = r.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }, sur, { timeout: 8000 }).then(() => true, () => false);
  await p.evaluate(() => { for (let i = 0; i < 40; i++) DB.enc.push({ id: newId(), n: 1 + i, type: 'in', date: uiIso(new Date()), time: '09:00', name: 'Ryad', sur: 'N' + i, emp: '', comp: 'KAL', block: 'A1', room: '110', done: true }); const e = DB.enc.find((x) => x.sur === 'Dvoe2'); e.n = 99; save(); }); await H.settle(p, 500);
  const [q] = await Promise.all([C.waitForEvent('page'), cp('Dvoe2')]); await q.waitForFunction(() => window.__sbTest);
  H.check('маленькая кнопка рядом с именем: Enclosement открылся на этом человеке — его строка на экране и подсвечена', await onScr(q, 'Dvoe2'), q.url()); H.check('номер записи из адреса убран: обновление страницы не прыгает снова', !/#e=/.test(q.url()), q.url());
  await q.screenshot({ path: __dirname + '/out/Готовность_Enclosement.png' });
  await q.evaluate(async () => { __sbTest.setClient(mockSb); __sbTest.setEmail('ed@test.kz'); await __sbTest.boot(true); }); await q.evaluate(() => { window.__mark = 1; S.date = uiAddDays(S.date, -1); S.q = 'zzz'; document.getElementById('q').value = 'zzz'; setTab('euss'); });
  const n0 = C.pages().length; await cp('Bezkomnaty');
  H.check('вкладка уже открыта (другой день, поиск, EUSS) — перешла сама, без перезагрузки и новой вкладки', (await onScr(q, 'Bezkomnaty')) && await q.evaluate(() => window.__mark === 1 && S.q === '' && S.tab === 'all') && C.pages().length === n0);
  await q.waitForFunction(() => !document.querySelector('tr.hl'), null, { timeout: 9000 }).catch(() => {}); H.check('через 6 секунд подсветка снята', !(await q.$('tr.hl')));
  await q.evaluate(() => { S.date = uiAddDays(S.date, 1); render(); openAdd(); }); const d0 = await q.evaluate(() => S.date); await cp('Dvoe1'); await q.waitForTimeout(500);
  H.check('в Enclosement открыто окно «Новая запись» — день под ним не меняется, есть подсказка', await q.evaluate((d) => S.date === d && !document.querySelector('tr.hl') && /закройте открытое окно/.test(document.getElementById('toast').textContent), d0)); await q.evaluate(() => closeAdd());
  await q.evaluate(() => { DB.enc = DB.enc.filter((e) => !/^Ryad/.test(e.name)); save(); }); await H.settle(q, 500);

  H.section('Обновляется само', 'turan');
  const e2 = await H.open(C2, 'turan', 'enclosement', '', 'ed2@test.kz'); await H.settle(e2, 500);
  await e2.evaluate(() => setReady(DB.enc.find((e) => e.sur === 'Bezotmetki').id, true)); await H.settle(e2, 300); await H.settle(p, 900);
  H.check('отметили на другом компьютере — строка исчезла без обновления страницы', (await rows()).length > 0 && !(await rows()).join().includes('A1-102'), (await rows()).join(' | ').slice(0, 200));
  await p.evaluate(() => { DB.people = DB.people.filter((x) => x.key !== 'A1|105'); DB.enc.find((e) => e.sur === 'Zanyato').ready = true; }); await go();
  H.check('прежние жильцы выехали и комната готова — строка исчезла', !(await rows()).join().includes('A1-105'));
  // часы идут: 10:00 → 12:00, до заезда в 12:30 — 30 мин
  t = await p.evaluate(() => { const D = Date, sh = 120 * 6e4; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + sh); } static now() { return D.now() + sh; } }; rdDraw(); const x = document.getElementById('arr-l').innerText.replace(/\s+/g, ' '); window.Date = D; rdDraw(); return x; });
  H.check('через два часа подпись пересчитана: «через 30 мин»', /12:30 через (29|30) мин/.test(t), t.slice(0, 220));

  H.section('Завтра, всё готово, просмотр', 'turan');
  await p.click('#arr-l .arr-h button:nth-child(2)'); t = await txt(); R = await rows();
  H.check('«Завтра»: своя дата и свой список, без «через … мин»', /Завтра, 12\.12/.test(t) && R.length === 1 && /Zavtra/.test(R[0]) && !/через|прошло/.test(R[0]), R.join());
  await p.evaluate(() => { DB.enc.find((e) => e.sur === 'Zavtra').ready = true; }); await go(); t = await txt(); H.check('всё отмечено — «все комнаты готовы»', /Заезд завтра: все комнаты готовы/.test(t) && (await rows()).length === 0, t);
  await p.evaluate(() => { window.sbRole = 'viewer'; RD.tm = false; pOut(); }); H.check('режим просмотра: список и переходы работают', (await rows()).length > 0 && await p.evaluate(() => [...document.querySelectorAll('#arr-l button')].every((x) => getComputedStyle(x).pointerEvents !== 'none' && x.offsetWidth > 0))); await p.evaluate(() => { window.sbRole = 'editor'; });
  await p.evaluate(() => { DB.enc = DB.enc.filter((e) => e.sur === 'Bezkomnaty'); DB.book = []; }); await go(); t = await txt(); H.check('есть только приезжающий без комнаты — так и сказано', /Заезд сегодня: у 1 не выбрана комната/.test(t), t);
  await p.evaluate(() => { DB.enc = []; }); await go(); t = await txt(); H.check('заездов нет — так и написано', /Заездов сегодня нет/.test(t), t);

  H.section('Телефон', 'turan');
  await p.evaluate(() => { DB.enc.push({ id: newId(), n: 1, type: 'in', date: uiIso(new Date()), time: '12:00', name: 'Edet', sur: 'Telefon', emp: '', comp: 'KAL', block: 'A1', room: '101', done: false }, { id: newId(), n: 2, type: 'in', date: uiIso(new Date()), time: '13:00', name: 'Edet', sur: 'Dlinnaya', emp: '', comp: 'KAL', block: 'A1', room: '103', done: false }, { id: newId(), n: 3, type: 'in', date: uiIso(new Date()), time: '14:00', name: 'Edet', sur: 'Bez', emp: '', comp: 'KAL', block: '', room: '', done: false }); DB.rooms['A1|103'].st = { s: 'repair', r: 'течёт кран в ванной, ждём сантехника и новую прокладку до вечера' }; }); await go(); await p.setViewportSize({ width: 390, height: 800 }); await H.settle(p, 300);
  t = await p.evaluate(() => { const W = [...document.querySelectorAll('#arr-l .tw')], all = [...document.querySelectorAll('#arr-l tbody .c, #arr-l tbody button')]; return { side: Math.max(...W.map((w) => w.scrollWidth - w.clientWidth)), n: all.length, out: all.filter((x) => x.getBoundingClientRect().right > W[0].getBoundingClientRect().right).map((x) => x.textContent) }; });
  H.check('комната, длинная причина и кнопка у имени видны без прокрутки вбок', t.side <= 1 && t.n >= 7 && !t.out.length, JSON.stringify(t)); await p.screenshot({ path: __dirname + '/out/Готовность_телефон.png', fullPage: true }); await p.setViewportSize({ width: 1366, height: 860 });
  await p.evaluate(() => { DB.enc = []; }); await go();

  H.section('Имена со знаками', 'turan');
  await p.evaluate(() => { DB.enc.push({ id: newId(), n: 1, type: 'in', date: uiIso(new Date()), time: '12:00', name: '<img src=x onerror=window.__x=1>', sur: "O'Neil\"", emp: '', comp: '<b>x</b>', block: 'A1', room: '101', done: false }); }); await go(); await H.settle(p, 300);
  H.check('текст из файла не выполняется', await p.evaluate(() => !window.__x && !document.querySelector('#arr-l img') && /O'Neil"/.test(document.getElementById('arr-l').innerText)));
  H.check('без ошибок', !C.errors.length && !C2.errors.length, C.errors.concat(C2.errors).join('\n'));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(H.R.fail ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
