// owner.js — кабинет владельца (owner.html). Отдельная страница, в меню системы её нет.
// Открывается только владельцу (таблица owner, supabase/owner.sql): остальным — «Нет доступа».
// Что видно: сервер и база (время ответа, realtime, размер базы, подключения, таблицы всех городков),
// данные трёх городков (переполненные комнаты, двойное проживание, неверные даты, дубли, просроченные брони…),
// пользователи и администраторы, ошибки со всех компьютеров (errlog), резервные копии, память этого браузера.
// Исправления — прямо отсюда (с подтверждением и записью в историю городка) или ссылкой «Открыть в системе».
(function () {
  const SB_URL = 'https://icvivxzjqegkmyblohxm.supabase.co';
  const SB_KEY = 'sb_publishable_TNIXU5f0j7TTGeeYAjbopQ_55Rt2mq_';
  const CAMPS = [
    { id: 'turan', name: 'Turan', prefix: '', ls: 'turan3' },
    { id: 'permanent', name: 'Permanent', prefix: 'permanent_', ls: 'permanent3' },
    { id: 'kerege', name: 'Kerege', prefix: 'kerege_', ls: 'kerege3' },
  ];
  const TABLES = ['rooms', 'people', 'assign', 'book', 'enc', 'kv', 'comments', 'hist'];
  const DB_LIM = 500 * 1024 * 1024;              // бесплатный тариф Supabase — 500 МБ базы
  const LS_LIM = 5 * 1024 * 1024;                // localStorage браузера — около 5 МБ на сайт
  let sb = null, me = '';
  const O = (window.OWN = { busy: false, at: '', err: '', srv: null, camps: {}, errs: null, bk: null, stats: null, mem: null, auto: true, open: {} });

  // ───── мелочи ─────
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const qa = (s) => encodeURIComponent(String(s)).replace(/'/g, '%27');
  const iso = (d) => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const fB = (n) => (n == null ? '—' : n < 1024 ? n + ' Б' : n < 1048576 ? (n / 1024).toFixed(1) + ' КБ' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' МБ' : (n / 1073741824).toFixed(2) + ' ГБ');
  const fdt = (s) => { if (!s) return '—'; const d = new Date(s); return isNaN(d) ? String(s) : d.toLocaleDateString('ru-RU') + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); };
  const ago = (s) => { if (!s) return 'никогда'; const m = Math.round((Date.now() - Date.parse(s)) / 6e4); return m < 1 ? 'только что' : m < 60 ? m + ' мин назад' : m < 1440 ? Math.round(m / 60) + ' ч назад' : Math.round(m / 1440) + ' дн. назад'; };
  const nm = (x) => [x.name, x.sur].filter(Boolean).join(' ').trim();
  const kd = (k) => String(k || '').replace('|', '-');
  const DT = /^\d{4}-\d{2}-\d{2}$/;
  const company = (x) => /["«»]|(^|\s)(т[оo]{2}|too|llc|ооо|ltd|ао|ao|ип|group|groups)(\s|$)/i.test(nm(x));
  const emp = (e) => String(e || '').replace(/\D/g, '').replace(/^0+/, '');
  const timeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('сервер не ответил за ' + ms / 1000 + ' с')), ms))]);
  const missingT = (e) => /relation|does not exist|PGRST205|schema cache/i.test((e && e.message) || '');
  const missingF = (e) => /does not exist|PGRST202|Could not find the function/i.test((e && e.message) || '');
  function toast(t) { const el = $('#toast'); if (!el) return; el.textContent = t; el.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (el.style.display = 'none'), 3500); }

  async function fetchAll(t, cols = 'id,data') {
    let all = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from(t).select(cols).order('id').range(from, from + 999);
      if (error) throw error;
      all = all.concat(data || []);
      if (!data || data.length < 1000) return all;
    }
  }

  // ───── сервер и база ─────
  async function loadSrv() {
    const S = { ping: null, pingErr: '', rt: null, tables: {}, owner_sql: true };
    const t0 = performance.now();
    try { const { error } = await timeout(sb.from('owner').select('id').eq('id', me), 15000); if (error) throw error; S.ping = Math.round(performance.now() - t0); }
    catch (e) { S.pingErr = e.message || String(e); }
    // realtime: канал должен подключиться за 8 секунд
    S.rt = await new Promise((res) => {
      let done = false; const t1 = performance.now();
      try {
        const ch = sb.channel('owner-rt-' + Date.now()).on('postgres_changes', { event: '*', schema: 'public', table: 'rooms' }, () => {});
        ch.subscribe((st) => { if (done) return; if (st === 'SUBSCRIBED') { done = true; res({ ok: true, ms: Math.round(performance.now() - t1) }); try { sb.removeChannel && sb.removeChannel(ch); } catch (e) {} } else if (/ERROR|CLOSED|TIMED_OUT/.test(st)) { done = true; res({ ok: false, st }); } });
      } catch (e) { done = true; res({ ok: false, st: e.message }); }
      setTimeout(() => { if (!done) { done = true; res({ ok: false, st: 'нет ответа за 8 с' }); } }, 8000);
    });
    await Promise.all(CAMPS.flatMap((c) => TABLES.map(async (t) => {
      const n = c.prefix + t;
      try {
        const { data, error } = await sb.from(n).select('id,updated_at').order('updated_at', { ascending: false }).range(0, 0);
        if (error) throw error;
        S.tables[n] = { ok: true, last: data && data[0] ? data[0].updated_at : '' };
      } catch (e) { S.tables[n] = { ok: false, err: missingT(e) ? 'нет таблицы' : e.message || 'ошибка' }; }
    })));
    try { const { data, error } = await sb.rpc('owner_stats'); if (error) throw error; O.stats = data; }
    catch (e) { O.stats = { err: missingF(e) ? 'NOFN' : e.message }; }
    return S;
  }

  // ───── данные городков ─────
  async function loadCamp(c) {
    const D = { ok: true, err: '', rooms: {}, people: [], assign: [], book: [], kv: {}, hist: [], comments: 0 };
    try {
      const [R, P, A, B] = await Promise.all(['rooms', 'people', 'assign', 'book'].map((t) => fetchAll(c.prefix + t)));
      R.forEach((r) => { if (r.data) D.rooms[r.id] = r.data; });
      D.people = P.map((r) => r.data).filter(Boolean);
      D.assign = A.map((r) => r.data).filter(Boolean);
      D.book = B.map((r) => r.data).filter(Boolean);
    } catch (e) { D.ok = false; D.err = missingT(e) ? 'таблицы городка не созданы' : e.message || 'ошибка'; return D; }
    try {
      const { data } = await sb.from(c.prefix + 'kv').select('id,data,updated_at').order('id').range(0, 999);
      (data || []).forEach((r) => { if (!String(r.id).startsWith('~act:') || r.id === '~act:m') D.kv[r.id] = { v: r.data && r.data.v, at: r.updated_at }; });
    } catch (e) {}
    try {
      const { data } = await sb.from(c.prefix + 'hist').select('id,data').order('updated_at', { ascending: false }).range(0, 9);
      D.hist = (data || []).map((r) => r.data).filter((h) => h && h.id);
    } catch (e) {}
    return D;
  }

  // проверки одного городка → [{lv, t, d, L: [{html, fix}]}]
  function campChecks(c, D, allEmp) {
    const out = [], add = (lv, t, d, L, fix) => out.push({ lv, t, d, L: L || [], fix: fix || [] });
    if (!D.ok) return add('bad', 'Данные городка не загрузились', D.err), out;
    const rep = D.kv.repDay && D.kv.repDay.v, today = (rep && rep.d) || iso(new Date());
    const R = D.rooms, P = D.people, nR = Object.keys(R).length;
    const pp = (p, fixes) => ({ html: `<b>${esc(kd(p.key))}</b> · ${esc(nm(p) || '(без имени)')}${p.emp ? ' · таб. ' + esc(p.emp) : ''} · ${esc(p.in || '?')} → ${esc(p.out || '?')}`, fix: fixes || [] });
    const del = (p, t = 'people') => ['Удалить запись', `ownDel('${c.id}','${t}','${qa(p.id)}')`];
    const ed = (p) => ['Изменить даты', `ownDates('${c.id}','${qa(p.id)}')`];
    if (!nR) add('warn', 'Комнат нет', 'ADR ещё не загружен в этот городок');
    // переполненные комнаты
    const cnt = {}; P.forEach((p) => { if (!p.third) (cnt[p.key] = cnt[p.key] || []).push(p); });
    const over = Object.entries(cnt).filter(([, L]) => L.length > 2);
    if (over.length) add('bad', 'Переполненные комнаты: ' + over.length, 'Больше двух жильцов (не считая «третьего» места)', over.flatMap(([, L]) => L.map((p) => pp(p, [del(p)]))));
    else add('ok', 'Переполненных комнат нет');
    // жильцы в несуществующих комнатах
    const noR = P.filter((p) => !R[p.key]);
    if (noR.length && nR) add('bad', 'Жильцы в несуществующих комнатах: ' + noR.length, 'Комнаты нет в ADR — жилец не виден на плане', noR.map((p) => pp(p, [del(p)])));
    // один таб. № в двух местах (в этом городке и в других)
    const byE = new Map(); P.forEach((p) => { const e = emp(p.emp); if (e) (byE.has(e) ? byE.get(e) : byE.set(e, []).get(e)).push(p); });
    const two = [...byE.values()].filter((L) => new Set(L.map((p) => p.key)).size > 1);
    if (two.length) add('bad', 'Один таб. № живёт в двух местах: ' + two.length, 'Один человек занимает две койки', two.flat().map((p) => pp(p, [del(p)])));
    const cross = [...byE.keys()].filter((e) => (allEmp.get(e) || new Set()).size > 1);
    if (cross.length) add('warn', 'Живут сразу в двух городках: ' + cross.length, 'Тот же таб. № проживает и в другом городке', cross.flatMap((e) => byE.get(e).map((p) => pp(p))).concat(cross.map((e) => ({ html: `<span class="mu">таб. ${esc(e)} — также: ${[...allEmp.get(e)].filter((x) => x !== c.id).join(', ')}</span>` }))));
    // дубли записей
    const seen = new Map(), dup = [];
    P.forEach((p) => { if (company(p)) return; const k = p.key + '|' + nm(p).toLowerCase(); if (seen.has(k)) dup.push(p); else seen.set(k, p); });
    if (dup.length) add('warn', 'Дубли жильцов: ' + dup.length, 'Одна и та же запись дважды в одной комнате', dup.map((p) => pp(p, [del(p)])));
    // даты
    const bad = P.filter((p) => !DT.test(p.in || '') || (p.out && !DT.test(p.out)) || (p.out && p.in && p.out < p.in));
    if (bad.length) add('warn', 'Неверные даты у жильцов: ' + bad.length, 'Нет даты заезда, неверный формат или выезд раньше заезда', bad.map((p) => pp(p, [ed(p)])));
    else add('ok', 'Даты жильцов в порядке');
    const noOut = P.filter((p) => !p.out);
    if (noOut.length) add('warn', 'Без даты выезда: ' + noOut.length, '', noOut.slice(0, 200).map((p) => pp(p, [ed(p)])));
    const late = P.filter((p) => p.out && DT.test(p.out) && p.out < today);
    if (late.length) add('warn', 'Не выселены вовремя: ' + late.length, 'Дата выезда прошла (рабочий день ' + today + ')', late.slice(0, 300).map((p) => pp(p, [ed(p)])));
    const noName = P.filter((p) => !nm(p));
    if (noName.length) add('warn', 'Жильцы без имени: ' + noName.length, '', noName.map((p) => pp(p, [del(p)])));
    // брони
    const B = D.book;
    const bLate = B.filter((b) => b.from && days(b.from, today) >= 2);
    if (bLate.length) add('warn', 'Просроченные брони: ' + bLate.length, 'Заезд прошёл 2+ дня назад, а бронь висит', bLate.map((b) => ({ html: `<b>${esc(kd(b.key))}</b> · ${esc(nm(b) || b.comp || 'бронь')} · ${esc(b.from)} → ${esc(b.to || '?')}`, fix: [del(b, 'book')] })));
    const bNo = B.filter((b) => nR && b.key && !R[b.key]);
    if (bNo.length) add('warn', 'Брони в несуществующих комнатах: ' + bNo.length, '', bNo.map((b) => ({ html: `<b>${esc(kd(b.key))}</b> · ${esc(nm(b) || 'бронь')}`, fix: [del(b, 'book')] })));
    // закрепления: больше двух на комнату и смену
    const cap = {}; D.assign.forEach((a) => { if (!company(a)) (cap[a.key + '|' + (a.shift || '')] = cap[a.key + '|' + (a.shift || '')] || []).push(a); });
    const aOver = Object.values(cap).filter((L) => L.length > 2);
    if (aOver.length) add('warn', 'Закреплений больше мест: ' + aOver.length, 'Больше двух закреплённых на комнату в одной смене', aOver.flat().map((a) => ({ html: `<b>${esc(kd(a.key))}</b> · смена ${esc(a.shift || '—')} · ${esc(nm(a))}`, fix: [del(a, 'assign')] })));
    const aNo = D.assign.filter((a) => nR && !R[a.key]);
    if (aNo.length) add('warn', 'Закрепления в несуществующих комнатах: ' + aNo.length, '', aNo.map((a) => ({ html: `<b>${esc(kd(a.key))}</b> · ${esc(nm(a))}`, fix: [del(a, 'assign')] })));
    // рабочий день и импорты
    const lag = days(today, iso(new Date()));
    if (lag > 1) add('warn', 'Отчёт дня не закрывают ' + lag + ' дн.', 'Рабочий день городка — ' + today + '. Его закрывают кнопкой «Закрыть отчёт» на дашборде.');
    else add('ok', 'Рабочий день: ' + today);
    const hist = D.kv.hist && D.kv.hist.v, imp = (D.hist || []).concat(Array.isArray(hist) ? hist : []).find((h) => /ADR/i.test(h.a || ''));
    if (D.hist.length) add('ok', 'Последнее действие: ' + ago(D.hist[0].at), `${esc(D.hist[0].a || '')} — ${esc(D.hist[0].u || '')}`);
    else add('warn', 'Истории изменений нет', 'В этом городке ещё ничего не делали или таблицы истории нет');
    return out;
  }

  // ───── ошибки, резервные копии, память ─────
  async function loadErrs() {
    try { const { data, error } = await sb.from('errlog').select('id,at,email,camp,page,kind,msg,src,n,ua').order('at', { ascending: false }).range(0, 299); if (error) throw error; return { L: data || [] }; }
    catch (e) { return { err: missingT(e) ? 'NOTABLE' : e.message }; }
  }
  async function loadBk() {
    try { const { data, error } = await sb.from('backups').select('id,camp,day,size,created_by,updated_at').order('day', { ascending: false }).range(0, 299); if (error) throw error; return { L: data || [] }; }
    catch (e) { return { err: missingT(e) ? 'NOTABLE' : e.message }; }
  }
  async function loadAdm() {
    try { const { data, error } = await sb.from('admins').select('id,data').order('id').range(0, 999); if (error) throw error; return { L: data || [] }; }
    catch (e) { return { err: missingT(e) ? 'NOTABLE' : e.message }; }
  }
  async function loadMem() {
    const M = { keys: [], total: 0, est: null, heap: null };
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i), v = localStorage.getItem(k) || ''; const b = (k.length + v.length) * 2; M.total += b; M.keys.push([k, b]); } } catch (e) {}
    M.keys.sort((a, b) => b[1] - a[1]);
    try { if (navigator.storage && navigator.storage.estimate) M.est = await navigator.storage.estimate(); } catch (e) {}
    if (performance.memory) M.heap = { used: performance.memory.usedJSHeapSize, lim: performance.memory.jsHeapSizeLimit };
    return M;
  }

  // ───── загрузка всего ─────
  async function run() {
    if (O.busy) return; O.busy = true; O.err = ''; draw();
    try {
      const [srv, errs, bk, adm, mem, ...cs] = await Promise.all([loadSrv(), loadErrs(), loadBk(), loadAdm(), loadMem(), ...CAMPS.map(loadCamp)]);
      Object.assign(O, { srv, errs, bk, adm, mem }); CAMPS.forEach((c, i) => (O.camps[c.id] = cs[i]));
      O.at = new Date().toISOString();
    } catch (e) { O.err = e.message || String(e); }
    O.busy = false; draw();
  }

  // ───── проверки сервера и прочего ─────
  function srvChecks() {
    const S = O.srv, out = [], add = (lv, t, d, L, fix) => out.push({ lv, t, d, L: L || [], fix: fix || [] });
    if (!S) return out;
    if (S.pingErr) add('bad', 'Сервер не отвечает', esc(S.pingErr));
    else add(S.ping > 3000 ? 'bad' : S.ping > 1200 ? 'warn' : 'ok', 'Время ответа сервера: ' + S.ping + ' мс', S.ping > 1200 ? 'Медленно — проверьте интернет или нагрузку на Supabase' : 'Связь с сервером есть');
    add(S.rt.ok ? 'ok' : 'bad', S.rt.ok ? 'Обновления в реальном времени работают' : 'Обновления в реальном времени не подключаются', S.rt.ok ? 'Подключение за ' + S.rt.ms + ' мс' : 'Изменения с других компьютеров придут только после перезагрузки страницы (' + esc(S.rt.st) + ')');
    const miss = Object.entries(S.tables).filter(([, x]) => !x.ok);
    if (miss.length) add(miss.some(([n]) => /(^|_)(rooms|people|assign|book|kv)$/.test(n)) ? 'bad' : 'warn', 'Таблицы недоступны: ' + miss.length, 'Выполните нужные файлы из папки supabase/ в SQL Editor', miss.map(([n, x]) => ({ html: `<b>${esc(n)}</b> — ${esc(x.err)}` })));
    else add('ok', 'Все таблицы трёх городков на месте');
    const st = O.stats;
    if (!st || st.err) add('warn', 'Размер базы неизвестен', st && st.err === 'NOFN' ? 'Выполните supabase/owner.sql (функция owner_stats)' : esc(st && st.err));
    else {
      const pc = Math.round((st.db_size / DB_LIM) * 100);
      add(pc > 90 ? 'bad' : pc > 70 ? 'warn' : 'ok', `Размер базы: ${fB(st.db_size)} (${pc}% от 500 МБ бесплатного тарифа)`, 'Крупнее всего: ' + (st.tables || []).slice(0, 4).map((t) => `${esc(t.t)} ${fB(t.size)}`).join(', '), (st.tables || []).map((t) => ({ html: `<b>${esc(t.t)}</b> · ${fB(t.size)} · ~${t.rows} строк` })));
      const cp = Math.round((st.conn / st.conn_max) * 100);
      add(cp > 80 ? 'bad' : cp > 60 ? 'warn' : 'ok', `Подключений к базе: ${st.conn} из ${st.conn_max}`, esc(st.pg || ''));
    }
    const E = O.errs;
    if (E && E.err === 'NOTABLE') add('warn', 'Журнал ошибок не создан', 'Выполните supabase/owner.sql (таблица errlog) — тогда ошибки со всех компьютеров будут видны здесь');
    const B = O.bk;
    if (B && B.err === 'NOTABLE') add('warn', 'Резервных копий нет', 'Выполните supabase/backups.sql');
    else if (B && B.L) CAMPS.forEach((c) => {
      const L = B.L.filter((x) => x.camp === c.id), d = L[0] && L[0].day;
      if (!d) add('warn', `${c.name}: резервных копий нет`, 'Копия сохраняется при «Закрыть отчёт» на дашборде');
      else { const n = days(d, iso(new Date())); add(n > 3 ? 'warn' : 'ok', `${c.name}: последняя копия ${d}`, n > 3 ? 'Отчёт не закрывали ' + n + ' дн. — свежей копии нет' : 'Копий: ' + L.length + ', всего ' + fB(L.reduce((s, x) => s + (x.size || 0), 0))); }
    });
    return out;
  }
  function memChecks() {
    const M = O.mem, out = [], add = (lv, t, d, L) => out.push({ lv, t, d, L: L || [], fix: [] });
    if (!M) return out;
    const pc = Math.round((M.total / LS_LIM) * 100);
    add(pc > 92 ? 'bad' : pc > 80 ? 'warn' : 'ok', `Память браузера (localStorage): ${fB(M.total)} из ~5 МБ (${pc}%)`, 'Крупнее всего: ' + M.keys.slice(0, 3).map(([k, b]) => esc(k) + ' ' + fB(b)).join(', '), M.keys.slice(0, 30).map(([k, b]) => ({ html: `<b>${esc(k)}</b> · ${fB(b)}` })));
    if (M.est) add('ok', `Хранилище сайта: ${fB(M.est.usage)} из ${fB(M.est.quota)}`);
    if (M.heap) { const h = Math.round((M.heap.used / M.heap.lim) * 100); add(h > 70 ? 'warn' : 'ok', `Память страницы (JS): ${fB(M.heap.used)} (${h}%)`); }
    return out;
  }

  // ───── действия: исправления пишутся в базу и в историю городка ─────
  const campOf = (id) => CAMPS.find((c) => c.id === id);
  async function hist(c, a, d) {
    const h = { id: 'h' + (Date.now() * 1000 + Math.floor(Math.random() * 1000)), at: new Date().toISOString(), u: me, a, d };
    try { await sb.from(c.prefix + 'hist').upsert([{ id: h.id, data: h }]); } catch (e) {}
  }
  const T_NAME = { people: 'жильца', book: 'бронь', assign: 'закрепление' };
  window.ownDel = async (cid, t, id) => {
    id = decodeURIComponent(id); const c = campOf(cid), D = O.camps[cid], x = (D[t] || []).find((p) => String(p.id) === id);
    if (!x) return toast('Запись уже изменилась — нажмите «Обновить»');
    if (!confirm(`Удалить ${T_NAME[t]} из ${c.name}?\n\n${kd(x.key)} · ${nm(x) || x.comp || ''}\n\nВсе компьютеры городка получат изменение сразу.`)) return;
    const { error } = await sb.from(c.prefix + t).delete().eq('id', id);
    if (error) return toast('Не удалось: ' + error.message);
    await hist(c, 'Кабинет владельца: удалена запись', `${T_NAME[t]} ${kd(x.key)} ${nm(x)}`);
    D[t] = D[t].filter((p) => p !== x); toast('Удалено'); draw();
  };
  window.ownDates = async (cid, id) => {
    id = decodeURIComponent(id); const c = campOf(cid), D = O.camps[cid], x = D.people.find((p) => String(p.id) === id);
    if (!x) return toast('Запись уже изменилась — нажмите «Обновить»');
    const a = prompt(`${kd(x.key)} · ${nm(x)}\nДата заезда (ГГГГ-ММ-ДД):`, x.in || iso(new Date())); if (a == null) return;
    const b = prompt('Дата выезда (ГГГГ-ММ-ДД):', x.out || ''); if (b == null) return;
    if (!DT.test(a.trim()) || !DT.test(b.trim()) || b.trim() < a.trim()) return toast('Даты в формате ГГГГ-ММ-ДД, выезд не раньше заезда');
    const nx = { ...x, in: a.trim(), out: b.trim() };
    const { error } = await sb.from(c.prefix + 'people').upsert([{ id: String(x.id), data: nx }]);
    if (error) return toast('Не удалось: ' + error.message);
    await hist(c, 'Кабинет владельца: изменены даты', `${kd(x.key)} ${nm(x)}: ${x.in || '?'} → ${x.out || '?'} стало ${nx.in} → ${nx.out}`);
    Object.assign(x, nx); toast('Сохранено'); draw();
  };
  window.ownErrClear = async () => {
    const L = (O.errs && O.errs.L) || []; if (!L.length || !confirm('Очистить журнал ошибок (' + L.length + ')?')) return;
    const { error } = await sb.from('errlog').delete().in('id', L.map((x) => x.id));
    if (error) return toast('Не удалось: ' + error.message);
    O.errs = { L: [] }; draw();
  };
  window.ownAdmAdd = async () => {
    const e = (prompt('Почта нового администратора (как он входит на сайт):') || '').trim().toLowerCase(); if (!e) return;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return toast('Неверная почта');
    const n = (prompt('Имя (для списка):', '') || '').trim();
    const { error } = await sb.from('admins').upsert([{ id: e, data: { name: n } }]);
    if (error) return toast('Не удалось: ' + error.message + ' — выполните supabase/owner.sql');
    toast('Администратор добавлен'); O.adm = await loadAdm(); draw();
  };
  // пароли меняет только владелец (supabase/owner.sql → admin_set_password)
  window.ownPw = async (e) => {
    e = decodeURIComponent(e);
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789', g = [...crypto.getRandomValues(new Uint32Array(10))].map((x) => A[x % A.length]).join('');
    const pw = prompt(`Новый пароль для ${e} (не короче 8 символов). Перепишите его — потом посмотреть будет нельзя:`, g);
    if (pw == null) return;
    if (pw.trim().length < 8) return toast('Пароль — не короче 8 символов');
    const { error } = await sb.rpc('admin_set_password', { p_email: e, p_password: pw.trim() });
    if (error) return toast('Пароль не изменён: ' + (missingF(error) ? 'выполните supabase/admin_password.sql и owner.sql' : error.message));
    await hist(CAMPS[0], 'Пароль', `${e}: пароль изменён владельцем`);
    toast('Пароль изменён: ' + e);
  };
  window.ownAdmDel = async (e) => {
    e = decodeURIComponent(e); if (!confirm('Снять администратора ' + e + '?')) return;
    const { error } = await sb.from('admins').delete().eq('id', e);
    if (error) return toast('Не удалось: ' + error.message);
    toast('Снят'); O.adm = await loadAdm(); draw();
  };
  window.ownToggle = (k) => { O.open[k] = !O.open[k]; draw(); };
  window.ownRun = run;
  window.ownLogout = async () => { try { await sb.auth.signOut(); } catch (e) {} location.reload(); };

  // ───── отрисовка ─────
  const I = { ok: '✓', warn: '!', bad: '✕' };
  const worst = (L) => (L.some((x) => x.lv === 'bad') ? 'bad' : L.some((x) => x.lv === 'warn') ? 'warn' : 'ok');
  function rows(g, L) {
    return L.map((x, i) => {
      const k = g + i, open = O.open[k], n = x.L.length;
      return `<div class="ctl-r own-r ${x.lv}"><span class="ctl-i ${x.lv}">${I[x.lv]}</span><div class="ctl-b"><b>${x.t}</b>${x.d ? `<div class="mu">${x.d}</div>` : ''}</div>
        ${n ? `<div class="ctl-f"><button class="b s g" onclick="ownToggle('${k}')">${open ? 'Скрыть' : 'Показать (' + n + ')'}</button></div>` : ''}
        ${n && open ? `<div class="ctl-l own-l">${x.L.map((r) => `<div class="own-li"><span>${r.html}</span>${(r.fix || []).map(([t, f]) => `<button class="b s" onclick="${f}">${t}</button>`).join('')}</div>`).join('')}</div>` : ''}</div>`;
    }).join('');
  }
  const card = (g, title, L, extra = '') => `<div class="card ctl-g own-${g}"><h4><span class="ctl-i ${worst(L)}">${I[worst(L)]}</span>${title}</h4>${rows(g, L)}${extra}</div>`;
  function draw() {
    const m = $('#main'); if (!m) return;
    if (!O.at) { m.innerHTML = `<div class="card">${O.busy ? 'Проверяю сервер, базу и данные трёх городков…' : O.err ? 'Ошибка: ' + esc(O.err) : ''}</div>`; return; }
    const S = srvChecks(), M = memChecks(), allEmp = new Map();
    CAMPS.forEach((c) => { const D = O.camps[c.id]; (D && D.people || []).forEach((p) => { const e = emp(p.emp); if (e) (allEmp.get(e) || allEmp.set(e, new Set()).get(e)).add(c.id); }); });
    const C = CAMPS.map((c) => ({ c, D: O.camps[c.id], L: campChecks(c, O.camps[c.id], allEmp) }));
    const E = (O.errs && O.errs.L) || [], d1 = E.filter((x) => Date.now() - Date.parse(x.at) < 864e5);
    const EL = [d1.length ? { lv: d1.length > 20 ? 'bad' : 'warn', t: 'Ошибок за сутки: ' + d1.length, d: 'Со всех компьютеров (' + new Set(d1.map((x) => x.email)).size + ' польз.)', L: [], fix: [] } : { lv: 'ok', t: 'Ошибок за сутки не было', d: E.length ? 'Всего в журнале: ' + E.length : '', L: [], fix: [] }];
    const all = S.concat(M, EL, ...C.map((x) => x.L)), bad = all.filter((x) => x.lv === 'bad').length, warn = all.filter((x) => x.lv === 'warn').length, w = worst(all);
    document.title = (bad ? `(${bad}) ` : '') + 'Кабинет владельца — ADR';
    const kpi = (D) => { if (!D || !D.ok) return ''; const nR = Object.keys(D.rooms).length, n = D.people.length; return `<div class="adm-k"><div>Комнат<b>${nR}</b></div><div>Проживают<b>${n} / ${nR * 2}</b></div><div>Загрузка<b>${nR ? Math.round((n / (nR * 2)) * 100) : 0}%</b></div><div>Брони<b>${D.book.length}</b></div><div>Закреплений<b>${D.assign.length}</b></div></div>`; };
    const st = O.stats && !O.stats.err ? O.stats : null, A = (O.adm && O.adm.L) || [];
    const roles = {}; CAMPS.forEach((c) => { const v = O.camps[c.id] && O.camps[c.id].kv.roles && O.camps[c.id].kv.roles.v; Object.entries(v || {}).forEach(([e, u]) => ((roles[e] = roles[e] || {})[c.id] = u.role || 'editor')); });
    const users = st ? st.users : Object.keys(roles).map((e) => ({ e }));
    const RN = { editor: 'полный', viewer: 'просмотр' };
    m.innerHTML = `
      <div class="card ctl-sum ${w}"><span class="ctl-i ${w}">${I[w]}</span><div style="flex:1"><div class="big"><b>${w === 'ok' ? 'Всё в порядке' : w === 'warn' ? 'Работает, есть на что посмотреть: ' + warn : 'Есть проблемы: ' + bad}</b></div>
        <div class="mu">Проверено ${fdt(O.at)} · ${bad} проблем, ${warn} предупреждений · ${O.auto ? 'обновляется каждые 2 минуты' : 'автообновление выключено'}</div></div>
        <label class="mu" style="display:flex;gap:6px;align-items:center"><input type="checkbox" ${O.auto ? 'checked' : ''} onchange="OWN.auto=this.checked;OWN.at&&ownRun()">авто</label>
        <button class="b p" onclick="ownRun()" ${O.busy ? 'disabled' : ''}>${O.busy ? 'Проверяю…' : 'Проверить снова'}</button></div>
      <div class="adm-g">
        <div class="own-col">${card('srv', 'Сервер и база', S)}${card('mem', 'Память этого компьютера', M)}</div>
        ${C.map(({ c, D, L }) => card('c-' + c.id, `${c.name} — данные`, L, kpi(D) + (D && D.hist && D.hist.length ? `<div class="own-h"><div class="mu" style="margin:10px 0 4px">Последние действия</div>${D.hist.slice(0, 6).map((h) => `<div><span class="mu">${fdt(h.at)}</span> · <b>${esc(h.a || '')}</b> ${esc(String(h.d || '').slice(0, 120))} <span class="mu">— ${esc(h.u || '')}</span></div>`).join('')}</div>` : ''))).join('')}
      </div>
      <div class="card own-users"><h4>Пользователи и доступ</h4>
        <div class="mu" style="margin-bottom:8px">Вы — <b>владелец</b> (${esc(me)}): выше администратора, всё видите и меняете. Кто владелец, другие не видят.</div>
        <table class="own-t"><thead><tr><th>Почта</th><th>Роль</th>${CAMPS.map((c) => `<th>${c.name}</th>`).join('')}<th>Последний вход</th><th>Создан</th><th></th></tr></thead><tbody>
        ${users.map((u) => { const r = roles[u.e] || {}, adm = A.some((a) => a.id === u.e); return `<tr><td>${esc(u.e)}</td><td>${u.e === me ? '<b>владелец</b>' : adm ? 'администратор' : Object.keys(r).length ? 'пользователь' : '<span class="mu">нет в списках</span>'}</td>${CAMPS.map((c) => `<td>${adm || u.e === me ? '<span class="mu">всё</span>' : esc(RN[r[c.id]] || r[c.id] || '—')}</td>`).join('')}<td>${u.last ? fdt(u.last) + ' <span class="mu">(' + ago(u.last) + ')</span>' : '—'}</td><td>${u.created ? fdt(u.created).slice(0, 10) : '—'}</td><td>${st ? `<button class="b s g" onclick="ownPw('${qa(u.e)}')">Сменить пароль</button>` : ''}</td></tr>`; }).join('')}
        </tbody></table>
        ${st ? '' : '<div class="mu" style="margin-top:6px">Аккаунты и время входа появятся после supabase/owner.sql (функция owner_stats).</div>'}
        <h4 style="margin-top:16px">Администраторы</h4>
        ${O.adm && O.adm.err ? `<div class="mu">${O.adm.err === 'NOTABLE' ? 'Таблицы admins нет — выполните supabase/admin_role.sql' : esc(O.adm.err)}</div>` : `<div class="lst">${A.map((a) => `<div class="it"><div style="flex:1"><b>${esc((a.data && a.data.name) || a.id)}</b><div class="mu">${esc(a.id)}</div></div><button class="b s g" onclick="ownAdmDel('${qa(a.id)}')">Снять</button></div>`).join('') || '<div class="mu">Администраторов нет</div>'}</div>
        <button class="b s" style="margin-top:8px" onclick="ownAdmAdd()">+ Администратор</button>`}
      </div>
      <div class="card own-errs"><h4>Ошибки со всех компьютеров ${E.length ? `<button class="b s g" style="margin-left:auto" onclick="ownErrClear()">Очистить</button>` : ''}</h4>
        ${O.errs && O.errs.err ? `<div class="mu">${O.errs.err === 'NOTABLE' ? 'Журнала нет — выполните supabase/owner.sql (таблица errlog).' : esc(O.errs.err)}</div>`
          : E.length ? `<div class="own-scroll"><table class="own-t"><thead><tr><th>Когда</th><th>Кто</th><th>Городок</th><th>Где</th><th>Ошибка</th></tr></thead><tbody>${E.slice(0, 200).map((x) => `<tr><td style="white-space:nowrap">${fdt(x.at)}</td><td>${esc(x.email)}</td><td>${esc(x.camp || '')}</td><td>${esc(x.page || '')}</td><td>${x.kind === 'sync' ? '<span class="mu">[синхр.]</span> ' : ''}${esc(x.msg)}${x.n > 1 ? ` <span class="mu">×${x.n}</span>` : ''}${x.src ? `<div class="mu">${esc(x.src)}</div>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="mu">Ошибок не было</div>'}
      </div>`;
  }

  // ───── вход ─────
  function showLogin(msg) {
    $('#main').innerHTML = `<form class="card own-login" onsubmit="event.preventDefault();ownLogin()">
      <h4>Кабинет владельца</h4><div class="mu" style="margin-bottom:10px">Вход только для владельца системы.</div>
      <label class="lg-f"><span>Почта</span><input id="ow-e" type="email" autocomplete="username" required></label>
      <label class="lg-f"><span>Пароль</span><input id="ow-p" type="password" autocomplete="current-password" required></label>
      <button class="b p" type="submit" style="margin-top:10px">Войти</button><div id="ow-m" class="mu" style="margin-top:8px;color:var(--rd)">${esc(msg || '')}</div></form>`;
  }
  window.ownLogin = async () => {
    const e = $('#ow-e').value.trim().toLowerCase(), p = $('#ow-p').value;
    $('#ow-m').textContent = 'Вход…';
    try { const { data, error } = await timeout(sb.auth.signInWithPassword({ email: e, password: p }), 20000); if (error) throw error; await signedIn(data.user.email); }
    catch (er) { $('#ow-m').textContent = /invalid/i.test(er.message || '') ? 'Неверная почта или пароль' : er.message || 'Ошибка входа'; }
  };
  let timer = null;
  async function signedIn(email) {
    me = String(email || '').trim().toLowerCase();
    $('#ow-who').innerHTML = `${esc(me)} · <a href="#" onclick="ownLogout();return false">выйти</a>`;
    let ok = false;
    try { const { data, error } = await sb.from('owner').select('id').eq('id', me); ok = !error && (data || []).some((r) => String(r.id).toLowerCase() === me); } catch (e) {}
    if (!ok) { $('#main').innerHTML = `<div class="card own-deny"><h4>Нет доступа</h4><div class="mu">Этот кабинет — только для владельца системы. Вы вошли как ${esc(me)}.</div><button class="b" style="margin-top:10px" onclick="ownLogout()">Выйти</button></div>`; return; }
    document.body.classList.add('own-in');
    await run();
    clearInterval(timer); timer = setInterval(() => { if (O.auto && !document.hidden) run(); }, 120000);
  }
  async function start(client, email) {
    sb = client || (window.supabase && window.supabase.createClient(SB_URL, SB_KEY, { auth: { lock: async (n, t, fn) => fn() } }));
    if (!sb) { $('#main').innerHTML = '<div class="card">Не загрузилась библиотека Supabase — проверьте интернет.</div>'; return; }
    if (email !== undefined) return email ? signedIn(email) : showLogin();
    let s = null; try { ({ data: { session: s } } = await timeout(sb.auth.getSession(), 10000)); } catch (e) {}
    if (s && s.user) signedIn(s.user.email); else showLogin();
  }
  window.__own = { start, campChecks, srvChecks, run, draw };
  document.addEventListener('DOMContentLoaded', () => { if (!window.__SB_NO_START) start(); });
})();
