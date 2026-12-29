// Дашборд: «Скоро заезд, а комната не готова» — что попадает в список, порядок, причины, «Готова», завтра, обновление с другого компьютера (вымышленные данные)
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
    save(); go('dashboard');
  });
  await H.settle(p, 400);
  const rows = () => p.evaluate(() => [...document.querySelectorAll('#rd tbody tr')].map((r) => r.innerText.replace(/\s+/g, ' ').trim())), txt = () => p.evaluate(() => document.getElementById('rd').innerText.replace(/\s+/g, ' '));

  H.section('Что в списке', 'turan');
  let t = await txt(), R = await rows();
  H.check('заголовок: не готово 9, к заезду 9 комнат, готова 1', /комната не готова: 9/.test(t) && /комнат к заезду: 9, готово: 1/.test(t), t.slice(0, 160));
  H.check('видно 8 строк, остальное — «Показать все: 9»', R.length === 8 && /Показать все: 9/.test(t), R.length);
  await p.click('#rd >> text=Показать все'); R = await rows();
  const ord = R.map((r) => (/(A\d|B1)-\d+/.exec(r) || [''])[0]).join();
  H.check('сначала ближайшие по времени, без времени — в конце', /^A1-105,A1-104,A1-103,B1-101,A1-106,A2-101,A1-102,A1-107,A1-112$/.test(ord), ord);
  const row = (k) => R.find((r) => r.includes(k)) || '';
  H.check('готовая комната, отправления, заселённые, удалённые, другой городок и вчерашние — не в списке', !/Gotov|A1-101|A1-108|Otpravlenie/.test(R.join()), '');
  H.check('уже живёт в этой комнате — не в списке', !/Uzhezhivet/.test(t + R.join()));
  H.check('вместо времени текст — показан как есть', /^NIGHT SHIFT A1-107/.test(row('A1-107')), row('A1-107'));
  H.check('причины: ремонт с причиной, уборка, нет отметки', /Ремонт — течёт кран/.test(row('A1-103')) && /Уборка/.test(row('A1-104')) && /нет отметки «Готова»/.test(row('A1-102')), row('A1-103'));
  H.check('прежние жильцы не выехали: кто и когда выезжает', /ещё живут: Pervyi Zhivet, выезд 11\.12; Vtoroi Zhivet/.test(row('A1-105')), row('A1-105'));
  H.check('одноместная с жильцом — предупреждение', /одноместная, ещё живёт: Tretii Zhivet/.test(row('B1-101')), row('B1-101'));
  H.check('двое в одну комнату — одна строка, время — ближайшее', /^15:00/.test(row('A1-106')) && /Dvoe1/.test(row('A1-106')) && /Dvoe2/.test(row('A1-106')), row('A1-106'));
  H.check('комната по закреплению, если в Enclosement не выбрана', /Zakreplen/.test(row('A2-101')), row('A2-101'));
  H.check('время: прошло; через 40 мин; через 2 ч 30 мин; дальше трёх часов — без подписи', /время прошло/.test(row('A1-105')) && /через 40 мин/.test(row('A1-104')) && /через 2 ч 30 мин/.test(row('A1-103')) && !/через|прошло/.test(row('A1-102')), row('A1-104'));
  H.check('бронь: свободная комната не показана, неисправная — показана', !/Svobodno/.test(R.join()) && /Vremont бронь Неисправно — замок/.test(row('A1-112')), row('A1-112'));
  H.check('без комнаты — отдельной строкой', /Без комнаты: 2 — /.test(t) && /Bezkomnaty/.test(t) && /Netkomnaty \(нет комнаты Z9-999\)/.test(t), t.slice(-160));

  H.section('Отметить готовой', 'turan');
  const btn = (k) => p.evaluate((k) => { const r = [...document.querySelectorAll('#rd tbody tr')].find((x) => x.innerText.includes(k)); return !!(r && r.querySelector('.act button')); }, k);
  H.check('кнопка «Готова» есть там, где дело в уборке или отметке, и нет — где ремонт или занято', (await btn('A1-102')) && (await btn('A1-104')) && !(await btn('A1-103')) && !(await btn('A1-105')) && !(await btn('A1-112')));
  const press = async (k) => { await p.evaluate((k) => [...document.querySelectorAll('#rd tbody tr')].find((x) => x.innerText.includes(k)).querySelector('.act button').click(), k); await H.settle(p, 400); };
  await press('A1-104');
  let q = await p.evaluate(() => [DB.enc.find((e) => e.sur === 'Uborka').ready, !uiRoomSt(DB.rooms['A1|104']), DB.hist.some((h) => h.a === 'Комната готова' && /Uborka/.test(h.d)), DB.hist.some((h) => h.a === 'Состояние комнаты' && /A1-104/.test(h.d))].join());
  H.check('«Готова»: отметка в Enclosement, уборка снята, обе записи в истории', q === 'true,true,true,true', q);
  await press('A1-106'); H.check('двое в комнату — отмечены оба, строка ушла', await p.evaluate(() => DB.enc.filter((e) => /^Dvoe/.test(e.sur)).every((e) => e.ready)) && !(await rows()).join().includes('A1-106'));
  const sv = srv.dump('enc').map((x) => x.data || x).find((e) => e.sur === 'Uborka'); H.check('ушло в облако', !!sv && sv.ready === true);

  H.section('Обновляется само', 'turan');
  const e2 = await H.open(C2, 'turan', 'enclosement', '', 'ed2@test.kz'); await H.settle(e2, 500);
  H.check('на странице Enclosement отметка видна', await e2.evaluate(() => DB.enc.find((e) => e.sur === 'Uborka').ready === true));
  await e2.evaluate(() => setReady(DB.enc.find((e) => e.sur === 'Bezotmetki').id, true)); await H.settle(e2, 300); await H.settle(p, 900);
  H.check('отметили на другом компьютере — строка исчезла без обновления страницы', !(await rows()).join().includes('A1-102'), (await rows()).join(' | ').slice(0, 200));
  await p.evaluate(() => { DB.people = DB.people.filter((x) => x.key !== 'A1|105'); DB.enc.find((e) => e.sur === 'Zanyato').ready = true; save(); go('dashboard'); });
  H.check('прежние жильцы выехали и комната готова — строка исчезла', !(await rows()).join().includes('A1-105'));
  // часы идут: 10:00 → 12:00, до заезда в 12:30 — 30 мин
  t = await p.evaluate(() => { const D = Date, sh = 120 * 6e4; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + sh); } static now() { return D.now() + sh; } }; rdDraw(); const x = document.getElementById('rd').innerText.replace(/\s+/g, ' '); window.Date = D; rdDraw(); return x; });
  H.check('через два часа подпись пересчитана: «через 30 мин»', /12:30 через (29|30) мин/.test(t), t.slice(0, 220));

  H.section('Завтра, всё готово, просмотр', 'turan');
  await p.click('#rd .rd-t button:nth-child(2)'); t = await txt(); R = await rows();
  H.check('«Завтра»: своя дата и свой список, без «через … мин»', /12\.12/.test(t) && R.length === 1 && /Zavtra/.test(R[0]) && !/через|прошло/.test(R[0]), R.join());
  await press('A1-110'); t = await txt(); H.check('всё отмечено — «все комнаты готовы»', /Заезд завтра: все комнаты готовы/.test(t) && (await rows()).length === 0, t);
  await p.evaluate(() => { window.sbRole = 'viewer'; RD.tm = false; pDashboard(); }); H.check('режим просмотра: список виден, кнопок «Готова» нет', (await rows()).length > 0 && !(await p.$('#rd .act button'))); await p.evaluate(() => { window.sbRole = 'editor'; });
  await p.evaluate(() => { S.day = uiAddDays(today(), -1); pDashboard(); }); H.check('прошедший день на дашборде — карточки нет', !(await p.$('#rd'))); await p.evaluate(() => { S.day = ''; });
  await p.evaluate(() => { DB.enc = DB.enc.filter((e) => e.sur === 'Bezkomnaty'); DB.book = []; save(); go('dashboard'); }); t = await txt(); H.check('есть только приезжающий без комнаты — так и сказано', /Заезд сегодня: не выбрана комната — 1/.test(t), t);
  await p.evaluate(() => { DB.enc = []; DB.book = []; save(); go('dashboard'); }); H.check('заездов нет — карточка не занимает место', await p.evaluate(() => { const x = document.getElementById('rd'); return !!x && x.offsetHeight === 0; }));

  H.section('Телефон', 'turan');
  await p.evaluate(() => { DB.enc.push({ id: newId(), n: 1, type: 'in', date: uiIso(new Date()), time: '12:00', name: 'Edet', sur: 'Telefon', emp: '', comp: 'KAL', block: 'A1', room: '101', done: false }, { id: newId(), n: 2, type: 'in', date: uiIso(new Date()), time: '13:00', name: 'Edet', sur: 'Dlinnaya', emp: '', comp: 'KAL', block: 'A1', room: '103', done: false }); DB.rooms['A1|103'].st = { s: 'repair', r: 'течёт кран в ванной, ждём сантехника и новую прокладку до вечера' }; save(); go('dashboard'); }); await p.setViewportSize({ width: 390, height: 800 }); await H.settle(p, 300);
  t = await p.evaluate(() => { const w = document.querySelector('#rd .tw'), R = w.getBoundingClientRect().right, all = [...document.querySelectorAll('#rd tbody .c, #rd tbody button')]; return { side: w.scrollWidth - w.clientWidth, n: all.length, out: all.filter((x) => x.getBoundingClientRect().right > R).map((x) => x.textContent) }; });
  H.check('комната, длинная причина и «Готова» видны без прокрутки вбок', t.side <= 1 && t.n >= 5 && !t.out.length, JSON.stringify(t)); await p.setViewportSize({ width: 1366, height: 860 });
  await p.evaluate(() => { DB.enc = []; save(); go('dashboard'); });

  H.section('Имена со знаками', 'turan');
  await p.evaluate(() => { DB.enc.push({ id: newId(), n: 1, type: 'in', date: uiIso(new Date()), time: '12:00', name: '<img src=x onerror=window.__x=1>', sur: "O'Neil", emp: '', comp: '<b>x</b>', block: 'A1', room: '101', done: false }); save(); go('dashboard'); }); await H.settle(p, 300);
  H.check('текст из файла не выполняется', await p.evaluate(() => !window.__x && !document.querySelector('#rd img') && /O'Neil/.test(document.getElementById('rd').innerText)));
  H.check('без ошибок', !C.errors.length && !C2.errors.length, C.errors.concat(C2.errors).join('\n'));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(H.R.fail ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
