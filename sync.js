// sync.js — общая база Supabase: вход, отправка изменений, приём чужих в реальном времени.
// Подключается ПОСЛЕ script.js (в index.html) и ПОСЛЕ travel.js (в enclosement.html).
// Локальный кэш (localStorage 'turan3') остаётся: без интернета сайт работает, данные уйдут при появлении связи.
(function () {
  const SB_URL = 'https://icvivxzjqegkmyblohxm.supabase.co';
  const SB_KEY = 'sb_publishable_TNIXU5f0j7TTGeeYAjbopQ_55Rt2mq_';
  const LS = CAMP.ls, LS_SYNC = LS + '_sync', LS_DIRTY = LS + '_dirty', LS_TS = LS + '_ts', LS_BASE = LS + '_base';
  // таблица в базе: у каждого городка свои (permanent_rooms …); рейтинг (rates) и сообщения (msgs) — общие на все городки
  const SHARED = new Set(['rates', 'msgs']);
  const T = (t) => (SHARED.has(t) ? t : CAMP.prefix + t);
  const TABLES = ['rooms', 'people', 'assign', 'book', 'enc', 'kv', 'comments', 'msgs', 'rates'];
  const KV = ['depts', 'companies', 'hist', 'rating', 'roles', 'prof', 'staff', 'repDay'];
  // comments и msgs — новые таблицы (supabase/roles_comments_messages.sql). Пока их нет в базе — сайт работает без них.
  // Их могут менять все, включая аккаунт «только просмотр».
  const SOCIAL = new Set(['comments', 'msgs']);
  // rates — рейтинг, каждая оценка отдельной строкой (supabase/rating_rows.sql). Пока таблицы нет — рейтинг лежит в kv, как раньше.
  const OPTIONAL = new Set(['comments', 'msgs', 'rates']);
  const kvKeys = () => (avail.rates ? KV.filter((k) => k !== 'rating') : KV);
  // таблицы-объекты: строка = ключ объекта в DB
  const OBJ = { rooms: 'rooms', rates: 'rating' };
  const avail = {}; TABLES.forEach((t) => (avail[t] = true));
  let email = '';

  // ───────── роль: «editor» — всё, «viewer» — только просмотр, комментарии и сообщения ─────────
  // Список в DB.roles (kv 'roles'): { почта: { role, name } }. Пока список пуст — у всех полный доступ.
  // Как только он заполнен, аккаунты, которых в нём нет, получают только просмотр.
  function computeRole() {
    const R = DB.roles || {}, me = R[email];
    const role = !Object.keys(R).length ? 'editor' : me ? me.role || 'editor' : 'viewer';
    window.sbEmail = email;
    window.sbRole = role;
    window.sbSocial = avail.comments && avail.msgs;
    document.body.classList.toggle('ro', role === 'viewer');
  }
  window.sbCanEdit = () => window.sbRole !== 'viewer';

  // уникальный номер записи (у разных компьютеров не совпадёт)
  let lastId = 0;
  window.newId = () => {
    let n = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    if (n <= lastId) n = lastId + 1;                 // внутри одного компьютера номера никогда не повторяются
    return (lastId = n);
  };

  let sb = null, SNAP = {}, ready = false, pushing = false, again = false, pushTimer = null;
  let subscribed = false, wasSubscribed = false, uiTimer = null, pendingUI = false;
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  // «база» — какой этот компьютер последний раз видел облако (по каждой записи — короткий отпечаток).
  // Нужна, чтобы при входе с неотправленными изменениями отличить «я изменил» от «другие удалили»:
  // без неё старая копия возвращала в облако удалённые записи — отсюда дубли после повторного импорта ADR.
  const hsh = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  const saveBase = () => { const o = {}; for (const t in SNAP) { const m = (o[t] = {}); SNAP[t].forEach((j, id) => (m[id] = hsh(j))); } lsSet(LS_BASE, JSON.stringify(o)); };
  const persist = () => { clearTimeout(persistTimer); persistTimer = null; lsSet(LS, JSON.stringify(DB)); lsSet(LS_TS, JSON.stringify(TS)); if (ready) saveBase(); };
  // при потоке изменений из облака (кто-то загрузил ADR) сохраняем на диск один раз, а не на каждую строку
  let persistTimer = null;
  const persistSoon = () => { if (!persistTimer) persistTimer = setTimeout(persist, 400); };
  window.addEventListener('pagehide', () => { if (persistTimer) persist(); });
  // время последнего изменения в облаке по каждой таблице: при следующем входе скачиваем только то, что новее
  let TS = {};
  try { TS = JSON.parse(lsGet(LS_TS) || '{}') || {}; } catch (e) { TS = {}; }
  const seen = (t, at) => { if (at && (!TS[t] || at > TS[t])) TS[t] = at; };
  // JSON с отсортированными ключами: Postgres хранит jsonb в своём порядке, сравнивать надо независимо от порядка
  const stab = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, kk) => ((o[kk] = x[kk]), o), {}) : x));

  // ───────── индикатор ─────────
  function badge(state, msg) {
    let b = document.getElementById('sb-badge');
    if (!b) {
      b = document.createElement('div'); b.id = 'sb-badge';
      b.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:60;font-size:11px;background:var(--sf,#161b22);border:1px solid var(--bd,#2a3040);border-radius:8px;padding:4px 10px;color:var(--mu,#7d8590)';
      document.body.appendChild(b);
    }
    const t = { ok: '☁ синхронизировано', pending: '☁ отправка…', load: '☁ загрузка…', off: '☁ ' + (msg || 'не подключено'), err: '⚠ нет связи — данные сохранены на этом компьютере' }[state];
    b.style.color = state === 'err' ? 'var(--rd,#f75f5f)' : state === 'ok' ? 'var(--gr,#3ecf8e)' : 'var(--mu,#7d8590)';
    b.innerHTML = t + ' · <a href="#" style="color:inherit" onclick="sbLogout();return false">выйти</a>';
    if (msg && state === 'err') console.warn('sync:', msg);
  }

  // ───────── строки базы ↔ DB ─────────
  function rowsOf(t) {
    const m = new Map();
    if (t === 'rooms') Object.values(DB.rooms || {}).forEach((r) => m.set(String(r.key), stab(r)));
    else if (t === 'rates') Object.entries(DB.rating || {}).forEach(([k, v]) => m.set(k, stab(v)));
    else if (t === 'kv') kvKeys().forEach((k) => { if (DB[k] !== undefined) m.set(k, k === 'staff' ? stabStaff() : stab({ v: DB[k] })); });
    else (DB[t] || []).forEach((x) => m.set(String(x.id), stab(x)));
    if (t === 'people') (DB.left || []).forEach((x) => m.set(String(x.id), stab(x)));   // выселенные (архив 10 дней) — та же таблица, с отметкой gone
    return m;
  }
  // справочник (5000+ записей) не пересчитываем при каждой отправке: он меняется только целиком (новый массив)
  let stStaff = null, stStaffS = '';
  function stabStaff() { if (stStaff !== DB.staff) { stStaff = DB.staff; stStaffS = stab({ v: DB.staff }); } return stStaffS; }
  function dbPut(t, id, data) {
    if (OBJ[t]) (DB[OBJ[t]] = DB[OBJ[t]] || {})[id] = data;
    else if (t === 'kv') { if (id === 'rating' && avail.rates) return; DB[id] = data.v; }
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
  function dbRemove(t, id) {
    if (OBJ[t]) { if (DB[OBJ[t]]) delete DB[OBJ[t]][id]; }
    else if (t !== 'kv') DB[t] = (DB[t] || []).filter((x) => String(x.id) !== id);
    if (t === 'people') DB.left = (DB.left || []).filter((x) => String(x.id) !== id);
  }

  // ───────── отправка изменений ─────────
  function sbPush() {
    lsSet(LS_DIRTY, '1');
    if (!ready) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(doPush, 500);
    badge('pending');
  }
  async function pushTable(t) {
    if (!avail[t] || (window.sbRole === 'viewer' && !SOCIAL.has(t))) return;   // просмотр: данные лагеря не отправляем
    const cur = rowsOf(t), prev = SNAP[t] || new Map(), up = [], del = [];
    cur.forEach((j, id) => { if (prev.get(id) !== j) up.push({ id, data: JSON.parse(j) }); });
    if (t !== 'kv') prev.forEach((j, id) => { if (!cur.has(id)) del.push(id); });
    if (!up.length && !del.length) return;
    SNAP[t] = cur;
    try {
      for (let i = 0; i < up.length; i += 400) { const { error } = await sb.from(T(t)).upsert(up.slice(i, i + 400)); if (error) throw error; }
      for (let i = 0; i < del.length; i += 200) { const { error } = await sb.from(T(t)).delete().in('id', del.slice(i, i + 200)); if (error) throw error; }
    } catch (e) { SNAP[t] = prev; throw e; }
  }
  async function doPush() {
    pushTimer = null;
    if (pushing) { again = true; return; }
    pushing = true;
    try {
      do { again = false; for (const t of TABLES) await pushTable(t); } while (again);
      lsSet(LS_DIRTY, '0'); persistSoon(); badge('ok');
    } catch (e) { badge('err', e.message || String(e)); }
    finally { pushing = false; }
  }

  // ───────── приём чужих изменений ─────────
  function onRemote(t, p) {
    const id = p.eventType === 'DELETE' ? p.old && p.old.id : p.new && p.new.id;
    if (id == null) return;
    const S_ = SNAP[t] || (SNAP[t] = new Map());
    if (p.new && p.new.updated_at) { seen(t, p.new.updated_at); persistSoon(); }
    if (p.eventType === 'DELETE') { if (!S_.has(id)) return; S_.delete(id); dbRemove(t, id); }
    else { const j = stab(p.new.data); if (S_.get(id) === j) return; S_.set(id, j); dbPut(t, id, p.new.data); }
    if (t === 'kv' && id === 'roles') computeRole();
    persistSoon(); notify();
  }
  // перерисовать экран, но не мешать, пока человек печатает в поле
  function notify() {
    clearTimeout(uiTimer);
    uiTimer = setTimeout(() => {
      const a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'file') { pendingUI = true; return; }
      pendingUI = false;
      if (window.onSbData) window.onSbData();
    }, 300);
  }
  document.addEventListener('focusout', () => { if (pendingUI) setTimeout(notify, 500); });

  // ───────── загрузка из облака ─────────
  // постранично (не больше 1000 строк за запрос); since — только изменённые позже этого времени
  async function fetchRows(t, cols, since) {
    let all = [], from = 0;
    for (;;) {
      let q = sb.from(T(t)).select(cols);
      if (since) q = q.gt('updated_at', since);
      const { data, error } = await q.order('id').range(from, from + 999);
      if (error) throw error;
      all = all.concat(data);
      if (data.length < 1000) return all;
      from += 1000;
    }
  }
  let hasTs = true;                                   // есть ли в базе столбец updated_at (supabase/incremental_sync.sql)
  async function fetchAll(t) {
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
    for (const t of TABLES) {
      if (!TS[t]) {                                   // для таблицы нет отметки (пустая или новая) — берём целиком
        try { ch[t] = await fetchRows(t, 'id,data,updated_at'); ids[t] = 'all'; avail[t] = true; }
        catch (e) { if (!OPTIONAL.has(t)) throw e; avail[t] = false; ch[t] = []; ids[t] = null; }
        continue;
      }
      try {
        ch[t] = await fetchRows(t, 'id,data,updated_at', back(TS[t]));
        ids[t] = t === 'kv' ? null : new Set((await fetchRows(t, 'id')).map((r) => r.id));
        avail[t] = true;
      } catch (e) { if (!OPTIONAL.has(t)) throw e; avail[t] = false; ch[t] = []; ids[t] = null; }
    }
    SNAP = {};
    let n = 0;
    TABLES.forEach((t) => {
      if (!avail[t]) return;
      if (ids[t] === 'all') ids[t] = new Set(ch[t].map((r) => r.id));
      const snap = (SNAP[t] = rowsOf(t));
      if (ids[t] && t !== 'kv' && ids[t].size) snap.forEach   /* пустой ответ — не повод стереть всё локально */((_, id) => { if (!ids[t].has(id)) { snap.delete(id); dbRemove(t, id); n++; } });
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
        else if (t !== 'kv') { DB[t] = []; if (t === 'people') DB.left = []; }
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
    let base = null;
    try { base = JSON.parse(lsGet(LS_BASE) || 'null'); } catch (e) { base = null; }
    if (!base) { console.warn('sync: нет сведений о прошлой синхронизации — берём данные облака'); applyCloud(raw, 'replace'); return false; }
    const local = {};
    TABLES.forEach((t) => (local[t] = rowsOf(t)));
    applyCloud(raw, 'replace');
    let mine = 0, gone = 0;
    TABLES.forEach((t) => {
      const B = base[t] || {}, L = local[t], C = SNAP[t];
      L.forEach((j, id) => { if (B[id] !== hsh(j) && C.get(id) !== j) { dbPut(t, id, JSON.parse(j)); mine++; } });   // изменено или добавлено здесь
      if (t !== 'kv') Object.keys(B).forEach((id) => { if (!L.has(id) && C.has(id)) { dbRemove(t, id); gone++; } });  // удалено здесь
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
  async function boot(silent) {
    badge('load');
    const localHas0 = (DB.people && DB.people.length) || Object.keys(DB.rooms || {}).length;
    if (hasTs && localHas0 && lsGet(LS_SYNC) === '1' && lsGet(LS_DIRTY) !== '1' && Object.keys(TS).length) {
      try {
        await bootQuick();
        computeRole();
        ready = true; persist(); notify(); subscribe(); badge('ok');
        return;
      } catch (e) { console.warn('sync: быстрый вход не удался, загружаем всё', e); }
    }
    const raw = {};
    try {
      for (const t of TABLES) {
        try { raw[t] = await fetchAll(t); avail[t] = true; }
        catch (e) { if (!OPTIONAL.has(t)) throw e; raw[t] = []; avail[t] = false; console.warn('sync: таблицы ' + t + ' нет в базе — комментарии/сообщения выключены'); }
      }
    } catch (e) { badge('err', e.message || String(e)); return; }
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
      if (!confirm('В облаке уже есть данные. Они ЗАМЕНЯТ данные этого браузера (копия будет скачана). Продолжить?')) { badge('off', 'синхронизация выключена'); return; }
      downloadLocalBackup(); applyCloud(raw, 'replace');
    } else if (synced && dirty) { push = merge3(raw); }
    else applyCloud(raw, 'replace');
    if (migrate) {
      try {
        const rows = raw.rates;
        for (let i = 0; i < rows.length; i += 400) { const { error } = await sb.from('rates').upsert(rows.slice(i, i + 400)); if (error) throw error; }
        await sb.from(T('kv')).delete().eq('id', 'rating');
        console.info('sync: рейтинг перенесён в таблицу rates —', rows.length);
      } catch (e) { console.warn('sync: перенос рейтинга не удался, повторим при следующем входе', e); }
    }
    computeRole();
    ready = true; lsSet(LS_SYNC, '1'); persist(); notify();
    subscribe();
    if (push) sbPush(); else badge('ok');
  }
  function subscribe() {
    if (subscribed) return;
    subscribed = true;
    const ch = sb.channel(CAMP.id + '-sync');
    TABLES.filter((t) => avail[t]).forEach((t) => ch.on('postgres_changes', { event: '*', schema: 'public', table: T(t) }, (p) => onRemote(t, p)));
    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') { if (wasSubscribed) boot(true); wasSubscribed = true; }   // после обрыва связи — догружаем пропущенное
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') badge('err', status);
    });
  }

  // ───────── вход ─────────
  function showLogin(msg) {
    let o = document.getElementById('sb-login');
    if (!o) {
      o = document.createElement('div'); o.id = 'sb-login';
      o.style.cssText = 'position:fixed;inset:0;z-index:9999;background:var(--bg,#0d1117);display:flex;align-items:center;justify-content:center';
      document.body.appendChild(o);
    }
    const prev = document.getElementById('sb-e')?.value || '';
    // <form>: Enter в любом поле — вход
    o.innerHTML = `<form class="card" style="width:340px;padding:26px" onsubmit="event.preventDefault();sbLogin()">
      <div class="big" style="margin-bottom:16px">${CAMP.name} CAMP — вход</div>
      <input id="sb-e" type="email" placeholder="Почта" style="width:100%;margin-bottom:10px" autocomplete="username" required>
      <input id="sb-p" type="password" placeholder="Пароль" style="width:100%;margin-bottom:14px" autocomplete="current-password" required>
      <button id="sb-go" type="submit" class="b p" style="width:100%">Войти</button>
      <div class="mu" style="margin-top:6px;text-align:center">или нажмите Enter</div>
      <div class="mu" style="margin-top:10px;color:var(--rd,#f75f5f)">${msg || ''}</div></form>`;
    const e = document.getElementById('sb-e');
    e.value = prev;
    (prev ? document.getElementById('sb-p') : e).focus();
  }
  let logging = false, booted = false;
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  function signedIn(user) {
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
    const btn = document.getElementById('sb-go');
    logging = true;
    if (btn) { btn.disabled = true; btn.textContent = 'Вход…'; }
    try {
      email = login.toLowerCase();
      const { data, error } = await withTimeout(sb.auth.signInWithPassword({ email: login, password }), 20000);
      if (booted) return;
      if (error) return showLogin(/invalid/i.test(error.message) ? 'Неверная почта или пароль' : 'Не удалось войти: ' + error.message);
      signedIn(data.user);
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
  window.sbCamp = {
    ok: () => !!sb && ready,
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
  };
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

  window.addEventListener('beforeunload', (e) => { if (pushTimer || pushing) { e.preventDefault(); e.returnValue = ''; } });
  setInterval(() => { if (ready && lsGet(LS_DIRTY) === '1' && !pushing && !pushTimer) doPush(); }, 15000);

  async function start() {
    if (!window.supabase) return badge('err', 'не загрузилась библиотека Supabase');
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
  window.__sbTest = { stab, rowsOf, applyCloud, boot, onRemote, pushTable, setClient: (c) => { sb = c; }, snap: () => SNAP, setReady: (v) => { ready = v; }, setEmail: (e) => { email = e; computeRole(); }, flush: () => doPush(), busy: () => !!(pushTimer || pushing) };
  if (!window.__SB_NO_START) start();
})();
