// Кабинет разработчика (owner.html): отдельная страница, доступ только разработчику; сервер, данные трёх городков,
// исправления, администраторы, ошибки со всех компьютеров. Разработчик на сайте — выше администратора (вымышленные данные)
const H = require('./harness');
const OWN = 'chief@test.kz';
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  const now = srv.now();
  srv.tbl('owner').set(OWN, { id: OWN, data: { name: 'Разработчик' }, updated_at: now });
  srv.tbl('admins').set('boss@test.kz', { id: 'boss@test.kz', data: { name: 'Админ' }, updated_at: now });
  srv.pw = {}; srv.kick = []; srv.ban = {};
  const SV = () => ({ db: { size: 130 * 1048576, ver: 'PostgreSQL 15.8', start: new Date(Date.now() - 3 * 864e5).toISOString(), tz: 'UTC', xid_age: 5000 },
    dbstat: { blks_hit: 990, blks_read: 10, xact_commit: 12345, xact_rollback: 3, deadlocks: 0, tup_fetched: 1, tup_inserted: 2, tup_updated: 3, tup_deleted: 4, temp_files: 0, temp_bytes: 0 },
    tables: [{ t: 'people', total: 40 * 1048576, table: 30 * 1048576, idx: 10 * 1048576, live: 900, dead: 5, seq: 10, iscan: 100, ins: 1, upd: 2, del: 3, rls: true, pol: 4, rt: true }, { t: 'secret_tbl', total: 8192, table: 8192, idx: 0, live: 1, dead: 0, rls: false, pol: 0, rt: false }, { t: 'kerege_book', total: 8192, table: 8192, idx: 0, live: 0, dead: 0, rls: true, pol: 2, rt: false }],
    indexes: [{ i: 'people_pkey', t: 'people', size: 65536, scans: 50 }], activity: [{ state: 'active', since: new Date(Date.now() - 120000).toISOString(), user: 'authenticator', app: 'PostgREST', q: 'select pg_sleep(999)' }, { state: 'idle', since: new Date().toISOString(), user: 'postgres' }],
    locks_wait: 0, conn_max: 60, settings: [{ n: 'work_mem', v: '4096', u: 'kB' }], ext: [{ n: 'pgcrypto', v: '1.3' }], funcs: [{ n: 'is_owner' }], triggers: [{ n: 'errlog_trim', t: 'errlog' }], storage: [],
    slow: [{ q: 'select * from people', calls: 500, ms: 1234.5, mean: 2.47, rows: 9000 }],
    sessions: [{ e: 'chief@test.kz', created: now, upd: now, ua: 'Chrome', ip: '10.0.0.1' }, { e: 'ed@test.kz', created: now, upd: now, ua: 'Firefox', ip: '10.0.0.2' }].filter((x) => !srv.kick.includes(x.e)),
    banned: Object.entries(srv.ban).filter(([, d]) => d > 0).map(([e]) => ({ e, until: new Date(Date.now() + 864e5).toISOString() })) });
  srv.rpcs = { admin_set_password: () => 'ok', owner_server: SV, owner_kick: (pg, a) => (srv.kick.push(a.p_email), 1), owner_ban: (pg, a) => ((srv.ban[a.p_email] = a.p_days), a.p_days ? 'banned' : 'unbanned'), owner_stats: () => ({ db_size: 120 * 1048576, pg: 'PostgreSQL 15.8', conn: 12, conn_max: 60, tables: [{ t: 'people', size: 40 * 1048576, rows: 900 }, { t: 'hist', size: 30 * 1048576, rows: 5000 }], users: [{ e: OWN, last: now }, { e: 'boss@test.kz', last: now }, { e: 'ed@test.kz', last: null }], at: now }) };
  // owner видит только свою строку (как RLS): чужая почта получает пусто — проверяем, что сайт спрашивает .eq('id', почта)
  H.section('Разработчик на сайте', 'turan');
  const C = await H.computer(b, srv, 'A');
  const p = await H.open(C, 'turan', 'index', 'dashboard', OWN);
  await H.seedTuran(p); await H.settle(p, 400);
  let t = await p.evaluate(() => [window.sbIsOwner, window.sbIsAdmin, sbRole].join('|'));
  H.check('разработчик — права администратора и выше', t === 'true|true|admin', t);
  t = await p.evaluate(() => { S.dt = 'users'; go('data'); return [!!document.querySelector('#side nav button[data-p="admin"]') && getComputedStyle(document.querySelector('#side nav button[data-p="admin"]')).display !== 'none', /разработчик/.test(document.querySelector('#main').textContent)].join('|'); });
  H.check('видит вкладку «Администратор», в «Данных» подписан «разработчик»', t === 'true|true', t);
  H.check('в меню системы кабинета нет (только ссылка внизу у разработчика)', await p.evaluate(() => !document.querySelector('#side nav button[data-p="owner"]') && /кабинет разработчика/.test(document.querySelector('#sb-badge').textContent)));
  const D2 = await H.computer(b, srv, 'B');
  const q = await H.open(D2, 'turan', 'index', 'dashboard', 'boss@test.kz');
  t = await q.evaluate(() => [window.sbIsOwner, window.sbIsAdmin, /кабинет разработчика/.test((document.querySelector('#sb-badge') || {}).textContent || '')].join('|'));
  H.check('администратор — не разработчик и ссылки на кабинет не видит', t === 'false|true|false', t);
  // ошибка у пользователя на другом компьютере уходит в журнал на сервер
  await q.evaluate(() => { setTimeout(() => { throw new Error('Сбой у пользователя XYZ'); }, 0); });
  await q.waitForTimeout(400);
  H.check('ошибка с другого компьютера записана в errlog', [...srv.tbl('errlog').values()].some((r) => /XYZ/.test(r.msg) && r.email === 'boss@test.kz' && r.camp === 'turan'), JSON.stringify([...srv.tbl('errlog').values()]).slice(0, 200));
  // поломки данных (на сервере)
  await p.evaluate(() => {
    const K = Object.keys(DB.rooms);
    for (let i = 0; i < 3; i++) DB.people.push({ id: newId(), key: K[0], name: 'Lishniy', sur: 'Zhilec' + i, emp: '', comp: 'KAL', in: today(), out: addDays(today(), 3) });
    const a = DB.people[5], free = K.filter((k) => !DB.people.some((x) => x.key === k)); DB.people.push({ ...a, id: newId(), key: free[3] });
    DB.people[7].out = '2020-01-01';
    DB.people.push({ id: newId(), key: 'Z9|999', name: 'Bez', sur: 'Komnaty', emp: '', comp: 'KAL', in: today(), out: addDays(today(), 3) });
    // выселенные (архив) в той же таблице: тот же человек дважды выселен из полной комнаты — это не жильцы
    const full = K.find((k) => DB.people.filter((x) => x.key === k).length === 2), z = DB.people.find((x) => x.key === full);
    DB.left = DB.left || []; for (let i = 0; i < 2; i++) DB.left.push({ ...z, id: newId(), gone: new Date().toISOString() });
    window.__full = full;
    save();
  });
  await H.settle(p, 400);

  H.section('Кабинет: доступ', 'turan');
  const E = await H.computer(b, srv, 'C');
  const own = async (email) => { const o = await E.newPage(); o.on('pageerror', (e) => errs.push(e.message)); o.on('dialog', (d) => d.accept(o.__ans ? o.__ans.shift() : undefined)); await o.goto('http://localhost:8765/_t/owner.html'); await o.waitForFunction(() => window.__own); await o.evaluate((e) => __own.start(mockSb, e), email); return o; };
  let o = await own('');
  H.check('без входа — форма входа', await o.evaluate(() => !!document.querySelector('#ow-e') && /Кабинет разработчика/.test(document.body.textContent)));
  H.check('на экране входа и в заголовке вкладки — «разработчик», слова «владелец» нет', await o.evaluate(() => /Кабинет разработчика/.test(document.title) && !/владел/i.test(document.title + document.body.textContent)));
  await o.close(); o = await own('boss@test.kz');
  t = await o.evaluate(() => document.body.textContent);
  H.check('администратор в кабинет не попадает: «Нет доступа»', /Нет доступа/.test(t) && !/Сервер и база/.test(t));
  await o.close(); o = await own('ed@test.kz');
  H.check('обычный пользователь — «Нет доступа»', await o.evaluate(() => /Нет доступа/.test(document.body.textContent)));
  await o.close();
  o = await own(OWN);
  await o.waitForFunction(() => OWN.at && !OWN.busy, null, { timeout: 30000 });

  H.section('Кабинет: сервер и данные', 'turan');
  t = await o.evaluate(() => ({ txt: document.querySelector('#main').textContent.replace(/\s+/g, ' '), g: [...document.querySelectorAll('.ctl-g h4')].map((h) => h.textContent.trim()), bad: [...document.querySelectorAll('.own-c-turan .ctl-r.bad b')].map((x) => x.textContent), sum: document.querySelector('.ctl-sum').textContent.replace(/\s+/g, ' ') }));
  H.check('разделы: сервер, память, ошибки, три городка', t.g.length === 6 && /Сервер/.test(t.g[0]) && /Память/.test(t.g[1]) && /Ошибки/.test(t.g[2]) && /Turan/.test(t.g[3]) && /Permanent/.test(t.g[4]) && /Kerege/.test(t.g[5]), t.g.join(' | '));
  H.check('сервер: время ответа, realtime, размер базы, подключения', /Время ответа сервера: \d+ мс/.test(t.txt) && /реальном времени работают/.test(t.txt) && /Размер базы: 120\.0 МБ \(24% от 500 МБ/.test(t.txt) && /Подключений к базе: 12 из 60/.test(t.txt), t.txt.slice(0, 500));
  H.check('Turan: переполненная комната, двойное проживание, комната не существует — красным', t.bad.some((x) => /Переполненные комнаты: 1/.test(x)) && t.bad.some((x) => /в двух местах: 1/.test(x)) && t.bad.some((x) => /несуществующих комнатах: 1/.test(x)), t.bad.join(' | '));
  H.check('Turan: неверные даты — предупреждение', /Неверные даты у жильцов: 1/.test(t.txt));
  H.check('Permanent/Kerege: «Комнат нет»', (t.txt.match(/Комнат нет/g) || []).length === 2);
  H.check('сводка: «Есть проблемы», в заголовке вкладки число', /Есть проблемы: [3-9]/.test(t.sum) && /^\(\d+\) Кабинет разработчика/.test(await o.title()), t.sum);
  t = await o.evaluate(() => { const full = OWN.camps.turan.rooms; return [OWN.camps.turan.left.length, OWN.camps.turan.people.length]; });
  const full = await p.evaluate(() => window.__full), live = await p.evaluate(() => DB.people.length);
  H.check('выселенные (gone) не считаются жильцами: отдельно, комната с ними не «переполнена»', t[0] === 2 && t[1] === live && !(await o.evaluate((k) => document.querySelector('.own-c-turan').textContent.includes(k.replace('|', '-')), full)), JSON.stringify(t));
  // вкладки
  await o.evaluate(() => ownTab('camps'));
  t = await o.evaluate(() => document.querySelector('.own-camp-turan').textContent.replace(/\s+/g, ' '));
  H.check('«Городки»: по блокам, компании, департаменты, выезды, Enclosement', /По блокам/.test(t) && /A1/.test(t) && /Компании/.test(t) && /KAL/.test(t) && /Департаменты/.test(t) && /Выезд в ближайшие 3 дня/.test(t) && /Enclosement сегодня/.test(t), t.slice(0, 300));
  await o.evaluate(() => ownTab('data'));
  t = await o.evaluate(() => document.querySelector('#own-dt').textContent);
  H.check('«Данные»: все проживающие Турана', new RegExp('Найдено: ' + live).test(t), t.slice(0, 80));
  await o.fill('#own-q', 'Lishniy'); await o.waitForTimeout(200);
  H.check('поиск в «Данных»', /Найдено: 3/.test(await o.evaluate(() => document.querySelector('#own-dt').textContent)));
  await o.evaluate(() => { OWN.dv.q = ''; OWN.dv.t = 'left'; ownTab('data'); });
  H.check('«Данные» → «Выселены»: 2', /Найдено: 2/.test(await o.evaluate(() => document.querySelector('#own-dt').textContent)));
  await o.evaluate(() => ownTab('act'));
  t = await o.evaluate(() => document.querySelector('#main').textContent);
  H.check('«Действия»: кто что делает и вся история', /Кто что делает/.test(t) && /chief@test\.kz/.test(t) && /Массовое изменение|Заселение|Импорт/.test(t), t.slice(0, 200));
  await o.evaluate(() => ownTab('srv'));
  t = await o.evaluate(() => document.querySelector('#main').textContent);
  H.check('«Сервер»: таблицы по городкам с числом строк, база, копии', /Таблицы по городкам/.test(t) && /\d+ строк/.test(t) && /120\.0 МБ/.test(t) && /Резервные копии/.test(t));
  await o.evaluate(() => ownTab('users'));
  H.check('пользователи: разработчик, администратор, последний вход', await o.evaluate(() => { const x = document.querySelector('.own-users').textContent; return /разработчик/.test(x) && /boss@test\.kz/.test(x) && /администратор/.test(x) && /ed@test\.kz/.test(x); }));
  await o.evaluate(() => ownTab('errs'));
  H.check('ошибки со всех компьютеров: видна ошибка пользователя', await o.evaluate(() => /Сбой у пользователя XYZ/.test(document.querySelector('.own-errs').textContent) && /boss@test\.kz/.test(document.querySelector('.own-errs').textContent)));
  // роль называется «разработчик»: старого слова нет ни на одной вкладке кабинета и внизу сайта
  t = []; for (const k of await o.evaluate(() => [...document.querySelectorAll('[onclick*="ownTab("]')].map((x) => x.getAttribute('onclick').match(/ownTab\('(\w+)'/)[1]))) { await o.evaluate((x) => ownTab(x), k); await o.waitForTimeout(150); t.push([k, await o.evaluate(() => (document.body.innerText.match(/.{0,30}владел.{0,20}/i) || [''])[0])]); }
  H.check('слова «владелец» нет ни на одной вкладке кабинета', t.length >= 6 && t.every((x) => !x[1]), JSON.stringify(t));
  H.check('и внизу сайта', !/владел/i.test(await p.evaluate(() => document.querySelector('#sb-badge').textContent)));
  await o.evaluate(() => ownTab('ov'));

  H.section('Кабинет: исправления', 'turan');
  // записи истории, сделанные до переименования роли: на экране — «разработчик», в базе остаются как были; ФИО и комментарии не трогаем
  const old = [['hОЛД1', 'Кабинет владельца: изменены даты', 'A1-101 Тест Владельцев: 2026-12-01 → 2026-12-09'], ['hОЛД2', 'Пароль', 'ed@test.kz: пароль изменён владельцем'], ['hОЛД3', 'Комментарий', 'ключ у владельца']];
  await p.evaluate((L) => { L.forEach(([id, a, d], i) => DB.hist.unshift({ id, at: new Date(Date.now() - 1000 * (i + 1)).toISOString(), u: 'chief@test.kz', a, d })); save(); }, old);
  await H.settle(p, 500);
  t = await p.evaluate(() => { S.dt = 'hist'; go('data'); return document.querySelector('#hist-l').innerText; });
  H.check('старая запись на сайте: «Кабинет разработчика: изменены даты», «изменён разработчиком»', /Кабинет разработчика: изменены даты/.test(t) && /пароль изменён разработчиком/.test(t) && !/Кабинет владельца|изменён владельцем/.test(t), t.slice(0, 400));
  H.check('фамилия и комментарий со словом «владелец» не изменены', /Тест Владельцев/.test(t) && /ключ у владельца/.test(t));
  H.check('в базе старая запись прежняя', srv.tbl('hist').get('hОЛД1').data.a === 'Кабинет владельца: изменены даты' && (await p.evaluate(() => DB.hist.find((h) => h.id === 'hОЛД1').a)) === 'Кабинет владельца: изменены даты');
  await o.evaluate(() => ownRun()); await o.waitForFunction(() => OWN.at && !OWN.busy); await o.evaluate(() => ownTab('act'));
  t = await o.evaluate(() => document.querySelector('#own-at').innerText);
  H.check('и в кабинете: «Действия»', /Кабинет разработчика: изменены даты/.test(t) && /пароль изменён разработчиком/.test(t) && /ключ у владельца/.test(t) && !/Кабинет владельца/.test(t), t.slice(0, 300));
  // отказ базы приходит со старым словом
  t = await o.evaluate(() => { const r = mockSb.rpc; mockSb.rpc = async (fn, a) => (fn === 'owner_kick' ? { data: null, error: { message: 'Входы владельца так не завершаются' } } : r(fn, a)); return ownKick(encodeURIComponent('ed@test.kz')).then(() => { mockSb.rpc = r; return document.querySelector('#toast').textContent; }); });
  H.check('ответ базы показан с новым названием', /Входы разработчика так не завершаются/.test(t), t);
  await o.evaluate(() => ownTab('ov'));
  // исправить даты
  const bad = await p.evaluate(() => DB.people[7].id);
  await o.evaluate(() => { const r = [...document.querySelectorAll('.own-c-turan .ctl-r')].find((x) => /Неверные даты/.test(x.textContent)); r.querySelector('.ctl-f button').click(); });
  o.__ans = ['2026-12-01', '2026-12-20'];
  await o.evaluate(() => { [...document.querySelectorAll('.own-c-turan .own-li button')].find((x) => x.textContent === 'Изменить даты').click(); });
  await o.waitForTimeout(500);
  t = srv.tbl('people').get(String(bad)).data.out;
  H.check('«Изменить даты» — записано на сервер', t === '2026-12-20', t);
  await p.waitForTimeout(300);
  H.check('сайт получил исправление сразу', (await p.evaluate((id) => DB.people.find((x) => x.id == id).out, bad)) === '2026-12-20');
  H.check('исправление записано в историю городка', [...srv.tbl('hist').values()].some((r) => /Кабинет разработчика: изменены даты/.test(r.data.a) && r.data.u === OWN));
  // удалить лишнюю запись в несуществующей комнате
  await o.evaluate(() => { const r = [...document.querySelectorAll('.own-c-turan .ctl-r')].find((x) => /несуществующих комнатах/.test(x.textContent)); r.querySelector('.ctl-f button').click(); });
  await o.evaluate(() => { const r = [...document.querySelectorAll('.own-c-turan .ctl-r')].find((x) => /несуществующих комнатах/.test(x.textContent)); r.querySelector('.own-li button').click(); });
  await o.waitForTimeout(500);
  H.check('«Удалить запись» — удалено на сервере и на сайте', !srv.dump('people').some((x) => x.key === 'Z9|999') && !(await p.evaluate(() => DB.people.some((x) => x.key === 'Z9|999'))));
  await o.evaluate(() => ownRun()); await o.waitForFunction(() => OWN.at && !OWN.busy);
  t = await o.evaluate(() => document.querySelector('.own-c-turan').textContent);
  H.check('после проверки снова: даты и комнаты в порядке', /Даты жильцов в порядке/.test(t) && !/несуществующих комнатах/.test(t));
  // администраторы
  o.__ans = ['new.admin@test.kz', 'Новый'];
  await o.evaluate(() => ownTab('users'));
  await o.evaluate(() => ownAdmAdd()); await o.waitForTimeout(400);
  H.check('разработчик назначает администратора', srv.tbl('admins').has('new.admin@test.kz') && (await o.evaluate(() => /new\.admin@test\.kz/.test(document.querySelector('.own-users').textContent))));
  await o.evaluate(() => ownAdmDel(encodeURIComponent('new.admin@test.kz'))); await o.waitForTimeout(400);
  H.check('и снимает', !srv.tbl('admins').has('new.admin@test.kz'));
  o.__ans = ['NewPass2026'];
  await o.evaluate(() => { window.__pwc = []; const r = mockSb.rpc; mockSb.rpc = (fn, a) => { __pwc.push([fn, a]); return r(fn, a); }; });
  await o.evaluate(() => { [...document.querySelectorAll('.own-users tr')].find((x) => /ed@test\.kz/.test(x.textContent)).querySelector('button').click(); }); await o.waitForTimeout(400);
  t = await o.evaluate(() => JSON.stringify(__pwc.find((c) => c[0] === 'admin_set_password')));
  H.check('разработчик меняет пароль из кабинета', /"p_email":"ed@test\.kz","p_password":"NewPass2026"/.test(t) && [...srv.tbl('hist').values()].some((r) => /ed@test\.kz: пароль изменён разработчиком/.test(r.data.d) && !/NewPass/.test(JSON.stringify(r))), t);
  await o.evaluate(() => ownTab('errs'));
  await o.evaluate(() => ownErrClear()); await o.waitForTimeout(300);
  H.check('журнал ошибок очищен', srv.tbl('errlog').size === 0 && (await o.evaluate(() => /Ошибок не было/.test(document.querySelector('.own-errs').textContent))));
  H.section('Кабинет: сервер изнутри и управление', 'turan');
  await o.evaluate(() => ownTab('srv'));
  t = await o.evaluate(() => document.querySelector('#main').textContent.replace(/\s+/g, ' '));
  H.check('сервер: база, кэш, подключения, аптайм', /База данных ?130\.0 МБ/.test(t) && /Кэш \(из памяти\) ?99%/.test(t) && /Подключения ?2/.test(t) && /Работает ?3 дн\./.test(t), t.slice(0, 600));
  H.check('таблицы базы: размер, строки, RLS, realtime', /Таблицы базы: 3/.test(t) && /secret_tbl/.test(t) && /НЕТ/.test(t));
  H.check('активные запросы, тяжёлые запросы, индексы, настройки, функции', /pg_sleep/.test(t) && /select \* from people/.test(t) && /people_pkey/.test(t) && /work_mem/.test(t) && /is_owner/.test(t) && /errlog → errlog_trim/.test(t));
  H.check('проверки: таблица без RLS — красным, без realtime, долгий запрос', /Таблицы без защиты \(RLS выключен\): 1/.test(t) && /Не подключены к обновлениям в реальном времени: 1/.test(t) && /Долгие запросы \(больше минуты\): 1/.test(t));
  H.check('сеансы входа: кто, устройство, IP', /Сеансы входа: 2/.test(t) && /Firefox/.test(t) && /10\.0\.0\.2/.test(t));
  await o.evaluate(() => [...document.querySelectorAll('.own-ses tr')].find((x) => /ed@test\.kz/.test(x.textContent)).querySelector('button').click()); await o.waitForTimeout(400);
  H.check('«Завершить» входы пользователя', srv.kick.includes('ed@test.kz') && !(await o.evaluate(() => /Firefox/.test(document.querySelector('.own-ses').textContent))));
  srv.kick = [];
  await o.evaluate(() => ownTab('users'));
  o.__ans = ['7'];
  await o.evaluate(() => [...document.querySelectorAll('.own-users tr')].find((x) => /ed@test\.kz/.test(x.textContent)).querySelectorAll('button').forEach((b) => b.textContent === 'Заблокировать' && b.click())); await o.waitForTimeout(400);
  t = await o.evaluate(() => [...document.querySelectorAll('.own-users tr')].find((x) => /ed@test\.kz/.test(x.textContent)).textContent);
  H.check('«Заблокировать» на 7 дней — отмечен в списке, кнопка «Разблокировать»', srv.ban['ed@test.kz'] === 7 && /заблокирован до/.test(t) && /Разблокировать/.test(t), t);
  await o.evaluate(() => ownTab('ctl'));
  await o.evaluate(() => [...document.querySelectorAll('.own-ctl button')].find((b) => b.textContent === 'Разблокировать').click()); await o.waitForTimeout(400);
  H.check('«Управление»: разблокировать', srv.ban['ed@test.kz'] === 0);
  await o.evaluate(() => { document.querySelector('#own-nt').value = 'Сегодня в 18:00 обновление'; document.querySelector('#own-nl').value = 'warn'; [...document.querySelectorAll('.own-ctl button')].find((b) => b.textContent === 'Показать всем').click(); }); await o.waitForTimeout(400);
  t = srv.tbl('sys').get('notice');
  H.check('объявление записано (текст, уровень, кто)', t && t.data.on && t.data.text === 'Сегодня в 18:00 обновление' && t.data.lv === 'warn' && t.data.by === OWN, JSON.stringify(t && t.data));
  await q.evaluate(() => sbNotice()); await q.waitForTimeout(300);
  t = await q.evaluate(() => { const n = document.querySelector('#sys-notice'); return n ? n.className + '|' + n.textContent : ''; });
  H.check('у пользователя на сайте — жёлтая полоса с объявлением', /^warn\|Сегодня в 18:00 обновление/.test(t), t);
  await q.evaluate(() => document.querySelector('#sys-notice button').click());
  await q.evaluate(() => sbNotice()); await q.waitForTimeout(300);
  H.check('«×» скрывает объявление (до нового текста)', await q.evaluate(() => !document.querySelector('#sys-notice')));
  await o.evaluate(() => [...document.querySelectorAll('.own-ctl button')].find((b) => b.textContent === 'Убрать').click()); await o.waitForTimeout(300);
  await p.evaluate(() => sbNotice()); await p.waitForTimeout(300);
  H.check('«Убрать» — объявления нет ни у кого', !srv.tbl('sys').get('notice').data.on && (await p.evaluate(() => !document.querySelector('#sys-notice'))));
  await o.evaluate(() => ownKickAll()); await o.waitForTimeout(400);
  H.check('«Завершить входы всех, кроме меня»', srv.kick.includes('ed@test.kz') && !srv.kick.includes(OWN), JSON.stringify(srv.kick));
  // полная копия базы и ночная копия (GitHub) — вымышленные данные
  H.section('Кабинет: полная копия и ночная копия', 'turan');
  srv.tbl('kerege_keys').set('kx1', { id: 'kx1', data: { id: 'kx1', key: '7', who: 'Тестов Т.' }, updated_at: now });
  await o.evaluate(() => ownTab('ctl'));
  t = await o.evaluate(() => document.querySelector('.own-ctl').textContent.replace(/\s+/g, ' '));
  H.check('«Управление»: карточка «Полная копия базы», ночная копия ещё не запускалась', /Полная копия базы/.test(t) && /Скачать полную копию/.test(t) && /Ещё ни разу не запускалась/.test(t), t.slice(-400));
  const [dl] = await Promise.all([o.waitForEvent('download'), o.evaluate(() => ownDump())]);
  const J = JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8'));
  H.check('файл .json: kind adr-full, таблицы трёх городков и общие', /^ADR_full_backup_\d{4}-\d\d-\d\d\.json$/.test(dl.suggestedFilename()) && J.kind === 'adr-full' && Array.isArray(J.tables.people) && Array.isArray(J.tables.kerege_people) && Array.isArray(J.tables.msgs), dl.suggestedFilename() + ' ' + Object.keys(J.tables).join(','));
  H.check('в копии — строки как в базе (id, data, updated_at)', (J.tables.kerege_keys || []).some((r) => r.id === 'kx1' && r.data.key === '7' && r.updated_at), JSON.stringify(J.tables.kerege_keys));
  t = await o.evaluate(() => document.querySelector('#own-dn').textContent);
  H.check('под кнопкой — когда скачано и сколько строк', /Скачано .*строк \d+/.test(t), t);
  const run = (h, c) => ({ status: 'completed', conclusion: c, created_at: new Date(Date.now() - h * 3600e3).toISOString(), html_url: 'https://example.test/run/' + h });
  srv.ghRuns = [run(2, 'failure'), run(26, 'success')];
  await o.evaluate(() => ownNight()); await o.waitForTimeout(300);
  t = await o.evaluate(() => document.querySelector('.own-ctl').textContent.replace(/\s+/g, ' '));
  H.check('ночная: последний запуск с ошибкой и ссылка на последнюю удачную', /ошибка/.test(t) && /что случилось/.test(t) && /Последняя удачная/.test(t) && !/больше суток/.test(t), t.slice(-400));
  srv.ghRuns = [run(50, 'success')];
  await o.evaluate(() => ownNight()); await o.waitForTimeout(300);
  t = await o.evaluate(() => document.querySelector('.own-ctl').textContent.replace(/\s+/g, ' '));
  H.check('ночная: удачной копии нет больше суток — предупреждение', /нет больше суток/.test(t), t.slice(-300));
  await o.evaluate(() => { OWN.tab = 'ov'; ownRun(); }); await o.waitForFunction(() => OWN.at && !OWN.busy);
  t = await o.evaluate(() => document.querySelector('#main').textContent.replace(/\s+/g, ' '));
  H.check('«Обзор»: проверка «Ночная копия не делалась больше суток»', /Ночная копия базы не делалась больше суток/.test(t));
  srv.ghRuns = 404;
  await o.evaluate(() => { OWN.tab = 'ctl'; ownRun(); }); await o.waitForFunction(() => OWN.at && !OWN.busy);
  t = await o.evaluate(() => document.querySelector('.own-ctl').textContent.replace(/\s+/g, ' '));
  H.check('ночная копия не включена (нет файла в main) — так и сказано', /ещё не включена/.test(t), t.slice(-300));
  srv.ghRuns = undefined; srv.tbl('kerege_keys').delete('kx1');
  // нет таблицы городка / сервер недоступен
  H.section('Кабинет: сбои сервера', 'turan');
  srv.missing.add('kerege_people'); srv.missing.add('errlog');
  await o.evaluate(() => { OWN.tab = 'ov'; ownRun(); }); await o.waitForFunction(() => OWN.at && !OWN.busy);
  t = await o.evaluate(() => document.querySelector('#main').textContent.replace(/\s+/g, ' '));
  H.check('нет таблицы — видно в «Сервере» и у городка', /Таблицы недоступны: 1/.test(t) && /Данные городка не загрузились/.test(t) && /таблицы городка не созданы/.test(t));
  H.check('журнала нет — подсказка выполнить owner.sql', /Журнал ошибок не создан/.test(t));
  srv.missing.clear();
  srv.fail = () => true;
  await o.evaluate(() => ownRun()); await o.waitForFunction(() => OWN.at && !OWN.busy, null, { timeout: 30000 });
  t = await o.evaluate(() => document.querySelector('.ctl-sum').textContent + document.querySelector('#main').textContent);
  H.check('сервер не отвечает — «Есть проблемы»', /Есть проблемы/.test(t) && /Сервер не отвечает/.test(t));
  srv.fail = null;
  H.check('нет ошибок JS', errs.length === 0 && C.errors.length === 0 && E.errors.length === 0, errs.concat(C.errors, E.errors).join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
