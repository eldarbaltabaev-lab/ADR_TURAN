// sync.js — общая база Supabase: вход, отправка изменений, приём чужих в реальном времени.
// Подключается ПОСЛЕ script.js (в index.html) и ПОСЛЕ travel.js (в enclosement.html).
// Локальная копия (IndexedDB 'turan3', camp.js → CAMP_STORE) остаётся: без интернета сайт работает, данные уйдут при появлении связи.
//
// Вкладки одного браузера. «Проживание» и Enclosement работают рядом, у каждой вкладки своя копия базы в памяти.
// Вкладки передают друг другу только изменённые записи (BroadcastChannel), а в облако каждая отправляет только
// то, что изменили в ней самой. Всю базу из localStorage вкладки друг у друга не перечитывают: раньше вкладка
// со старой копией затирала свежие записи и отправляла в облако старые версии — чужие правки откатывались.
// логотип — рядом с sync.js: сайты Перманента и Кереге загружают код с сайта Турана
const SB_ASSETS = ((document.currentScript && document.currentScript.src) || '').replace(/[^/?#]*([?#].*)?$/, '');
(function () {
  const SB_URL = 'https://icvivxzjqegkmyblohxm.supabase.co';
  const SB_KEY = 'sb_publishable_TNIXU5f0j7TTGeeYAjbopQ_55Rt2mq_';
  const LS = CAMP.ls, LS_SYNC = LS + '_sync', LS_DIRTY = LS + '_dirty', LS_TS = LS + '_ts', LS_BASE = LS + '_base', LS_NA = LS + '_na';
  // таблицы, которых не было в облаке при прошлом входе (например, журнал ключей до supabase/keys.sql). Когда таблица
  // появилась, записи, сделанные на этом компьютере без неё, — не «уже в облаке», а свои: их надо отправить, а не стереть
  let NAP = new Set();
  const naLoad = () => { try { NAP = new Set(JSON.parse(lsGet(LS_NA) || '[]')); } catch (e) { NAP = new Set(); } };
  const naSave = () => lsSet(LS_NA, JSON.stringify(TABLES.filter((t) => avail[t] === false)));
  // таблица в базе: у каждого городка свои (permanent_rooms …); рейтинг (rates) и сообщения (msgs) — общие на все городки
  const SHARED = new Set(['rates', 'msgs']);
  const T = (t) => (SHARED.has(t) ? t : CAMP.prefix + t);
  const TABLES = ['rooms', 'people', 'assign', 'book', 'enc', 'kv', 'comments', 'msgs', 'rates', 'hist', 'keys'];
  const KV = ['depts', 'deptRules', 'companies', 'hist', 'histCut', 'rating', 'roles', 'prof', 'staff', 'repDay', 'actHide'];
  // comments и msgs — новые таблицы (supabase/roles_comments_messages.sql). Пока их нет в базе — сайт работает без них.
  // Их могут менять все, включая аккаунт «только просмотр».
  // hist — история изменений, каждое событие отдельной строкой (supabase/history_rows.sql). Пока таблицы нет — история
  // лежит в kv одной записью, как раньше. В неё пишут все (комментарии «только просмотра» тоже попадают в историю).
  const SOCIAL = new Set(['comments', 'msgs', 'hist']);
  // записи только добавляются: удалённое на компьютере (старше последних HIST_KEEP) в облаке остаётся
  const NODEL = new Set(['kv', 'hist']);
  // rates — рейтинг, каждая оценка отдельной строкой (supabase/rating_rows.sql). Пока таблицы нет — рейтинг лежит в kv, как раньше.
  // keys — журнал выдачи ключей (supabase/keys.sql). Пока таблицы нет — журнал только на этом компьютере (страница «Ключи» об этом предупреждает)
  const OPTIONAL = new Set(['comments', 'msgs', 'rates', 'hist', 'keys']);
  const isAct = (id) => String(id).startsWith('~act');   // список активных сотрудников — не через синхронизацию (см. sbAct)
  const kvKeys = () => KV.filter((k) => !(k === 'rating' && avail.rates) && !(k === 'hist' && avail.hist));
  // таблицы-объекты: строка = ключ объекта в DB
  const OBJ = { rooms: 'rooms', rates: 'rating' };
  const avail = {}; TABLES.forEach((t) => (avail[t] = true));
  let email = '';

  // ───────── роль: «editor» — всё, «viewer» — только просмотр, комментарии и сообщения ─────────
  // Список в DB.roles (kv 'roles'): { почта: { role, name } }. Пока список пуст — у всех полный доступ.
  // Как только он заполнен, аккаунты, которых в нём нет, получают только просмотр.
  // Администратор — почта в таблице admins (supabase/admin_role.sql). Её видят все, а меняют только в Supabase (SQL Editor):
  // с сайта её не изменить никому. Администратор — полный доступ во всех городках и вкладка «Администратор».
  // Разработчик (supabase/owner.sql) — выше администратора: все права администратора и отдельный кабинет owner.html.
  // Таблицу owner читает только сам разработчик — остальные не знают, кто он.
  let admins = {}, adminsOk = false, owner = false;
  async function loadAdmins() {
    try {
      const { data, error } = await sb.from('owner').select('id').eq('id', email);
      owner = !error && !!email && (data || []).some((r) => String(r.id).trim().toLowerCase() === email);
    } catch (e) { owner = false; }
    try {
      const { data, error } = await sb.from('admins').select('id,data');
      if (error) throw error;
      const A = {};
      (data || []).forEach((r) => { if (r && r.id) A[String(r.id).trim().toLowerCase()] = r.data || {}; });
      admins = A; adminsOk = true;
    } catch (e) { admins = {}; adminsOk = false; }   // таблицы ещё нет — администратора нет, всё как раньше
  }
  // ───────── доступ к городку (supabase/v108.sql) ─────────
  // Решает база: camp_access → full / view / none. '' — файла v108.sql ещё нет, всё как раньше
  let acc = '', denied = false;
  async function campAccess(prefix) {
    try { const { data, error } = await withTimeout(sb.rpc('camp_access', { p_prefix: prefix }), 10000); return !error && /^(full|view|none)$/.test(data) ? data : ''; } catch (e) { return ''; }
  }
  // Нет доступа: синхронизацию не начинаем (база отдала бы пустые таблицы), данные этого городка с компьютера убираем —
  // кроме случая, когда здесь лежат ещё не отправленные изменения
  async function checkAccess() {
    acc = (await campAccess(CAMP.prefix)) || '';
    if (acc !== 'none') return false;
    denied = true; ready = false; clearTimeout(pushTimer); pushTimer = null;
    if (lsGet(LS_DIRTY) !== '1') { [LS, LS_TS, LS_BASE, LS + '_undo'].forEach((k) => CAMP_STORE.set(k, null)); try { [LS_SYNC, LS_DIRTY].forEach((k) => localStorage.removeItem(k)); } catch (e) {} }
    badge('err', 'нет доступа к городку');
    const inv = document.body.dataset.page === 'inv', L = [];
    for (const c of CAMP_LIST.filter((x) => x.id !== CAMP.id)) if (/^(full|view)$/.test(await campAccess(c.prefix))) L.push(c);
    const url = (c) => (inv ? location.pathname + '?camp=' + c.id : location.href.split(/[?#]/)[0].replace(/ADR_(TURAN|PERMANENT|KEREGE)/i, 'ADR_' + c.name));
    if (inv && L.length) { location.replace(url(L[0])); return true; }
    let o = document.getElementById('sb-login');
    if (!o) { o = document.createElement('div'); o.id = 'sb-login'; document.body.appendChild(o); }
    o.innerHTML = lgPage(`<div class="lg-card" id="sb-deny"><div class="lg-ttl">Нет доступа к городку ${CAMP.name}</div>
      <div class="lg-hint">Вы вошли как ${uiEsc(email)}. Доступ даёт администратор: «Данные» → «Пользователи и доступ» на сайте этого городка.</div>
      ${L.map((c) => `<a class="lg-go" style="display:flex;align-items:center;justify-content:center;text-decoration:none;margin-bottom:10px" href="${uiEsc(url(c))}">Перейти в ${uiEsc(c.title)}</a>`).join('')}
      <a href="#" class="lg-back" onclick="sbLogout();return false">Войти другой учётной записью</a></div>`);
    return true;
  }
  function computeRole() {
    const R = DB.roles || {}, me = R[email], adm = !!(email && (admins[email] || owner));
    const role = adm ? 'admin' : acc === 'view' ? 'viewer' : acc === 'full' ? 'editor' : !Object.keys(R).length ? 'editor' : me ? me.role || 'editor' : 'viewer';
    window.sbEmail = email;
    window.sbRole = role;
    window.sbIsAdmin = adm;
    window.sbIsOwner = !!(email && owner);
    window.sbSocial = avail.comments && avail.msgs;
    document.body.classList.toggle('ro', role === 'viewer');
    document.body.classList.toggle('adm', adm);
  }
  window.sbAdmins = () => ({ ...admins });
  window.sbCanEdit = () => window.sbRole !== 'viewer';

  // уникальный номер записи (у разных компьютеров не совпадёт)
  let lastId = 0;
  window.newId = () => {
    let n = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    if (n <= lastId) n = lastId + 1;                 // внутри одного компьютера номера никогда не повторяются
    return (lastId = n);
  };

  // SNAP  — какой эта вкладка знает базу в облаке (по каждой записи — JSON);
  // LOCAL — какой она видит свою базу после последней сверки: разница LOCAL ↔ SNAP — то, что ещё надо отправить;
  // PEER  — записи, изменённые в соседней вкладке и ещё не подтверждённые облаком: их отправляет та вкладка;
  // RECENT — недавно отправленные отсюда записи с версией «до»: чтобы слить встречные правки с другого компьютера;
  // INFLIGHT — отправляются прямо сейчас (для «базы» в localStorage — версия до отправки).
  let sb = null, SNAP = {}, LOCAL = {}, ready = false, pushing = false, again = false, pushTimer = null, pushFailed = false;
  const PEER = new Map(), RECENT = new Map(), INFLIGHT = new Map();
  // правки этой вкладки до первого удачного входа в облако (сайт открыт без связи): после входа — поверх данных облака и в облако
  const PRE = new Map();
  const K = (t, id) => t + '\u0001' + id;
  const MERGE_MS = 5000;                      // окно, в котором чужая версия считается встречной правкой, а не новой
  let subscribed = false, wasSubscribed = false, live = false, uiTimer = null, pendingUI = false, lastPushAt = '', lastPullAt = '';
  // база, отметки времени и «база» сверки — большие: на диске этого компьютера в IndexedDB (CAMP_STORE);
  // короткие флаги (_sync, _dirty) — в localStorage, их читают синхронно и при закрытии вкладки
  const LS_ANC = LS + '_anc';
  const BIGK = new Set([LS, LS_TS, LS_BASE, LS_ANC]);
  // «предок» каждой своей неотправленной правки: какой была запись в облаке, когда её начали менять здесь.
  // При входе после работы без связи по нему видно, какие поля менял этот компьютер, а какие — другие:
  // сливаются поля (и списки), а не «своя запись целиком поверх чужой»
  let ANC = new Map();
  let lsWarned = false;
  const lsGet = (k) => { if (BIGK.has(k)) return CAMP_STORE.get(k); try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => {
    if (BIGK.has(k)) return CAMP_STORE.set(k, v);
    try { localStorage.setItem(k, v); }
    catch (e) {
      console.warn('sync: не удалось записать отметку ' + k + ' на этом компьютере —', e.message || e);
      if (!lsWarned) { lsWarned = true; CAMP_STORE.note('err', '⚠ Память браузера переполнена: не записалась отметка синхронизации. Данные в облако уходят, но после перезагрузки сайт загрузит всё из облака заново. Очистите память браузера для этого сайта или обратитесь к администратору.'); }
    }
  };
  // «база» — какой этот компьютер последний раз видел облако (по каждой записи — короткий отпечаток).
  // Нужна, чтобы при входе с неотправленными изменениями отличить «я изменил» от «другие удалили»:
  // без неё старая копия возвращала в облако удалённые записи — отсюда дубли после повторного импорта ADR.
  const hsh = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  const saveBase = () => {
    const o = {};
    for (const t in SNAP) { const m = (o[t] = {}); SNAP[t].forEach((j, id) => (m[id] = hsh(j))); }
    // ещё не дошедшее до облака — в «базе» прежняя версия: при входе после сбоя оно отправится снова
    INFLIGHT.forEach((was, k) => { const i = k.indexOf('\u0001'), t = k.slice(0, i), id = k.slice(i + 1), m = o[t] || (o[t] = {}); if (was === undefined) delete m[id]; else m[id] = hsh(was); });
    lsSet(LS_BASE, JSON.stringify(o));
    ANC.forEach((_, k) => { const i = k.indexOf('\u0001'), t = k.slice(0, i), id = k.slice(i + 1); if ((SNAP[t] && SNAP[t].get(id)) === (LOCAL[t] && LOCAL[t].get(id))) ANC.delete(k); });
    lsSet(LS_ANC, JSON.stringify([...ANC]));
  };
  const persist = () => { clearTimeout(persistTimer); persistTimer = null; if (denied) return; lsSet(LS, JSON.stringify(DB)); lsSet(LS_TS, JSON.stringify(TS)); if (ready) saveBase(); };
  // при потоке изменений из облака (кто-то загрузил ADR) сохраняем на диск один раз, а не на каждую строку
  let persistTimer = null;
  const persistSoon = () => { if (!persistTimer) persistTimer = setTimeout(persist, 400); };
  // закрытие вкладки: своё неотправленное передаём соседней вкладке — она отправит
  window.addEventListener('pagehide', () => {
    try {
      if (needFlush || flushTimer) flushLocal();
      const own = ownPending();
      if (own.length) post({ k: 'bye', ch: own });
    } catch (e) {}
    if (persistTimer) persist();
  });
  // время последнего изменения в облаке по каждой таблице: при следующем входе скачиваем только то, что новее
  let TS = {};
  // база и отметки времени читаются с диска этого компьютера, когда CAMP_STORE их отдаст (до этого — пусто)
  let stored = false;
  const storeReady = async () => {
    await CAMP_STORE.ready;
    if (stored) return;
    stored = true;
    try { TS = JSON.parse(lsGet(LS_TS) || '{}') || {}; } catch (e) { TS = {}; console.warn('sync: отметки времени на этом компьютере повреждены — загрузим всё из облака'); }
    TABLES.forEach((t) => (LOCAL[t] = rowsOf(t)));   // своя копия, как её прочитали с диска (script.js уже загрузил её в DB)
    post({ k: 'hello' });
    held.splice(0).forEach(onPeer);
  };
  const held = [];                                    // сообщения соседних вкладок, пришедшие до загрузки с диска
  CAMP_STORE.ready.then(storeReady);
  const seen = (t, at) => { if (at && (!TS[t] || at > TS[t])) TS[t] = at; };
  // JSON с отсортированными ключами: Postgres хранит jsonb в своём порядке, сравнивать надо независимо от порядка
  const stab = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, kk) => ((o[kk] = x[kk]), o), {}) : x));

  // ───────── индикатор ─────────
  function badge(state, msg) {
    let b = document.getElementById('sb-badge');
    if (!b) {
      b = document.createElement('div'); b.id = 'sb-badge';
      b.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:60;font-size:11px;background:var(--sf,#161b22);border:1px solid var(--bd,#2a3040);border-radius:2px;padding:4px 10px;color:var(--mu,#7d8590)';
      document.body.appendChild(b);
    }
    // err: изменения не потеряны — они на этом компьютере (IndexedDB) и уйдут в облако сами, как только связь вернётся
    const t = { ok: '☁ синхронизировано', pending: '☁ отправка…', load: '☁ загрузка…', off: '☁ ' + (msg || 'не подключено'),
      err: /CHANNEL_ERROR|TIMED_OUT|CLOSED/.test(msg || '') ? '⚠ связь с облаком прервалась — переподключаюсь; изменения сохраняются на этом компьютере' : '⚠ нет связи с облаком — изменения сохраняются на этом компьютере и уйдут сами, когда связь вернётся' }[state];
    b.title = state === 'err' && msg ? 'Причина: ' + msg : '';
    b.style.color = state === 'err' ? 'var(--rd,#f75f5f)' : state === 'ok' ? 'var(--gr,#3ecf8e)' : 'var(--mu,#7d8590)';
    b.innerHTML = t + (window.sbIsOwner ? ` · <a href="${SB_ASSETS}owner.html" target="_blank" style="color:inherit">кабинет разработчика</a>` : '') + ' · <a href="#" style="color:inherit" onclick="sbLogout();return false">выйти</a>';
    if (msg && state === 'err') console.warn('sync:', msg);
  }

  // ───────── строки базы ↔ DB ─────────
  function rowsOf(t) {
    const m = new Map();
    if (t === 'rooms') Object.values(DB.rooms || {}).forEach((r) => m.set(String(r.key), stab(r)));
    else if (t === 'rates') Object.entries(DB.rating || {}).forEach(([k, v]) => m.set(k, stab(v)));
    else if (t === 'hist') uiHistFix(DB).forEach((h) => m.set(String(h.id), stab(h)));
    // история без своей таблицы — одной записью, как раньше: последние 300 событий
    else if (t === 'kv') kvKeys().forEach((k) => { if (DB[k] !== undefined) m.set(k, k === 'staff' ? stabStaff() : k === 'hist' ? stab({ v: uiHistFix(DB).slice(0, 300) }) : stab({ v: DB[k] })); });
    else (DB[t] || []).forEach((x) => m.set(String(x.id), stab(x)));
    if (t === 'people') (DB.left || []).forEach((x) => m.set(String(x.id), stab(x)));   // выселенные (архив 10 дней) — та же таблица, с отметкой gone
    return m;
  }
  // справочник (5000+ записей) не пересчитываем при каждой отправке: он меняется только целиком (новый массив)
  let stStaff = null, stStaffS = '';
  function stabStaff() { if (stStaff !== DB.staff) { stStaff = DB.staff; stStaffS = stab({ v: DB.staff }); } return stStaffS; }
  // номер записи из облака попадает в кнопки страницы (onclick="…(номер)"). Номер с кавычками, скобками, < > —
  // это попытка внедрить код (писать в облако может любой вошедший): такую запись не принимаем и сообщаем
  const ID_BAD = /['"<>`\\;(){}\n\r&]/;
  let badN = 0;
  function idBad(t, id, data) {
    const v = [id, data && data.id, data && data.key].filter((x) => x != null).map(String);
    if (!v.some((x) => ID_BAD.test(x) || x.length > 120)) return false;
    badN++;
    try { if (window.uiErrPush) uiErrPush('sync', 'Отклонена запись с недопустимым номером: ' + T(t) + ' / ' + String(id).slice(0, 60)); } catch (e) {}
    if (badN === 1) CAMP_STORE.note('err', '⚠ Из облака пришла запись с недопустимым номером (' + T(t) + ') — она не принята. Сообщите администратору: возможна попытка внедрить код.');
    return true;
  }
  function dbPut(t, id, data) {
    if (idBad(t, id, data)) return;
    if (OBJ[t]) (DB[OBJ[t]] = DB[OBJ[t]] || {})[id] = data;
    else if (t === 'kv') {
      if (id === 'rating' && avail.rates) return;
      // прежняя история (одна запись kv) при наличии таблицы — переносится в неё по событию
      // история (своя таблица или одна запись kv): события объединяются, а не заменяют друг друга
      if (id === 'hist') { uiHistMerge(DB, (data && data.v) || []); return; }
      DB[id] = data.v;
    }
    else if (t === 'hist') {                                        // события не меняются: только вставка по времени
      const H = Array.isArray(DB.hist) ? DB.hist : (DB.hist = []);
      if (H.some((x) => String(x.id) === id)) return;
      let i = 0; while (i < H.length && (H[i].at || '') > (data.at || '')) i++;
      H.splice(i, 0, data);
      if (H.length > HIST_KEEP + 200) H.length = HIST_KEEP;
    }
    else {
      if (t === 'people') {                                         // жилец ↔ архив выселенных
        const [to, other] = data.gone ? ['left', 'people'] : ['people', 'left'];
        DB[other] = (DB[other] || []).filter((x) => String(x.id) !== id);
        const a = (DB[to] = DB[to] || []), i = a.findIndex((x) => String(x.id) === id);
        if (i >= 0) a[i] = data; else a.push(data);
        return;
      }
      const a = (DB[t] = DB[t] || []), i = a.findIndex((x) => String(x.id) === id);
      if (i >= 0) a[i] = data; else a.push(data);
    }
  }
  // отмена действия (ui.js → uiUndo): текущие записи таблицы и возврат записи к прежнему виду (null — удалить)
  window.sbRows = (t) => rowsOf(t);
  window.sbApply = (t, id, j) => {
    if (j != null) return dbPut(t, id, JSON.parse(j));
    if (t === 'kv') { delete DB[id]; return; }
    dbRemove(t, id);
    if (t === 'people') DB.left = (DB.left || []).filter((x) => String(x.id) !== id);
  };
  function dbRemove(t, id) {
    if (OBJ[t]) { if (DB[OBJ[t]]) delete DB[OBJ[t]][id]; }
    else if (t !== 'kv') DB[t] = (DB[t] || []).filter((x) => String(x.id) !== id);
    if (t === 'people') DB.left = (DB.left || []).filter((x) => String(x.id) !== id);
  }

  // ───────── свои изменения: сверка, соседние вкладки, отправка ─────────
  // Сайт меняет DB и вызывает save() → sbPush(). Сверка (flushLocal) находит изменённые записи (DB ↔ LOCAL),
  // сразу передаёт их соседним вкладкам, а отправка в облако идёт через 0,5 с пачкой.
  let needFlush = false, flushTimer = null;
  function flushLocal() {
    clearTimeout(flushTimer); flushTimer = null; needFlush = false;
    const ch = [];
    // «только просмотр»: данные лагеря не меняются (откатываются), сверяем только комментарии и сообщения
    // история — последней: правки без своей записи в истории описываются автоматически (uiHistAuto)
    const auto = [];
    (window.sbRole === 'viewer' ? TABLES.filter((t) => SOCIAL.has(t)) : TABLES).forEach((t) => {
      if (t === 'hist') {
        if (auto.length && !window.__histMark && window.uiHistAuto) { try { const e = uiHistAuto(auto); if (e) uiLog(e.a, e.d); } catch (x) { console.warn('история', x); } }
        window.__histMark = false;
        // «было → стало» этого действия — для кнопки «Отменить» в истории
        // кто в какую комнату заехал, выехал, переселился — в событие (вкладка «По комнатам»)
        if (auto.length && window.uiHistMv) { try { if (uiHistMv(auto)) persistSoon(); } catch (x) { console.warn('история по комнатам', x); } }
        if (auto.length && window.uiUndoKeep) { try { uiUndoKeep(auto); } catch (x) { console.warn('отмена', x); } }
        window.__histNew = [];
      }
      const cur = rowsOf(t), prev = LOCAL[t] || new Map();
      cur.forEach((j, id) => { if (prev.get(id) !== j) { ch.push([t, id, j]); PEER.delete(K(t, id)); if (ready && !ANC.has(K(t, id))) ANC.set(K(t, id), SNAP[t] && SNAP[t].has(id) ? SNAP[t].get(id) : null); if (!SOCIAL.has(t) && !(t === 'kv' && id === 'hist')) auto.push([t, id, prev.get(id), j]); } });
      if (!NODEL.has(t)) prev.forEach((j, id) => { if (!cur.has(id)) { ch.push([t, id, null]); PEER.delete(K(t, id)); if (!SOCIAL.has(t)) auto.push([t, id, j, null]); } });
      LOCAL[t] = cur;
    });
    if (ch.length) {
      if (!ready) ch.forEach((c) => PRE.set(K(c[0], c[1]), c));
      post({ k: 'chg', ch });
      // сверку мог вызвать приход чужой правки (а не таймер sbPush) — своё всё равно должно уйти в облако
      if (pushing) again = true; else if (ready && !pushTimer) schedulePush();
    }
    return ch.length;
  }
  function schedulePush() {
    if (!ready) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(doPush, 500);
    badge('pending');
  }
  function sbPush() {
    lsSet(LS_DIRTY, '1');
    needFlush = true;
    clearTimeout(flushTimer);
    flushTimer = setTimeout(() => { flushLocal(); schedulePush(); }, 25);
  }
  async function pushTable(t) {
    if (!avail[t] || (window.sbRole === 'viewer' && !SOCIAL.has(t))) return;   // просмотр: данные лагеря не отправляем
    const cur = LOCAL[t] || new Map(), prev = SNAP[t] || (SNAP[t] = new Map()), up = [], del = [];
    // отправляем только своё: изменённое в соседней вкладке отправит она сама
    cur.forEach((j, id) => { if (prev.get(id) !== j && !PEER.has(K(t, id))) up.push([id, j]); });
    if (!NODEL.has(t)) prev.forEach((j, id) => { if (!cur.has(id) && !PEER.has(K(t, id))) del.push(id); });
    if (!up.length && !del.length) return;
    // отмечаем как отправленное заранее: эхо своей же отправки из облака — не чужая правка
    const now = Date.now();
    up.forEach(([id, j]) => { const k = K(t, id), was = prev.get(id); INFLIGHT.set(k, was); RECENT.set(k, { anc: was, at: now }); prev.set(id, j); });
    del.forEach((id) => { const k = K(t, id), was = prev.get(id); INFLIGHT.set(k, was); RECENT.set(k, { anc: was, at: now, del: true }); prev.delete(id); });
    try {
      for (let i = 0; i < up.length; i += 400) { const { error } = await sb.from(T(t)).upsert(up.slice(i, i + 400).map(([id, j]) => ({ id, data: JSON.parse(j) })), t === 'hist' ? { onConflict: 'id', ignoreDuplicates: true } : undefined); if (error) throw error; }
      for (let i = 0; i < del.length; i += 200) { const { error } = await sb.from(T(t)).delete().in('id', del.slice(i, i + 200)); if (error) throw error; }
      const at = Date.now();
      if (t === 'people' || t === 'assign') sigDue = true;      // после отправки — сигнал другим городкам (sigSend)
      up.forEach(([id]) => { const r = RECENT.get(K(t, id)); if (r) r.at = at; });
      del.forEach((id) => { const r = RECENT.get(K(t, id)); if (r) r.at = at; });
    } catch (e) {
      // не ушло — возвращаем прежнюю отметку (если облако за это время не прислало новую версию)
      const S_ = SNAP[t] || new Map();
      up.forEach(([id, j]) => { const k = K(t, id), w = INFLIGHT.get(k); if (S_.get(id) === j) { if (w === undefined) S_.delete(id); else S_.set(id, w); } RECENT.delete(k); });
      del.forEach((id) => { const k = K(t, id), w = INFLIGHT.get(k); if (!S_.has(id) && w !== undefined) S_.set(id, w); RECENT.delete(k); });
      throw e;
    } finally {
      up.forEach(([id]) => INFLIGHT.delete(K(t, id)));
      del.forEach((id) => INFLIGHT.delete(K(t, id)));
    }
  }
  async function doPush() {
    clearTimeout(pushTimer); pushTimer = null;
    if (pushing) { again = true; return; }
    pushing = true;
    try {
      do { again = false; flushLocal(); for (const t of TABLES) await pushTable(t); } while (again || needFlush);
      pushFailed = false; lastPushAt = new Date().toISOString();
      // флаг «есть неотправленное» общий для вкладок: снимаем, только если и у соседних всё отправлено
      if (!PEER.size) lsSet(LS_DIRTY, '0');
      persistSoon(); badge('ok');
      if (window.onSbSent) window.onSbSent();      // своё уже в базе: то, что считает сама база (карточка «Горничные»), можно спросить заново
    } catch (e) { pushFailed = true; badge('err', e.message || String(e)); }
    finally { pushing = false; sigSend(); }
  }
  // Сигнал «в нашем городке изменились жильцы» страницам других городков: они показывают, кто где живёт (карточка «Горничные»,
  // поиск), но чужих записей живым обновлением не получают. В сигнале только id городка, без имён и данных: получивший сам
  // спрашивает базу, и она решает, что ему видно. В базу ничего не пишется. Не дошёл — страница всё равно проверяет раз в 15 секунд.
  let sigCh = null, sigDue = false;
  function sigStart() {
    sigCh = sb.channel('adr-camps').on('broadcast', { event: 'people' }, (m) => {
      const id = m && m.payload && m.payload.c;
      if (ready && id !== CAMP.id && CAMP_LIST.some((c) => c.id === id) && window.onSbCamp) window.onSbCamp(id);
    });
    sigCh.subscribe((st) => { if (st === 'SUBSCRIBED') sigSend(); });     // изменили раньше, чем подключились
  }
  function sigSend() {
    if (!sigDue || !sigCh) return;
    sigDue = false;
    try { Promise.resolve(sigCh.send({ type: 'broadcast', event: 'people', payload: { c: CAMP.id } })).catch((e) => console.warn('sync: сигнал другим городкам', e)); }
    catch (e) { console.warn('sync: сигнал другим городкам', e); }
  }
  // своё, ещё не дошедшее до облака (для соседней вкладки — при её открытии и при закрытии этой)
  function ownPending() {
    const ch = [];
    if (!ready) return ch;
    TABLES.forEach((t) => {
      if (!avail[t]) return;
      const L_ = LOCAL[t] || new Map(), S_ = SNAP[t] || new Map();
      L_.forEach((j, id) => { if (S_.get(id) !== j && !PEER.has(K(t, id))) ch.push([t, id, j]); });
      if (!NODEL.has(t)) S_.forEach((_, id) => { if (!L_.has(id) && !PEER.has(K(t, id))) ch.push([t, id, null]); });
    });
    return ch;
  }
  // режим «только просмотр»: вернуть данные лагеря, как были (комментарии и сообщения — не трогаем)
  window.sbRevert = function () {
    let n = 0;
    TABLES.forEach((t) => {
      if (SOCIAL.has(t)) return;
      const L_ = LOCAL[t] || new Map(), cur = rowsOf(t);
      cur.forEach((j, id) => {
        const l = L_.get(id);
        if (l === j) return;
        n++;
        if (l !== undefined) dbPut(t, id, JSON.parse(l));
        else if (t === 'kv') delete DB[id];
        else dbRemove(t, id);
      });
      L_.forEach((l, id) => { if (!cur.has(id)) { dbPut(t, id, JSON.parse(l)); n++; } });
    });
    return n;
  };

  // ───────── соседние вкладки этого браузера ─────────
  const TAB = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const LS_MSG = LS + '_msg';
  let bc = null, msgN = 0;
  try { bc = new BroadcastChannel(LS + '_tabs'); bc.onmessage = (e) => onPeer(e.data); } catch (e) { bc = null; }
  if (!bc) window.addEventListener('storage', (e) => { if (e.key === LS_MSG && e.newValue) { try { onPeer(JSON.parse(e.newValue)); } catch (x) {} } });
  function post(m) {
    m.from = TAB; m.n = ++msgN;
    try { if (bc) bc.postMessage(m); else lsSet(LS_MSG, JSON.stringify(m)); } catch (e) { console.warn('sync: вкладки', e); }
  }
  function onPeer(m) {
    if (!m || m.from === TAB) return;
    if (!stored) { held.push(m); return; }    // база ещё не прочитана с диска — применим после
    if (m.k === 'hello') { const ch = ownPending(); if (ch.length) post({ k: 'chg', ch }); return; }
    if ((m.k === 'chg' || m.k === 'bye') && Array.isArray(m.ch)) applyPeer(m.ch, m.k === 'bye');
  }
  // изменения из соседней вкладки: применяем к своей копии; в облако их отправляет та вкладка,
  // а если она закрылась, не успев (bye), — эта
  function applyPeer(list, take) {
    if (needFlush) flushLocal();             // своё несверенное — сначала зафиксировать
    let n = 0, roles = false;
    const now = Date.now();
    list.forEach(([t, id, j]) => {
      if (!TABLES.includes(t)) return;
      const L_ = LOCAL[t] || (LOCAL[t] = new Map()), k = K(t, id), cur = L_.get(id);
      if (j === null) { if (cur !== undefined) { if (t === 'kv') delete DB[id]; else dbRemove(t, id); L_.delete(id); n++; } }
      else if (cur !== j) { dbPut(t, id, JSON.parse(j)); L_.set(id, j); n++; if (t === 'kv' && id === 'roles') roles = true; }
      const S_ = SNAP[t], srv = S_ ? S_.get(id) : undefined;
      if (take || !avail[t] || (j === null ? srv === undefined : srv === j)) PEER.delete(k);
      else PEER.set(k, now);
    });
    if (roles) computeRole();
    if (n) { persistSoon(); notify(); }
    if (take) schedulePush();
  }
  window.sbLive = true;                      // script.js / enclosement.js: свежесть данных обеспечивает sync.js
  // своя копия (LOCAL) и «привет» соседним вкладкам — в storeReady, после загрузки базы с диска

  // ───────── приём чужих изменений ─────────
  // Слияние по полям: base — версия, от которой шли обе правки; mine — наша; theirs — пришедшая; sent — что облако
  // знало от нас. Поле, которое меняли только мы, остаётся нашим; только они — берётся их; меняли оба — побеждает
  // более поздняя правка (наша неотправленная — позже пришедшей, наша уже отправленная — раньше).
  const sv = (x) => (x === undefined ? '\u0000' : stab(x));
  const arrPrim = (a) => Array.isArray(a) && a.every((x) => x === null || typeof x !== 'object');
  function mergeRec(base, mine, theirs, sent) {
    const o = {}, keys = new Set([...Object.keys(base || {}), ...Object.keys(mine || {}), ...Object.keys(theirs || {})]);
    keys.forEach((f) => {
      const A = sv(base && base[f]), M = sv(mine[f]), Th = sv(theirs[f]), P = sv(sent && sent[f]);
      let v = Th === A ? mine[f] : M === A || M === Th || M === P ? theirs[f] : mine[f];
      // оба изменили один и тот же список (компании, департаменты): свои добавления и удаления — поверх чужих
      if (M !== A && Th !== A && M !== Th && arrPrim(mine[f]) && arrPrim(theirs[f]) && (base == null || base[f] == null || arrPrim(base[f]))) {
        const b0 = (base && base[f]) || [], add = mine[f].filter((x) => !b0.includes(x)), del = b0.filter((x) => !mine[f].includes(x));
        v = theirs[f].filter((x) => !del.includes(x)).concat(add.filter((x) => !theirs[f].includes(x)));
      }
      if (v !== undefined) o[f] = v;
    });
    return o;
  }
  function onRemote(t, p) {
    const id = p.eventType === 'DELETE' ? p.old && p.old.id : p.new && p.new.id;
    if (id == null) return;
    if (t === 'kv' && isAct(id)) { if (id === '~act:m' && p.eventType !== 'DELETE' && window.actSync) actSync(); return; }
    lastPullAt = new Date().toISOString(); evAt = Date.now(); evN++;
    if (needFlush) flushLocal();             // свои несверенные правки — сначала зафиксировать, иначе чужая запись их перекроет
    const S_ = SNAP[t] || (SNAP[t] = new Map()), L_ = LOCAL[t] || (LOCAL[t] = new Map()), k = K(t, id);
    if (p.new && p.new.updated_at) seen(t, p.new.updated_at);
    persistSoon();
    if (p.eventType === 'DELETE') {
      if (!S_.has(id) && !L_.has(id)) return;
      S_.delete(id); PEER.delete(k);         // удаление побеждает правки
      if (L_.has(id)) { L_.delete(id); dbRemove(t, id); }
    } else {
      const j = stab(p.new.data), old = S_.get(id);
      if (old === j) return;                 // эхо своей отправки или ничего нового
      S_.set(id, j);
      if (t === 'kv' && id === 'rating' && avail.rates) return;
      const loc = L_.get(id), r = RECENT.get(k), fresh = !!r && Date.now() - r.at < MERGE_MS, anc = fresh ? r.anc : old;
      let res = j;
      if (loc === undefined) { if (old !== undefined || (fresh && r.del)) res = undefined; }   // мы удалили — удаление уйдёт ещё раз
      else if (loc !== j && loc !== anc) res = anc === undefined ? (loc === old ? j : loc) : stab(mergeRec(JSON.parse(anc), JSON.parse(loc), p.new.data, old === undefined ? null : JSON.parse(old)));
      if (res === undefined) { if (!PEER.has(k)) schedulePush(); }
      else {
        if (res !== loc) { L_.set(id, res); dbPut(t, id, res === j ? p.new.data : JSON.parse(res)); }
        if (res === j) PEER.delete(k);
        else if (!PEER.has(k)) schedulePush();   // слили свою и чужую правки — отправить результат
      }
    }
    if (t === 'kv' && id === 'roles') { computeRole(); recheck(); }
    // история одной записью (таблицы истории нет): пришедшие события объединены со своими — отправить объединённое
    if (t === 'kv' && id === 'hist' && !avail.hist && ready && window.sbRole !== 'viewer') sbPush();
    notify();
  }
  // перерисовать экран, но не мешать, пока человек печатает в поле
  function notify() {
    if (window.onSbRaw) window.onSbRaw();        // инвентаризация: выданные ключи — сразу, даже если курсор в поле
    clearTimeout(uiTimer);
    uiTimer = setTimeout(() => {
      const a = document.activeElement;
      // строка поиска в шапке (#q) не перерисовывается вместе со страницей — курсор в ней обновлению не мешает
      if (a && a.id !== 'q' && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'file') { pendingUI = true; return; }
      pendingUI = false;
      if (window.onSbData) window.onSbData();
    }, 300);
  }
  document.addEventListener('focusout', () => { if (pendingUI) setTimeout(notify, 500); });
  // Страховка живого обновления: компьютер спал, сеть моргнула или не пропускает постоянное соединение — часть
  // событий могла не дойти. Тогда страница сама спрашивает у базы только изменённые строки: без живой связи — раз
  // в 30 секунд, со связью, но в тишине — раз в 5 минут, и при возвращении на вкладку.
  let evAt = Date.now(), evN = 0, cuAt = 0, cuBusy = false;
  async function catchUp(gap) {
    if (!ready || booting || cuBusy || !hasTs || document.hidden || pushing || pushTimer || needFlush) return;
    if (Date.now() - Math.max(cuAt, live ? evAt : 0) < gap) return;
    cuBusy = true; cuAt = Date.now();
    const n = evN, sent = lastPushAt;
    try {
      const R = await Promise.all(TABLES.filter((t) => avail[t] && TS[t]).map(async (t) => [t, await fetchRows(t, 'id,data,updated_at', back(TS[t]))]));
      // пока ждали ответа, что-то пришло или ушло — ответ мог устареть и затереть свежее; спросим в другой раз
      if (n !== evN || sent !== lastPushAt || pushing || pushTimer || needFlush || !ready || booting) return;
      R.forEach(([t, L]) => L.forEach((r) => onRemote(t, { eventType: 'UPDATE', new: r })));
    } catch (e) { console.warn('sync: догрузка изменений', e); }
    finally { cuBusy = false; }
  }
  setInterval(() => catchUp(live ? 300000 : 30000), 10000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) catchUp(60000); });

  // ───────── загрузка из облака ─────────
  // постранично (не больше 1000 строк за запрос); since — только изменённые позже этого времени
  async function fetchRows(t, cols, since) {
    let all = [], from = 0;
    for (;;) {
      let q = sb.from(T(t)).select(cols);
      if (since) q = q.gt('updated_at', since);
      const { data, error } = await q.order('id').range(from, from + 999);
      if (error) throw error;
      all = all.concat(t === 'kv' ? data.filter((r) => !isAct(r.id)) : data);
      if (data.length < 1000) return all;
      from += 1000;
    }
  }
  let hasTs = true;                                   // есть ли в базе столбец updated_at (supabase/incremental_sync.sql)
  // история: на компьютер — только последние HIST_KEEP событий (since — и все новее отметки)
  async function fetchHist(since) {
    if (since) return fetchRows('hist', 'id,data,updated_at', since);
    const all = [];                                   // сервер отдаёт не больше 1000 строк за раз — читаем частями
    while (all.length < HIST_KEEP) {
      const { data, error } = await sb.from(T('hist')).select('id,data,updated_at').order('updated_at', { ascending: false }).range(all.length, Math.min(all.length + 1000, HIST_KEEP) - 1);
      if (error) throw error;
      all.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return all;
  }
  async function fetchAll(t) {
    if (t === 'hist') { const R = await fetchHist(); delete TS[t]; R.forEach((r) => seen(t, r.updated_at)); return R; }
    if (hasTs) {
      try { const R = await fetchRows(t, 'id,data,updated_at'); delete TS[t]; R.forEach((r) => seen(t, r.updated_at)); return R; }
      catch (e) { if (!/updated_at/.test(e.message || '')) throw e; hasTs = false; }
    }
    return fetchRows(t, 'id,data');
  }
  // запас по времени: запись, сохранённая чуть раньше, могла стать видна чуть позже
  const back = (at) => new Date(new Date(at).getTime() - 120000).toISOString();
  // быстрый вход: локальная копия совпадает с облаком на момент прошлой синхронизации —
  // скачиваем только изменённые строки и список номеров (чтобы заметить удалённые)
  async function bootQuick() {
    const ch = {}, ids = {};
    // все таблицы сразу, а не по очереди: вход — это время одного ответа сервера, а не двадцати
    await Promise.all(TABLES.map(async (t) => {
      if (!TS[t]) {                                   // для таблицы нет отметки (пустая или новая) — берём целиком
        try { ch[t] = t === 'hist' ? await fetchHist() : await fetchRows(t, 'id,data,updated_at'); ids[t] = t === 'hist' ? null : 'all'; avail[t] = true; }
        catch (e) { if (!OPTIONAL.has(t)) throw e; avail[t] = false; ch[t] = []; ids[t] = null; }
        return;
      }
      try {
        const [R, I] = await Promise.all([fetchRows(t, 'id,data,updated_at', back(TS[t])), NODEL.has(t) ? null : fetchRows(t, 'id')]);
        ch[t] = R; ids[t] = I && new Set(I.map((r) => r.id));
        avail[t] = true;
      } catch (e) { if (!OPTIONAL.has(t)) throw e; avail[t] = false; ch[t] = []; ids[t] = null; }
    }));
    SNAP = {};
    let n = 0, base = null;
    try { base = JSON.parse(lsGet(LS_BASE) || 'null'); } catch (e) { base = null; }
    // хоть одна таблица вернула записи — значит, чтение работает, и пустой ответ таблицы значит «в облаке всё удалили»
    const reads = TABLES.some((t) => avail[t] && t !== 'kv' && ((ids[t] && ids[t] !== 'all' && ids[t].size) || ch[t].length));
    TABLES.forEach((t) => {
      if (!avail[t]) return;
      if (ids[t] === 'all') ids[t] = new Set(ch[t].map((r) => r.id));
      // таблица только что появилась: основа — то, что в облаке; своё (сделанное без неё) уйдёт как неотправленное
      if (NAP.has(t)) { SNAP[t] = new Map(); ch[t].forEach((r) => { seen(t, r.updated_at); SNAP[t].set(r.id, stab(r.data)); dbPut(t, r.id, r.data); n++; }); return; }
      const snap = (SNAP[t] = rowsOf(t));
      // история: облако знает только то, что было в нём при прошлой сверке; остальное своё — отправить
      if (t === 'hist') { const B = (base && base.hist) || {}; snap.forEach((_, id) => { if (B[id] === undefined) snap.delete(id); }); }
      if (ids[t] && t !== 'kv' && (ids[t].size || reads)) snap.forEach   /* пустой ответ при пустом облаке вообще — не повод стереть всё */((_, id) => { if (!ids[t].has(id)) { snap.delete(id); dbRemove(t, id); n++; } });
      ch[t].forEach((r) => {
        seen(t, r.updated_at);
        if (t === 'kv' && r.id === 'rating' && avail.rates) return;
        const j = stab(r.data);
        if (snap.get(r.id) === j) return;
        snap.set(r.id, j); dbPut(t, r.id, r.data); n++;
      });
    });
    console.info('sync: быстрый вход, изменений из облака —', n);
  }
  function applyCloud(raw, mode) {
    SNAP = {};
    TABLES.forEach((t) => {
      SNAP[t] = new Map(raw[t].map((r) => [r.id, stab(r.data)]));
      if (mode === 'replace') {
        if (OBJ[t]) { if (t !== 'rates' || avail.rates) DB[OBJ[t]] = {}; }
        else if (!NODEL.has(t) && avail[t] !== false && !NAP.has(t)) { DB[t] = []; if (t === 'people') DB.left = []; }   // таблицы нет (или только появилась) — своё не стираем
      }
      raw[t].forEach((r) => {
        if (mode === 'merge') {                                   // локальные данные главнее: добавляем только то, чего нет
          if (OBJ[t] ? (DB[OBJ[t]] || {})[r.id] !== undefined : t === 'kv' ? DB[r.id] !== undefined : ((DB[t] || []).some((x) => String(x.id) === r.id) || (t === 'people' && (DB.left || []).some((x) => String(x.id) === r.id)))) return;
        }
        dbPut(t, r.id, r.data);
      });
    });
  }
  // вход с неотправленными изменениями: облако — основа, поверх — только то, что этот компьютер действительно менял
  function merge3(raw) {
    try { const d = new Map(JSON.parse(lsGet(LS_ANC) || '[]')); ANC.forEach((v, k) => d.set(k, v)); ANC = d; } catch (e) {}   // с диска (после перезагрузки) + в памяти
    let base = null;
    try { base = JSON.parse(lsGet(LS_BASE) || 'null'); } catch (e) { base = null; }
    if (!base) { console.warn('sync: нет сведений о прошлой синхронизации — берём данные облака'); applyCloud(raw, 'replace'); return false; }
    const local = {};
    TABLES.forEach((t) => (local[t] = rowsOf(t)));
    applyCloud(raw, 'replace');
    let mine = 0, gone = 0;
    TABLES.forEach((t) => {
      const B = base[t] || {}, L = local[t], C = SNAP[t];
      L.forEach((j, id) => {                                    // изменено или добавлено здесь
        if (B[id] === hsh(j) || C.get(id) === j) return;
        const a = ANC.get(K(t, id)), c = C.get(id);
        // другой компьютер за это время тоже менял запись — сливаем по полям; иначе — своя версия
        const v = a && c !== undefined && c !== a ? mergeRec(JSON.parse(a), JSON.parse(j), JSON.parse(c), null) : JSON.parse(j);
        dbPut(t, id, v); mine++;
      });
      if (!NODEL.has(t)) Object.keys(B).forEach((id) => { if (!L.has(id) && C.has(id)) { dbRemove(t, id); gone++; } });  // удалено здесь
    });
    console.info('sync: свои изменения —', mine, ', свои удаления —', gone);
    return mine + gone > 0;
  }
  function downloadLocalBackup() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lsGet(LS) || '{}'], { type: 'application/json' }));
    a.download = 'turan_local_backup_' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
  }
  // после входа: своя копия сверена с облаком — с неё и считаем дальнейшие изменения
  function resyncLocal() { TABLES.forEach((t) => (LOCAL[t] = rowsOf(t))); PEER.clear(); }
  // вход в облако; если связи нет — повторяем сами (через 5, 15, 30, 60 с и сразу, как появится сеть)
  let booting = false, bootTries = 0, retryTimer = null, lastSilent = false, bootAsked = false;
  const RETRY = [5, 15, 30, 60];
  async function boot(silent) {
    if (booting) return;
    booting = true; bootAsked = true; lastSilent = !!silent;
    clearTimeout(retryTimer); retryTimer = null;
    let res = false;
    try { res = await bootRun(silent); } catch (e) { console.warn('sync: вход', e); badge('err', e.message || String(e)); res = false; }
    finally { booting = false; }
    if (res === false) {
      const s = RETRY[Math.min(bootTries++, RETRY.length - 1)];
      retryTimer = setTimeout(() => boot(lastSilent), s * 1000);
    } else bootTries = 0;
  }
  window.addEventListener('online', () => { if (bootAsked && retryTimer && !booting) { clearTimeout(retryTimer); retryTimer = null; boot(lastSilent); } });
  async function bootRun(silent) {
    badge('load');
    await storeReady();
    naLoad();
    if (await checkKick()) return true;
    await loadAdmins();
    // разработчик без кода с телефона: база отдаёт ему пустые таблицы. Синхронизировать нельзя — сайт принял бы это
    // за «всё удалено». Останавливаемся и просим код; данные на компьютере не трогаем
    if (owner && (await mfaBlocked())) {
      ready = false; badge('err', 'нужен код с телефона');
      if (!coding) showCode(() => boot(lastSilent));
      return true;
    }
    if (await checkAccess()) return true;
    loadNotice(); sysLive();
    const localHas0 = (DB.people && DB.people.length) || Object.keys(DB.rooms || {}).length;
    if (hasTs && localHas0 && lsGet(LS_SYNC) === '1' && lsGet(LS_DIRTY) !== '1' && Object.keys(TS).length) {
      try {
        await bootQuick();
        lastPullAt = new Date().toISOString();
        computeRole();
        resyncLocal(); PRE.clear();
        ready = true; persist(); naSave(); notify(); subscribe(); badge('ok');
        if (ownPending().length) schedulePush();      // своё, чего нет в облаке (например, история до создания её таблицы)
        return true;
      } catch (e) { console.warn('sync: быстрый вход не удался, загружаем всё', e); }
    }
    const raw = {};
    try {
      await Promise.all(TABLES.map(async (t) => {
        try { raw[t] = await fetchAll(t); avail[t] = true; }
        catch (e) { if (!OPTIONAL.has(t)) throw e; raw[t] = []; avail[t] = false; console.warn('sync: таблицы ' + T(t) + ' нет в базе — ' + (t === 'keys' ? 'журнал ключей только на этом компьютере (выполните supabase/keys.sql)' : 'комментарии/сообщения выключены')); }
      }));
    } catch (e) { badge('err', e.message || String(e)); return false; }
    // перенос рейтинга из kv в таблицу rates: таблица пуста, а в kv оценки есть
    const kvRating = raw.kv.find((r) => r.id === 'rating');
    let migrate = false;
    if (avail.rates && kvRating) {
      if (!raw.rates.length && window.sbRole !== 'viewer') {
        migrate = true;
        raw.rates = Object.entries((kvRating.data && kvRating.data.v) || {}).map(([id, data]) => ({ id, data }));
      }
      raw.kv = raw.kv.filter((r) => r.id !== 'rating');
    }
    const cloudEmpty = TABLES.every((t) => !raw[t].length);
    const localHas = (DB.people && DB.people.length) || Object.keys(DB.rooms || {}).length;
    const synced = lsGet(LS_SYNC) === '1', dirty = lsGet(LS_DIRTY) === '1';
    let push = false;
    if (cloudEmpty) {
      if (localHas && (silent || confirm('В облаке пока пусто. Загрузить в облако данные из этого браузера?'))) { SNAP = {}; push = true; }
      else SNAP = {};
    } else if (localHas && !synced && !silent) {
      if (!confirm('В облаке уже есть данные. Они ЗАМЕНЯТ данные этого браузера (копия будет скачана). Продолжить?')) { badge('off', 'синхронизация выключена'); return 'off'; }
      downloadLocalBackup(); applyCloud(raw, 'replace');
    } else if (synced && dirty) { push = merge3(raw); }
    else applyCloud(raw, 'replace');
    // браузер ещё ни разу не входил в облако, а сайт уже открыт без связи: сделанное в этой вкладке до входа —
    // новая работа, а не старая копия; основа — облако, эти правки — поверх него и в облако.
    // Если входил раньше, свои правки находит merge3 (по отметке прошлой синхронизации)
    if (PRE.size && !synced) { PRE.forEach(([t, id, j]) => { if (j === null) dbRemove(t, id); else dbPut(t, id, JSON.parse(j)); }); console.info('sync: правки до первого входа —', PRE.size); push = true; }
    PRE.clear();
    if (migrate) {
      try {
        const rows = raw.rates;
        for (let i = 0; i < rows.length; i += 400) { const { error } = await sb.from('rates').upsert(rows.slice(i, i + 400)); if (error) throw error; }
        await sb.from(T('kv')).delete().eq('id', 'rating');
        console.info('sync: рейтинг перенесён в таблицу rates —', rows.length);
      } catch (e) { console.warn('sync: перенос рейтинга не удался, повторим при следующем входе', e); }
    }
    computeRole();
    resyncLocal();
    lastPullAt = new Date().toISOString();
    ready = true; lsSet(LS_SYNC, '1'); persist(); naSave(); notify();
    subscribe();
    if (push) sbPush(); else if (ownPending().length) schedulePush(); else badge('ok');
    return true;
  }
  // подписка на изменения: на таблицы, которые есть в облаке. Появилась новая (выполнили supabase/keys.sql) —
  // канал пересоздаётся, и её записи с других компьютеров приходят сразу, без перезагрузки страницы
  let chan = null, subT = '';
  function subscribe() {
    const want = TABLES.filter((t) => avail[t]).join(',');
    if (subscribed && want === subT) return;
    if (chan) { try { sb.removeChannel(chan); } catch (e) {} chan = null; }
    const first = !subscribed;
    subscribed = true; subT = want;
    if (first && window.actSync) setTimeout(actSync, 0);
    if (first) sigStart();
    const ch = (chan = sb.channel(CAMP.id + '-sync' + (first ? '' : '-' + Date.now())));
    TABLES.filter((t) => avail[t]).forEach((t) => ch.on('postgres_changes', { event: '*', schema: 'public', table: T(t) }, (p) => onRemote(t, p)));
    // список активных сотрудников, загруженный в другом городке: только его описание (~act:m)
    CAMP_LIST.filter((c) => c.id !== CAMP.id).forEach((c) => ch.on('postgres_changes', { event: '*', schema: 'public', table: c.prefix + 'kv', filter: 'id=eq.~act:m' }, (p) => { if (p.new && p.new.id === '~act:m' && window.actSync) actSync(); }));
    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') { live = true; if (wasSubscribed) boot(true); wasSubscribed = true; }   // после обрыва связи — догружаем пропущенное
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') { live = false; badge('err', status); }
    });
  }

  // ───────── вход ─────────
  // общая рамка экрана входа: слева — название, справа — карточка (вход или код с телефона)
  const lgPage = (card) => `<div class="lg-arc lg-a1"></div><div class="lg-arc lg-a2"></div>
      <div class="lg-wrap">
        <div class="lg-info"><div class="lg-co">ТОО «EURASIA SERVICE SOLUTIONS»</div>
          <div class="lg-adr">ADR</div><div class="lg-sub">Система управления и учёта проживания в вахтовых городках</div><div class="lg-bar"></div>
          <div class="lg-pts">Turan · Permanent · Kerege<br>Расселение · Enclosement · Отчёты</div></div>
        ${card}</div>
      <div class="lg-ft">© ${new Date().getFullYear()} ТОО «EURASIA SERVICE SOLUTIONS» · ADR</div>`;
  function showLogin(msg) {
    try { if (!msg && sessionStorage.getItem('adr-kicked')) { msg = 'Ваш вход завершён разработчиком сайта. Войдите заново.'; sessionStorage.removeItem('adr-kicked'); } } catch (e) {}
    let o = document.getElementById('sb-login');
    if (!o) {
      o = document.createElement('div'); o.id = 'sb-login';
      document.body.appendChild(o);
    }
    const prev = document.getElementById('sb-e')?.value || '';
    // <form>: Enter в любом поле — вход
    // экран входа в фирменном стиле ТОО «EURASIA SERVICE SOLUTIONS» (стили — styles.css, раздел «Экран входа»)
    o.innerHTML = lgPage(`<form class="lg-card" onsubmit="event.preventDefault();sbLogin()">
          <img class="lg-logo" src="${SB_ASSETS}eurasia-logo.png" alt="Eurasia Service Solutions">
          <div class="lg-ttl">Вход в систему</div><div class="lg-hint">Вахтовый городок ${CAMP.name}. Войдите с учётной записью, выданной администратором.</div>
          <label class="lg-f"><span>Почта</span><input id="sb-e" type="email" autocomplete="username" required></label>
          <label class="lg-f"><span>Пароль</span><input id="sb-p" type="password" autocomplete="current-password" required></label>
          <button id="sb-go" type="submit" class="lg-go">Войти</button>
          <div id="sb-m" class="lg-msg">${msg || ''}</div></form>`);
    const e = document.getElementById('sb-e');
    e.value = prev;
    (prev ? document.getElementById('sb-p') : e).focus();
    e.addEventListener('input', () => { const k = e.value.trim().toLowerCase(); if (lkLeft(k)) lkShow(k); else { clearInterval(lkTimer); const b = document.getElementById('sb-go'); if (b) b.disabled = false; } });
    const k0 = prev.trim().toLowerCase(); if (k0 && lkLeft(k0)) lkShow(k0);
  }
  let logging = false, booted = false;
  // ограничение попыток входа на этом компьютере (по почте): 5 неверных паролей подряд → пауза 1 минута,
  // каждая следующая неудача удваивает паузу (2, 4, 8 … до 30 минут). Успешный вход сбрасывает счётчик.
  // Защита на сервере — Supabase → Authentication → Rate Limits (см. README).
  const LK_KEY = 'adr_login_lock', LK_FREE = 5, LK_MAX = 30 * 60000;
  const lkAll = () => { try { return JSON.parse(localStorage.getItem(LK_KEY)) || {}; } catch (_) { return {}; } };
  const lkPut = (a) => { try { localStorage.setItem(LK_KEY, JSON.stringify(a)); } catch (_) {} };
  const lkGet = (e) => lkAll()[e] || { n: 0, until: 0 };
  const lkLeft = (e) => Math.max(0, lkGet(e).until - Date.now());
  function lkFail(e) {
    const a = lkAll(), r = a[e] || { n: 0, until: 0 };
    r.n++; r.at = Date.now();
    if (r.n >= LK_FREE) r.until = Date.now() + Math.min(LK_MAX, 60000 * 2 ** (r.n - LK_FREE));
    a[e] = r; lkPut(a); return r;
  }
  const lkOk = (e) => { const a = lkAll(), n = (a[e] || {}).n || 0; delete a[e]; lkPut(a); return n; };
  const lkFmt = (ms) => { const s = Math.ceil(ms / 1000); return s >= 60 ? Math.floor(s / 60) + ' мин ' + String(s % 60).padStart(2, '0') + ' с' : s + ' с'; };
  let lkTimer = null;
  function lkShow(e) {                                // обратный отсчёт на форме, кнопка «Войти» выключена
    clearInterval(lkTimer);
    const tick = () => {
      const left = lkLeft(e), btn = document.getElementById('sb-go'), m = document.getElementById('sb-m');
      if (!btn || !m || (document.getElementById('sb-e')?.value.trim().toLowerCase() || '') !== e) { clearInterval(lkTimer); if (btn && !logging) btn.disabled = false; return; }
      if (!left) { clearInterval(lkTimer); btn.disabled = false; m.textContent = 'Можно попробовать ещё раз.'; return; }
      btn.disabled = true;
      m.textContent = `Слишком много неверных попыток. Вход для ${e} — через ${lkFmt(left)}.`;
    };
    tick(); lkTimer = setInterval(tick, 1000);
  }
  window.__sbLock = { get: lkGet, left: lkLeft, reset: () => lkPut({}) };
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  // ── код с телефона (разработчик подключил его в кабинете: «Управление» → «Вход по телефону») ──
  // Нужен ли код, решает сервер: у учётной записи есть подключённый телефон, а вход пока только по паролю (aal1).
  // У остальных пользователей телефона нет — для них ничего не меняется. Без кода база разработчику ничего не отдаёт
  // (supabase/owner_mfa_restore.sql), поэтому обойти этот экран в браузере бесполезно.
  let gating = false, coding = false;
  async function mfaNeed() {
    if (!sb.auth.mfa) return false;
    try {
      const { data, error } = await withTimeout(sb.auth.mfa.getAuthenticatorAssuranceLevel(), 10000);
      if (error) throw error;
      return !!data && data.nextLevel === 'aal2' && data.currentLevel !== 'aal2';
    } catch (e) { console.warn('sync: проверка кода с телефона', e); return false; }
  }
  async function mfaBlocked() {
    try { const { data, error } = await withTimeout(sb.rpc('mfa_ok'), 10000); return !error && data === false; } catch (e) { return false; }
  }
  function showCode(next) {
    coding = true;
    let o = document.getElementById('sb-login');
    if (!o) { o = document.createElement('div'); o.id = 'sb-login'; document.body.appendChild(o); }
    o.innerHTML = lgPage(`<form class="lg-card" onsubmit="event.preventDefault();sbCode()">
          <img class="lg-logo" src="${SB_ASSETS}eurasia-logo.png" alt="Eurasia Service Solutions">
          <div class="lg-ttl">Код с телефона</div><div class="lg-hint">Откройте приложение-аутентификатор и введите 6 цифр для ADR.</div>
          <label class="lg-f"><span>Код</span><input id="sb-c" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label>
          <button id="sb-go" type="submit" class="lg-go">Подтвердить</button>
          <div id="sb-m" class="lg-msg"></div>
          <a href="#" class="lg-back" onclick="sbLogout();return false">Войти под другой почтой</a></form>`);
    document.getElementById('sb-c').focus();
    window.sbCode = async () => {
      const c = document.getElementById('sb-c'), m = document.getElementById('sb-m'), b = document.getElementById('sb-go'), code = c.value.replace(/\D/g, '');
      if (code.length !== 6) { m.textContent = 'Код — 6 цифр'; return; }
      b.disabled = true; m.textContent = '';
      const err = await mfaCheck(code);
      if (!err) { coding = false; const l = document.getElementById('sb-login'); if (l) l.remove(); return next(); }
      b.disabled = false; m.textContent = err; c.value = ''; c.focus();
    };
  }
  // подключено может быть несколько телефонов — подходит код любого
  async function mfaCheck(code) {
    try {
      const { data, error } = await withTimeout(sb.auth.mfa.listFactors(), 15000);
      if (error) throw error;
      let last = null;
      for (const f of data.totp || []) {
        const r = await withTimeout(sb.auth.mfa.challengeAndVerify({ factorId: f.id, code }), 15000);
        if (!r.error) return '';
        last = r.error;
        if (!/invalid/i.test(last.message || '')) break;
      }
      if (last && /invalid/i.test(last.message || '')) return 'Неверный код. Подождите новый и попробуйте ещё раз. Проверьте, что время на телефоне точное.';
      return 'Код не проверен: ' + ((last && last.message) || 'телефон не найден');
    } catch (e) { return e && e.message === 'timeout' ? 'Сервер не ответил. Попробуйте ещё раз.' : 'Код не проверен: ' + ((e && e.message) || e); }
  }
  async function signedIn(user) {
    if (booted || gating) return;
    gating = true;
    const need = await mfaNeed();
    gating = false;
    if (booted) return;
    if (!need) { coding = false; return enter(user); }
    if (!coding) showCode(() => enter(user));
  }
  function enter(user) {
    if (booted) return;
    booted = true;
    email = String(user?.email || email || '').toLowerCase();
    computeRole();
    const o = document.getElementById('sb-login'); if (o) o.remove();
    boot(false);
  }
  window.sbLogin = async function () {
    if (logging) return;
    const login = document.getElementById('sb-e').value.trim(), password = document.getElementById('sb-p').value;
    if (!login || !password) return showLogin('Введите почту и пароль');
    const key = login.toLowerCase();
    if (lkLeft(key)) return lkShow(key);
    const btn = document.getElementById('sb-go');
    logging = true;
    if (btn) { btn.disabled = true; btn.textContent = 'Вход…'; }
    try {
      email = login.toLowerCase();
      const { data, error } = await withTimeout(sb.auth.signInWithPassword({ email: login, password }), 20000);
      if (booted) return;
      if (error && /invalid/i.test(error.message)) {
        const r = lkFail(key);
        showLogin(r.until > Date.now() ? '' : `Неверная почта или пароль${r.n >= 2 ? ` (попытка ${r.n}; после ${LK_FREE}-й — пауза)` : ''}`);
        if (r.until > Date.now()) lkShow(key);
        return;
      }
      if (error && /rate limit|too many/i.test(error.message)) return showLogin('Сервер временно закрыл вход после множества попыток с этого адреса. Подождите несколько минут.');
      if (error) return showLogin('Не удалось войти: ' + error.message);
      const was = lkOk(key);
      await signedIn(data.user);
      if (was) setTimeout(() => window.toast && toast(`Перед входом было неверных паролей: ${was}`), 1500);
    } catch (e) {
      if (booted) return;
      console.warn('sync: вход', e);
      showLogin(e && e.message === 'timeout' ? 'Сервер не ответил за 20 секунд. Попробуйте ещё раз.' : 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.');
    } finally {
      logging = false;
    }
  };
  window.sbLogout = async function () { if (sb) await sb.auth.signOut(); location.reload(); };
  window.sbPush = sbPush;
  // данные другого городка (для Enclosement: кто где живёт / закреплён, и запись прибытий в его список)
  const noFn = (e) => /could not find the function|schema cache|PGRST202|does not exist/i.test((e && (e.message || e.code)) || '');
  window.sbCamp = {
    ok: () => !!sb && ready,
    // кто живёт и закреплён в другом городке: только ФИО, таб. №, компания, комната (supabase/v108.sql → camp_find)
    find: async (prefix) => {
      const { data, error } = await sb.rpc('camp_find', { p_prefix: prefix });
      if (!error) return data;
      if (!noFn(error)) throw error;
      const [people, assign] = await Promise.all(['people', 'assign'].map((t) => window.sbCamp.fetch(prefix, t).then((R) => R.map((x) => x.data).filter((d) => d && !d.gone))));   // v108.sql ещё не выполнен
      return { people, assign };
    },
    // Enclosement другого городка: записи нужных дней и отправка туда
    encPeek: async (prefix, days) => {
      const { data, error } = await sb.rpc('enc_peek', { p_prefix: prefix, p_days: days });
      if (!error) return data;
      if (!noFn(error)) throw error;
      return (await window.sbCamp.fetch(prefix, 'enc')).map((x) => x.data);
    },
    encPut: async (prefix, L) => {
      for (let i = 0; i < L.length; i += 400) {
        const { error } = await sb.rpc('enc_put', { p_prefix: prefix, p_rows: L.slice(i, i + 400) });
        if (error && !noFn(error)) throw error;
        if (error) return window.sbCamp.upsert(prefix, 'enc', L.map((e) => ({ id: String(e.id), data: e })));
      }
    },
    fetch: async (prefix, t) => {
      let all = [], from = 0;
      for (;;) {
        const { data, error } = await sb.from(prefix + t).select('id,data').order('id').range(from, from + 999);
        if (error) throw error;
        all = all.concat(data);
        if (data.length < 1000) return all;
        from += 1000;
      }
    },
    upsert: async (prefix, t, rows) => {
      for (let i = 0; i < rows.length; i += 400) { const { error } = await sb.from(prefix + t).upsert(rows.slice(i, i + 400)); if (error) throw error; }
    },
    // число строк таблицы (без скачивания); ошибка — таблицы нет или нет доступа
    count: async (prefix, t) => {
      const { data, count, error } = await sb.from(prefix + t).select('id', { count: 'exact', head: true });
      if (error) throw error;
      return count != null ? count : (data || []).length;
    },
    // когда в таблице была последняя запись (без скачивания данных) — чтобы понять, есть ли что загружать заново
    mark: async (prefix, t) => {
      const { data, error } = await sb.from(prefix + t).select('id,updated_at').order('updated_at', { ascending: false }).range(0, 0);
      if (error) throw error;
      return data && data[0] ? data[0].id + ' ' + data[0].updated_at : '';
    },
    // последние n событий истории городка (таблица hist)
    hist: async (prefix, n) => {
      const { data, error } = await sb.from(prefix + 'hist').select('id,data').order('updated_at', { ascending: false }).range(0, n - 1);
      if (error) throw error;
      return (data || []).map((r) => r.data).filter((h) => h && h.id);
    },
  };
  // инвентаризация ключей (inventory.js, supabase/v104.sql): таблица inv городка. В общую синхронизацию (TABLES) не входит:
  // номера замков не должны попадать в память каждого компьютера, где открыто «Проживание»
  const invQ = async (q0, pages) => {
    let all = [];
    if (pages) {                                      // большой список: первые части — одновременно (Туран — больше 2000 комнат)
      const P = await Promise.all(Array.from({ length: pages }, (_, i) => q0().order('id').range(i * 1000, i * 1000 + 999)));
      for (const { data, error } of P) { if (error) throw error; all = all.concat(data || []); if (!data || data.length < 1000) return all; }
    }
    for (;;) {
      const { data, error } = await q0().order('id').range(all.length, all.length + 999);
      if (error) throw error;
      all = all.concat(data || []);
      if (!data || data.length < 1000) return all;
    }
  };
  window.sbInv = {
    // все строки (кроме журнала g:, если не log) или изменённые после since
    list: (prefix, since, log) => invQ(() => { let q = sb.from(prefix + 'inv').select('id,data,updated_at'); if (!log) q = q.not('id', 'like', 'g:%'); return since ? q.gt('updated_at', since) : q; }, since ? 0 : 3),
    pick: async (prefix, ids) => (await Promise.all(ids.map((p) => invQ(() => sb.from(prefix + 'inv').select('id,data').like('id', p))))).flat(),
    log: async (prefix, n) => {
      const { data, error } = await sb.from(prefix + 'inv').select('id,data').like('id', 'g:%').order('updated_at', { ascending: false }).range(0, n - 1);
      if (error) throw error;
      return (data || []).map((r) => r.data);
    },
    put: async (prefix, rows) => { const { error } = await sb.from(prefix + 'inv').upsert(rows); if (error) throw error; },
    del: async (prefix, ids) => { for (let i = 0; i < ids.length; i += 200) { const { error } = await sb.from(prefix + 'inv').delete().in('id', ids.slice(i, i + 200)); if (error) throw error; } },
    sub: (prefix, cb, st) => sb.channel('inv-' + (prefix || 'turan')).on('postgres_changes', { event: '*', schema: 'public', table: prefix + 'inv' }, cb).subscribe(st),
  };
  // список активных сотрудников (script.js → importAct): ~20 000 строк — частями в kv своего городка
  // (~act:0, ~act:1 … и описание ~act:m). Обычная синхронизация эти записи пропускает (isAct).
  // Читаем описание всех трёх городков и берём самый свежий список: загрузить можно в любом.
  window.sbAct = {
    ok: () => !!sb && ready,
    put: async (meta, L, per) => {
      for (let i = 0; i < meta.parts; i++) {
        const { error } = await sb.from(T('kv')).upsert([{ id: '~act:' + i, data: { v: L.slice(i * per, (i + 1) * per) } }]);
        if (error) throw error;
      }
      const { error } = await sb.from(T('kv')).upsert([{ id: '~act:m', data: { v: meta } }]);   // описание — последним
      if (error) throw error;
    },
    metas: async () => {
      const out = [];
      for (const c of [CAMP, ...CAMP_LIST.filter((x) => x.id !== CAMP.id)]) {
        try {
          const { data, error } = await sb.from(c.prefix + 'kv').select('id,data').eq('id', '~act:m');
          if (!error && data && data[0] && data[0].data) out.push({ prefix: c.prefix, m: data[0].data.v });
        } catch (e) {}
      }
      return out;
    },
    part: async (prefix, i) => {
      const { data, error } = await sb.from(prefix + 'kv').select('id,data').eq('id', '~act:' + i);
      if (error) throw error;
      return data && data[0] && data[0].data ? data[0].data.v : null;
    },
  };
  // резервные копии при закрытии отчёта (supabase/backups.sql): одна строка на городок и день
  const bkErr = (e) => new Error(/relation|does not exist|PGRST205|schema cache/i.test((e && e.message) || '') ? 'NOTABLE' : (e && e.message) || 'ошибка');
  window.sbBackup = {
    save: async (day, data, stat) => {
      if (!sb) throw new Error('нет связи с облаком');
      const row = { id: CAMP.id + '_' + day, camp: CAMP.id, day, data };
      let { error } = await sb.from('backups').upsert([stat ? { ...row, stat } : row]);
      // столбца stat ещё нет (старый backups.sql) — сохраняем копию без сводки
      if (error && stat && /stat/.test(error.message || '')) ({ error } = await sb.from('backups').upsert([row]));
      if (error) throw bkErr(error);
    },
    // сводки дней за период (для «Сводки» и «Койко-дней»): без полной копии, только stat
    stats: async (from, to) => {
      if (!sb) throw new Error('нет связи с облаком');
      let all = [];
      for (let i = 0; ; i += 500) {
        const { data, error } = await sb.from('backups').select('id,camp,day,stat').gte('day', from).lte('day', to).order('day', { ascending: true }).range(i, i + 499);
        if (error) throw /stat/.test(error.message || '') && !/relation|does not exist/.test(error.message || '') ? new Error('NOSTAT') : bkErr(error);
        all = all.concat(data || []);
        if (!data || data.length < 500) return all;
      }
    },
    list: async () => {
      const { data, error } = await sb.from('backups').select('id,camp,day,size,created_by,updated_at').order('day', { ascending: false }).range(0, 299);
      if (error) throw bkErr(error);
      return data || [];
    },
    get: async (id) => {
      const { data, error } = await sb.from('backups').select('data').eq('id', id).single();
      if (error) throw bkErr(error);
      return data && data.data;
    },
  };
  // вызов функции базы (supabase/admin_password.sql): смена пароля и список аккаунтов — только администратору
  window.sbRpc = async (fn, args) => {
    if (!sb || !sb.rpc) throw new Error('нет связи с облаком');
    const { data, error } = await sb.rpc(fn, args || {});
    if (error) throw new Error(/does not exist|PGRST202|Could not find the function/i.test(error.message || '') ? 'NOFN' : error.message);
    return data;
  };
  // объявление разработчика (supabase/owner.sql, таблица sys, id 'notice') — полоса вверху у всех; «×» скрывает до нового текста
  let noticeOff = false;
  async function loadNotice() {
    if (!sb || noticeOff) return;
    let v = null;
    try {
      const { data, error } = await sb.from('sys').select('id,data');   // таблица маленькая: объявление и заморозка
      if (error) { if (/relation|does not exist|PGRST205|schema cache/i.test(error.message || '')) noticeOff = true; return; }
      const row = (id) => ((data || []).find((x) => x.id === id) || {}).data || null;
      v = row('notice');
      setFreeze(row('freeze'));
    } catch (e) { return; }
    showNotice(v);
  }
  // заморозка отчётов (ui.js → uiFrozen): запоминается на компьютере; изменилась — страница перерисовывается
  function setFreeze(v) {
    const s = JSON.stringify(v || null);
    if (s === JSON.stringify(window.sbFreeze || null)) return;
    try { localStorage.setItem('adr-freeze', s); } catch (e) { /* хранилище недоступно — действует до перезагрузки */ }
    window.sbFreeze = v || null;
    if (typeof window.onFreeze === 'function') try { window.onFreeze(); } catch (e) { console.warn('заморозка отчётов:', e); }
  }
  function showNotice(v) {
    let el = document.getElementById('sys-notice');
    const key = v && v.on && v.text ? hsh(v.text + '|' + (v.at || '')) : '';
    if (!key || lsGet('adr-notice-x') === key) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'sys-notice'; document.body.prepend(el); }
    el.className = v.lv === 'warn' || v.lv === 'bad' ? v.lv : '';
    el.textContent = v.text;
    const x = document.createElement('button'); x.type = 'button'; x.title = 'Скрыть'; x.textContent = '×';
    x.onclick = () => { lsSet('adr-notice-x', key); el.remove(); };
    el.appendChild(x);
  }
  window.sbNotice = loadNotice;
  // объявление, заморозка отчётов и «вход завершён» — сразу, живым каналом таблицы sys (supabase/v104.sql).
  // Канал отдельный: если sys к нему не подключена, основная синхронизация не страдает. Запасной путь — раз в минуту
  let sysCh = null;
  function sysLive() {
    if (sysCh || !sb) return;
    sysCh = sb.channel('sys-live').on('postgres_changes', { event: '*', schema: 'public', table: 'sys' }, (p) => {
      if (p.new && p.new.id === 'kick') checkKick(); else loadNotice();
    });
    sysCh.subscribe();
  }
  // Разработчик завершил этот вход? Решает база (session_ok): её ответ «нет» — выходим и просим войти заново.
  // Неотправленное остаётся на компьютере и уйдёт после входа. Нет ответа или функции — ничего не делаем
  let kicked = false;
  async function sessionDead() {
    try { const { data, error } = await withTimeout(sb.rpc('session_ok'), 10000); return !error && data === false; } catch (e) { return false; }
  }
  async function checkKick() {
    if (kicked || !sb || !(await sessionDead())) return false;
    kicked = window.sbKicked = true; ready = false;           // дальше ничего не отправляем и не принимаем
    clearTimeout(pushTimer); pushTimer = null; pushing = false;
    try { sessionStorage.setItem('adr-kicked', '1'); } catch (e) {}
    try { await withTimeout(sb.auth.signOut({ scope: 'local' }), 3000); } catch (e) { console.warn('sync: выход', e); }
    location.reload();
    return true;
  }
  // права изменили, пока сайт открыт: новую роль — сразу, доступ забрали — экран «Нет доступа»
  async function recheck() { const was = acc; if (ready && acc && !(await checkAccess()) && acc !== was) { computeRole(); notify(); } }
  setInterval(async () => { if (ready) { loadNotice(); if (!(await checkKick())) recheck(); } }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ready) { loadNotice(); checkKick(); } });
  // журнал ошибок со всех компьютеров (supabase/owner.sql, таблица errlog) — его видит разработчик в своём кабинете.
  // Не больше 30 записей за открытие страницы; таблицы нет — молча ничего не отправляем.
  let errOff = false, errSent = 0;
  window.sbErrSend = async (x) => {
    if (!sb || !email || errOff || errSent >= 30) return;
    errSent++;
    try {
      const { error } = await sb.from('errlog').insert([{ email, camp: CAMP.id, page: String(x.p || '').slice(0, 60), kind: x.k, msg: String(x.m || '').slice(0, 500), src: String(x.s || '').slice(0, 200), ua: navigator.userAgent.slice(0, 300) }]);
      if (error && /relation|does not exist|PGRST205|schema cache|permission|policy/i.test(error.message || '')) errOff = true;
    } catch (e) {}
  };
  // состояние синхронизации этого компьютера (вкладка «Администратор» → «Сервер»)
  window.sbStatus = () => ({ cloud: !!sb, ready, live, pushing, pushFailed, booting, dirty: lsGet(LS_DIRTY) === '1', fresh: needFlush, pending: ready ? ownPending().length : 0,   // fresh — только что сохранено, ещё не сверено (25 мс)
    hasTs, avail: { ...avail }, lastPushAt, lastPullAt, adminsOk, admins: Object.keys(admins) });
  // история: более ранние события из облака (страницами, от новых к старым); null — таблицы истории нет
  window.sbHistMore = async function (from, n) {
    if (!sb || !ready || !avail.hist) return null;
    const { data, error } = await sb.from(T('hist')).select('id,data').order('updated_at', { ascending: false }).range(from, from + n - 1);
    if (error) throw error;
    return (data || []).map((r) => r.data).filter((h) => h && h.id);
  };
  // вся история одной комнаты из облака (и архивная): событие упоминает комнату в тексте (d), в движениях (mv) или в списке комнат (rk).
  // «_» в шаблоне — любой один знак: в тексте комната бывает и «A1-101», и «A1|101»; лишнее отсеивает script.js
  window.sbHistRoom = async function (key) {
    if (!sb || !ready || !avail.hist) return null;
    const like = '%' + String(key).replace(/[\\%]/g, '').replace('|', '_') + '%', m = new Map();
    let cut = false;
    const R = await Promise.all(['d', 'mv', 'rk'].map((f) => sb.from(T('hist')).select('id,data').ilike('data->>' + f, like).order('updated_at', { ascending: false }).range(0, 999)));
    R.forEach(({ data, error }) => { if (error) throw error; if ((data || []).length >= 1000) cut = true; (data || []).forEach((r) => { if (r.data && r.data.id) m.set(r.data.id, r.data); }); });
    return { L: [...m.values()], cut };
  };
  window.sbHistCloud = () => !!(sb && ready && avail.hist);
  // пользователи всех городков (списки «Пользователи и доступ») — для выбора получателя сообщения
  window.sbDirectory = async function () {
    const out = {};
    if (!sb) return out;
    await Promise.all(CAMP_LIST.map(async (c) => {
      try {
        const { data } = await sb.from(c.prefix + 'kv').select('data').eq('id', 'roles').maybeSingle();
        out[c.id] = (data && data.data && data.data.v) || {};
      } catch (e) { out[c.id] = {}; }
    }));
    return out;
  };

  window.addEventListener('beforeunload', (e) => { if (!kicked && (pushTimer || pushing)) { e.preventDefault(); e.returnValue = ''; } });
  setInterval(() => {
    const now = Date.now();
    RECENT.forEach((r, k) => { if (now - r.at > 20000) RECENT.delete(k); });
    // соседняя вкладка изменила запись, но за 30 с облако её так и не получило (вкладка зависла или закрылась
    // без прощания) — отправляем сами. Только при живой связи: иначе своя копия может быть неполной.
    if (live && ready) { let took = 0; PEER.forEach((at, k) => { if (now - at > 30000) { PEER.delete(k); took++; } }); if (took) schedulePush(); }
    if (ready && (pushFailed || lsGet(LS_DIRTY) === '1') && !pushing && !pushTimer) doPush();
    // своё, чего нет в облаке (например, после слияния с правками другого компьютера) — отправить, а не держать молча
    else if (live && ready && !pushing && !pushTimer && ownPending().length) schedulePush();
  }, 15000);
  // таблицы, которой нет в облаке (журнал ключей до supabase/keys.sql), — раз в минуту проверяем: появилась —
  // вход заново (записи этого компьютера уйдут в облако, предупреждение на странице исчезнет)
  setInterval(async () => {
    if (!ready || booting || !sb) return;
    const miss = TABLES.filter((t) => avail[t] === false);
    for (const t of miss) {
      try { const { error } = await sb.from(T(t)).select('id').limit(1); if (!error) { console.info('sync: таблица ' + T(t) + ' появилась в облаке'); CAMP_STORE.note('info', 'В облаке появилась таблица ' + T(t) + ' — подключаю'); boot(true); return; } } catch (e) {}
    }
  }, 60000);

  // Страницы Перманента и Кереге берут библиотеку входа со стороннего сайта. Он не ответил или отказал — берём свою,
  // с сайта Турана (lib/). Нет и её (нет интернета) — пишем об этом внизу страницы и пробуем снова каждые 15 секунд.
  function ownLib() {
    return new Promise((res) => {
      const s = document.createElement('script');
      s.src = SB_ASSETS + 'lib/supabase-2.121.0.js';
      s.onload = s.onerror = () => { s.remove(); res(!!window.supabase); };
      document.head.appendChild(s);
    });
  }
  async function start() {
    if (!window.supabase) {
      if (!(await ownLib())) { badge('err', 'не загрузилась библиотека Supabase'); setTimeout(start, 15000); return; }
      console.info('sync: библиотека входа взята с сайта Турана — сторонний сайт её не отдал');
      if (window.uiLibLog) uiLibLog('Библиотеку входа сторонний сайт не отдал — взята запасная с сайта Турана');
    }
    // lock: без межвкладочной блокировки — иначе при двух открытых вкладках (Проживание + Enclosement)
    // вход в supabase-js может зависнуть навсегда
    sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { lock: async (name, timeout, fn) => fn() } });
    sb.auth.onAuthStateChange((ev, session) => {
      if (ev === 'SIGNED_OUT' && ready) location.reload();
      // запасной путь: вход прошёл, а ответ signInWithPassword потерялся — открываем сайт по событию
      if (ev === 'SIGNED_IN' && session && document.getElementById('sb-login')) setTimeout(() => signedIn(session.user), 0);
    });
    let data = null;
    try { ({ data } = await withTimeout(sb.auth.getSession(), 10000)); } catch (e) { data = null; }
    if (data && data.session) signedIn(data.session.user); else showLogin();
  }
  // для тестов
  window.__sbTest = { showLogin, stab, rowsOf, applyCloud, boot, onRemote, pushTable, mergeRec, setClient: (c) => { sb = c; }, snap: () => SNAP, local: () => LOCAL, peer: () => PEER, setReady: (v) => { ready = v; }, setEmail: (e) => { email = e; computeRole(); }, flush: () => doPush(), busy: () => !!(pushTimer || pushing || flushTimer || booting), state: () => ({ ready, pushing, pushFailed, booting, avail: { ...avail } }) };
  if (!window.__SB_NO_START) start();
})();
