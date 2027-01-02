// owner.js — кабинет разработчика (owner.html). Отдельная страница, в меню системы её нет.
// Открывается только разработчику (таблица owner, supabase/owner.sql): остальным — «Нет доступа».
// Что видно: сервер и база (время ответа, realtime, размер базы, подключения, таблицы всех городков),
// данные трёх городков (переполненные комнаты, двойное проживание, неверные даты, дубли, просроченные брони…),
// пользователи и администраторы, ошибки со всех компьютеров (errlog), резервные копии, память этого браузера.
// Исправления — прямо отсюда (с подтверждением и записью в историю городка) или ссылкой «Открыть в системе».
(function () {
  const BASE = ((document.currentScript && document.currentScript.src) || '').replace(/[^/?#]*([?#].*)?$/, '');   // папка сайта: lib/ лежит там же
  const SB_URL = 'https://icvivxzjqegkmyblohxm.supabase.co';
  const SB_KEY = 'sb_publishable_TNIXU5f0j7TTGeeYAjbopQ_55Rt2mq_';
  const CAMPS = [
    { id: 'turan', name: 'Turan', prefix: '', ls: 'turan3' },
    { id: 'permanent', name: 'Permanent', prefix: 'permanent_', ls: 'permanent3' },
    { id: 'kerege', name: 'Kerege', prefix: 'kerege_', ls: 'kerege3' },
  ];
  const TABLES = ['rooms', 'people', 'assign', 'book', 'enc', 'kv', 'comments', 'hist', 'keys', 'inv'];   // keys — журнал ключей (supabase/keys.sql), inv — инвентаризация ключей (supabase/v104.sql)
  const DB_LIM = 500 * 1024 * 1024;              // бесплатный тариф Supabase — 500 МБ базы
  // localStorage: Chrome и Edge дают 10 МБ на адрес сайта (5 млн символов по 2 байта; считаем так же — (ключ + значение) × 2).
  // Туран, Перманент и Кереге — один адрес, место общее. База городков теперь в IndexedDB (camp.js → CAMP_STORE)
  const LS_LIM = 10 * 1024 * 1024;
  let sb = null, me = '';
  const O = (window.OWN = { busy: false, at: '', err: '', srv: null, camps: {}, errs: null, bk: null, stats: null, mem: null, auto: true, open: {}, tab: 'ov', pings: [], sv: null, notice: null,
    dv: { camp: 'turan', t: 'people', q: '', n: 200 }, av: { camp: '', u: '', q: '', n: 200 } });

  // ───── мелочи ─────
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const qa = (s) => encodeURIComponent(String(s)).replace(/'/g, '%27');
  const iso = (d) => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const fB = (n) => (n == null ? '—' : n < 1024 ? n + ' Б' : n < 1048576 ? (n / 1024).toFixed(1) + ' КБ' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' МБ' : (n / 1073741824).toFixed(2) + ' ГБ');
  const fdy = (s) => (s && DT.test(s) ? s.split('-').reverse().join('.') : esc(s || '—'));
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
  // то же, что uiRoleW и uiHistW в ui.js (кабинет его не подключает): база и старые записи истории называют роль «владелец»,
  // показываем «разработчик»; сами записи не меняются
  const roleW = (s) => String(s == null ? '' : s).replace(/(в)ладел(?:ец|ьц(ем|а|у))/gi, (m, v, e) => (v === 'В' ? 'Р' : 'р') + 'азработчик' + (e === 'ем' ? 'ом' : e || ''));
  const HIST_ROLE = /^(Пароль|Вход по телефону|Отчёты (за|раз)морожены|Входы завершены)$/;
  const histW = (h) => (/^Кабинет владельца/.test(h.a || '') ? { ...h, a: roleW(h.a) } : HIST_ROLE.test(h.a || '') && /владел/i.test(h.d || '') ? { ...h, d: roleW(h.d) } : h);
  function toast(t) { const el = $('#toast'); if (!el) return; el.textContent = roleW(t); el.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (el.style.display = 'none'), 3500); }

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
        let rows = null;
        try { const r = await sb.from(n).select('id', { count: 'exact', head: true }); rows = r.count != null ? r.count : (r.data || []).length; } catch (e) {}
        S.tables[n] = { ok: true, last: data && data[0] ? data[0].updated_at : '', rows };
      } catch (e) { S.tables[n] = { ok: false, err: missingT(e) ? 'нет таблицы' : e.message || 'ошибка' }; }
    })));
    try { const { data, error } = await sb.rpc('owner_stats'); if (error) throw error; O.stats = data; }
    catch (e) { O.stats = { err: missingF(e) ? 'NOFN' : e.message }; }
    return S;
  }

  // ───── данные городков ─────
  async function loadCamp(c) {
    const D = { ok: true, err: '', rooms: {}, people: [], left: [], assign: [], book: [], enc: [], comments: [], kv: {}, hist: [] };
    try {
      const [R, P, A, B] = await Promise.all(['rooms', 'people', 'assign', 'book'].map((t) => fetchAll(c.prefix + t)));
      R.forEach((r) => { if (r.data) D.rooms[r.id] = r.data; });
      // выселенные (архив 10 дней) лежат в той же таблице с отметкой gone — это не жильцы
      P.map((r) => r.data).filter(Boolean).forEach((p) => (p.gone ? D.left : D.people).push(p));
      D.assign = A.map((r) => r.data).filter(Boolean);
      D.book = B.map((r) => r.data).filter(Boolean);
    } catch (e) { D.ok = false; D.err = missingT(e) ? 'таблицы городка не созданы' : e.message || 'ошибка'; return D; }
    const opt = async (t) => { try { return (await fetchAll(c.prefix + t)).map((r) => r.data).filter(Boolean); } catch (e) { return []; } };
    [D.enc, D.comments] = await Promise.all([opt('enc'), opt('comments')]);
    try {
      const { data } = await sb.from(c.prefix + 'kv').select('id,data,updated_at').order('id').range(0, 999);
      (data || []).forEach((r) => { if (!String(r.id).startsWith('~act:') || r.id === '~act:m') D.kv[r.id] = { v: r.data && r.data.v, at: r.updated_at }; });
    } catch (e) {}
    try {
      const { data } = await sb.from(c.prefix + 'hist').select('id,data').order('updated_at', { ascending: false }).range(0, 999);
      D.hist = (data || []).map((r) => r.data).filter((h) => h && h.id);
    } catch (e) {}
    if (!D.hist.length && D.kv.hist && Array.isArray(D.kv.hist.v)) D.hist = D.kv.hist.v.slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
    D.hist = D.hist.map(histW);
    D.today = (D.kv.repDay && D.kv.repDay.v && D.kv.repDay.v.d) || iso(new Date());
    return D;
  }

  // проверки одного городка → [{lv, t, d, L: [{html, fix}]}]
  function campChecks(c, D, allEmp) {
    const out = [], add = (lv, t, d, L, fix) => out.push({ lv, t, d, L: L || [], fix: fix || [] });
    if (!D.ok) return add('bad', 'Данные городка не загрузились', D.err), out;
    const today = D.today;
    const R = D.rooms, P = D.people, nR = Object.keys(R).length;
    const pp = (p, fixes) => ({ html: `<b>${esc(kd(p.key))}</b> · ${esc(nm(p) || '(без имени)')}${p.emp ? ' · таб. ' + esc(p.emp) : ''}${p.comp ? ' · ' + esc(p.comp) : ''} · ${p.in ? fdy(p.in) : '?'} → ${p.out ? fdy(p.out) : '?'}`, fix: fixes || [] });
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
    // дубли записей — по тем же правилам, что «Данные → Дубли» на сайте
    const DK = { people: (p) => p.key + '|' + nm(p).toLowerCase(), assign: (a) => a.key + '|' + nm(a).toLowerCase() + '|' + (a.shift || ''), book: (b) => b.key + '|' + nm(b).toLowerCase() + '|' + b.from + '|' + b.to };
    const DN = { people: 'жильцы', assign: 'закрепления', book: 'брони' };
    const dup = []; for (const t in DK) { const seen = new Map(); (D[t] || []).forEach((x) => { if (company(x)) return; const k = DK[t](x); if (seen.has(k)) dup.push([t, seen.get(k), x]); else seen.set(k, x); }); }
    if (dup.length) add('warn', 'Дубли записей: ' + dup.length, 'Одна и та же запись дважды (жильцы — комната и ФИО; закрепления — ещё и вахта; брони — ещё и даты)', dup.map(([t, a, x]) => ({ html: `<span class="mu">${DN[t]}</span> · <b>${esc(kd(x.key))}</b> · ${esc(nm(x))}${x.emp ? ' · таб. ' + esc(x.emp) : ''}`, fix: [del(x, t)] })));
    else add('ok', 'Дублей нет');
    // даты (как на сайте: формат ГГГГ-ММ-ДД, выезд не раньше заезда)
    const bad = P.filter((p) => (p.in && !DT.test(p.in)) || (p.out && !DT.test(p.out)) || (p.out && p.in && DT.test(p.in) && DT.test(p.out) && p.out < p.in));
    if (bad.length) add('warn', 'Неверные даты у жильцов: ' + bad.length, 'Неверный формат или выезд раньше заезда', bad.map((p) => pp(p, [ed(p)])));
    else add('ok', 'Даты жильцов в порядке');
    const noIn = P.filter((p) => !p.in);
    if (noIn.length) add('warn', 'Без даты заезда: ' + noIn.length, '', noIn.slice(0, 300).map((p) => pp(p, [ed(p)])));
    const noOut = P.filter((p) => !p.out);
    if (noOut.length) add('ok', 'Без даты выезда: ' + noOut.length, 'Срок проживания не указан', noOut.slice(0, 300).map((p) => pp(p, [ed(p)])));
    const late = P.filter((p) => p.out && DT.test(p.out) && p.out < today);
    if (late.length) add('warn', 'Не выселены вовремя: ' + late.length, 'Дата выезда раньше рабочего дня ' + fdy(today), late.slice(0, 300).map((p) => pp(p, [ed(p)])));
    else add('ok', 'Просроченных выездов нет');
    const noName = P.filter((p) => !nm(p));
    if (noName.length) add('warn', 'Жильцы без имени: ' + noName.length, '', noName.map((p) => pp(p, [del(p)])));
    // Enclosement: прошлые дни не отмечены
    const encOld = (D.enc || []).filter((e) => !e.del && !(e.vg && e.vg !== c.id) && e.date && e.date < today && !e.done);
    if (encOld.length) add('warn', 'Enclosement: не отмечены за прошлые дни: ' + encOld.length, 'Прибытия / отправления прошлых дней без отметки «приехал / уехал»', encOld.slice(0, 300).map((e) => ({ html: `${fdy(e.date)} · ${e.type === 'in' ? 'прибытие' : 'отправление'} · <b>${esc(nm(e))}</b>${e.emp ? ' · таб. ' + esc(e.emp) : ''}${e.comp ? ' · ' + esc(e.comp) : ''}` })));
    // комнаты не готовы, открытые комментарии
    const ST = { clean: 'уборка', repair: 'ремонт', broken: 'неисправно' };
    const nr = Object.values(R).filter((r) => r.st && ST[r.st.s]);
    if (nr.length) add('ok', 'Комнаты не готовы к заселению: ' + nr.length, Object.entries(nr.reduce((o, r) => ((o[ST[r.st.s]] = (o[ST[r.st.s]] || 0) + 1), o), {})).map(([k, v]) => k + ' ' + v).join(', '), nr.map((r) => ({ html: `<b>${esc(kd(r.key))}</b> · ${ST[r.st.s]}${r.st.r ? ' — ' + esc(r.st.r) : ''}${r.st.u ? ' <span class="mu">(' + esc(r.st.u) + ', ' + fdt(r.st.at) + ')</span>' : ''}` })));
    const cmOpen = (D.comments || []).filter((x) => !x.done);
    if (cmOpen.length) add('ok', 'Открытые комментарии к комнатам: ' + cmOpen.length, '', cmOpen.map((x) => ({ html: `<b>${esc(kd(x.key))}</b> · ${esc(x.text)} <span class="mu">— ${esc(x.by || '')}, ${fdt(x.at)}</span>` })));
    // брони
    const B = D.book;
    const bLate = B.filter((b) => b.from && DT.test(b.from) && days(b.from, today) >= 2);
    if (bLate.length) add('warn', 'Просроченные брони: ' + bLate.length, 'Заезд прошёл 2+ дня назад, а бронь висит', bLate.map((b) => ({ html: `<b>${esc(kd(b.key))}</b> · ${esc(nm(b) || b.comp || 'бронь')} · ${fdy(b.from)} → ${b.to ? fdy(b.to) : '?'}`, fix: [del(b, 'book')] })));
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
    if (frozen()) add('ok', 'Рабочий день: ' + fdy(today) + ' (отчёты заморожены — по календарю)');
    else if (lag > 1) add('warn', 'Отчёт дня не закрывают ' + lag + ' дн.', 'Рабочий день городка — ' + fdy(today) + '. Его закрывают кнопкой «Закрыть отчёт» на дашборде.');
    else add('ok', 'Рабочий день: ' + fdy(today));
    const imp = D.hist.find((h) => /^Импорт ADR/i.test(h.a || ''));
    if (nR && imp) { const n = days(imp.at.slice(0, 10), iso(new Date())); add(n > 7 ? 'warn' : 'ok', 'Последний импорт ADR: ' + ago(imp.at), esc(String(imp.d || '').slice(0, 140)) + ' — ' + esc(imp.u || '')); }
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
  // копии баз городков на этом компьютере (IndexedDB 'adr-store'): ключ → размер
  function idbSizes() {
    return new Promise((res) => {
      let rq;
      try { rq = indexedDB.open('adr-store', 1); } catch (e) { return res({ err: e.message || String(e) }); }
      rq.onupgradeneeded = () => { if (!rq.result.objectStoreNames.contains('kv')) rq.result.createObjectStore('kv'); };
      rq.onerror = () => res({ err: (rq.error && rq.error.message) || 'нет доступа' });
      rq.onsuccess = () => {
        const db = rq.result, out = { keys: [], total: 0 }, t = db.transaction('kv', 'readonly'), c = t.objectStore('kv').openCursor();
        c.onsuccess = () => { const cur = c.result; if (!cur) return; const b = (String(cur.key).length + String(cur.value || '').length) * 2; out.total += b; out.keys.push([String(cur.key), b]); cur.continue(); };
        t.oncomplete = () => { db.close(); out.keys.sort((a, b) => b[1] - a[1]); res(out); };
        t.onerror = () => { db.close(); res({ err: (t.error && t.error.message) || 'ошибка чтения' }); };
      };
    });
  }
  async function loadMem() {
    const M = { keys: [], total: 0, est: null, heap: null };
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i), v = localStorage.getItem(k) || ''; const b = (k.length + v.length) * 2; M.total += b; M.keys.push([k, b]); } } catch (e) {}
    M.keys.sort((a, b) => b[1] - a[1]);
    try { if (navigator.storage && navigator.storage.estimate) M.est = await navigator.storage.estimate(); } catch (e) {}
    M.idb = await idbSizes();
    if (performance.memory) M.heap = { used: performance.memory.usedJSHeapSize, lim: performance.memory.jsHeapSizeLimit };
    return M;
  }

  // ───── загрузка всего ─────
  // сервер изнутри (supabase/owner.sql → owner_server): база, таблицы, индексы, запросы, подключения, сеансы входа
  async function loadSv() {
    try { const { data, error } = await sb.rpc('owner_server'); if (error) throw error; return data || {}; }
    catch (e) { return { err: missingF(e) ? 'NOFN' : roleW(e.message) || 'ошибка' }; }
  }
  async function loadSys(id) {
    try { const { data, error } = await sb.from('sys').select('id,data,updated_at').eq('id', id); if (error) throw error; return { v: (data && data[0] && data[0].data) || null }; }
    catch (e) { return { err: missingT(e) ? 'NOTABLE' : e.message }; }
  }
  const loadNotice = () => loadSys('notice'), loadFreeze = () => loadSys('freeze');
  const frozen = () => !!(O.freeze && O.freeze.v && O.freeze.v.on);
  function opDay(D) {
    const r = D.kv.repDay && D.kv.repDay.v, f = O.freeze && O.freeze.v, cal = iso(new Date());
    if (f && f.on) return cal;
    if (f && f.d && !(r && r.d && r.d >= f.d)) return f.d > cal ? cal : f.d;
    return (r && r.d) || cal;
  }
  async function run() {
    if (O.busy) return; O.busy = true; O.err = ''; draw();
    try {
      const [srv, errs, bk, adm, mem, sv, notice, night, freeze, ...cs] = await Promise.all([loadSrv(), loadErrs(), loadBk(), loadAdm(), loadMem(), loadSv(), loadNotice(), loadNight(), loadFreeze(), ...CAMPS.map(loadCamp)]);
      Object.assign(O, { srv, errs, bk, adm, mem, sv, notice, night, freeze });
      cs.forEach((D) => { if (D && D.kv) D.today = opDay(D); });   // рабочий день — с учётом заморозки (как на сайтах, ui.js uiOpDay)
      if (srv.ping != null) { O.pings.push({ at: new Date().toISOString(), ms: srv.ping }); O.pings = O.pings.slice(-40); } CAMPS.forEach((c, i) => (O.camps[c.id] = cs[i]));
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
    if (miss.length) add(miss.some(([n]) => /(^|_)(rooms|people|assign|book|kv)$/.test(n)) ? 'bad' : 'warn', 'Таблицы недоступны: ' + miss.length, 'Выполните нужные файлы из папки supabase/ в SQL Editor' + (miss.some(([n]) => /(^|_)keys$/.test(n)) ? ' (журнал ключей — supabase/keys.sql)' : ''), miss.map(([n, x]) => ({ html: `<b>${esc(n)}</b> — ${esc(x.err)}` })));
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
    // заморозка отчётов — напоминание на «Обзоре»
    const FV = O.freeze && O.freeze.v;
    if (FV && FV.on) add('warn', 'Отчёты заморожены с ' + fdt(FV.at), 'Закрытие отчёта и выгрузка отчётов недоступны во всех городках. Разморозить — «Управление» → «Заморозка отчётов»', [], []);
    // ночная копия вне Supabase (GitHub): не было удачной больше суток — видно на «Обзоре»
    const N = O.night;
    if (N && !N.err) {
      const ok = (N.runs || []).find((x) => x.conclusion === 'success'), last = (N.runs || [])[0];
      if (!ok) add('warn', 'Ночной копии базы ещё нет', 'Добавьте секреты SUPABASE_DB_URL и BACKUP_PASS в GitHub (README → «Ночная копия») и запустите её вручную', [], []);
      else if (Date.now() - Date.parse(ok.created_at) > 36 * 3600e3) add('bad', 'Ночная копия базы не делалась больше суток', 'Последняя удачная: ' + fdt(ok.created_at) + (last && last.conclusion !== 'success' ? ' · последний запуск с ошибкой' : ''));
      else add('ok', 'Ночная копия базы: ' + fdt(ok.created_at), 'Хранится в GitHub (зашифрована), 30 дней');
    }
    const B = O.bk;
    if (B && B.err === 'NOTABLE') add('warn', 'Резервных копий нет', 'Выполните supabase/backups.sql');
    else if (B && B.L && !frozen()) CAMPS.forEach((c) => {
      const L = B.L.filter((x) => x.camp === c.id), d = L[0] && L[0].day;
      if (!d) add('warn', `${c.name}: резервных копий нет`, 'Копия сохраняется при «Закрыть отчёт» на дашборде');
      else { const n = days(d, iso(new Date())); add(n > 3 ? 'warn' : 'ok', `${c.name}: последняя копия ${d}`, n > 3 ? 'Отчёт не закрывали ' + n + ' дн. — свежей копии нет' : 'Копий: ' + L.length + ', всего ' + fB(L.reduce((s, x) => s + (x.size || 0), 0))); }
    });
    const V = O.sv;
    if (!V || V.err) add('warn', 'Сервер изнутри недоступен', V && V.err === 'NOFN' ? 'Выполните заново supabase/owner.sql (функция owner_server) — появятся таблицы, индексы, запросы, подключения, сеансы входа' : esc(V && V.err));
    else {
      const TT = V.tables || [];
      const noRls = TT.filter((t) => !t.rls);
      if (noRls.length) add('bad', 'Таблицы без защиты (RLS выключен): ' + noRls.length, 'Любой, у кого есть ключ сайта, может читать и менять их. Включите RLS в Supabase → Table Editor.', noRls.map((t) => ({ html: `<b>${esc(t.t)}</b>` })));
      else add('ok', 'Защита строк (RLS) включена на всех таблицах: ' + TT.length);
      const need = /^(permanent_|kerege_)?(rooms|people|assign|book|enc|kv|comments|hist)$|^(msgs|rates)$/;
      const noRt = TT.filter((t) => need.test(t.t) && !t.rt);
      if (noRt.length) add('warn', 'Не подключены к обновлениям в реальном времени: ' + noRt.length, 'Изменения этих таблиц другие компьютеры увидят только после перезагрузки', noRt.map((t) => ({ html: `<b>${esc(t.t)}</b>` })));
      const dead = TT.filter((t) => t.dead > 1000 && t.dead > (t.live || 0) * 0.2);
      if (dead.length) add('warn', 'Много «мёртвых» строк: ' + dead.length, 'Таблицы разрастаются — Supabase чистит их сам (autovacuum), если долго не чистит — выполните VACUUM', dead.map((t) => ({ html: `<b>${esc(t.t)}</b> · живых ${t.live}, мёртвых ${t.dead}` })));
      const ds = V.dbstat || {}, hit = ds.blks_hit + ds.blks_read ? Math.round((ds.blks_hit / (ds.blks_hit + ds.blks_read)) * 1000) / 10 : null;
      if (hit != null) add(hit < 95 ? 'warn' : 'ok', `Данные из памяти сервера (кэш): ${hit}%`, hit < 95 ? 'Сервер часто читает с диска — базе не хватает памяти' : 'Почти всё читается из оперативной памяти');
      if (ds.deadlocks) add('warn', 'Взаимные блокировки (deadlock): ' + ds.deadlocks, 'С момента сброса статистики');
      const A = (V.activity || []).filter((a) => a.state && a.state !== 'idle' && a.since);
      const long = A.filter((a) => Date.now() - Date.parse(a.since) > 60000 && /active|idle in transaction/.test(a.state));
      if (long.length) add('warn', 'Долгие запросы (больше минуты): ' + long.length, '', long.map((a) => ({ html: `${esc(a.state)} · ${ago(a.since)} · <span class="mu">${esc(a.q)}</span>` })));
      if (V.locks_wait) add('warn', 'Запросы ждут блокировку: ' + V.locks_wait);
      const db = V.db || {};
      if (db.xid_age > 1.2e9) add('bad', 'Возраст транзакций близко к пределу: ' + db.xid_age, 'Нужен VACUUM FREEZE — обратитесь в поддержку Supabase');
      if (db.start) add('ok', 'Сервер базы работает ' + upt(db.start), 'Запущен ' + fdt(db.start));
      const stg = (V.storage || []).reduce((s, b) => s + (+b.size || 0), 0);
      if ((V.storage || []).length) add(stg > 0.9 * 1073741824 ? 'bad' : stg > 0.7 * 1073741824 ? 'warn' : 'ok', `Хранилище файлов: ${fB(stg)} из 1 ГБ`);
    }
    return out;
  }
  const upt = (s) => { const m = Math.round((Date.now() - Date.parse(s)) / 6e4); return m < 60 ? m + ' мин' : m < 1440 ? Math.floor(m / 60) + ' ч ' + (m % 60) + ' мин' : Math.floor(m / 1440) + ' дн. ' + Math.floor((m % 1440) / 60) + ' ч'; };
  function memChecks() {
    const M = O.mem, out = [], add = (lv, t, d, L) => out.push({ lv, t, d, L: L || [], fix: [] });
    if (!M) return out;
    const pc = Math.round((M.total / LS_LIM) * 100);
    if (M.idb && M.idb.err) add('bad', 'Копии баз (IndexedDB): нет доступа', esc(M.idb.err) + ' — сайт работает в запасном режиме localStorage');
    else if (M.idb) add('ok', `Копии баз городков (IndexedDB): ${fB(M.idb.total)}`, M.idb.keys.length ? 'Крупнее всего: ' + M.idb.keys.slice(0, 3).map(([k, b]) => esc(k) + ' ' + fB(b)).join(', ') : 'пусто — сайты городков на этом компьютере ещё не открывали', M.idb.keys.slice(0, 30).map(([k, b]) => ({ html: `<b>${esc(k)}</b> · ${fB(b)}` })));
    add(pc > 92 ? 'bad' : pc > 80 ? 'warn' : 'ok', `Память браузера (localStorage): ${fB(M.total)} из ~10 МБ (${pc}%)`, 'Крупнее всего: ' + M.keys.slice(0, 3).map(([k, b]) => esc(k) + ' ' + fB(b)).join(', '), M.keys.slice(0, 30).map(([k, b]) => ({ html: `<b>${esc(k)}</b> · ${fB(b)}` })));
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
    await hist(c, 'Кабинет разработчика: удалена запись', `${T_NAME[t]} ${kd(x.key)} ${nm(x)}`);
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
    await hist(c, 'Кабинет разработчика: изменены даты', `${kd(x.key)} ${nm(x)}: ${x.in || '?'} → ${x.out || '?'} стало ${nx.in} → ${nx.out}`);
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
  // пароли меняет только разработчик (supabase/owner.sql → admin_set_password)
  window.ownPw = async (e) => {
    e = decodeURIComponent(e);
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789', g = [...crypto.getRandomValues(new Uint32Array(10))].map((x) => A[x % A.length]).join('');
    const pw = prompt(`Новый пароль для ${e} (не короче 8 символов). Перепишите его — потом посмотреть будет нельзя:`, g);
    if (pw == null) return;
    if (pw.trim().length < 8) return toast('Пароль — не короче 8 символов');
    const { error } = await sb.rpc('admin_set_password', { p_email: e, p_password: pw.trim() });
    if (error) return toast('Пароль не изменён: ' + (missingF(error) ? 'выполните supabase/admin_password.sql и owner.sql' : error.message));
    await hist(CAMPS[0], 'Пароль', `${e}: пароль изменён разработчиком`);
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
  // ───── вкладки ─────
  const TABS = [['ov', 'Обзор'], ['camps', 'Городки'], ['data', 'Данные'], ['act', 'Действия'], ['users', 'Пользователи'], ['errs', 'Ошибки'], ['srv', 'Сервер'], ['ctl', 'Управление']];
  window.ownTab = (t) => { O.tab = t; draw(); window.scrollTo(0, 0); };
  const CN = (id) => (CAMPS.find((c) => c.id === id) || {}).name || id;
  const ownCamp = (c, e) => !e.del && !(e.vg && e.vg !== c.id);
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const roleMap = () => { const R = {}; CAMPS.forEach((c) => { const v = O.camps[c.id] && O.camps[c.id].kv.roles && O.camps[c.id].kv.roles.v; Object.entries(v || {}).forEach(([e, u]) => { const x = (R[e] = R[e] || { name: '', c: {} }); x.c[c.id] = u.all ? 'all' : u.role || 'editor'; if (u.name && !x.name) x.name = u.name; }); }); return R; };
  const uName = (e, R) => (R[e] && R[e].name ? R[e].name : e);
  const top = (L, f, n = 10) => Object.entries(L.reduce((o, x) => { const k = f(x) || '—'; o[k] = (o[k] || 0) + 1; return o; }, {})).sort((a, b) => b[1] - a[1]).slice(0, n);
  const tbl = (head, rowsH, cls = '') => `<div class="own-scroll ${cls}"><table class="own-t"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rowsH}</tbody></table></div>`;

  function campStat(c, D) {
    const R = Object.values(D.rooms), P = D.people, nR = R.length, places = nR * 2, T = D.today;
    const third = P.filter((p) => p.third).length, live = P.length - third;
    const E = (D.enc || []).filter((e) => ownCamp(c, e) && e.date === T), ein = E.filter((e) => e.type === 'in'), eout = E.filter((e) => e.type === 'out');
    return { nR, places, live, third, free: Math.max(0, places - live), load: pct(live, places), left: D.left.length,
      book: D.book.filter((b) => !b.co).length, cobook: D.book.filter((b) => b.co).length, assign: D.assign.length,
      ein: ein.length, einD: ein.filter((e) => e.done).length, eout: eout.length, eoutD: eout.filter((e) => e.done).length,
      outT: P.filter((p) => p.out === T).length, inT: P.filter((p) => p.in === T).length, cm: (D.comments || []).filter((x) => !x.done).length,
      nr: R.filter((r) => r.st && r.st.s).length, empty: R.filter((r) => !P.some((p) => p.key === r.key)).length };
  }
  const kpiRow = (L) => `<div class="own-kpi">${L.map(([t, v, s]) => `<div><span>${t}</span><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`).join('')}</div>`;

  function vOv(S, M, EL, C, all) {
    const T = CAMPS.map((c) => O.camps[c.id] && O.camps[c.id].ok ? campStat(c, O.camps[c.id]) : null).filter(Boolean);
    const sum = (k) => T.reduce((s, x) => s + x[k], 0);
    const H = CAMPS.flatMap((c) => (O.camps[c.id] && O.camps[c.id].hist) || []), d0 = iso(new Date());
    const act = H.filter((h) => String(h.at).slice(0, 10) === d0), users = new Set(act.map((h) => h.u).filter(Boolean));
    return kpiRow([['Проживают', sum('live'), 'из ' + sum('places') + ' мест · ' + pct(sum('live'), sum('places')) + '%'], ['Свободно мест', sum('free'), 'пустых комнат ' + sum('empty')], ['Заезд сегодня', sum('ein'), 'Enclosement · отмечено ' + sum('einD')], ['Выезд сегодня', sum('eout'), 'Enclosement · отмечено ' + sum('eoutD')], ['Брони', sum('book'), sum('cobook') ? 'и на компании ' + sum('cobook') : ''], ['Выселены (10 дн.)', sum('left'), ''], ['Действий сегодня', act.length, 'пользователей ' + users.size], ['Ошибок за сутки', EL.n, '']])
      + `<div class="adm-g">
        <div class="own-col">${card('srv', 'Сервер и база', S)}${card('mem', 'Память этого компьютера', M)}${card('err', 'Ошибки', EL.L)}</div>
        ${C.map(({ c, D, L }) => card('c-' + c.id, `${c.name} — данные`, L, D && D.ok ? (() => { const x = campStat(c, D); return `<div class="adm-k"><div>Проживают<b>${x.live} / ${x.places}</b></div><div>Загрузка<b>${x.load}%</b></div><div>Свободно<b>${x.free}</b></div></div><div class="mu" style="font-size:12px">Рабочий день ${fdy(D.today)} · заезд ${x.ein} · выезд ${x.eout} · брони ${x.book} · закреплений ${x.assign}${x.third ? ' · третьих ' + x.third : ''}</div>`; })() : '')).join('')}
      </div>`;
  }

  function vCamps() {
    return CAMPS.map((c) => {
      const D = O.camps[c.id];
      if (!D || !D.ok) return `<div class="card"><h4>${c.name}</h4><div class="mu">${esc((D && D.err) || 'нет данных')}</div></div>`;
      const x = campStat(c, D), P = D.people, R = Object.values(D.rooms);
      if (!R.length && !P.length) return `<div class="card own-camp own-camp-${c.id}"><h4>${c.name}</h4><div class="mu">ADR ещё не загружен — комнат и жильцов нет.${D.book.length || D.assign.length ? ` Брони: ${D.book.length}, закреплений: ${D.assign.length}.` : ''}</div></div>`;
      const blocks = {}; R.forEach((r) => { const b = (blocks[r.b || '—'] = blocks[r.b || '—'] || { rooms: 0, live: 0, over: 0, nr: 0, empty: 0 }); b.rooms++; const n = P.filter((p) => p.key === r.key && !p.third).length; b.live += n; if (n > 2) b.over++; if (!n) b.empty++; if (r.st && r.st.s) b.nr++; });
      const bl = Object.entries(blocks).sort((a, b) => a[0].localeCompare(b[0], 'ru', { numeric: true }));
      const T = D.today, enc = (D.enc || []).filter((e) => ownCamp(c, e) && e.date === T);
      const soon = P.filter((p) => p.out && p.out >= T && p.out <= addD(T, 2)).sort((a, b) => a.out.localeCompare(b.out));
      return `<div class="card own-camp own-camp-${c.id}"><h4>${c.name} <span class="mu" style="font-weight:400">· рабочий день ${fdy(T)}</span></h4>
        ${kpiRow([['Комнат', x.nR, 'пустых ' + x.empty + (x.nr ? ' · не готовы ' + x.nr : '')], ['Мест', x.places, ''], ['Проживают', x.live, x.third ? '+ третьих ' + x.third : ''], ['Свободно', x.free, x.load + '% загрузка'], ['Заехали сегодня', x.inT, 'по дате заезда'], ['Выезд сегодня', x.outT, 'по дате выезда'], ['Enclosement', x.ein + ' / ' + x.eout, 'прибытие / отправление · отмечено ' + x.einD + ' / ' + x.eoutD], ['Брони', x.book, x.cobook ? 'на компании ' + x.cobook : ''], ['Закреплений', x.assign, ''], ['Выселены', x.left, 'за 10 дней'], ['Комментарии', x.cm, 'открытых']])}
        <div class="own-3">
          <div><div class="own-st">По блокам</div>${tbl(['Блок', 'Комнат', 'Мест', 'Живут', 'Своб.', 'Загр.', 'Пустых', 'Перепол.', 'Не готовы'], bl.map(([b, v]) => `<tr><td><b>${esc(b)}</b></td><td>${v.rooms}</td><td>${v.rooms * 2}</td><td>${v.live}</td><td>${Math.max(0, v.rooms * 2 - v.live)}</td><td>${pct(v.live, v.rooms * 2)}%</td><td>${v.empty}</td><td${v.over ? ' class="bad"' : ''}>${v.over || ''}</td><td>${v.nr || ''}</td></tr>`).join(''))}</div>
          <div><div class="own-st">Компании (проживают)</div>${tbl(['Компания', 'Чел.'], top(P, (p) => p.comp, 15).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join(''))}
            <div class="own-st">Департаменты</div>${tbl(['Департамент', 'Чел.'], top(P, (p) => p.dept, 15).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join(''))}</div>
          <div><div class="own-st">Выезд в ближайшие 3 дня: ${soon.length}</div>${tbl(['Дата', 'Комната', 'ФИО'], soon.slice(0, 100).map((p) => `<tr><td>${fdy(p.out)}</td><td>${esc(kd(p.key))}</td><td>${esc(nm(p))}</td></tr>`).join(''))}
            <div class="own-st">Enclosement сегодня: ${enc.length}</div>${tbl(['', 'ФИО', 'Отмечен'], enc.slice(0, 100).map((e) => `<tr><td>${e.type === 'in' ? 'приб.' : 'отпр.'}</td><td>${esc(nm(e))}</td><td>${e.done ? '✓' : '<span class="mu">нет</span>'}</td></tr>`).join(''))}</div>
        </div></div>`;
    }).join('');
  }
  const addD = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return iso(d); };

  // ── «Данные»: любая таблица любого городка, поиск, выгрузка в CSV ──
  const fD = (v) => (v && DT.test(v) ? v.split('-').reverse().join('.') : v || '');
  const DV = {
    people: ['Проживают', (D) => D.people, [['Комната', (x) => kd(x.key)], ['ФИО', nm], ['Таб. №', (x) => x.emp], ['Компания', (x) => x.comp], ['Департамент', (x) => x.dept], ['Вахта', (x) => x.shift], ['Д/Н', (x) => (x.wk === 'night' ? 'ночь' : x.wk === 'day' ? 'день' : '')], ['Заезд', (x) => fD(x.in)], ['Выезд', (x) => fD(x.out)], ['Комментарий', (x) => x.cmt || (x.third ? 'третий' : '')]]],
    left: ['Выселены (10 дней)', (D) => D.left, [['Комната', (x) => kd(x.key)], ['ФИО', nm], ['Таб. №', (x) => x.emp], ['Компания', (x) => x.comp], ['Заезд', (x) => fD(x.in)], ['Выезд (план)', (x) => fD(x.out)], ['Выселен', (x) => (x.gone ? fdt(x.gone) : '')]]],
    assign: ['Закрепления', (D) => D.assign, [['Комната', (x) => kd(x.key)], ['Вахта', (x) => x.shift], ['ФИО', nm], ['Таб. №', (x) => x.emp], ['Компания', (x) => x.comp], ['Департамент', (x) => x.dept]]],
    book: ['Брони', (D) => D.book, [['Комната', (x) => kd(x.key)], ['ФИО / компания', (x) => nm(x) || x.comp], ['С', (x) => fD(x.from)], ['По', (x) => fD(x.to)], ['На компанию', (x) => (x.co ? 'да' : '')], ['Кто', (x) => x.by || x.u || '']]],
    enc: ['Enclosement', (D) => D.enc.filter((e) => !e.del), [['Дата', (x) => fD(x.date)], ['Тип', (x) => (x.type === 'in' ? 'прибытие' : 'отправление')], ['Время', (x) => x.time], ['ФИО', nm], ['Таб. №', (x) => x.emp], ['Компания', (x) => x.comp], ['Комната', (x) => kd(x.key || '')], ['Отмечен', (x) => (x.done ? 'да' : '')], ['ВГ', (x) => x.vg || '']]],
    rooms: ['Комнаты', (D) => Object.values(D.rooms), [['Комната', (x) => kd(x.key)], ['Блок', (x) => x.b], ['Этаж', (x) => x.f], ['Департамент', (x) => x.dept], ['Состояние', (x) => (x.st && x.st.s ? { clean: 'уборка', repair: 'ремонт', broken: 'неисправно' }[x.st.s] + (x.st.r ? ' — ' + x.st.r : '') : '')]]],
    comments: ['Комментарии', (D) => D.comments, [['Комната', (x) => kd(x.key)], ['Текст', (x) => x.text], ['Кто', (x) => x.by], ['Когда', (x) => fdt(x.at)], ['Закрыт', (x) => (x.done ? 'да' : '')]]],
    hist: ['История', (D) => D.hist, [['Когда', (x) => fdt(x.at)], ['Кто', (x) => x.u], ['Действие', (x) => x.a], ['Подробно', (x) => String(x.d || '').slice(0, 300)]]],
    staff: ['Справочник', (D) => (D.kv.staff && Array.isArray(D.kv.staff.v) ? D.kv.staff.v : []), [['ФИО', (x) => [x.n, x.s].filter(Boolean).join(' ')], ['Таб. №', (x) => x.e], ['Компания', (x) => x.c], ['Департамент', (x) => x.d], ['Комната', (x) => kd(x.k || '')], ['ВГ', (x) => x.w || '']]],
  };
  function dvRows() {
    const v = O.dv, D = O.camps[v.camp], def = DV[v.t];
    if (!D || !D.ok) return { def, L: [] };
    const q = v.q.trim().toLowerCase();
    let L = def[1](D).map((x) => def[2].map(([, f]) => String(f(x) == null ? '' : f(x))));
    if (q) L = L.filter((r) => r.join(' ').toLowerCase().includes(q));
    if (v.t === 'people' || v.t === 'rooms' || v.t === 'assign') L.sort((a, b) => a[0].localeCompare(b[0], 'ru', { numeric: true }));
    return { def, L };
  }
  window.ownDvDraw = () => {
    const el = $('#own-dt'); if (!el) return;
    const { def, L } = dvRows();
    el.innerHTML = `<div class="mu" style="margin:6px 0">Найдено: <b>${L.length}</b>${L.length > O.dv.n ? ` · показаны первые ${O.dv.n} <button class="b s g" onclick="OWN.dv.n+=500;ownDvDraw()">Показать ещё</button>` : ''}</div>`
      + tbl(def[2].map(([h]) => h), L.slice(0, O.dv.n).map((r) => `<tr>${r.map((c, i) => `<td>${i === 0 ? '<b>' + esc(c) + '</b>' : esc(c)}</td>`).join('')}</tr>`).join(''), 'own-big');
  };
  window.ownDvCsv = () => {
    const { def, L } = dvRows(), q = (x) => '"' + String(x).replace(/"/g, '""') + '"';
    const csv = '﻿' + [def[2].map(([h]) => h), ...L].map((r) => r.map(q).join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `${O.dv.camp}_${O.dv.t}_${iso(new Date())}.csv`; a.click();
  };
  function vData() {
    const v = O.dv, D = O.camps[v.camp] || {};
    return `<div class="card own-data"><div class="own-bar">
      ${CAMPS.map((c) => `<button class="pill ${v.camp === c.id ? 'on' : ''}" onclick="OWN.dv.camp='${c.id}';OWN.dv.n=200;ownTab('data')">${c.name}</button>`).join('')}
      <span class="own-sep"></span>
      ${Object.entries(DV).map(([k, d]) => `<button class="pill ${v.t === k ? 'on' : ''}" onclick="OWN.dv.t='${k}';OWN.dv.n=200;ownTab('data')">${d[0]} <span class="mu">${D.ok ? d[1](D).length : ''}</span></button>`).join('')}</div>
      <div class="own-bar"><input id="own-q" placeholder="Поиск по любому полю: ФИО, таб. №, комната, компания…" value="${esc(v.q)}" oninput="OWN.dv.q=this.value;OWN.dv.n=200;ownDvDraw()">
      <button class="b" onclick="ownDvCsv()">Скачать CSV (Excel)</button></div><div id="own-dt"></div></div>`;
  }

  // ── «Действия»: история всех городков, по пользователям ──
  function actAll() { return CAMPS.flatMap((c) => ((O.camps[c.id] && O.camps[c.id].hist) || []).map((h) => ({ ...h, c: c.id }))).sort((a, b) => String(b.at).localeCompare(String(a.at))); }
  window.ownActDraw = () => {
    const el = $('#own-at'); if (!el) return;
    const v = O.av, q = v.q.trim().toLowerCase(), R = roleMap();
    const L = actAll().filter((h) => (!v.camp || h.c === v.camp) && (!v.u || h.u === v.u) && (!q || (h.a + ' ' + h.d + ' ' + h.u).toLowerCase().includes(q)));
    el.innerHTML = `<div class="mu" style="margin:6px 0">Событий: <b>${L.length}</b>${L.length > v.n ? ` · показаны ${v.n} <button class="b s g" onclick="OWN.av.n+=500;ownActDraw()">Ещё</button>` : ''}</div>`
      + tbl(['Когда', 'Городок', 'Кто', 'Действие', 'Подробно'], L.slice(0, v.n).map((h) => `<tr><td style="white-space:nowrap">${fdt(h.at)}</td><td>${CN(h.c)}</td><td>${esc(uName(h.u, R))}</td><td><b>${esc(h.a || '')}</b></td><td>${esc(String(h.d || '').slice(0, 300))}</td></tr>`).join(''), 'own-big');
  };
  function vAct() {
    const H = actAll(), R = roleMap(), d0 = iso(new Date()), d7 = addD(d0, -6), U = {};
    H.forEach((h) => { const u = h.u || '—', x = (U[u] = U[u] || { t: 0, w: 0, n: 0, last: '', c: new Set(), a: {} }); x.n++; x.c.add(h.c); const d = String(h.at).slice(0, 10); if (d === d0) x.t++; if (d >= d7) x.w++; if (!x.last || h.at > x.last) x.last = h.at; x.a[h.a] = (x.a[h.a] || 0) + 1; });
    const UL = Object.entries(U).sort((a, b) => String(b[1].last).localeCompare(String(a[1].last)));
    const v = O.av;
    return `<div class="card"><h4>Кто что делает</h4><div class="mu">По последним 1000 событиям каждого городка.</div>
      ${tbl(['Пользователь', 'Сегодня', '7 дней', 'Всего', 'Последнее', 'Городки', 'Чаще всего'], UL.map(([u, x]) => `<tr><td><b>${esc(uName(u, R))}</b>${uName(u, R) !== u ? `<div class="mu">${esc(u)}</div>` : ''}</td><td>${x.t}</td><td>${x.w}</td><td>${x.n}</td><td>${fdt(x.last)} <span class="mu">${ago(x.last)}</span></td><td>${[...x.c].map(CN).join(', ')}</td><td class="mu">${Object.entries(x.a).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => esc(k) + ' ' + n).join(', ')}</td></tr>`).join(''))}</div>
      <div class="card"><h4>Все действия</h4><div class="own-bar">
        <select onchange="OWN.av.camp=this.value;OWN.av.n=200;ownActDraw()"><option value="">Все городки</option>${CAMPS.map((c) => `<option value="${c.id}" ${v.camp === c.id ? 'selected' : ''}>${c.name}</option>`).join('')}</select>
        <select onchange="OWN.av.u=this.value;OWN.av.n=200;ownActDraw()"><option value="">Все пользователи</option>${UL.map(([u]) => `<option value="${esc(u)}" ${v.u === u ? 'selected' : ''}>${esc(uName(u, R))}</option>`).join('')}</select>
        <input placeholder="Поиск: ФИО, комната, действие…" value="${esc(v.q)}" oninput="OWN.av.q=this.value;OWN.av.n=200;ownActDraw()"></div><div id="own-at"></div></div>`;
  }

  function vUsers() {
    const st = O.stats && !O.stats.err ? O.stats : null, A = (O.adm && O.adm.L) || [], R = roleMap(), RN = { editor: 'полный', viewer: 'просмотр', all: 'просмотр всех' };
    const H = actAll(), lastAct = {}; H.forEach((h) => { if (h.u && (!lastAct[h.u] || h.at > lastAct[h.u])) lastAct[h.u] = h.at; });
    const ban = {}; ((O.sv && O.sv.banned) || []).forEach((b) => (ban[b.e] = b.until)); const ses = {}; ((O.sv && O.sv.sessions) || []).forEach((x) => (ses[x.e] = (ses[x.e] || 0) + 1));
    const users = st ? st.users : [...new Set([...Object.keys(R), ...A.map((a) => a.id)])].map((e) => ({ e }));
    return `<div class="card own-users"><h4>Пользователи и доступ</h4>
        <div class="mu" style="margin-bottom:8px">Вы — <b>разработчик</b> (${esc(me)}): выше администратора, всё видите и меняете, пароли меняете только вы. Кто разработчик, другие не видят.</div>
        ${tbl(['Почта', 'Имя', 'Роль', ...CAMPS.map((c) => c.name), 'Последний вход', 'Последнее действие', 'Входов сейчас', 'Создан', ''], users.map((u) => { const r = (R[u.e] || {}).c || {}, adm = A.some((a) => a.id === u.e); return `<tr${ban[u.e] ? ' class="own-ban"' : ''}><td>${esc(u.e)}${ban[u.e] ? `<div class="mu" style="color:var(--rd)">заблокирован до ${fdt(ban[u.e])}</div>` : ''}</td><td>${esc((R[u.e] || {}).name || '')}</td><td>${u.e === me ? '<b>разработчик</b>' : adm ? 'администратор' : Object.keys(r).length ? 'пользователь' : '<span class="mu">нет в списках</span>'}</td>${CAMPS.map((c) => `<td>${adm || u.e === me ? '<span class="mu">всё</span>' : esc(RN[r[c.id]] || r[c.id] || '—')}</td>`).join('')}<td>${u.last ? fdt(u.last) + ' <span class="mu">(' + ago(u.last) + ')</span>' : '—'}</td><td>${lastAct[u.e] ? fdt(lastAct[u.e]) + ' <span class="mu">(' + ago(lastAct[u.e]) + ')</span>' : '—'}</td><td>${ses[u.e] || (O.sv && !O.sv.err ? 0 : '—')}</td><td>${u.created ? fdt(u.created).slice(0, 10) : '—'}</td><td class="own-acts">${st ? `<button class="b s g" onclick="ownPw('${qa(u.e)}')">Сменить пароль</button>` : ''}${u.e !== me && O.sv && !O.sv.err ? `<button class="b s g" onclick="ownKick('${qa(u.e)}')">Завершить входы</button>${ban[u.e] ? `<button class="b s" onclick="ownBan('${qa(u.e)}',0)">Разблокировать</button>` : `<button class="b s g" onclick="ownBan('${qa(u.e)}')">Заблокировать</button>`}` : ''}</td></tr>`; }).join(''))}
        ${st ? '' : '<div class="mu" style="margin-top:6px">Все аккаунты и время входа появятся после supabase/owner.sql (функция owner_stats).</div>'}
        <h4 style="margin-top:16px">Администраторы</h4>
        ${O.adm && O.adm.err ? `<div class="mu">${O.adm.err === 'NOTABLE' ? 'Таблицы admins нет — выполните supabase/admin_role.sql' : esc(O.adm.err)}</div>` : `<div class="lst">${A.map((a) => `<div class="it"><div style="flex:1"><b>${esc((a.data && a.data.name) || a.id)}</b><div class="mu">${esc(a.id)}</div></div><button class="b s g" onclick="ownAdmDel('${qa(a.id)}')">Снять</button></div>`).join('') || '<div class="mu">Администраторов нет</div>'}</div>
        <button class="b s" style="margin-top:8px" onclick="ownAdmAdd()">+ Администратор</button>`}
      </div>`;
  }
  function vErrs() {
    const E = (O.errs && O.errs.L) || [], R = roleMap();
    const by = top(E, (x) => x.msg, 10);
    return `<div class="card own-errs"><h4>Ошибки со всех компьютеров ${E.length ? `<button class="b s g" style="margin-left:auto" onclick="ownErrClear()">Очистить</button>` : ''}</h4>
        ${O.errs && O.errs.err ? `<div class="mu">${O.errs.err === 'NOTABLE' ? 'Журнала нет — выполните supabase/owner.sql (таблица errlog).' : esc(O.errs.err)}</div>`
          : E.length ? `${by.length > 1 ? `<div class="own-st">Чаще всего</div>${tbl(['Ошибка', 'Раз'], by.map(([k, n]) => `<tr><td>${esc(k)}</td><td>${n}</td></tr>`).join(''))}<div class="own-st">Все</div>` : ''}${tbl(['Когда', 'Кто', 'Городок', 'Где', 'Ошибка', 'Браузер'], E.slice(0, 300).map((x) => `<tr><td style="white-space:nowrap">${fdt(x.at)}</td><td>${esc(uName(x.email, R))}</td><td>${esc(CN(x.camp || ''))}</td><td>${esc(x.page || '')}</td><td>${x.kind === 'sync' ? '<span class="mu">[синхр.]</span> ' : ''}${esc(x.msg)}${x.n > 1 ? ` <span class="mu">×${x.n}</span>` : ''}${x.src ? `<div class="mu">${esc(x.src)}</div>` : ''}</td><td class="mu" style="font-size:11px">${esc(String(x.ua || '').replace(/^Mozilla\/5\.0 /, '').slice(0, 80))}</td></tr>`).join(''), 'own-big')}` : '<div class="mu">Ошибок не было</div>'}
      </div>`;
  }
  window.ownBkGet = async (id) => {
    id = decodeURIComponent(id);
    const { data, error } = await sb.from('backups').select('data').eq('id', id).single();
    if (error || !data || !data.data) return toast('Не удалось скачать: ' + ((error && error.message) || 'копия пуста'));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data.data.db || data.data)], { type: 'application/json' })); a.download = id + '.json'; a.click();
  };
  // ── «Сервер»: база изнутри ──
  const spark = (L) => { if (!L.length) return ''; const mx = Math.max(...L.map((x) => x.ms), 1); return `<div class="own-spark" title="Время ответа сервера за этот сеанс">${L.map((x) => `<i style="height:${Math.max(3, Math.round((x.ms / mx) * 40))}px" title="${fdt(x.at)} — ${x.ms} мс"></i>`).join('')}</div>`; };
  const n0 = (v) => (v == null ? '—' : Number(v).toLocaleString('ru-RU'));
  function vSrv(S, M) {
    const T = O.srv ? O.srv.tables : {}, st = O.stats && !O.stats.err ? O.stats : null, B = (O.bk && O.bk.L) || [], V = O.sv && !O.sv.err ? O.sv : null;
    const TB = ['rooms', 'people', 'assign', 'book', 'enc', 'kv', 'comments', 'hist'];
    const db = (V && V.db) || {}, ds = (V && V.dbstat) || {}, act = (V && V.activity) || [];
    const hit = ds.blks_hit + ds.blks_read ? Math.round((ds.blks_hit / (ds.blks_hit + ds.blks_read)) * 1000) / 10 : null;
    const byState = top(act, (a) => a.state || a.backend || '—', 20), stg = ((V && V.storage) || []).reduce((s, b) => s + (+b.size || 0), 0);
    const P = O.pings, avg = P.length ? Math.round(P.reduce((s, x) => s + x.ms, 0) / P.length) : null;
    const ttl = V ? `<div class="own-kpi">${[['База данных', fB(db.size), pct(db.size, DB_LIM) + '% от 500 МБ'], ['Хранилище файлов', fB(stg), pct(stg, 1073741824) + '% от 1 ГБ'], ['Подключения', act.length, 'из ' + (V.conn_max || '—') + ' · ' + byState.map(([k, n]) => k + ' ' + n).join(', ')], ['Кэш (из памяти)', hit != null ? hit + '%' : '—', 'чтений с диска ' + n0(ds.blks_read)], ['Транзакции', n0(ds.xact_commit), 'откатов ' + n0(ds.xact_rollback) + (ds.deadlocks ? ' · deadlock ' + ds.deadlocks : '')], ['Строки', n0(ds.tup_fetched), 'прочитано · добавлено ' + n0(ds.tup_inserted) + ' · изменено ' + n0(ds.tup_updated) + ' · удалено ' + n0(ds.tup_deleted)], ['Временные файлы', n0(ds.temp_files), fB(ds.temp_bytes)], ['Работает', db.start ? upt(db.start) : '—', db.start ? 'с ' + fdt(db.start) : ''], ['Ответ сервера', O.srv && O.srv.ping != null ? O.srv.ping + ' мс' : '—', avg != null ? 'в среднем ' + avg + ' мс за сеанс' : '']].map(([t, v, s]) => `<div><span>${t}</span><b>${v}</b><small>${esc(s)}</small></div>`).join('')}</div>` : '';
    const TT = (V && V.tables) || [], IX = (V && V.indexes) || [];
    return `${ttl}<div class="adm-g"><div class="own-col">${card('srv', 'Сервер и база', S)}</div><div class="own-col">${card('mem', 'Память этого компьютера', M)}
        <div class="card"><h4>Ответ сервера за сеанс</h4>${spark(P) || '<div class="mu">Появится после нескольких проверок</div>'}</div>
        <div class="card"><h4>Этот компьютер</h4><div class="own-h">Браузер: ${esc(navigator.userAgent)}<br>Экран: ${screen.width}×${screen.height} · ${navigator.onLine ? 'в сети' : 'нет сети'} · язык ${esc(navigator.language)} · ядер ${navigator.hardwareConcurrency || '—'}${navigator.deviceMemory ? ' · ОЗУ ~' + navigator.deviceMemory + ' ГБ' : ''}<br>Проверено: ${fdt(O.at)}</div></div></div></div>
      ${V ? '' : `<div class="card"><h4>Сервер изнутри</h4><div class="mu">${O.sv && O.sv.err === 'NOFN' ? 'Выполните заново <b>supabase/owner.sql</b> в Supabase → SQL Editor — здесь появятся таблицы базы, индексы, активные запросы, подключения, медленные запросы, настройки, сеансы входа.' : esc((O.sv && O.sv.err) || '')}</div></div>`}
      ${V ? `<div class="card own-tbls"><h4>Таблицы базы: ${TT.length}</h4><div class="mu">Размер с индексами, строки (живые / мёртвые), чтения (полным проходом / по индексу), изменения с момента сброса статистики, последняя чистка, защита и realtime.</div>
        ${tbl(['Таблица', 'Размер', 'Данные', 'Индексы', 'Строк', 'Мёртвых', 'Чтений', 'По индексу', 'Добавлено', 'Изменено', 'Удалено', 'Чистка', 'Анализ', 'RLS', 'Правил', 'Realtime'], TT.map((t) => `<tr><td><b>${esc(t.t)}</b></td><td>${fB(t.total)}</td><td>${fB(t.table)}</td><td>${fB(t.idx)}</td><td>${n0(t.live)}</td><td${t.dead > 1000 && t.dead > (t.live || 0) * 0.2 ? ' class="bad"' : ''}>${n0(t.dead)}</td><td>${n0(t.seq)}</td><td>${n0(t.iscan)}</td><td>${n0(t.ins)}</td><td>${n0(t.upd)}</td><td>${n0(t.del)}</td><td>${t.vac ? ago(t.vac) : '—'}</td><td>${t.an ? ago(t.an) : '—'}</td><td${t.rls ? '' : ' class="bad"'}>${t.rls ? 'да' : 'НЕТ'}</td><td>${t.pol}</td><td>${t.rt ? 'да' : '<span class="mu">нет</span>'}</td></tr>`).join(''), 'own-big')}</div>
      <div class="card"><h4>Подключения и запросы сейчас: ${act.length}${V.locks_wait ? ` · ждут блокировку: ${V.locks_wait}` : ''}</h4>${tbl(['Состояние', 'С', 'Кто', 'Программа', 'Ожидание', 'Запрос'], act.map((a) => `<tr><td>${esc(a.state || a.backend || '')}</td><td style="white-space:nowrap">${a.since ? ago(a.since) : '—'}</td><td>${esc(a.user || '')}</td><td>${esc(a.app || '')}</td><td>${esc(a.wait || '')}</td><td class="mu" style="font-size:12px">${esc(a.q || '')}</td></tr>`).join(''), 'own-big')}</div>
      <div class="card"><h4>Самые тяжёлые запросы</h4>${(V.slow || []).length ? tbl(['Запрос', 'Вызовов', 'Всего, мс', 'В среднем, мс', 'Строк'], V.slow.map((q) => `<tr><td class="mu" style="font-size:12px">${esc(q.q)}</td><td>${n0(q.calls)}</td><td>${n0(q.ms)}</td><td>${q.mean}</td><td>${n0(q.rows)}</td></tr>`).join('')) : '<div class="mu">Статистика запросов не включена (расширение pg_stat_statements). Включается в Supabase → Database → Extensions.</div>'}</div>
      <div class="own-3"><div class="card"><h4>Индексы: ${IX.length}</h4>${tbl(['Индекс', 'Таблица', 'Размер', 'Использован'], IX.map((i) => `<tr><td>${esc(i.i)}</td><td>${esc(i.t)}</td><td>${fB(i.size)}</td><td${!i.scans && i.size > 1048576 ? ' class="bad"' : ''}>${n0(i.scans)}</td></tr>`).join(''))}</div>
        <div class="card"><h4>Настройки сервера</h4>${tbl(['Параметр', 'Значение'], (V.settings || []).map((x) => `<tr><td>${esc(x.n)}</td><td>${esc(x.v)}${x.u ? ' ' + esc(x.u) : ''}</td></tr>`).join(''))}<div class="mu" style="margin-top:6px;font-size:12px">${esc(db.ver || '')} · часовой пояс ${esc(db.tz || '')} · возраст транзакций ${n0(db.xid_age)}</div></div>
        <div class="card"><h4>Расширения, функции, триггеры</h4><div class="own-st">Расширения: ${(V.ext || []).length}</div><div class="own-h">${(V.ext || []).map((x) => esc(x.n) + ' ' + esc(x.v)).join(', ')}</div>
          <div class="own-st">Функции: ${(V.funcs || []).length}</div><div class="own-h">${(V.funcs || []).map((x) => esc(x.n)).join(', ')}</div>
          <div class="own-st">Триггеры: ${(V.triggers || []).length}</div><div class="own-h">${(V.triggers || []).map((x) => esc(x.t) + ' → ' + esc(x.n)).join(', ')}</div>
          ${(V.storage || []).length ? `<div class="own-st">Хранилище файлов</div><div class="own-h">${V.storage.map((b) => `${esc(b.b)}: ${b.n} файлов, ${fB(+b.size)}`).join('<br>')}</div>` : ''}</div></div>
      <div class="card own-ses"><h4>Сеансы входа: ${(V.sessions || []).length}</h4><div class="mu">Все открытые входы на сайт: кто, с какого устройства, когда последний раз обновлялся.</div>${tbl(['Кто', 'Вошёл', 'Активен', 'Устройство', 'IP', ''], (V.sessions || []).map((x) => `<tr><td><b>${esc(x.e)}</b></td><td>${fdt(x.created)}</td><td>${x.upd ? ago(x.upd) : '—'}</td><td class="mu" style="font-size:12px">${esc(String(x.ua || '').slice(0, 120))}</td><td>${esc(x.ip || '')}</td><td>${x.e !== me ? `<button class="b s g" onclick="ownKick('${qa(x.e)}')">Завершить</button>` : '<span class="mu">вы</span>'}</td></tr>`).join(''), 'own-big')}</div>` : ''}
      <div class="card"><h4>Таблицы по городкам</h4>${tbl(['Таблица', ...CAMPS.map((c) => c.name)], TB.map((t) => `<tr><td><b>${t}</b></td>${CAMPS.map((c) => { const x = T[c.prefix + t]; return `<td>${!x ? '—' : x.ok ? `${x.rows != null ? x.rows + ' строк' : ''}<div class="mu">${x.last ? 'изм. ' + ago(x.last) : 'пусто'}</div>` : `<span style="color:var(--rd)">${esc(x.err)}</span>`}</td>`; }).join('')}</tr>`).join(''))}</div>
      ${st && !V ? `<div class="card"><h4>База: ${fB(st.db_size)} · ${esc(st.pg || '')} · подключений ${st.conn} из ${st.conn_max}</h4>${tbl(['Таблица', 'Размер', 'Строк (≈)'], (st.tables || []).map((t) => `<tr><td>${esc(t.t)}</td><td>${fB(t.size)}</td><td>${t.rows}</td></tr>`).join(''))}</div>` : ''}
      <div class="card"><h4>Резервные копии: ${B.length}</h4>${O.bk && O.bk.err ? `<div class="mu">${O.bk.err === 'NOTABLE' ? 'Выполните supabase/backups.sql' : esc(O.bk.err)}</div>` : tbl(['Городок', 'Отчёт за', 'Сохранена', 'Кто', 'Размер', ''], B.map((b) => `<tr><td>${CN(b.camp)}</td><td>${fdy(b.day)}</td><td>${fdt(b.updated_at)}</td><td>${esc(b.created_by || '')}</td><td>${b.size ? fB(b.size) : '<span class="mu">сводка</span>'}</td><td>${b.size ? `<button class="b s g" onclick="ownBkGet('${qa(b.id)}')">Скачать</button>` : ''}</td></tr>`).join(''))}</div>`;
  }

  // ── полная копия базы одним файлом (все таблицы трёх городков и общие) ──
  // Формат: { kind: 'adr-full', at, by, tables: { имя_таблицы: [{ id, data, updated_at }] } } — так же, как строки в Supabase.
  // Резервные копии дня (backups) не включаются: это снимки тех же данных, они большие.
  const SHARED_T = ['msgs', 'rates', 'admins', 'sys'];
  // возвращает скачанную копию (её же использует восстановление) или null, если скачать не удалось
  window.ownDump = async () => {
    if (O.dump && O.dump.busy) return null;
    O.dump = { busy: true, n: 0, err: '' }; draw();
    const out = { kind: 'adr-full', at: new Date().toISOString(), by: me, tables: {} }, miss = [];
    const names = CAMPS.flatMap((c) => TABLES.map((t) => c.prefix + t)).concat(SHARED_T);
    for (const t of names) {
      try { out.tables[t] = await fetchAll(t, 'id,data,updated_at'); O.dump.n += out.tables[t].length; }
      catch (e) { if (missingT(e)) miss.push(t); else { O.dump = { busy: false, err: t + ': ' + (e.message || e) }; draw(); toast('Копия не скачана: ' + O.dump.err); return null; } }
      const el = $('#own-dn'); if (el) el.textContent = 'Скачиваю… строк: ' + O.dump.n;
    }
    const txt = JSON.stringify(out), a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' }));
    a.download = 'ADR_full_backup_' + iso(new Date()) + '.json';
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    O.dump = { busy: false, at: out.at, n: O.dump.n, size: txt.length, miss };
    await hist(CAMPS[0], 'Полная копия базы скачана', `строк: ${O.dump.n}, ${fB(txt.length)}`);
    toast('Копия скачана: ' + fB(txt.length)); draw();
    return out;
  };

  // ── восстановление из полной копии (только разработчик; пишет функция базы owner_restore) ──
  // Файл — «Скачать полную копию» (JSON) или ночная копия с GitHub как есть (zip или .gpg, спросит пароль). Порядок: файл → что вернуть → «Сравнить»
  // (сколько строк изменится) → «Восстановить»: сначала скачивается копия того, что сейчас, затем меняются только
  // отличающиеся строки. История дополняется, не стирается. Пользователи, права, объявление и заморозка не трогаются.
  const RS_T = { rooms: 'Комнаты', people: 'Жильцы', assign: 'Закрепления', book: 'Брони', enc: 'Enclosement', kv: 'Справочники и настройки', comments: 'Комментарии', keys: 'Журнал ключей', inv: 'Инвентаризация ключей', hist: 'История', msgs: 'Сообщения', rates: 'Рейтинг' };
  const RS_ID = /['"<>`\\;(){}\n\r&]/;               // такие номера сайт из облака не принимает (sync.js → idBad)
  const rsBase = (t) => t.replace(/^(permanent|kerege)_/, '');
  const rsTables = (sel) => CAMPS.filter((c) => sel[c.id]).flatMap((c) => TABLES.map((t) => c.prefix + t)).concat(sel.common ? ['msgs', 'rates'] : []);
  const rsStab = (v) => (Array.isArray(v) ? '[' + v.map(rsStab).join() + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + rsStab(v[k])).join() + '}' : JSON.stringify(v));
  // Ночная копия открывается как есть — в том виде, в каком её отдаёт GitHub: zip → .gpg (пароль BACKUP_PASS) → tar.gz → ADR_full_backup_….json.
  // Всё делается в этом браузере: ни пароль, ни содержимое никуда не отправляются и не сохраняются.
  const RS_CUT = 'Файл повреждён или скачан не полностью — скачайте его ещё раз.';
  const rsSay = (t) => Object.assign(new Error(t), { say: true });
  const rsInflate = async (b, fmt) => { try { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream(fmt))).arrayBuffer()); } catch (e) { throw rsSay(RS_CUT); } };
  // zip с GitHub: оглавление в конце файла; берём из него .gpg (или .json)
  async function rsZip(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.length); let e = b.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw rsSay(RS_CUT);
    for (let n = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true); n > 0 && p + 46 <= b.length && v.getUint32(p, true) === 0x02014b50; n--) {
      const nl = v.getUint16(p + 28, true), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl)), how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), at = v.getUint32(p + 42, true);
      if (/\.(gpg|json)$/i.test(name)) {
        if (at + 30 > b.length || (how !== 0 && how !== 8)) throw rsSay(RS_CUT);
        const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), body = b.subarray(from, from + size);
        return [name.split('/').pop(), how ? await rsInflate(body, 'deflate-raw') : body];
      }
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    throw rsSay('В этом архиве нет копии базы. Нужен файл adr-backup.zip со страницы запуска на GitHub (раздел Artifacts).');
  }
  function rsTar(b) {
    const str = (a, n) => new TextDecoder().decode(b.subarray(a, a + n)).replace(/\0[^]*$/, '').trim();
    for (let p = 0; p + 512 <= b.length && b[p];) {
      const name = str(p, 100), size = parseInt(str(p + 124, 12), 8);
      if (!(size >= 0) || p + 512 + size > b.length) throw rsSay(RS_CUT);
      if (/ADR_full_backup_[^/]*\.json$/.test(name)) return [name.split('/').pop(), b.subarray(p + 512, p + 512 + size)];
      p += 512 + Math.ceil(size / 512) * 512;
    }
    throw rsSay('В этой копии нет файла для сравнения и восстановления на сайте — только public.sql для самой базы. Такой файл есть в копиях с 29.12.2026, возьмите более новую.');
  }
  // снимаем обёртки одну за другой: → { name, txt } или { name, gpg } — нужен пароль
  async function rsOpen(name, b) {
    for (let i = 0; i < 6; i++) {
      if (b[0] === 0x50 && b[1] === 0x4b) [name, b] = await rsZip(b);
      else if (b[0] === 0x1f && b[1] === 0x8b) b = await rsInflate(b, 'gzip');
      else if (b.length > 512 && String.fromCharCode(...b.subarray(257, 262)) === 'ustar') [name, b] = rsTar(b);
      else if (b[0] === 0x8c || b[0] === 0xc3) return { name, gpg: b };
      else break;
    }
    return { name, txt: new TextDecoder().decode(b) };
  }
  let pgpP = null;                                     // библиотека расшифровки (386 КБ) — только когда понадобилась
  const pgp = () => pgpP || (pgpP = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = BASE + 'lib/openpgp-6.3.3.min.js';
    s.onload = () => ok(window.openpgp); s.onerror = () => { pgpP = null; s.remove(); no(rsSay('Не загрузилась программа расшифровки — проверьте интернет и нажмите «Открыть» ещё раз.')); };
    document.head.appendChild(s);
  }));
  window.ownRsFile = async (f) => {
    if (!f) return;
    const R = (O.rs = { name: f.name, busy: 'Читаю файл…' }); draw();
    let x; try { x = await rsOpen(f.name, new Uint8Array(await f.arrayBuffer())); } catch (e) { x = { err: e.say ? e.message : 'Файл не читается: ' + (e.message || e) }; }
    if (O.rs !== R) return;
    if (x.err) { O.rs = { err: x.err }; return draw(); }
    if (x.gpg) { O.rs = { name: x.name, gpg: x.gpg }; draw(); const i = $('#own-rsp'); return i && i.focus(); }
    rsTake(x.name, x.txt);
  };
  window.ownRsPass = async () => {
    const R = O.rs, el = $('#own-rsp'), p = el ? el.value : '';
    if (!R || !R.gpg || R.busy) return;
    const back = (t) => { if (O.rs !== R) return; R.busy = ''; R.err = t; draw(); const i = $('#own-rsp'); if (i) { i.value = p; i.focus(); i.select(); } };
    if (!p.trim()) return back('Введите пароль ночной копии.');
    R.busy = 'Расшифровываю…'; R.err = ''; draw(); await new Promise((r) => setTimeout(r, 30));
    let x, b = null;
    try {
      const G = await pgp();
      for (const w of new Set([p, p.trim()])) {         // пробел или перенос строки мог попасть при вставке
        try { b = (await G.decrypt({ message: await G.readMessage({ binaryMessage: R.gpg }), passwords: [w], format: 'binary' })).data; break; } catch (e) { console.warn('ночная копия:', e.message); }
      }
      if (!b) throw rsSay('Пароль не подошёл. Нужен тот, что записан на GitHub как BACKUP_PASS в день этой копии. Если уверены в пароле — скачайте файл ещё раз: он мог скачаться не полностью.');
      x = await rsOpen(R.name, b);
    } catch (e) { return back(e.say ? e.message : 'Не открылось: ' + (e.message || e)); }
    if (O.rs === R) rsTake(x.name, x.txt || '');
  };
  function rsTake(name, txt) {
    const bad = (t) => { O.rs = { err: t }; draw(); };
    let J; try { J = JSON.parse(txt.replace(/^\uFEFF/, '')); } catch (e) { return bad('Это не файл копии: ' + name + '. Нужен adr-backup.zip с GitHub или ADR_full_backup_….json'); }
    if (!J || J.kind !== 'adr-full' || !J.tables || typeof J.tables !== 'object') return bad('Это не полная копия базы. Нужен файл ADR_full_backup_….json');
    for (const [t, L] of Object.entries(J.tables)) {
      if (!Array.isArray(L)) return bad('Копия повреждена: таблица ' + t);
      const ids = new Set();
      for (const r of L) {
        if (!r || typeof r.id !== 'string' || !r.data || typeof r.data !== 'object') return bad('Копия повреждена: таблица ' + t);
        if (RS_ID.test(r.id) && RS_T[rsBase(t)]) return bad('В копии недопустимый номер записи: таблица ' + t);
        if (ids.has(r.id)) return bad('Копия повреждена: повтор номера в таблице ' + t);
        ids.add(r.id);
      }
    }
    O.rs = { name, at: J.at, by: J.by, n: Object.values(J.tables).reduce((s, L) => s + L.length, 0), T: J.tables, sel: { turan: true, permanent: true, kerege: true, common: true } }; draw();
  }
  window.ownRsSel = (k, on) => { O.rs.sel[k] = on; O.rs.diff = null; draw(); };
  window.ownRsX = () => { O.rs = null; draw(); };
  // отличия копии от того, что сейчас в базе: [{ t, put: строки вернуть, chg: из них изменить, del: номера удалить }]
  function rsDiff(T, cur, names) {
    const out = [], miss = [];
    for (const t of names) {
      if (!T[t]) { if (cur[t]) miss.push(t); continue; }
      if (!cur[t]) { if (T[t].length) miss.push(t); continue; }
      const b = rsBase(t), skip = (id) => b === 'kv' && id === 'roles', C = new Map(cur[t].map((r) => [r.id, r])), K = new Set(T[t].map((r) => r.id));
      const put = T[t].filter((r) => !skip(r.id) && (b === 'hist' ? !C.has(r.id) : !C.has(r.id) || rsStab(C.get(r.id).data) !== rsStab(r.data)));
      const del = b === 'hist' ? [] : cur[t].filter((r) => !K.has(r.id) && !skip(r.id)).map((r) => r.id);
      out.push({ t, put, chg: put.filter((r) => C.has(r.id)).length, del, empty: !T[t].length && del.length > 0 });
    }
    return { L: out, miss, n: out.reduce((s, x) => s + x.put.length + x.del.length, 0) };
  }
  window.ownRsCmp = async () => {
    const R = O.rs, names = rsTables(R.sel), cur = {};
    if (!names.length) return toast('Отметьте, что восстановить');
    R.busy = 'Сравниваю с базой…'; R.err = ''; draw();
    try { for (const t of names) { try { cur[t] = await fetchAll(t, 'id,data'); } catch (e) { if (!missingT(e)) throw new Error(t + ': ' + (e.message || e)); } } R.diff = rsDiff(R.T, cur, names); }
    catch (e) { R.err = 'Сравнить не удалось. ' + e.message; }
    R.busy = ''; draw();
  };
  window.ownRsGo = async () => {
    const R = O.rs, names = rsTables(R.sel);
    if (!R.diff || R.busy) return;
    // 1. копия того, что сейчас, — на случай, если восстановили не то; по ней же пересчитываем отличия
    R.busy = 'Скачиваю копию текущих данных…'; R.err = ''; draw();
    const now = await window.ownDump();
    if (!now) { R.busy = ''; R.err = 'Копия текущих данных не скачалась — восстановление не начато.'; return draw(); }
    const D = (R.diff = rsDiff(R.T, now.tables, names));
    const where = CAMPS.filter((c) => R.sel[c.id]).map((c) => c.name).concat(R.sel.common ? ['Сообщения и рейтинг'] : []).join(', ');
    const put = D.L.reduce((s, x) => s + x.put.length, 0), del = D.L.reduce((s, x) => s + x.del.length, 0);
    if (!D.n) { R.busy = ''; toast('Отличий нет — восстанавливать нечего'); return draw(); }
    const a = prompt(`Вернуть данные на ${fdt(R.at)}?\n\n${where}\nВернуть или изменить строк: ${put}\nУдалить строк, которых нет в копии: ${del}\n\nВсё, что внесли после этого времени, пропадёт у всех пользователей. Копия текущих данных уже скачана.\n\nДля подтверждения введите: ВОССТАНОВИТЬ`);
    if (String(a || '').trim().toUpperCase() !== 'ВОССТАНОВИТЬ') { R.busy = ''; R.err = 'Отменено, данные не изменены.'; return draw(); }
    // 2. открытые сайты 5 секунд отстаивают своё последнее действие (sync.js → MERGE_MS): только что удалённое там
    // удалилось бы снова. Пережидаем, затем пишем частями: сервер ограничивает время одного запроса
    R.busy = 'Начинаю через 6 секунд…'; draw();
    await new Promise((r) => setTimeout(r, 6000));
    let done = 0;
    const call = async (t, rows, ids) => {
      const { error } = await timeout(sb.rpc('owner_restore', { p_table: t, p_rows: rows, p_del: ids }), 60000);
      if (error) throw new Error(missingF(error) ? 'выполните supabase/owner_mfa_restore.sql в Supabase → SQL Editor' : t + ': ' + error.message);
      done += rows.length + ids.length;
      R.busy = `Восстанавливаю… ${done} из ${D.n}`; const el = $('#own-rsn'); if (el) el.textContent = R.busy;
    };
    try {
      for (const x of D.L) {
        let part = [], size = 0;
        for (const r of x.put) {
          const n = JSON.stringify(r).length;
          if (part.length && (part.length >= 500 || size + n > 8e5)) { await call(x.t, part, []); part = []; size = 0; }
          part.push({ id: r.id, data: r.data, updated_at: r.updated_at }); size += n;
        }
        if (part.length) await call(x.t, part, []);
        for (let i = 0; i < x.del.length; i += 1000) await call(x.t, [], x.del.slice(i, i + 1000));
      }
    } catch (e) {
      R.busy = ''; R.diff = null;
      R.err = done ? `Восстановлено не всё: ${done} из ${D.n}. ${roleW(e.message)}. Нажмите «Сравнить» и «Восстановить» ещё раз — продолжится с того же места.` : 'Данные не изменены: ' + roleW(e.message);
      return draw();
    }
    for (const c of CAMPS.filter((x) => R.sel[x.id])) await hist(c, 'Восстановление из полной копии', `данные на ${fdt(R.at)}, файл ${R.name}`);
    if (R.sel.common && !CAMPS.some((c) => R.sel[c.id])) await hist(CAMPS[0], 'Восстановление из полной копии', `сообщения и рейтинг на ${fdt(R.at)}, файл ${R.name}`);
    // 3. сверка: в базе действительно то, что в копии? Отличия — это правки, внесённые, пока шло восстановление
    R.busy = 'Проверяю результат…'; draw();
    let left = null; const cur = {};
    try { for (const x of D.L) cur[x.t] = await fetchAll(x.t, 'id,data'); left = rsDiff(R.T, cur, D.L.map((x) => x.t)); } catch (e) { console.warn('восстановление: сверка', e); }
    if (!left || left.n) {
      R.busy = ''; R.diff = left; await run();
      R.err = left ? `Восстановлено строк: ${done}. Но ${left.n} снова отличаются от копии — их изменили, пока шло восстановление (см. таблицу). Если это не нужные правки, нажмите «Восстановить» ещё раз.` : `Восстановлено строк: ${done}, но проверить результат не удалось (нет связи). Нажмите «Сравнить».`;
      return draw();
    }
    O.rs = { ok: `Восстановлено и проверено на ${fdt(R.at)}: ${where}. Строк: ${done}.` };
    toast('Восстановлено строк: ' + done); await run();
  };
  function vRestore() {
    const R = O.rs || {}, D = R.diff;
    const nmT = (t) => { const c = CAMPS.find((x) => x.prefix && t.startsWith(x.prefix)); return (t === 'msgs' || t === 'rates' ? 'Общие' : c ? c.name : 'Turan') + ': ' + (RS_T[rsBase(t)] || t); };
    const L = D ? D.L.filter((x) => x.put.length || x.del.length) : [];
    return `<div class="card own-rs"><h4>Восстановление из копии</h4><div class="mu">Посмотреть, чем копия отличается от базы, и при необходимости вернуть данные. Подойдёт ночная копия — файл <b>adr-backup.zip</b> с GitHub, распаковывать не нужно, понадобится её пароль — или <b>ADR_full_backup_….json</b>, скачанный здесь. Доступно только разработчику. Пользователи и их права не меняются, история не стирается.</div>
      ${R.ok ? `<div style="margin-top:10px"><span class="c g">готово</span> ${esc(R.ok)}</div>` : ''}
      ${R.gpg ? `<div style="margin-top:10px"><b>Ночная копия</b> <span class="mu">${esc(R.name)}</span></div>
        <form class="own-bar" style="margin-top:10px" onsubmit="event.preventDefault();ownRsPass()"><input id="own-rsp" class="${R.show ? '' : 'own-hid'}" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Пароль ночной копии (BACKUP_PASS)" aria-label="Пароль ночной копии" ${R.busy ? 'disabled' : ''}>
          <label class="mu own-shw"><input type="checkbox" ${R.show ? 'checked' : ''} onchange="OWN.rs.show=this.checked;document.getElementById('own-rsp').classList.toggle('own-hid',!this.checked)">показать</label>
          <button class="b p" type="submit" ${R.busy ? 'disabled' : ''}>Открыть</button><button class="b" type="button" ${R.busy ? 'disabled' : ''} onclick="ownRsX()">Отмена</button></form>
        <div class="mu">Расшифровывается на этом компьютере: пароль никуда не отправляется и не сохраняется.</div>`
        : !R.T ? `<label class="b" style="margin-top:10px">Выбрать файл копии<input id="own-rsf" type="file" accept=".zip,.gpg,.gz,.tar,.json,application/json,application/zip" style="display:none" onchange="ownRsFile(this.files[0]);this.value=''"></label>`
        : `<div style="margin-top:10px"><b>Данные на ${fdt(R.at)}</b> <span class="mu">${esc(R.name)}${R.by === 'night' ? ' · ночная копия' : ''} · строк: ${R.n.toLocaleString('ru-RU')}</span></div>
        <div class="own-rs-sel">${CAMPS.map((c) => [c.id, c.name]).concat([['common', 'Сообщения и рейтинг']]).map(([k, t]) => `<label><input type="checkbox" ${R.sel[k] ? 'checked' : ''} ${R.busy ? 'disabled' : ''} onchange="ownRsSel('${k}',this.checked)">${t}</label>`).join('')}</div>
        ${D ? (L.length ? tbl(['Что', 'Добавить', 'Изменить', 'Удалить'], L.map((x) => `<tr><td>${nmT(x.t)}${x.empty ? ' <b style="color:var(--rd)">в копии пусто</b>' : ''}</td><td>${x.put.length - x.chg}</td><td>${x.chg}</td><td>${x.del.length}</td></tr>`).join('')) : '<div class="mu">Отличий нет: в базе то же самое, что в копии.</div>') : ''}
        ${D && D.miss.length ? `<div class="mu" style="color:var(--rd)">Не будут восстановлены (нет в копии или в базе): ${esc(D.miss.join(', '))}</div>` : ''}
        <div class="own-bar" style="margin-top:10px"><button class="b ${L.length ? '' : 'p'}" ${R.busy ? 'disabled' : ''} onclick="ownRsCmp()">Сравнить</button>
          ${L.length ? `<button class="b p" ${R.busy ? 'disabled' : ''} onclick="ownRsGo()">Восстановить</button>` : ''}<button class="b" ${R.busy ? 'disabled' : ''} onclick="ownRsX()">Отмена</button></div>`}
      <div class="mu" id="own-rsn" style="margin-top:6px">${esc(R.busy || '')}</div>${R.err ? `<div style="color:var(--rd);margin-top:6px">${esc(R.err)}</div>` : ''}</div>`;
  }

  // ── вход по телефону: код из приложения-аутентификатора (Supabase MFA, TOTP) — только для разработчика ──
  // Ключ хранит Supabase (auth.mfa_factors), на сайте и в браузере он не сохраняется.
  async function loadMfa() {
    if (!sb.auth.mfa) return { err: 'библиотека без поддержки кода' };
    try {
      const { data, error } = await timeout(sb.auth.mfa.listFactors(), 15000); if (error) throw error;
      let sql = true; const r = await sb.rpc('mfa_ok'); if (r.error && missingF(r.error)) sql = false;
      return { L: data.totp || [], raw: data.all || [], sql };
    } catch (e) { return { err: e.message || String(e) }; }
  }
  window.ownMfaAdd = async () => {
    const M = O.mfa || {};
    M.busy = true; M.msg = ''; draw();
    try {
      // незаконченные подключения (закрыли страницу, не введя код) — убираем
      for (const f of (M.raw || []).filter((x) => x.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await timeout(sb.auth.mfa.enroll({ factorType: 'totp', issuer: 'ADR', friendlyName: 'Телефон ' + fdt(new Date().toISOString()) }), 15000);
      if (error) throw error;
      M.enr = { id: data.id, qr: data.totp.qr_code, key: data.totp.secret };
    } catch (e) { M.msg = 'Не удалось начать: ' + (e.message || e); }
    M.busy = false; O.mfa = M; draw(); const c = $('#own-mc'); if (c) c.focus();
  };
  window.ownMfaOk = async () => {
    const M = O.mfa, code = $('#own-mc').value.replace(/\D/g, '');
    if (code.length !== 6) { $('#own-mm').textContent = 'Код — 6 цифр'; return; }
    $('#own-mm').textContent = 'Проверяю…';
    let er = null;
    try { ({ error: er } = await timeout(sb.auth.mfa.challengeAndVerify({ factorId: M.enr.id, code }), 15000)); } catch (e) { er = e; }
    if (er) { $('#own-mm').textContent = /invalid/i.test(er.message || '') ? 'Неверный код. Проверьте, что время на телефоне точное, и введите новый.' : er.message; return; }
    await hist(CAMPS[0], 'Вход по телефону', 'разработчик подключил телефон');
    toast('Телефон подключён'); O.mfa = await loadMfa(); draw();
  };
  window.ownMfaX = async () => { const M = O.mfa; try { await sb.auth.mfa.unenroll({ factorId: M.enr.id }); } catch (e) {} O.mfa = await loadMfa(); draw(); };
  window.ownMfaDel = async (id) => {
    const last = O.mfa.L.length < 2;
    if (!confirm(last ? 'Отключить вход по телефону? Для входа снова хватит одного пароля.' : 'Отключить этот телефон? Остальные продолжат работать.')) return;
    const { error } = await sb.auth.mfa.unenroll({ factorId: decodeURIComponent(id) });
    if (error) return toast('Не отключено: ' + error.message);
    await hist(CAMPS[0], 'Вход по телефону', last ? 'разработчик отключил телефон' : 'разработчик отключил один из телефонов');
    if (last) try { await sb.auth.refreshSession(); } catch (e) {}
    toast('Отключено'); O.mfa = await loadMfa(); draw();
  };
  function vMfa() {
    const M = O.mfa;
    const head = '<h4>Вход по телефону</h4><div class="mu">Кроме пароля — 6 цифр из приложения на вашем телефоне (Google Authenticator, Microsoft Authenticator). Только для вас: у остальных вход не меняется.</div>';
    if (!M) return `<div class="card own-mfac">${head}<div class="mu">Загружаю…</div></div>`;
    if (M.enr) return `<div class="card own-mfac">${head}<div class="own-mfa"><img class="own-mfa-qr" id="own-qr" alt="QR-код для приложения"><div>
        <div>1. Откройте приложение на телефоне → «+» → «Сканировать QR-код».</div>
        <div style="margin-top:8px">2. Не сканируется — введите ключ вручную: <code>${esc(M.enr.key)}</code></div>
        <div style="margin-top:8px">3. Запишите этот ключ на бумаге: с ним код можно получить на новом телефоне.</div>
        <form style="margin-top:12px" onsubmit="event.preventDefault();ownMfaOk()">4. Введите код: <br><input id="own-mc" inputmode="numeric" autocomplete="one-time-code" maxlength="7"> <button class="b p" type="submit">Подключить</button> <button class="b" type="button" onclick="ownMfaX()">Отмена</button><div id="own-mm" class="mu" style="color:var(--rd);margin-top:6px"></div></form></div></div></div>`;
    return `<div class="card own-mfac">${head}
      ${M.err ? `<div style="color:var(--rd);margin-top:8px">Не удалось узнать: ${esc(M.err)}</div>` : `
      <div style="margin:10px 0">${M.L.length ? '<span class="c g">Подключён</span>' : '<span class="c y">Не подключён</span> <span class="mu">для входа хватает пароля</span>'}</div>
      ${M.L.map((f) => `<div class="own-li"><span>${esc(f.friendly_name || 'Телефон')}</span><button class="b s" onclick="ownMfaDel('${qa(f.id)}')">Отключить</button></div>`).join('')}
      ${M.sql ? `<button class="b ${M.L.length ? '' : 'p'}" style="margin-top:8px" ${M.busy ? 'disabled' : ''} onclick="ownMfaAdd()">${M.L.length ? 'Добавить запасной телефон' : 'Подключить телефон'}</button>`
        : '<div style="color:var(--rd)">Сначала выполните <b>supabase/owner_mfa_restore.sql</b> в Supabase → SQL Editor: без него код спрашивал бы только сайт, а база — нет.</div>'}`}
      ${M.msg ? `<div style="color:var(--rd);margin-top:6px">${esc(M.msg)}</div>` : ''}</div>`;
  }
  // ночная копия (GitHub Actions, .github/workflows/backup.yml): результат последних запусков — с сайта GitHub
  const GH_RUNS = 'https://api.github.com/repos/eldarbaltabaev-lab/ADR_TURAN/actions/workflows/backup.yml/runs?per_page=5';
  async function loadNight() {
    try { const r = await timeout(fetch(GH_RUNS), 10000); if (r.status === 404) return { err: 'NOFLOW' }; if (!r.ok) return { err: 'GitHub ответил ' + r.status }; const j = await r.json(); return { runs: j.workflow_runs || [] }; }
    catch (e) { return { err: e.message || String(e) }; }
  }
  window.ownNight = async () => { O.night = await loadNight(); draw(); };
  function vBackup() {
    const D = O.dump || {}, N = O.night, R = (N && N.runs) || [], last = R[0], ok = R.find((x) => x.conclusion === 'success');
    const st = (x) => (x.status !== 'completed' ? '<span class="c y">идёт</span>' : x.conclusion === 'success' ? '<span class="c g">готово</span>' : `<span class="c r">ошибка</span>`);
    const old = ok && Date.now() - Date.parse(ok.created_at) > 36 * 3600e3;
    return `<div class="card"><h4>Полная копия базы</h4><div class="mu">Все таблицы трёх городков и общие (сообщения, рейтинг, администраторы) — одним файлом на этот компьютер. Не зависит от Supabase: храните у себя.</div>
        <button class="b p" style="margin-top:10px" ${D.busy ? 'disabled' : ''} onclick="ownDump()">${D.busy ? 'Скачиваю…' : 'Скачать полную копию'}</button>
        <div class="mu" id="own-dn" style="margin-top:6px">${D.busy ? 'Скачиваю… строк: ' + D.n : D.err ? `<span style="color:var(--rd)">Не скачано: ${esc(D.err)}</span>` : D.at ? `Скачано ${fdt(D.at)}: строк ${D.n}, ${fB(D.size)}${D.miss && D.miss.length ? ` · нет в базе: ${esc(D.miss.join(', '))}` : ''}` : ''}</div>
        <div class="own-st" style="margin-top:14px">Ночная копия (GitHub, каждую ночь в 02:30)</div>
        ${!N ? '<div class="mu">Загружаю…</div>' : N.err === 'NOFLOW' ? '<div class="mu">Ночная копия ещё не включена (нет .github/workflows/backup.yml в main).</div>' : N.err ? `<div class="mu" style="color:var(--rd)">Не удалось узнать: ${esc(N.err)}</div>` : !R.length ? '<div class="mu">Ещё ни разу не запускалась.</div>' :
          `<div class="mu">Последний запуск: ${fdt(last.created_at)} — ${st(last)}${last.conclusion && last.conclusion !== 'success' ? ` · <a href="${esc(last.html_url)}" target="_blank" rel="noopener">что случилось</a>` : ''}.
           ${ok ? `Последняя удачная: ${fdt(ok.created_at)} — <a href="${esc(ok.html_url)}" target="_blank" rel="noopener">скачать (внизу страницы, раздел Artifacts → adr-backup)</a>. Открыть — ниже, «Восстановление из копии».` : '<b style="color:var(--rd)">Удачных копий ещё нет.</b>'}
           ${old ? '<br><b style="color:var(--rd)">⚠ Удачной ночной копии нет больше суток — проверьте.</b>' : ''}</div>`}
        <button class="b s" style="margin-top:8px" onclick="ownNight()">Проверить</button></div>`;
  }

  // ── «Управление»: объявление для всех, завершить все входы ──
  function vCtl() {
    const N = (O.notice && O.notice.v) || {}, V = O.sv && !O.sv.err ? O.sv : null, others = [...new Set(((V && V.sessions) || []).map((x) => x.e).filter((e) => e !== me))];
    return `<div class="cards2 own-ctl">
      ${vFreeze()}
      <div class="card"><h4>Объявление для всех пользователей</h4><div class="mu">Полоса вверху сайта у всех во всех трёх городках («Проживание» и Enclosement). Например: «Сегодня в 18:00 обновление — сохраните работу».</div>
        ${O.notice && O.notice.err ? `<div class="mu" style="color:var(--rd)">${O.notice.err === 'NOTABLE' ? 'Выполните заново supabase/owner.sql (таблица sys).' : esc(O.notice.err)}</div>` : `
        <textarea id="own-nt" rows="3" style="width:100%;margin:10px 0;font:inherit;padding:8px;border:1px solid var(--bd);border-radius:var(--r);background:var(--sf);color:var(--tx)" placeholder="Текст объявления">${esc(N.text || '')}</textarea>
        <div class="own-bar"><select id="own-nl"><option value="info" ${N.lv !== 'warn' && N.lv !== 'bad' ? 'selected' : ''}>Обычное (синее)</option><option value="warn" ${N.lv === 'warn' ? 'selected' : ''}>Важное (жёлтое)</option><option value="bad" ${N.lv === 'bad' ? 'selected' : ''}>Срочное (красное)</option></select>
        <button class="b p" onclick="ownNotice(true)">Показать всем</button>${N.on ? `<button class="b" onclick="ownNotice(false)">Убрать</button>` : ''}</div>
        <div class="mu">${N.on ? `Сейчас показывается${N.at ? ' с ' + fdt(N.at) : ''}.` : 'Сейчас объявления нет.'}</div>`}</div>
      <div class="card"><h4>Входы на сайт</h4><div class="mu">Сейчас вошли: ${V ? ((V.sessions || []).length + ' сеансов, пользователей ' + new Set((V.sessions || []).map((x) => x.e)).size) : '—'}.</div>
        ${V ? `<button class="b" style="margin-top:10px" ${others.length ? '' : 'disabled'} onclick="ownKickAll()">Завершить входы всех, кроме меня (${others.length})</button>
        <div class="mu" style="margin-top:6px">Действует сразу: на открытых страницах появится экран входа. Несохранённое на их компьютерах не теряется — отправится после входа.</div>` : '<div class="mu">Нужен supabase/owner.sql (функции owner_server, owner_kick).</div>'}
        <div class="own-st">Заблокированы: ${((V && V.banned) || []).length}</div>${((V && V.banned) || []).map((b) => `<div class="own-li"><span><b>${esc(b.e)}</b> до ${fdt(b.until)}</span><button class="b s" onclick="ownBan('${qa(b.e)}',0)">Разблокировать</button></div>`).join('') || '<div class="mu">Никого</div>'}</div>
      ${vMfa()}
      ${vBackup()}
      ${vRestore()}
    </div>`;
  }
  // ── заморозка отчётов (sys 'freeze'): пока проект не согласован — «Закрыть отчёт» и выгрузка отчётов
  // недоступны во всех трёх городках, рабочий день по календарю. Разморозка: d = сегодня — с этого дня работа.
  function vFreeze() {
    const F = O.freeze || {}, v = F.v || {};
    return `<div class="card own-frz"><h4>Заморозка отчётов</h4>
      <div class="mu">Пока проект не согласован: во всех трёх городках нельзя закрыть отчёт и выгрузить отчёты ADR и Enclosement, не сохраняются копии и сводки дней. Заселение, Enclosement, брони и ключи работают как обычно.</div>
      ${F.err ? `<div class="mu" style="color:var(--rd)">${F.err === 'NOTABLE' ? 'Выполните заново supabase/owner.sql (таблица sys).' : esc(F.err)}</div>`
        : v.on ? `<div style="margin:10px 0"><span class="c y">Отчёты заморожены</span> <span class="mu">с ${fdt(v.at)}${v.by ? ' · ' + esc(v.by) : ''}</span></div>
          <button class="b p" onclick="ownFreeze(false)">Разморозить и начать работу</button>
          <div class="mu" style="margin-top:6px">Рабочий день во всех городках станет сегодняшним. Затем в каждом городке: «Проживание» → Данные → загрузить свежий файл ADR.</div>`
        : `<div style="margin:10px 0"><span class="c g">Отчёты работают</span>${v.at ? ` <span class="mu">разморожены ${fdt(v.at)}</span>` : ''}</div>
          <button class="b" onclick="ownFreeze(true)">Заморозить отчёты</button>`}</div>`;
  }
  window.ownFreeze = async (on) => {
    if (!confirm(on ? 'Заморозить отчёты во всех трёх городках?\n\n«Закрыть отчёт» и выгрузка отчётов станут недоступны, рабочий день — по календарю. Остальное работает как обычно.'
      : 'Разморозить отчёты?\n\nРабочий день во всех городках станет сегодняшним. Дальше загрузите свежий файл ADR в каждом городке.')) return;
    const v = on ? { on: true, at: new Date().toISOString(), by: me } : { on: false, at: new Date().toISOString(), by: me, d: iso(new Date()), from: ((O.freeze && O.freeze.v) || {}).at || '' };
    const { error } = await sb.from('sys').upsert([{ id: 'freeze', data: v }]);
    if (error) return toast('Не удалось: ' + (missingT(error) ? 'выполните supabase/owner.sql' : error.message));
    O.freeze = { v }; CAMPS.forEach((c) => { const D = O.camps[c.id]; if (D && D.kv) D.today = opDay(D); });
    for (const c of CAMPS) await hist(c, on ? 'Отчёты заморожены' : 'Отчёты разморожены', on ? 'разработчиком, до согласования' : 'рабочий день с ' + fdy(v.d));
    toast(on ? 'Отчёты заморожены во всех городках' : 'Отчёты разморожены · рабочий день ' + fdy(v.d)); draw();
  };
  window.ownNotice = async (on) => {
    const t = (($('#own-nt') || {}).value || '').trim(), lv = ($('#own-nl') || {}).value || 'info';
    if (on && !t) return toast('Напишите текст объявления');
    const v = { on: !!on, text: on ? t : ((O.notice && O.notice.v) || {}).text || '', lv, at: new Date().toISOString(), by: me };
    const { error } = await sb.from('sys').upsert([{ id: 'notice', data: v }]);
    if (error) return toast('Не удалось: ' + error.message);
    O.notice = { v }; await hist(CAMPS[0], 'Объявление', on ? t : 'убрано'); toast(on ? 'Объявление показано всем' : 'Объявление убрано'); draw();
  };
  window.ownKick = async (e) => {
    e = decodeURIComponent(e); if (!confirm('Завершить все входы ' + e + '? Ему придётся войти заново.')) return;
    const { data, error } = await sb.rpc('owner_kick', { p_email: e });
    if (error) return toast('Не удалось: ' + (missingF(error) ? 'выполните supabase/owner.sql' : error.message));
    await hist(CAMPS[0], 'Входы завершены', e); toast('Завершено входов: ' + (data || 0)); O.sv = await loadSv(); draw();
  };
  window.ownKickAll = async () => {
    const L = [...new Set(((O.sv && O.sv.sessions) || []).map((x) => x.e).filter((e) => e !== me))];
    if (!L.length || !confirm(`Завершить входы всех пользователей, кроме вас (${L.length})?`)) return;
    let n = 0; for (const e of L) { const { data, error } = await sb.rpc('owner_kick', { p_email: e }); if (!error) n += data || 0; }
    await hist(CAMPS[0], 'Входы завершены', 'все, кроме разработчика: ' + L.length); toast('Завершено входов: ' + n); O.sv = await loadSv(); draw();
  };
  window.ownBan = async (e, d) => {
    e = decodeURIComponent(e);
    if (d === undefined) { const x = prompt('Заблокировать ' + e + ' на сколько дней? (входы сразу завершатся)', '30'); if (x == null) return; d = parseInt(x, 10); if (!(d > 0)) return toast('Число дней больше 0'); }
    const { error } = await sb.rpc('owner_ban', { p_email: e, p_days: d });
    if (error) return toast('Не удалось: ' + (missingF(error) ? 'выполните supabase/owner.sql' : error.message));
    await hist(CAMPS[0], d ? 'Аккаунт заблокирован' : 'Аккаунт разблокирован', e + (d ? ' на ' + d + ' дн.' : ''));
    toast(d ? 'Заблокирован: ' + e : 'Разблокирован: ' + e); O.sv = await loadSv(); draw();
  };

  function draw() {
    const m = $('#main'); if (!m) return;
    if (!O.at) { m.innerHTML = `<div class="card">${O.busy ? 'Проверяю сервер, базу и данные трёх городков…' : O.err ? 'Ошибка: ' + esc(O.err) : ''}</div>`; return; }
    const S = srvChecks(), M = memChecks(), allEmp = new Map();
    CAMPS.forEach((c) => { const D = O.camps[c.id]; (D && D.people || []).forEach((p) => { const e = emp(p.emp); if (e) (allEmp.get(e) || allEmp.set(e, new Set()).get(e)).add(c.id); }); });
    const C = CAMPS.map((c) => ({ c, D: O.camps[c.id], L: campChecks(c, O.camps[c.id], allEmp) }));
    const E = (O.errs && O.errs.L) || [], d1 = E.filter((x) => Date.now() - Date.parse(x.at) < 864e5);
    const EL = { n: d1.length, L: [d1.length ? { lv: d1.length > 20 ? 'bad' : 'warn', t: 'Ошибок за сутки: ' + d1.length, d: 'Со всех компьютеров (' + new Set(d1.map((x) => x.email)).size + ' польз.) — вкладка «Ошибки»', L: [], fix: [] } : { lv: 'ok', t: 'Ошибок за сутки не было', d: E.length ? 'Всего в журнале: ' + E.length : '', L: [], fix: [] }] };
    const all = S.concat(M, EL.L, ...C.map((x) => x.L)), bad = all.filter((x) => x.lv === 'bad').length, warn = all.filter((x) => x.lv === 'warn').length, w = worst(all);
    document.title = (bad ? `(${bad}) ` : '') + 'Кабинет разработчика — ADR';
    const view = { ov: () => vOv(S, M, EL, C, all), camps: vCamps, data: vData, act: vAct, users: vUsers, errs: vErrs, srv: () => vSrv(S, M), ctl: vCtl }[O.tab] || (() => '');
    const pw = $('#own-rsp'), pwV = pw ? [pw.value, document.activeElement === pw] : null;   // пароль ночной копии: перерисовка не должна стирать набранное
    m.innerHTML = `
      <div class="card ctl-sum ${w}"><span class="ctl-i ${w}">${I[w]}</span><div style="flex:1"><div class="big"><b>${w === 'ok' ? 'Всё в порядке' : w === 'warn' ? 'Работает, есть на что посмотреть: ' + warn : 'Есть проблемы: ' + bad}</b></div>
        <div class="mu">Проверено ${fdt(O.at)} · ${bad} проблем, ${warn} предупреждений · ${O.auto ? 'обновляется каждые 2 минуты' : 'автообновление выключено'}</div></div>
        <label class="mu" style="display:flex;gap:6px;align-items:center"><input type="checkbox" ${O.auto ? 'checked' : ''} onchange="OWN.auto=this.checked;OWN.at&&ownRun()">авто</label>
        <button class="b p" onclick="ownRun()" ${O.busy ? 'disabled' : ''}>${O.busy ? 'Проверяю…' : 'Проверить снова'}</button></div>
      <div class="own-tabs">${TABS.map(([k, t]) => `<button class="pill ${O.tab === k ? 'on' : ''}" data-t="${k}" onclick="ownTab('${k}')">${t}${k === 'errs' && d1.length ? ` <span class="own-n">${d1.length}</span>` : ''}</button>`).join('')}</div>
      ${view()}`;
    if (O.tab === 'data') { ownDvDraw(); const q = $('#own-q'); if (q && O.dv.q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
    if (O.tab === 'act') ownActDraw();
    const pn = pwV && $('#own-rsp'); if (pn) { pn.value = pwV[0]; if (pwV[1]) pn.focus(); }
    const qr = $('#own-qr'); if (qr) qr.src = O.mfa.enr.qr;
  }

  // ───── вход ─────
  function showLogin(msg) {
    $('#main').innerHTML = `<form class="card own-login" onsubmit="event.preventDefault();ownLogin()">
      <h4>Кабинет разработчика</h4><div class="mu" style="margin-bottom:10px">Вход только для разработчика системы.</div>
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
  async function mfaNeed() {
    if (!sb.auth.mfa) return false;
    try { const { data } = await timeout(sb.auth.mfa.getAuthenticatorAssuranceLevel(), 10000); if (data && data.nextLevel === 'aal2' && data.currentLevel !== 'aal2') return true; } catch (e) {}
    try { const { data, error } = await timeout(sb.rpc('mfa_ok'), 10000); return !error && data === false; } catch (e) { return false; }
  }
  function showCode(email) {
    $('#main').innerHTML = `<form class="card own-login" onsubmit="event.preventDefault();ownCode()"><h4>Код с телефона</h4>
      <div class="mu" style="margin-bottom:10px">Откройте приложение-аутентификатор и введите 6 цифр для ADR.</div>
      <label class="lg-f"><span>Код</span><input id="ow-c" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label>
      <button class="b p" type="submit" style="margin-top:10px">Подтвердить</button><div id="ow-m" class="mu" style="margin-top:8px;color:var(--rd)"></div></form>`;
    $('#ow-c').focus();
    window.ownCode = async () => {
      const code = $('#ow-c').value.replace(/\D/g, ''), m = $('#ow-m');
      if (code.length !== 6) { m.textContent = 'Код — 6 цифр'; return; }
      m.textContent = 'Проверяю…';
      try {
        const { data, error } = await timeout(sb.auth.mfa.listFactors(), 15000); if (error) throw error;
        let last = null;
        for (const f of data.totp || []) { const r = await timeout(sb.auth.mfa.challengeAndVerify({ factorId: f.id, code }), 15000); if (!r.error) return signedIn(email); last = r.error; if (!/invalid/i.test(last.message || '')) break; }
        throw last || new Error('телефон не найден');
      } catch (e) { m.textContent = /invalid/i.test(e.message || '') ? 'Неверный код. Подождите новый и попробуйте ещё раз.' : 'Код не проверен: ' + (e.message || e); $('#ow-c').value = ''; $('#ow-c').focus(); }
    };
  }
  let timer = null;
  // идёт подключение телефона или восстановление — автообновление не перерисовывает страницу под руками
  const ownHold = () => !!((O.mfa && O.mfa.enr) || (O.rs && (O.rs.T || O.rs.gpg || O.rs.busy)));
  async function signedIn(email) {
    me = String(email || '').trim().toLowerCase();
    $('#ow-who').innerHTML = `${esc(me)} · <a href="#" onclick="ownLogout();return false">выйти</a>`;
    let ok = false;
    try { const { data, error } = await sb.from('owner').select('id').eq('id', me); ok = !error && (data || []).some((r) => String(r.id).toLowerCase() === me); } catch (e) {}
    if (!ok) { $('#main').innerHTML = `<div class="card own-deny"><h4>Нет доступа</h4><div class="mu">Этот кабинет — только для разработчика системы. Вы вошли как ${esc(me)}.</div><button class="b" style="margin-top:10px" onclick="ownLogout()">Выйти</button></div>`; return; }
    // подключён телефон, а вход пока только по паролю — просим код (без него база разработчику ничего не отдаёт)
    if (await mfaNeed()) return showCode(email);
    document.body.classList.add('own-in');
    loadMfa().then((m) => { O.mfa = m; if (O.at) draw(); });
    await run();
    clearInterval(timer); timer = setInterval(() => { if (O.auto && !document.hidden && !ownHold()) run(); }, 120000);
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
