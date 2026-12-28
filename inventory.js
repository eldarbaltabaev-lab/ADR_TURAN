// inventory.js — инвентаризация ключей: страница inventory.html, часть ADR.
// Вход и городок — общие с сайтом: страница подключает camp.js, ui.js и sync.js, поэтому отдельного логина нет.
// Кто живёт в комнатах и какие ключи выданы — из базы городка (DB.people, DB.keys), сразу, без файлов.
//
// Свои данные — таблица inv (Перманент permanent_inv, Кереге kerege_inv; supabase/v104.sql), одна запись — одна строка:
//   base — блоки и комнаты · br — список марок · ses — идущая инвентаризация · sum — итог городка (его видят и другие городки)
//   r:<комната> — ключи { c:[гость, ресепшн, горничные, аварийный], lock, code, note, ak } · h:<id> — проведённая инвентаризация
//   l:<id> — утеря · v:<id> — выдача · n:<id> — задание администратора · g:<id> — журнал изменений
// Номера замков видят только те, кто может менять данные городка: «просмотр» эту таблицу не читает (правило в самой базе).
// Номера замков, комнаты и имена в код не вписывать — репозиторий публичный.

// ───────── то, что ждут ui.js и sync.js от любой страницы ─────────
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let DB = { rooms: {}, people: [], assign: [], hist: [], nid: 1, book: [], enc: [], keys: [] };
function load() {
  try { Object.assign(DB, JSON.parse(CAMP_STORE.get(CAMP.ls) || '{}')); }
  catch (e) { CAMP_STORE.note('err', '⚠ Копия базы на этом компьютере повреждена и не прочитана. Данные загрузятся из облака.'); console.warn('Хранилище: копия базы повреждена', e); }
}
load();
const save = () => {};                      // базу проживания эта страница только читает
const toast = (m) => { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), 3000); };

(function () {
const CAMPS = {
  turan: { id: 'turan', name: 'Туран', prefix: '' },
  permanent: { id: 'permanent', name: 'Перманент', prefix: 'permanent_' },
  kerege: { id: 'kerege', name: 'Кереге', prefix: 'kerege_' },
};
const CAMP = CAMPS[window.CAMP.id], PX = CAMP.prefix;
const SVCSET = new Set(), isSvc = (id) => SVCSET.has(id);      // служебные блоки (техкомнаты, офисы): нормы 5 ключей у них нет
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ───────── строки таблицы inv ⇄ состояние страницы (S) ─────────
const BAD = /['"<>`\\&|;(){}\n\r]/;             // такие номера строк, блоков и комнат из облака не принимаем
const stab = (v) => (Array.isArray(v) ? '[' + v.map(stab).join() + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => JSON.stringify(k) + ':' + stab(v[k])).join() + '}' : JSON.stringify(v ?? null));
const num = (v, m = 99999) => Math.max(0, Math.min(m, Math.round(+v || 0))), str = (v, n = 300) => String(v ?? '').slice(0, n);
const day = (v) => (/^\d{4}-\d\d-\d\d$/.test(v || '') ? v : ''), four = (a) => [0, 1, 2, 3].map((i) => num(a && a[i], 99));
const okId = (v) => !!v && !BAD.test(v);
const cleanD = (L) => (Array.isArray(L) ? L : []).filter((b) => b && okId(String(b.id || ''))).map((b) => {
  const seen = new Set();
  const rooms = (b.rooms || []).filter((r) => r && okId(String(r.n ?? '')) && !seen.has(String(r.n)) && seen.add(String(r.n))).map((r) => (r.name ? { n: r.n, name: str(r.name, 80) } : { n: r.n }));
  return b.mf ? { id: String(b.id), mf: true, rooms } : { id: String(b.id), rooms };
});
const cleanM = (m) => { const o = {}; Object.entries(m || {}).forEach(([k, v]) => { if (okId(k) && v) o[k] = { lock: str(v.lock, 40), code: str(v.code, 40) }; }); return o; };
const cleanH = (h) => {
  const snap = {}; Object.entries(h.snap || {}).forEach(([k, a]) => { if (okId(k)) snap[k] = four(a); });
  return { id: str(h.id, 40), due: day(h.due) || str(h.at, 10), at: str(h.at, 40), snap, m: cleanM(h.m), un: num(h.un), have: num(h.have), exp: num(h.exp), by: str(h.by, 80),
    issues: (h.issues || []).filter((x) => Array.isArray(x) && okId(String(x[0]))).map((x) => [x[0], ...four(x.slice(1))]) };
};
const cleanReg = (e) => ({ ...e, id: str(e.id, 40), at: day(e.at) || ymd(new Date()), room: str(e.room, 80), kind: num(e.kind, 4), qty: num(e.qty, 99) || 1 });
const cleanN = (n) => ({ id: str(n.id, 40), camp: str(n.camp, 20), kind: n.kind === 'inventory' ? 'inventory' : 'other', due: day(n.due), text: str(n.text, 1000), by: str(n.by, 120), created: str(n.created, 40), seen: !!n.seen, done: !!n.done, doneAt: str(n.doneAt, 40) });
const cleanSum = (a) => ({ camp: str(a.camp, 20), name: str((CAMPS[a.camp] || {}).name || a.name, 40), have: num(a.have), exp: num(a.exp), bad: num(a.bad), rooms: num(a.rooms), svc: num(a.svc), W: [0, 1, 2, 3].map((i) => num(a.W && a.W[i])),
  blocks: (a.blocks || []).filter((b) => b && okId(String(b.id))).map((b) => ({ id: b.id, h: num(b.h), e: num(b.e), bad: num(b.bad) })), last: day(a.last), ses: !!a.ses, lost: num(a.lost), out: num(a.out), at: str(a.at, 40) });
const kind = (id) => { const i = id.indexOf(':'); return i < 0 ? [id, ''] : [id.slice(0, i), id.slice(i + 1)]; };
// строка облака → в состояние (d === null — строки больше нет)
function putRow(T, id, d) {
  const [k, x] = kind(id), S = T.S;
  if (k === 'base') { T.D = cleanD(d && d.blocks); T.D.forEach((b) => (b.mf ? SVCSET.add(b.id) : 0)); }
  else if (k === 'br') { if (d) S.br = (d.v || []).map((v) => str(v, 40)).filter(Boolean); }
  else if (k === 'ses') S.ses = d && d.v ? { due: day(d.v.due) || ymd(new Date()), start: str(d.v.start, 40), ok: {} } : null;
  else if (k === 'adr') S.adr = d && d.v ? { at: str(d.v.at, 40), name: str(d.v.name, 200) } : undefined;
  else if (k === 'r') {
    Object.keys(S.ak).forEach((i) => { if (S.ak[i].room === x) delete S.ak[i]; });
    if (!d) { delete S.c[x]; delete S.m[x]; delete S.n[x]; return; }
    S.c[x] = four(d.c); S.m[x] = { lock: str(d.lock, 40), code: str(d.code, 40) };
    if (d.note) S.n[x] = str(d.note); else delete S.n[x];
    Object.entries(d.ak || {}).forEach(([i, a]) => { if (okId(i)) S.ak[i] = { room: x, d: num(a.d, 9), r: num(a.r, 9), at: str(a.at, 40) }; });
  } else if (k === 'h' || k === 'l' || k === 'v') {
    const f = { h: 'hist', l: 'lost', v: 'mv' }[k], i = S[f].findIndex((e) => e.id === x);
    if (!d) { if (i >= 0) S[f].splice(i, 1); return; }
    const e = k === 'h' ? cleanH({ ...d, id: x }) : cleanReg({ ...d, id: x });
    if (i >= 0) S[f][i] = e; else { S[f].push(e); S[f].sort((a, b) => String(a.at).localeCompare(String(b.at))); }
  }
}
// состояние → строка облака (undefined — такой строки нет)
function rowOf(T, id, ak) {
  const [k, x] = kind(id), S = T.S, z = (v) => v || undefined;
  if (k === 'base') return T.D.length ? { blocks: T.D } : undefined;
  if (k === 'br') return S.br ? { v: S.br } : undefined;
  if (k === 'ses') return S.ses ? { v: { due: S.ses.due, start: S.ses.start } } : undefined;
  if (k === 'adr') return S.adr ? { v: S.adr } : undefined;
  if (k === 'r') {
    if (!S.c[x]) return undefined;
    const m = S.m[x] || {}, A = ak ? ak[x] : Object.entries(S.ak).filter(([, a]) => a.room === x).reduce((o, [i, a]) => ({ ...(o || {}), [i]: { d: a.d, r: a.r, at: a.at } }), undefined);
    return { c: S.c[x], lock: z(m.lock), code: z(m.code), note: z(S.n[x]), ak: A };
  }
  const f = { h: 'hist', l: 'lost', v: 'mv' }[k], e = f && S[f].find((y) => y.id === x);
  return e || undefined;
}
const akBy = (S) => { const o = {}; Object.entries(S.ak).forEach(([i, a]) => ((o[a.room] = o[a.room] || {})[i] = { d: a.d, r: a.r, at: a.at })); return o; };
const idsOf = (T) => ['base', 'br', 'ses', 'adr', ...Object.keys(T.S.c).map((x) => 'r:' + x), ...T.S.hist.map((e) => 'h:' + e.id), ...T.S.lost.map((e) => 'l:' + e.id), ...T.S.mv.map((e) => 'v:' + e.id)];
const emptyS = () => ({ c: {}, m: {}, n: {}, ak: {}, hist: [], lost: [], mv: [], ses: null });
const own = () => ({ get D() { return D; }, set D(v) { D = v; R = flat(D); }, S });
const flat = (L) => L.flatMap((b) => b.rooms.map((r) => ({ id: b.id + '-' + r.n, b: b.id, r })));

// ───────── облако: загрузка, отправка изменённых строк, приём чужих ─────────
const BASE = new Map();                     // какой эта страница знает таблицу в облаке: номер строки → JSON
const SENT = new Map();                     // недавно отправленное: своё эхо, пришедшее с опозданием, не должно откатить новую правку
let ready = false, svT = null, busy = false, again = false, dirty = false, fails = 0, live = '', lastAt = '', held = null, stopT = '';
const PEND = 'adr_inv_pend_' + CAMP.id;     // правки, не дошедшие до облака (нет связи, вкладку закрыли) — на этом компьютере, до отправки
const setSy = (t, c) => { const e = $('#sy'); if (e) { e.textContent = t; e.className = c || 'mu'; } };
const errT = (e) => { const m = (e && e.message) || String(e); return /relation|does not exist|PGRST205|schema cache/i.test(m) ? 'в базе нет таблицы инвентаризации' : /row-level|policy|permission/i.test(m) ? 'нет прав на изменение' : /fetch|network|timeout/i.test(m) ? 'нет связи' : m; };
function save() { if (!S || !ready) return; dirty = true; setSy('Сохраняется…'); clearTimeout(svT); svT = setTimeout(push, 700); }
function diff() {
  const T = own(), ak = akBy(S), up = [], del = [], have = new Set();
  idsOf(T).forEach((id) => { const d = rowOf(T, id, ak); if (d === undefined) return; have.add(id); const j = stab(d); if (BASE.get(id) !== j) up.push([id, j]); });
  BASE.forEach((_, id) => { if (!have.has(id)) del.push(id); });
  return { up, del };
}
async function push() {
  clearTimeout(svT);
  if (!S || !ready) return;
  if (busy) { again = true; return; }
  busy = true; again = false;
  try {
    const { up, del } = diff(), now = Date.now();
    for (let i = 0; i < up.length; i += 400) {
      const P = up.slice(i, i + 400);
      P.forEach(([id, j]) => SENT.set(id, (SENT.get(id) || []).filter((x) => now - x.at < 15000).concat({ j, at: now })));
      await sbInv.put(PX, P.map(([id, j]) => ({ id, data: JSON.parse(j) })));
      P.forEach(([id, j]) => BASE.set(id, j));
    }
    if (del.length) { await sbInv.del(PX, del); del.forEach((id) => BASE.delete(id)); }
    if (up.length || del.length) await sbInv.put(PX, [{ id: 'sum', data: { ...mySumm(), at: new Date().toISOString() } }]);
    fails = 0; dirty = again;
    if (!again) { try { localStorage.removeItem(PEND); } catch (e) {} setSy('Сохранено', 'ok'); }
  } catch (e) {
    console.warn('инвентаризация: не сохранено', e);
    dirty = true; keep(); setSy('Не сохранено: ' + errT(e) + '. Повторю сам', 'er');
    svT = setTimeout(push, [3000, 5000, 15000, 30000][Math.min(fails++, 3)]);
  }
  busy = false;
  if (again && !fails) push();
}
// неотправленное — на диск этого компьютера: номер строки → [что было в облаке, что стало здесь]
function keep() {
  const { up, del } = diff(), o = {};
  up.forEach(([id, j]) => (o[id] = [BASE.get(id) ?? null, j])); del.forEach((id) => (o[id] = [BASE.get(id), null]));
  try { if (Object.keys(o).length) localStorage.setItem(PEND, JSON.stringify({ u: window.sbEmail || '', at: new Date().toISOString(), rows: o })); } catch (e) { toast('Память браузера переполнена: не закрывайте страницу, пока вверху не появится «Сохранено»'); }
}
function takePend() {
  let P; try { P = JSON.parse(localStorage.getItem(PEND) || 'null'); } catch (e) { P = null; }
  if (!P || !P.rows) return;
  let n = 0, x = 0;
  Object.entries(P.rows).forEach(([id, [was, j]]) => {
    const c = BASE.get(id) ?? null;
    if (c === j) return;
    if (c === was) { putRow(own(), id, j && JSON.parse(j)); n++; }
    else if (id.startsWith('r:') && was && j && c) { putRow(own(), id, mergeRoom(JSON.parse(was), JSON.parse(j), JSON.parse(c))); n++; }
    else x++;
  });
  if (n || x) toast('Правки, сделанные без связи: отправляю ' + n + (x ? ', не приняты (изменены на другом компьютере): ' + x : ''));
  if (n) { logEv('ses', 'Отправлены правки, сделанные без связи: ' + n); save(); } else try { localStorage.removeItem(PEND); } catch (e) {}
}
// комнату меняли и здесь, и на другом компьютере: каждое поле — от того, кто его менял
function mergeRoom(was, mine, th) {
  const o = { ...th }, ch = (f) => stab(was[f]) !== stab(mine[f]);
  if (ch('ak') && stab(was.ak) !== stab(th.ak)) { /* оба перенесли ключи из ADR: счёт — из облака, недостающее перенесёт adrKeysApply */ }
  else { o.c = th.c.map((v, i) => (mine.c[i] !== was.c[i] ? mine.c[i] : v)); if (ch('ak')) o.ak = mine.ak; }
  ['lock', 'code', 'note'].forEach((f) => { if (ch(f)) o[f] = mine[f]; });
  return o;
}
// пришла строка из облака; true — на экране есть что обновить
function take(id, d) {
  if (!okId(id) || id === 'sum' || id.startsWith('g:')) return false;
  if (id.startsWith('n:')) { const i = NOTES.findIndex((n) => n.id === id.slice(2)); if (i >= 0) NOTES.splice(i, 1); if (d) NOTES.push(cleanN({ ...d, id: id.slice(2) })); sortN(); return true; }
  const T = own(), was = BASE.get(id), cur = rowOf(T, id), mine = cur === undefined ? undefined : stab(cur);
  let th;
  if (d) { const t = { D: [], S: emptyS() }; putRow(t, id, d); th = stab(rowOf(t, id)); }
  if (th === was) return false;
  if (th !== undefined && (SENT.get(id) || []).some((x) => x.j === th && Date.now() - x.at < 15000)) return false;
  if (th === undefined) BASE.delete(id); else BASE.set(id, th);
  if (mine === th) return false;
  if (mine === was || th === undefined) putRow(T, id, th === undefined ? null : JSON.parse(th));
  else if (id.startsWith('r:') && was && mine) { putRow(T, id, mergeRoom(JSON.parse(was), JSON.parse(mine), JSON.parse(th))); save(); }
  else save();                                // остальное меняли и здесь: остаётся своя, более поздняя правка
  return true;
}
let seenB = false;
function onRow(ev) {
  if (held) { held.push(ev); return; }
  const id = String((ev.new && ev.new.id) || (ev.old && ev.old.id) || ''), del = ev.eventType === 'DELETE';
  if (take(id, del ? null : ev.new.data)) { if (id.startsWith('n:') && !del && ev.eventType === 'INSERT') noteIn(ev.new.data); if (id === 'base') mig(); soon(); }
}
// чужие правки на экран: сразу, но не вырывая поле, в котором сейчас печатают
let soonT = null, waitR = false;
function soon() {
  clearTimeout(soonT);
  soonT = setTimeout(() => {
    const a = document.activeElement;
    if (a && a.closest('.inv') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) {
      waitR = true;
      document.querySelectorAll('#main [data-q]').forEach((t) => { const p = t.dataset.q.split('|'), v = S.c[p[0]]; if (t !== a && v && t.value !== String(v[p[1]])) { t.value = v[p[1]]; t.closest('tr').querySelector('.sm').innerHTML = sumH(R.find((r) => r.id == p[0])); } });
      lite();
    } else { waitR = false; render(); }
  }, 150);
}
document.addEventListener('focusout', () => { if (waitR) soon(); });
// всё заново (вход, восстановление связи) или только новое — раз в минуту, если что-то не дошло по живому каналу
async function pull(full) {
  const since = full || !lastAt ? '' : new Date(Date.parse(lastAt) - 5000).toISOString();
  const L = await sbInv.list(PX, since);
  let n = 0;
  L.forEach((r) => { if (r.updated_at > lastAt) lastAt = r.updated_at; if (take(r.id, r.data)) n++; });
  if (full) { const H = new Set(L.map((r) => r.id)); [...BASE.keys()].forEach((id) => { if (!H.has(id) && take(id, null)) n++; }); NOTES.filter((x) => x.camp == CAMP.id && !H.has('n:' + x.id)).forEach((x) => { take('n:' + x.id, null); n++; }); }
  if (n) { mig(); soon(); }
}
async function loadCamp() {
  held = [];
  if (!live) sbInv.sub(PX, onRow, (st) => {
    if (st === 'SUBSCRIBED' && live && live !== 'SUBSCRIBED') pull(true).catch((e) => console.warn('инвентаризация: сверка', e));
    live = st;
  });
  const L = await sbInv.list(PX, '');
  D = []; R = []; S = emptyS(); BASE.clear(); NOTES = NOTES.filter((n) => n.camp != CAMP.id);
  L.sort((a, b) => (a.id === 'base' ? -1 : b.id === 'base' ? 1 : 0)).forEach((r) => { if (r.updated_at > lastAt) lastAt = r.updated_at; take(r.id, r.data); });
  mig(); ready = true;
  const h = held; held = null; h.forEach(onRow);
  if (D.length) takePend();
}
addEventListener('beforeunload', (e) => { if (dirty) keep(); if (dirty && !window.sbKicked) { e.preventDefault(); e.returnValue = ''; } });
addEventListener('pagehide', () => { if (dirty) keep(); });
addEventListener('online', () => { if (dirty) push(); });
setInterval(() => { if (ready && !document.hidden && !busy) pull(live !== 'SUBSCRIBED').catch(() => {}); }, 60000);
window.invFlush = async () => { await flushLog(); if (dirty) await push(); return !dirty; };   // ui.js: перед переходом на другую страницу

// ───────── состояние и мелочи ─────────
let D=[],R=[],S=null,SUMM={},ROLE='user',NOTES=[],ADM={};
const NORM=5,sum=a=>a[0]+a[1]+a[2]+a[3];
let V={t:'home'};
function defBr(){return ['KALE','ЗУБЕР']}
function mig(){for(const k of['c','m','n','ak'])if(!S[k])S[k]={};for(const k of['hist','lost','mv'])if(!S[k])S[k]=[];if(!S.br)S.br=defBr();R.forEach(x=>{if(!S.c[x.id])S.c[x.id]=[0,0,0,0]})}
const lk=(x,m)=>{const l=(m||S.m)[x.id]||{lock:'',code:''};return{lock:l.lock||'',code:l.lock=='KALE'?l.code||'':''}};
const cnt=b=>R.filter(x=>lk(x).lock==b).length;
const pad=n=>String(n).padStart(2,'0'),ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const MN=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
const fmt=s=>{const p=s.split('-');return +p[2]+' '+MN[p[1]-1]};

const svg=p=>'<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+p+'</svg>';
const P={g:'<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',h:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',t:'<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>',d:'<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
 b:'<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4h6v3H9zM9 12h6M9 16h4"/>',s2:'<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',o:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/>',light:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',dark:'<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',auto:'<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
 k:'<circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v4M15 12v3"/>',l:'<path d="M15 5l-7 7 7 7"/>',r:'<path d="M9 5l7 7-7 7"/>',w:'<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.1"/>',u:'<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',p:'<path d="M7 9V3h10v6M7 17H4v-7h16v7h-3"/><rect x="7" y="14" width="10" height="7"/>',s:'<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'};
const U=[],badL=()=>R.filter(x=>!isSvc(x.b)&&sum(S.c[x.id])!=NORM);
function undo(){const u=U.pop();if(!u||!S.ses){toast('Нечего отменять');return}logCnt(u[0],u[1],S.c[u[0]][u[1]],u[2]);S.c[u[0]][u[1]]=u[2];save();render();toast('Отменено: комната '+u[0])}
const pill=(c,t)=>'<span class="pill '+c+'">'+t+'</span>';
const grp=id=>isSvc(id)?'Служебные':'Блоки '+id[0];
function stats(b){let e=0,h=0,k=0,bad=0;b.rooms.forEach(r=>{const id=b.id+'-'+r.n,t=sum(S.c[id]);h+=t;if(!isSvc(b.id)){e+=NORM;if(t!=NORM)bad++}if(S.ses&&S.ses.ok[id])k++});return{e,h,k,bad,n:b.rooms.length}}

// ───────── страницы ─────────
const HEAD='<thead><tr><th>№<th>Марка / номер ключа<th>Гость<th>Ресепшн<th>Горн.<th>Авар.<th>Итог</thead>';
function dots(t,mf){let h='';const n=mf?Math.min(Math.max(t,1),5):5;for(let i=0;i<n;i++)h+='<i class="'+(i<t?(t>5?'er':t==5?'ok':'on'):'')+'"></i>';return '<span class="dots">'+h+'</span>'}

function vHome(){let E=0,H=0,B=0,K=0,N=0;const W=[0,0,0,0],G={},bd=[];
 D.forEach(b=>{const s=stats(b);if(!isSvc(b.id)){E+=s.e;H+=s.h;B+=s.bad;N+=s.n;b.rooms.forEach(r=>{const id=b.id+'-'+r.n,a=S.c[id];a.forEach((v,i)=>W[i]+=v);if(sum(a)!=NORM)bd.push([id,b.id,sum(a)-NORM])})}K+=s.k;(G[grp(b.id)]=G[grp(b.id)]||[]).push([b,s])});
 const pc=E?Math.round(H/E*100):0,nm=['Гости','Ресепшн','Горничные','Аварийный'];
 let h='<section class="hero"><div><p class="k">Ключей на месте</p><h1>'+H+'<small>из '+E+'</small></h1><p class="mu" style="margin:0">'+pc+'% от нормы. '+(B?'В '+B+' из '+N+' комнат ключей не '+NORM:'Во всех '+N+' комнатах по '+NORM+' ключей')+'.</p></div>'+ring(pc)+'<div class="acts">'+(S.ses?'<span class="sess">Идёт инвентаризация</span><button class="pr" data-a="finish">Завершить</button>':'<button class="pr" data-a="start">Начать инвентаризацию</button>')+'<button class="gh" data-a="adr">Файл проживания</button><button class="gh" data-a="xlsx">Отчёт в Excel</button></div></section>';
 h+='<div class="two"><div class="card"><h3>Где сейчас ключи</h3><div class="stk">'+W.map((v,i)=>'<i class="c'+i+'" style="flex:'+(v||.01)+'"></i>').join('')+'</div><div class="lg">'+W.map((v,i)=>'<span><i class="c'+i+'"></i>'+nm[i]+' <b>'+v+'</b></span>').join('')+'</div><h3 style="margin-top:26px">Марки замков</h3>'+S.br.slice(0,5).map(b=>{const n=cnt(b);return '<div class="br"><span>'+esc(b)+'</span><div class="bar"><i style="width:'+(N?Math.round(n/N*100):0)+'%"></i></div><b>'+n+'</b></div>'}).join('')+'</div>';
 h+='<div class="card"><h3>Требуют внимания</h3>'+(bd.length?bd.slice(0,14).map(x=>'<button class="ich" data-go="'+x[1]+'"><b>'+x[0]+'</b>'+pill(x[2]<0?'wa':'er',(x[2]>0?'+':'')+x[2])+'</button>').join('')+(bd.length>14?'<p>и ещё '+(bd.length-14)+' — в разделе «Расхождения»</p>':''):'<p class="empty">Расхождений нет. Везде норма.</p>')+'</div></div>';
 Object.keys(G).forEach(g=>{h+='<h3 class="gt">'+g+'</h3><div class="grid">'+G[g].map(a=>{const b=a[0],s=a[1],mf=isSvc(b.id),pc=mf||!s.e?0:Math.min(100,Math.round(s.h/s.e*100));
  return '<button class="bc'+(mf?'':s.bad?' bdc':' okc')+'" data-go="'+esc(b.id)+'"><div class="bt"><b>'+b.id+'</b>'+(mf?'':s.bad?pill('wa',s.bad+' не 5/5'):pill('ok','всё на месте'))+'</div><div class="bnum">'+s.h+(mf?'':'<small> / '+s.e+'</small>')+'</div><div class="bar"><i class="'+(!mf&&s.h==s.e?'ok':'')+'" style="width:'+pc+'%"></i></div><div class="bf">'+s.n+' комнат'+''+'</div></button>'}).join('')+'</div>'});
 return h}
const bv=x=>{const l=lk(x).lock,i=S.br.indexOf(l)+1;return !l?'0':i>0?String(i):'–'};
function bcell(x){const l=lk(x),o=[''].concat(S.br);if(l.lock&&!S.br.includes(l.lock))o.push(l.lock);
 return '<input class="bn" type="text" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="Номер марки" data-bn="'+x.id+'" value="'+bv(x)+'"><span class="bl">'+(esc(l.lock)||'не указана')+'</span><input class="cd" data-c="'+x.id+'" value="'+esc(l.code)+'" placeholder="номер" size="7" autocomplete="off"'+(l.lock=='KALE'?'':' hidden')+'>'}
const leg=()=>'<div class="leg">'+S.br.slice(0,9).map((b,i)=>'<span><b>'+(i+1)+'</b>'+esc(b)+'</span>').join('')+'<span><b>0</b>не указана</span></div>';
const sumH=x=>{const t=sum(S.c[x.id]),d=NORM-t,mf=isSvc(x.b);return dots(t,mf)+(mf?pill('',t+' шт.'):d>0?pill('wa','не хватает '+d):d<0?pill('er','лишних '+(-d)):pill('ok','5/5'))};
function rows(list,full){const on=!!S.ses;return list.map(x=>{const id=x.id,a=S.c[id];
 return '<tr><td class="rn">'+(full?id:x.r.n)+'<td class="bk">'+bcell(x)+(x.r.name?'<div class="nm">'+esc(x.r.name)+'</div>':'')+adrLine(x)+adrKLine(x)+'<input class="nt" data-n="'+id+'" placeholder="Заметка к комнате" value="'+esc(S.n[id]||'')+'">'+a.map((v,k)=>'<td><input class="qn'+(k!=1?' d2':'')+'" type="text" inputmode="numeric" maxlength="1" autocomplete="off" aria-label="'+['Гость','Ресепшн','Горничные','Аварийный'][k]+'" data-q="'+id+'|'+k+'"'+(k!=1?' tabindex="-1"':'')+' value="'+v+'"'+(on?'':' readonly')+'>').join('')+'<td class="sm">'+sumH(x)}).join('')}
const tip='<p class="hint">Нажмите на поле марки: откроется список марок с номерами. Введите цифру или нажмите на марку. Если у марки есть номер ключа (KALE), курсор перейдёт на него: наберите номер и нажмите Enter. Дальше только ресепшн, затем следующая комната. Гость, горничные и аварийный уже заполнены: чтобы изменить, нажмите на них мышкой или стрелкой. Всё сохраняется сразу.</p>';
const noSes='<p class="hint">Чтобы менять количество ключей, нажмите «Начать инвентаризацию» вверху.</p>';
function vBlock(){const i=D.findIndex(x=>x.id==V.id),b=D[i],s=stats(b),f=V.f||'all',mf=isSvc(b.id);let L=R.filter(x=>x.b==b.id);
 const bad=x=>!mf&&sum(S.c[x.id])!=NORM,todo=x=>!(S.ses&&S.ses.ok[x.id]),nb=L.filter(bad).length,nt=L.filter(todo).length;
 if(f=='bad')L=L.filter(bad);if(f=='todo')L=L.filter(todo);if(V.m)L=L.filter(x=>lk(x).lock==V.m);
 const ch=(k,t)=>'<button class="chip'+(f==k?' on':'')+'" data-f="'+k+'">'+t+'</button>';
 const car='<div class="car"><button class="cb" data-car="-1" aria-label="Назад">'+svg(P.l)+'</button><div class="cs" id="cs">'+D.map(z=>{const q=stats(z);return '<button class="cc'+(z.id==b.id?' on':'')+'" data-a="nav" data-id="'+z.id+'"><b>'+z.id+'</b><small>'+(isSvc(z.id)?q.n+' комн.':q.bad?q.bad+' не 5/5':'всё ок')+'</small></button>'}).join('')+'</div><button class="cb" data-car="1" aria-label="Вперёд">'+svg(P.r)+'</button></div>';
 const bs='<select data-fm aria-label="Марка">'+[''].concat(S.br).map(m=>'<option value="'+esc(m)+'"'+(m==(V.m||'')?' selected':'')+'>'+(m?esc(m):'Все марки')+'</option>').join('')+'</select>';
 return car+'<div class="tb"><h2>Блок '+b.id+'</h2><span class="mu" id="bt">'+s.h+(s.e?' из '+s.e:'')+' ключей</span><span class="sp"></span>'+''+'<button class="sc" data-a="print">'+svg(P.p)+'Печать</button><button class="sc" data-a="csv">CSV</button><button class="pr" data-a="xlsx">Excel</button></div><div class="tb">'+ch('all','Все '+s.n)+ch('bad','Не 5/5 '+nb)+''+bs+'</div>'+(S.ses?tip:noSes)+(L.length?'<div class="w"><table>'+HEAD+rows(L)+'</table></div>':'<p class="empty">В этом списке ничего нет.</p>')}
function vIssues(){const l=badL(),sh=l.filter(x=>sum(S.c[x.id])<NORM).length;return '<div class="tb"><h2>Расхождения</h2><span class="mu">комнат: '+l.length+(l.length?' · не хватает до '+NORM+': '+sh+' · больше '+NORM+': '+(l.length-sh):'')+'</span><span class="sp"></span>'+(sh?'<button class="sc" data-a="short">Не хватает до '+NORM+' (Excel)</button>':'')+'</div>'+(S.ses||!l.length?'':noSes)+(l.length?'<div class="w"><table>'+HEAD+rows(l,1)+'</table></div>':'<p class="empty">Везде норма: в каждой комнате по '+NORM+' ключей.</p>')}
function vHist(){if(!S.hist.length)return '<p class="empty">Проведённых инвентаризаций пока нет. После завершения здесь появится отчёт с расхождениями.</p>';
 return (S.hist.length>1||S.ses?'<div class="acts" style="margin-bottom:14px"><button class="pr" data-v="cmp">Сравнить инвентаризации</button></div>':'')+S.hist.map((h,i)=>({h,i})).reverse().map(o=>{const h=o.h,pv=S.hist[o.i-1],dx=pv?h.have-pv.have:null;return '<details class="card"><summary><b>'+fmt(h.due)+'</b> '+pill(h.issues.length?'wa':'ok',h.issues.length?h.issues.length+' комн. не 5/5':'без расхождений')+(dx==null?'':' '+pill(dx<0?'er':dx>0?'ok':'',(dx>0?'+':'')+dx+' к прошлой'))+' <span class="mu">'+h.have+' из '+h.exp+' ключей'+(h.un?', не проверено '+h.un:'')+' · '+new Date(h.at).toLocaleString('ru-RU')+'</span></summary><p>Расхождения (гость / ресепшн / горничные / аварийный):</p>'+(h.issues.map(x=>'<div class="row"><b>'+x[0]+'</b> '+x.slice(1).join(' / ')+' — всего '+(x[1]+x[2]+x[3]+x[4])+'</div>').join('')||'<div class="row">Расхождений нет.</div>')+'<div class="acts" style="margin-top:14px"><button class="pr" data-a="hx" data-i="'+o.i+'">Отчёт в Excel</button><button class="sc" data-a="hcsv" data-i="'+o.i+'">CSV</button><button class="sc er" data-a="hdel" data-i="'+o.i+'">Удалить</button></div></details>'}).join('')}

function vSearch(){const q=V.q.toLowerCase(),l=R.filter(x=>(x.id+' '+lk(x).lock+' '+lk(x).code+' '+x.r.name).toLowerCase().includes(q));
 return '<div class="tb"><h2>Поиск: «'+esc(V.q)+'»</h2><span class="mu">найдено '+l.length+'</span></div>'+(l.length?'<div class="w"><table>'+HEAD+rows(l.slice(0,60),1)+'</table></div>':'<p class="empty">Ничего не найдено. Проверьте номер ключа или марку.</p>')}
function vBr(){const rows=S.br.map(b=>{const n=cnt(b);return '<tr><td><b>'+(S.br.indexOf(b)+1)+'. '+esc(b)+'</b><td>'+n+'<td><div class="acts"><button class="sc" data-a="mv" data-b="'+esc(b)+'" data-t="-1">↑</button><button class="sc" data-a="mv" data-b="'+esc(b)+'" data-t="1">↓</button><button class="sc" data-a="ren" data-b="'+esc(b)+'">Переименовать</button>'+(n?'':'<button class="sc er" data-a="delb" data-b="'+esc(b)+'">Удалить</button>')+'</div>'}).join('');
 return '<p class="hint" style="margin-top:0">Марку комнаты меняют в списке блока. Переименование меняет марку во всех комнатах сразу, так можно объединить опечатки.</p><div class="w" style="margin-top:12px"><table><thead><tr><th>Марка<th>Комнат<th></thead>'+rows+'<tfoot><tr><td class="mu">Не указана<td>'+cnt('')+'<td></tfoot></table></div><div class="add"><input id="nb" placeholder="Новая марка"><button class="pr" data-a="addb">Добавить марку</button></div>'}
function vData0(){return '<div class="card"><b>Отчёт и резервная копия</b><p>Отчёт в Excel: у Перманента по вашему исходному файлу, у остальных городков новый файл со сводкой и листом на каждый блок. Данные хранятся в общей базе ADR и входят в её ночную копию.</p><div class="acts"><button class="pr" data-a="xlsx">Отчёт в Excel</button><button class="sc" data-a="json">Скачать копию (JSON)</button>'+(ROLE=='admin'?'<button class="sc" data-a="import">Загрузить копию</button>':'')+'<button class="sc" data-a="csv">Все блоки в CSV</button><button class="sc" data-a="short" title="Только комнаты, где ключей меньше '+NORM+' — сколько не хватает">Не хватает до '+NORM+' (Excel)</button></div></div>'+(ROLE=='admin'?vMove()+'<div class="card"><b>Начать заново</b><p>Обнулит количество ключей и марки во всех комнатах и удалит историю. Блоки и список марок останутся. Доступно администратору.</p><button class="sc er" data-a="reset">Сбросить всё</button></div>':'')}
function vData(){const on=document.documentElement.dataset.dense=='on';return vAdr()+'<div class="card"><b>Файл проживания</b><p>Обычно не нужен: число гостей берётся из ADR само. Из листа «Список ADR» берётся число проживающих в каждой комнате и записывается в поле «Гость». '+(S.adr?'Последняя загрузка: '+esc(S.adr.name)+', '+new Date(S.adr.at).toLocaleString('ru-RU')+'.':'Файл ещё не загружали.')+'</p><button class="pr" data-a="adr">Загрузить файл проживания</button></div>'+vData0()+'<div class="card"><b>Вид таблиц</b><p>Плотный вид помещает больше комнат на экран. Клавиши: «/» — поиск, Ctrl+Z — отменить последнее изменение.</p><div class="acts"><button class="'+(on?'sc':'pr')+'" data-a="dense" data-t="off">Обычный</button><button class="'+(on?'pr':'sc')+'" data-a="dense" data-t="on">Плотный</button></div></div>'}
function navR(){const nk=['hist','data','br','issues','all','adm','reg','cmp'].includes(V.t)?V.t:'home',bl=badL().length;$('#nav').innerHTML=[['home','g','Блоки'],['issues','w','Расхождения'],['hist','h','История'],['reg','b','Учёт'],['br','t','Марки'],['data','d','Данные'],['all','o','Итог ВГ']].concat(ROLE=='admin'?[['adm','s2','Контроль']]:[]).map(n=>'<button data-v="'+n[0]+'" class="'+(n[0]==nk?'on':'')+'">'+svg(P[n[1]])+'<span>'+n[2]+'</span>'+(n[0]=='issues'&&bl?'<em>'+bl+'</em>':'')+'</button>').join('');placeInd();}
let LB='';

function render(){bpHide();if(stopT){$('#nav').innerHTML='';$('#ses').innerHTML='';$('#main').innerHTML=stopT;return}if(!S||!ready)return;
 if(!D.length){$('#nav').innerHTML='';$('#ses').innerHTML='';$('#main').innerHTML=banner()+vEmpty();return}
 if(V.t=='block'&&!D.some(b=>b.id==V.id))V={t:'home'};
 const y=scrollY,pc=$('#cs'),sl=pc?pc.scrollLeft:null;navR();
 $('#ses').innerHTML=(S.ses&&U.length?'<button class="sc" data-a="undo" title="Отменить (Ctrl+Z)">'+svg(P.u)+'</button>':'')+(S.ses?'<span class="sess">Идёт инвентаризация</span><button class="pr" data-a="finish">Завершить</button>':'<button class="pr" data-a="start">Начать инвентаризацию</button>');
 $('#main').innerHTML=banner()+({home:vHome,block:vBlock,search:vSearch,hist:vHist,br:vBr,data:vData,issues:vIssues,all:vAll,adm:vAdm,reg:vReg,cmp:vCmp})[V.t]();
 const c=$('#cs'),a=c&&$('.cc.on');if(c&&a){c.scrollLeft=(sl!=null&&LB==V.id)?sl:a.offsetLeft-(c.clientWidth-a.offsetWidth)/2;LB=V.id}
 scrollTo(0,y);fx()}
function dl(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click()}
function csv(c,blk,m){const L=['Блок;Номер;Марка;Код;Гость;Ресепшн;Горн.;Авар.;Всего;Норма;Разница'];
 R.filter(x=>!blk||x.b==blk).forEach(x=>{const a=c[x.id],t=sum(a),mf=isSvc(x.b);const l=lk(x,m);L.push([x.b,x.r.n,(l.lock+' '+(x.r.name||'')).trim(),l.code?'="'+l.code+'"':'',...a,t,mf?'':NORM,mf?'':t-NORM].join(';'))});return '\ufeff'+L.join('\r\n')}
const MNN=['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const cn=i=>(i>25?String.fromCharCode(64+Math.floor(i/26)):'')+String.fromCharCode(65+i%26);
const GRP=['ЗУБЕР','UNIVERSAL'];
function u32(v,o){return v.getUint32(o,true)}
const CT=(()=>{const t=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc=b=>{let c=-1;for(let i=0;i<b.length;i++)c=CT[(c^b[i])&255]^(c>>>8);return(c^-1)>>>0};
function unzip(buf){const v=new DataView(buf.buffer,buf.byteOffset,buf.byteLength);let e=buf.length-22;while(u32(v,e)!=0x06054b50)e--;const n=v.getUint16(e+10,true);let p=u32(v,e+16);const L=[],td=new TextDecoder();
 for(let i=0;i<n;i++){const nl=v.getUint16(p+28,true),el=v.getUint16(p+30,true),cl=v.getUint16(p+32,true),lo=u32(v,p+42),cs=u32(v,p+20),ds=lo+30+v.getUint16(lo+26,true)+v.getUint16(lo+28,true);
  L.push({name:td.decode(buf.subarray(p+46,p+46+nl)),m:v.getUint16(p+10,true),t:v.getUint16(p+12,true),d:v.getUint16(p+14,true),crc:u32(v,p+16),us:u32(v,p+24),raw:buf.subarray(ds,ds+cs)});p+=46+nl+el+cl}return L}
function zip(E){const te=new TextEncoder(),P=[],C=[];let off=0;
 E.forEach(e=>{const nm=te.encode(e.name),h=new DataView(new ArrayBuffer(30)),c=new DataView(new ArrayBuffer(46));
  h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x800,true);h.setUint16(8,e.m,true);h.setUint16(10,e.t,true);h.setUint16(12,e.d,true);h.setUint32(14,e.crc,true);h.setUint32(18,e.raw.length,true);h.setUint32(22,e.us,true);h.setUint16(26,nm.length,true);
  c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true);c.setUint16(10,e.m,true);c.setUint16(12,e.t,true);c.setUint16(14,e.d,true);c.setUint32(16,e.crc,true);c.setUint32(20,e.raw.length,true);c.setUint32(24,e.us,true);c.setUint16(28,nm.length,true);c.setUint32(42,off,true);
  P.push(new Uint8Array(h.buffer),nm,e.raw);C.push(new Uint8Array(c.buffer),nm);off+=30+nm.length+e.raw.length});
 const cs=C.reduce((a,b)=>a+b.length,0),z=new DataView(new ArrayBuffer(22));z.setUint32(0,0x06054b50,true);z.setUint16(8,E.length,true);z.setUint16(10,E.length,true);z.setUint32(12,cs,true);z.setUint32(16,off,true);
 return new Blob([...P,...C,new Uint8Array(z.buffer)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})}
async function inflate(b){return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())}
function mkX(sh){const te=new TextEncoder(),F=(n,s)=>{const raw=te.encode(s);return{name:n,m:0,t:0,d:33,crc:crc(raw),us:raw.length,raw}},X='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',N='xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"',RN='http://schemas.openxmlformats.org/officeDocument/2006/relationships',RP='xmlns="http://schemas.openxmlformats.org/package/2006/relationships"',nm=(s,i)=>esc(String(s).replace(/[\[\]:*?\/\\]/g,' ').slice(0,31)||'Лист'+(i+1));
 const E=[F('[Content_Types].xml',X+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sh.map((s,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>'),
 F('_rels/.rels',X+'<Relationships '+RP+'><Relationship Id="rId1" Type="'+RN+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
 F('xl/workbook.xml',X+'<workbook '+N+' xmlns:r="'+RN+'"><sheets>'+sh.map((s,i)=>'<sheet name="'+nm(s.n,i)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>'),
 F('xl/_rels/workbook.xml.rels',X+'<Relationships '+RP+'>'+sh.map((s,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+RN+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="rId'+(sh.length+1)+'" Type="'+RN+'/styles" Target="styles.xml"/></Relationships>'),
 F('xl/styles.xml',X+'<styleSheet '+N+'><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')];
 sh.forEach((s,i)=>E.push(F('xl/worksheets/sheet'+(i+1)+'.xml',X+'<worksheet '+N+'><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="'+s.r[0].length+'" width="18" customWidth="1"/></cols><sheetData>'+s.r.map((r,y)=>'<row r="'+(y+1)+'">'+r.map((v,c)=>v==null||v===''?'':typeof v=='number'?'<c r="'+cn(c)+(y+1)+'"><v>'+v+'</v></c>':'<c r="'+cn(c)+(y+1)+'" t="inlineStr"'+(y?'':' s="1"')+'><is><t>'+esc(v)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>')));
 return zip(E)}
/* ===== Excel по шаблону: Main List + лист на блок + таблица Name Key ===== */
const XC={b:'BDD7EE',l:'DEEBF7',m:'9DC3E6',r:'FF0000',y:'FFFF00',s:'F8CBAD',g:'C5E0B4',w:'FFFFFF'},XBR=['Корона','3-М','NoName','LOCK','KALE','ЗУБЕР','FALLADIUM','PALERMO','WJ'];
function xGroup(id){if(id=='B-1.1')return XC.y;let k=((id.match(/[A-Za-zА-Яа-я]/)||['A'])[0]).toUpperCase();k=({'А':'A','В':'B','С':'C'})[k]||k;return({A:XC.m,B:XC.s,C:XC.g})[k]||['FFE699','D9D9D9','E1D5F0','F4B6C2','B4E5E0','FFF2CC'][k.charCodeAt(0)%6]}
function xBook(){const rg=()=>{const l=[],m=new Map();return{l,g(k){const j=JSON.stringify(k);if(!m.has(j)){m.set(j,l.length);l.push(k)}return m.get(j)}}},FO=rg(),FI=rg(),BO=rg(),XF=rg();FO.g([11,0,0]);FI.g(0);FI.g(1);BO.g([0,0,0,0]);XF.g([0,0,0,'','']);
 return{FO,FI,BO,XF,st:o=>XF.g([FO.g([o.sz||11,o.b?1:0,o.i?1:0,o.fc||'000000']),o.fill?FI.g(o.fill):0,BO.g([o.l||0,o.r||0,o.t||0,o.bb||0]),o.h||'',o.v||''])}}
const xS=(n,tab)=>({n,tab,c:new Map(),mg:[],cw:[],rh:{},put(r,c,v,s,f){this.c.set(r+','+c,{v,s,f})}});
function xRng(k,s,r1,c1,r2,c2,o,v,e){e=e||'medium';for(let r=r1;r<=r2;r++)for(let c=c1;c<=c2;c++)s.put(r,c,r==r1&&c==c1?v:null,k.st(Object.assign({},o,{l:c==c1?e:0,r:c==c2?e:0,t:r==r1?e:0,bb:r==r2?e:0})))}
function xStyles(k){const bd=(t,s)=>s?'<'+t+' style="'+s+'"><color rgb="FF000000"/></'+t+'>':'<'+t+'/>';
 return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="'+k.FO.l.length+'">'+k.FO.l.map(f=>'<font>'+(f[1]?'<b/>':'')+(f[2]?'<i/>':'')+'<sz val="'+f[0]+'"/><color rgb="FF'+(f[3]||'000000')+'"/><name val="Calibri"/><family val="2"/></font>').join('')+'</fonts><fills count="'+k.FI.l.length+'">'+k.FI.l.map(f=>f===0?'<fill><patternFill patternType="none"/></fill>':f===1?'<fill><patternFill patternType="gray125"/></fill>':'<fill><patternFill patternType="solid"><fgColor rgb="FF'+f+'"/><bgColor indexed="64"/></patternFill></fill>').join('')+'</fills><borders count="'+k.BO.l.length+'">'+k.BO.l.map(b=>'<border>'+bd('left',b[0])+bd('right',b[1])+bd('top',b[2])+bd('bottom',b[3])+'<diagonal/></border>').join('')+'</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="'+k.XF.l.length+'">'+k.XF.l.map(x=>'<xf numFmtId="0" fontId="'+x[0]+'" fillId="'+x[1]+'" borderId="'+x[2]+'" xfId="0" applyFont="1" applyFill="1" applyBorder="1"'+(x[3]||x[4]?' applyAlignment="1"><alignment'+(x[3]?' horizontal="'+x[3]+'"':'')+(x[4]?' vertical="'+x[4]+'"':'')+'/></xf>':'/>')).join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'}
function xSheetXml(s,first){const rows={};s.c.forEach((v,key)=>{const p=key.split(',').map(Number);(rows[p[0]]=rows[p[0]]||[]).push([p[1],v])});
 const rk=Object.keys(rows).map(Number).sort((a,b)=>a-b),mc=Math.max.apply(null,[...s.c.keys()].map(k=>+k.split(',')[1]));
 return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><tabColor rgb="FF'+s.tab+'"/></sheetPr><dimension ref="A1:'+cn(mc-1)+rk[rk.length-1]+'"/><sheetViews><sheetView workbookViewId="0"'+(first?' tabSelected="1"':'')+'/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>'+s.cw.map(w=>'<col min="'+w[0]+'" max="'+w[1]+'" width="'+w[2]+'" customWidth="1"/>').join('')+'</cols><sheetData>'+rk.map(r=>'<row r="'+r+'"'+(s.rh[r]?' ht="'+s.rh[r]+'" customHeight="1"':'')+'>'+rows[r].sort((a,b)=>a[0]-b[0]).map(q=>{const a=cn(q[0]-1)+r,o=q[1],v=o.v,t=typeof v;
  if(o.f)return '<c r="'+a+'" s="'+o.s+'"'+(t=='boolean'?' t="b"':t=='string'?' t="str"':'')+'><f>'+esc(o.f)+'</f><v>'+(t=='boolean'?+v:esc(v))+'</v></c>';
  return v==null?'<c r="'+a+'" s="'+o.s+'"/>':t=='number'?'<c r="'+a+'" s="'+o.s+'"><v>'+v+'</v></c>':'<c r="'+a+'" s="'+o.s+'" t="inlineStr"><is><t xml:space="preserve">'+esc(v)+'</t></is></c>'}).join('')+'</row>').join('')+'</sheetData>'+(s.mg.length?'<mergeCells count="'+s.mg.length+'">'+s.mg.map(g=>'<mergeCell ref="'+g+'"/>').join('')+'</mergeCells>':'')+'<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup orientation="portrait"/></worksheet>'}
function exportT(c,m,dt){const k=xBook(),st=k.st,bi={b:1,i:1},xq=s=>String(s).replace(/[\[\]:*?\/\\]/g,' ').slice(0,31),Q=s=>"'"+xq(s).replace(/'/g,"''")+"'",nb=XBR.length,
 sheets=[],info=[],all=['M','M'];
 D.forEach(b=>{const L=R.filter(x=>x.b==b.id),n=L.length,last=4+n,gt=last+1,tr=last+2,s=xS(xq(b.id),'BDD7EE');let have=0,need=0;
  const rb=L.map(x=>{const l=lk(x,m),g=GRP.includes(l.lock)?'ЗУБЕР':({FALLAJUM:'FALLADIUM',PALLADIUM:'FALLADIUM'})[l.lock]||l.lock;let ci=XBR.indexOf(g);if(ci<0)ci=2;return{ci,val:l.lock?(l.lock=='KALE'?(l.code||'KALE'):l.lock):null}}),us=XBR.map((h,q)=>q).filter(q=>rb.some(z=>z.val!=null&&z.ci==q)),nb=us.length;
  s.cw=[[1,1,4.7109375],[2,4,9.140625],[5,5,11.85546875],[6,11,9.140625],[12,12,6],[13,12+nb,11.5]];[1,2].forEach(r=>s.rh[r]=15);for(let r=3;r<=tr;r++)s.rh[r]=15.75;
  xRng(k,s,1,1,3,8,{sz:36,b:1,i:1,fill:XC.b,h:'center',v:'center'},b.id);s.mg.push('A1:H3');
  xRng(k,s,1,12,3,12+nb,{sz:36,b:1,i:1,fill:XC.b,h:'center',v:'center'},'Name Key');s.mg.push('L1:'+cn(11+nb)+'3');
  ['№','Гость','Ресепшн','Горн.','Аварийный','Total','И\\Л','Треб.'].forEach((h,j)=>s.put(4,1+j,h,st({b:1,i:1,fill:j<5?XC.b:XC.r,h:'center',v:'center',l:'medium',r:'medium',t:'medium',bb:'medium'})));
  ['№'].concat(us.map(q=>XBR[q])).forEach((h,j)=>s.put(4,12+j,h,st({b:1,i:1,fill:XC.b,h:'center',v:'center',l:'medium',r:'medium',t:'medium',bb:'medium'})));
  L.forEach((x,i)=>{const r=5+i,a=c[x.id]||[0,0,0,0],t=sum(a),fl=i%2?XC.w:XC.l,bb=i==n-1?'medium':'thin',tt=i?'thin':0,nd=t<1?5:t<2?4:t<3?3:t<4?2:t<5?1:'0',sf=st({b:1,i:1,fill:fl,l:'thin',r:'thin',t:tt,bb});have+=t;need+=+nd;
   s.put(r,1,x.r.n,st({b:1,i:1,fill:XC.b,h:'center',l:'medium',r:'thin',t:tt,bb}));
   for(let q=0;q<4;q++)s.put(r,2+q,a[q],sf);
   s.put(r,6,t,sf,'E'+r+'+D'+r+'+C'+r+'+B'+r);s.put(r,7,t==NORM,sf,'I'+r+'=F'+r);
   s.put(r,8,nd,st({b:1,i:1,fill:XC.l,h:'center',l:'thin',r:'medium',t:tt,bb}),'IF((F'+r+')<1,5,IF((F'+r+')<2,4,IF((F'+r+')<3,3,IF((F'+r+')<4,2,IF((F'+r+')<5,1,"0")))))');
   s.put(r,9,NORM,st({b:1,i:1,fc:'FFFFFF'}));
   const z=rb[i],ui=us.indexOf(z.ci);
   s.put(r,12,x.r.n,st({b:1,i:1,fill:XC.b,h:'center',v:'center',l:'medium',r:'medium',t:tt,bb}));
   for(let q=0;q<nb;q++)s.put(r,13+q,q==ui&&z.val!=null?(/^[1-9]\d*$/.test(z.val)?+z.val:z.val):null,st({b:1,i:1,fill:XC.s,h:'center',l:'thin',r:q==nb-1?'medium':'thin',t:tt,bb}))});
  xRng(k,s,gt,1,gt,5,Object.assign({h:'center'},bi,{fill:XC.b}),'Grand Total');s.mg.push('A'+gt+':E'+gt);
  s.put(gt,6,have,st({b:1,i:1,fill:XC.b,l:'medium',r:'medium',t:'medium',bb:'medium'}),'SUM(F5:F'+last+')');
  xRng(k,s,tr,1,tr,5,Object.assign({h:'center'},bi,{fill:XC.s}),'Total Required');s.mg.push('A'+tr+':E'+tr);
  s.put(tr,6,need,st({b:1,i:1,fill:XC.s,l:'medium',r:'medium',t:'medium',bb:'medium'}),'SUM(H5:H'+last+')');
  sheets.push(s);if(!isSvc(b.id))info.push({id:b.id,n,gt,tr,have,need})});
 const M=xS('Main List','C00000'),nc=info.length,lc=nc+2,bd=(r,c)=>({l:c==1?'thick':'medium',r:c==lc?'thick':'medium',t:r==1?'thick':'medium',bb:r==5?'thick':'medium'}),sp=(r,c,v,o,f)=>M.put(r,c,v,st(Object.assign({b:1,fill:XC.b,h:'center',v:'center'},bd(r,c),o)),f);
 M.cw=[[1,1,18.7109375]].concat(info.map((q,j)=>[2+j,2+j,q.id.length<=2?4.7109375:q.id.length==3?6.28515625:7]),[[lc,lc,15.28515625]]);M.rh={1:33,2:22.5,3:20.25,4:20.25,5:21.75,6:15.75};
 for(let cc=1;cc<=lc;cc++)sp(1,cc,cc==1?'Main List':null,{sz:24});M.mg.push('A1:'+cn(lc-1)+'1');
 sp(2,1,'Block',{sz:16});sp(3,1,'Должно быть',{sz:15});sp(4,1,'Имеется',{sz:15});sp(5,1,'Требуется',{sz:16});
 const tot=[0,0,0];
 info.forEach((q,j)=>{const cc=2+j,fl=j%2?XC.l:XC.w,e=q.n*NORM;tot[0]+=e;tot[1]+=q.have;tot[2]+=q.need;
  sp(2,cc,q.id,{sz:16,fill:xGroup(q.id)});sp(3,cc,e,{sz:11,fill:fl});sp(4,cc,q.have,{sz:9,fill:fl},Q(q.id)+'!F'+q.gt);sp(5,cc,q.need,{sz:11,fill:fl},Q(q.id)+'!F'+q.tr)});
 sp(2,lc,'Grand total',{sz:16});[3,4,5].forEach(r=>sp(r,lc,tot[r-3],{sz:15},'SUM(B'+r+':'+cn(lc-2)+r+')'));
 sheets.unshift(M);
 const te=new TextEncoder(),F=(n,t)=>{const raw=te.encode(t);return{name:n,m:0,t:0,d:33,crc:crc(raw),us:raw.length,raw}},X='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',N='xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"',RN='http://schemas.openxmlformats.org/officeDocument/2006/relationships',RP='xmlns="http://schemas.openxmlformats.org/package/2006/relationships"',
 E=[F('[Content_Types].xml',X+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sheets.map((s,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>'),
 F('_rels/.rels',X+'<Relationships '+RP+'><Relationship Id="rId1" Type="'+RN+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
 F('xl/workbook.xml',X+'<workbook '+N+' xmlns:r="'+RN+'"><bookViews><workbookView activeTab="0"/></bookViews><sheets>'+sheets.map((s,i)=>'<sheet name="'+esc(s.n)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>'),
 F('xl/_rels/workbook.xml.rels',X+'<Relationships '+RP+'>'+sheets.map((s,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+RN+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="rId'+(sheets.length+1)+'" Type="'+RN+'/styles" Target="styles.xml"/></Relationships>')];
 sheets.forEach((s,i)=>E.push(F('xl/worksheets/sheet'+(i+1)+'.xml',xSheetXml(s,i==0))));E.push(F('xl/styles.xml',xStyles(k)));
 dl('Инвентаризация_'+MNN[dt.getMonth()]+'_'+dt.getFullYear()+'.xlsx',zip(E),'')}
function exportA(c,m,dt){exportT(c,m,dt)}
// только комнаты, где ключей МЕНЬШЕ нормы (5): их надо доделать. Где 5 и больше — всё в порядке, в этот файл не попадают
function exportShort(c,m,dt){const hd=['Блок','Комната','Марка','Номер ключа','Гость','Ресепшн','Горничные','Аварийный','Всего','Норма','Не хватает','Заметка'],r=[hd],bl={};let n=0,miss=0;
 R.forEach(x=>{if(isSvc(x.b))return;const a=c[x.id]||[0,0,0,0],t=sum(a);if(t>=NORM)return;const l=lk(x,m);r.push([x.b,x.id,(l.lock+' '+(x.r.name||'')).trim(),l.code,...a,t,NORM,NORM-t,S.n[x.id]||'']);n++;miss+=NORM-t;const b=bl[x.b]||(bl[x.b]=[0,0]);b[0]++;b[1]+=NORM-t});
 if(!n){toast('Во всех комнатах ключей не меньше '+NORM+' — выгружать нечего');return}
 const sv=[['Блок','Комнат, где не хватает','Не хватает ключей']];Object.keys(bl).forEach(b=>sv.push([b,bl[b][0],bl[b][1]]));sv.push(['Всего',n,miss]);
 dl('Не_хватает_ключей_'+CAMP.name+'_'+ymd(dt)+'.xlsx',mkX([{n:'Не хватает',r},{n:'По блокам',r:sv}]),'');toast('Выгружено комнат: '+n+', не хватает ключей: '+miss)}
function exportG(c,m,dt){
 const hd=['Комната','Марка','Номер ключа','Гость','Ресепшн','Горничные','Аварийный','Всего','Норма','Разница','Заметка'],sh=[{n:'Сводка',r:[['Блок','Комнат','Ключей','Норма','Разница','Комнат не '+NORM]]}];
 D.forEach(b=>{const mf=isSvc(b.id),r=[hd];let h=0,bad=0;R.filter(x=>x.b==b.id).forEach(x=>{const a=c[x.id]||[0,0,0,0],t=sum(a),l=lk(x,m);h+=t;if(!mf&&t!=NORM)bad++;r.push([b.id+'-'+x.r.n,(l.lock+' '+(x.r.name||'')).trim(),l.code,...a,t,mf?'':NORM,mf?'':t-NORM,S.n[x.id]||''])});
  const e=mf?0:b.rooms.length*NORM;sh[0].r.push([b.id,b.rooms.length,h,mf?'':e,mf?'':h-e,mf?'':bad]);sh.push({n:b.id,r})});
 dl('Инвентаризация_'+CAMP.name+'_'+ymd(dt)+'.xlsx',mkX(sh),'')}
function exportAll(){const all=Object.assign({},SUMM,{[CAMP.id]:mySumm()}),ids=Object.keys(CAMPS).filter(k=>all[k]),t=f=>ids.reduce((z,k)=>z+(f(all[k])||0),0),
 s1=[['Городок','Комнат','Ключей в наличии','Должно быть','Разница','Комнат не '+NORM,'Гости','Ресепшн','Горничные','Аварийный','Служебные ключи','Последняя инвентаризация','Идёт сейчас']],s2=[['Городок','Блок','Ключей в наличии','Должно быть','Разница','Комнат не '+NORM]];
 ids.forEach(k=>{const a=all[k];s1.push([a.name,a.rooms,a.have,a.exp,a.have-a.exp,a.bad,...(a.W||[0,0,0,0]),a.svc||0,a.last||'нет',a.ses?'да':'']);(a.blocks||[]).forEach(b=>s2.push([a.name,b.id,b.h,b.e,b.h-b.e,b.bad]))});
 s1.push(['Всего',t(a=>a.rooms),t(a=>a.have),t(a=>a.exp),t(a=>a.have-a.exp),t(a=>a.bad),...[0,1,2,3].map(i=>t(a=>(a.W||[])[i])),t(a=>a.svc)]);
 dl('Все_городки_'+ymd(new Date())+'.xlsx',mkX([{n:'Итог',r:s1},{n:'По блокам',r:s2}]),'')}

// ───────── завершение инвентаризации ─────────
function finish(){const un=0;if(!confirm('Завершить инвентаризацию и сохранить её в историю?'))return;
 let have=0,iss=[];R.forEach(x=>{if(isSvc(x.b))return;const a=S.c[x.id],t=sum(a);have+=t;if(t!=NORM)iss.push([x.id,...a])});
 S.hist.push({id:uid(),by:who(),due:S.ses.due,at:new Date().toISOString(),snap:JSON.parse(JSON.stringify(S.c)),m:Object.assign({},S.m),un,issues:iss,have,exp:R.filter(x=>!isSvc(x.b)).length*NORM});logEv('ses','Завершена инвентаризация: '+have+' ключей');flushLog();S.ses=null;save();markDone();V={t:'hist'};render()}

// ───────── нажатия и ввод ─────────
document.addEventListener('click',e=>{const t=e.target.closest('button,[data-go]');if(!t||!t.closest('.inv')||!S)return;const d=t.dataset;
 if(d.car){$('#cs').scrollBy({left:d.car*280,behavior:'smooth'});return}
 if(d.v){V={t:d.v};if(d.v=='all'||d.v=='adm')loadSumm();$('#q').value='';scrollTo(0,0)}
 else if(d.go){V={t:'block',id:d.go};scrollTo(0,0)}
 else if(d.d&&S.ses){const p=d.d.split('|'),a=S.c[p[0]],o=a[p[1]];a[p[1]]=Math.max(0,Math.min(9,o+ +p[2]));if(a[p[1]]!=o){U.push([p[0],+p[1],o]);if(U.length>200)U.shift();logCnt(p[0],+p[1],o,a[p[1]])}save()}
 else if(d.k&&S.ses){const o=S.ses.ok;o[d.k]?delete o[d.k]:o[d.k]=1;save()}
 else if(d.f)V.f=d.f
 else if(d.a=='nav')V={t:'block',id:d.id,f:V.f,m:V.m}
 else if(d.a=='start')startSes()
 else if(d.a=='finish')finish();
 else if(d.a=='admcamp'){V={t:'adm',cp:d.cp};admLoad(d.cp);scrollTo(0,0)}
 else if(d.a=='admback'){V={t:'adm'};scrollTo(0,0)}
 else if(d.a=='admref')admLoad(d.cp)
 else if(d.a=='admbad')V.ab=V.ab===false
 else if(d.a=='sendnote')sendNote()
 else if(d.a=='delnote'){if(confirm('Удалить задание?'))noteDel(d.nid)}
 else if(d.a=='seen')noteSet(d.nid,{seen:true})
 else if(d.a=='csvall')csvAll()
 else if(d.a=='notif')Notification.requestPermission().then(p=>{toast(p=='granted'?'Уведомления включены: новое задание покажется, пока страница открыта':'Браузер не разрешил уведомления');render()})
 else if(d.a=='regs'){V.s=d.sub;if(d.sub=='log')loadLog()}
 else if(d.a=='logf')V.lf=d.lf
 else if(d.a=='lostadd')addLost()
 else if(d.a=='lostdel'){if(confirm('Удалить запись об утере? Если ключ был вычтен из счёта и не заменён, он вернётся в счёт.'))delLost(d.eid)}
 else if(d.a=='lostrepl')toggleRepl(d.eid)
 else if(d.a=='lostact')showAct(d.eid)
 else if(d.a=='lostcsv')csvLost()
 else if(d.a=='mvadd')addMv()
 else if(d.a=='mvback'){const e=S.mv.find(x=>x.id==d.eid);if(e){e.back=ymd(new Date());logEv('mv','Возвращено: '+e.qty+' × '+KO[e.kind]+' от '+e.to,e.room);save()}}
 else if(d.a=='mvdel'){if(confirm('Удалить запись о выдаче?')){S.mv=S.mv.filter(x=>x.id!=d.eid);save()}}
 else if(d.a=='mvcsv')csvMv()
 else if(d.a=='actprint')window.print()
 else if(d.a=='actclose')$('#act').hidden=true
 else if(d.a=='logout'){invFlush().then(()=>sbLogout());return}
 else if(d.a=='back')V={t:'home'};
 else if(d.a=='all'){if(confirm('Отметить проверенными все комнаты блока '+V.id+' с текущими значениями?'))R.filter(x=>x.b==V.id).forEach(x=>S.ses.ok[x.id]=1);save()}
 else if(d.a=='undo')undo()
 else if(d.a=='mv'){const i=S.br.indexOf(d.b),j=i+ +d.t;if(S.br[j]!=null){[S.br[i],S.br[j]]=[S.br[j],S.br[i]];save()}}
 else if(d.a=='print')print()
 else if(d.a=='dense'){try{localStorage.setItem('keys_dense',d.t)}catch(x){}document.documentElement.dataset.dense=d.t}
 else if(d.a=='hdel'){if(confirm('Удалить эту инвентаризацию из истории?')){const h=S.hist.splice(+d.i,1)[0];if(h)logEv('ses','Удалена из истории инвентаризация за '+fmt(h.due));save()}}
 else if(d.a=='csv')dl('keys_'+(V.t=='block'?V.id:'all')+'_'+ymd(new Date())+'.csv',csv(S.c,V.t=='block'?V.id:''),'text/csv');
 else if(d.a=='hcsv'){const h=S.hist[+d.i];dl('akt_'+h.due+'.csv',csv(h.snap,'',h.m||{}),'text/csv')}
 else if(d.a=='adr')$('#adr').click();
  else if(d.a=='addrooms'){if(confirm('Добавить в инвентаризацию комнаты из ADR: '+newRooms().length+'? Количество ключей в них — 0.'))addRooms()}
  else if(d.a=='move'){$('#mvf').click();return}
 else if(d.a=='adrg'){const n=adrApply();toast('Поле «Гость» по ADR: изменено комнат '+n)}
  else if(d.a=='xlsx')exportA(S.c,S.m,new Date());
  else if(d.a=='short')exportShort(S.c,S.m,new Date());
  else if(d.a=='xall')exportAll();
 else if(d.a=='hx'){const h=S.hist[+d.i];exportA(h.snap,h.m||{},new Date(h.at))}
 else if(d.a=='json')backup();
 else if(d.a=='import')$('#imp').click();
 else if(d.a=='reset'){if(ROLE=='admin'&&confirm('Обнулить количество и марки во всех комнатах и удалить историю городка «'+CAMP.name+'»? Копия перед этим скачается.')){backup();const br=S.br;S=emptyS();S.br=br;mig();logEv('ses','Начато заново: количество обнулено, история удалена');save()}}
 else if(d.a=='addb'){const v=$('#nb').value.trim();if(v&&!S.br.includes(v)){S.br.push(v);save()}}
 else if(d.a=='delb'){S.br=S.br.filter(b=>b!=d.b);save()}
 else if(d.a=='ren'){const v=(prompt('Новое название для «'+d.b+'»:',d.b)||'').trim();if(v&&v!=d.b){R.forEach(x=>{const l=lk(x);if(l.lock==d.b)S.m[x.id]={lock:v,code:l.code}});const i=S.br.indexOf(d.b);if(S.br.includes(v))S.br.splice(i,1);else S.br[i]=v;save()}}
 render()});
document.addEventListener('change',e=>{const d=e.target.dataset;if(d.m!=null){const x=R.find(r=>r.id==d.m);logEv('brand',(lk(x).lock||'не указана')+' → '+(e.target.value||'не указана'),d.m);S.m[d.m]={lock:e.target.value,code:e.target.value=='KALE'?lk(x).code:''};save();render()}
 else if(d.fm!=null){V.m=e.target.value;render()}
 else if(d.n!=null){S.n[d.n]=e.target.value.trim();save()}
 else if(d.c!=null){const x=R.find(r=>r.id==d.c);S.m[d.c]={lock:lk(x).lock,code:e.target.value.trim()};save()}});
$('#q').oninput=e=>{const v=e.target.value.trim();V=v?{t:'search',q:v}:{t:'home'};render()};

document.addEventListener('keydown',e=>{const ty=/INPUT|SELECT|TEXTAREA/.test(e.target.tagName);
 if((e.ctrlKey||e.metaKey)&&e.code=='KeyZ'&&(!ty||e.target.classList.contains('qn'))){e.preventDefault();undo()}
 else if(e.key=='/'&&!ty){e.preventDefault();$('#q').focus()}
 else if(e.key=='Escape'&&e.target.id=='q'){e.target.value='';e.target.blur();V={t:'home'};render()}});
function lite(){navR();if(V.t=='block'&&$('#bt')){const s=stats(D.find(z=>z.id==V.id));$('#bt').textContent=s.h+(s.e?' из '+s.e:'')+' ключей'}}
const qns=()=>[...document.querySelectorAll('.bn,.cd:not([hidden]),.qn')];
const isF=t=>t&&t.classList&&(t.classList.contains('qn')||t.classList.contains('bn')||t.classList.contains('cd'));
function go(t,n,all){const a=qns(),qt=x=>x.dataset.q&&x.dataset.q.split('|')[1]!='1',sk=!all&&!qt(t);let i=a.indexOf(t)+n;while(sk&&a[i]&&qt(a[i]))i+=n;const x=a[i];if(x){x.focus();x.select()}}
function vgo(t,n){const tr=t.closest('tr'),r=n>0?tr.nextElementSibling:tr.previousElementSibling;if(!r)return;const q=t.dataset.q?'[data-q$="|'+t.dataset.q.split('|')[1]+'"]':t.classList.contains('bn')?'.bn':'.cd:not([hidden])',x=r.querySelector(q);if(x){x.focus();x.select()}}
document.addEventListener('input',e=>{const t=e.target,d=t.dataset;if(!d)return;
 if(d.q){if(!S.ses)return;const p=d.q.split('|'),id=p[0],k=+p[1],a=S.c[id],s=t.value.replace(/\D/g,'');if(s==='')return;
  const v=+s.slice(-1);t.value=v;if(v!=a[k]){U.push([id,k,a[k]]);if(U.length>200)U.shift();logCnt(id,k,a[k],v);a[k]=v;save()}
  t.closest('tr').querySelector('.sm').innerHTML=sumH(R.find(r=>r.id==id));lite();go(t,1)}
 else if(d.bn){const x=R.find(r=>r.id==d.bn),s=t.value.replace(/\D/g,'');if(s==='')return;const n=+s.slice(-1),name=n?S.br[n-1]:'';
  if(name==null){t.value=bv(x);toast('Марки с номером '+n+' нет');return}
  applyB(t,name);go(t,1)}
 else if(d.c){const x=R.find(r=>r.id==d.c);S.m[d.c]={lock:lk(x).lock,code:t.value.trim()};save()}});
document.addEventListener('change',e=>{const t=e.target,d=t.dataset;if(d&&d.q){const p=d.q.split('|');t.value=S.c[p[0]][p[1]]}else if(d&&d.bn)t.value=bv(R.find(r=>r.id==d.bn))});
document.addEventListener('focusin',e=>{if(isF(e.target))e.target.select()});
document.addEventListener('mouseup',e=>{if(isF(e.target)&&!e.target.classList.contains('cd'))e.preventDefault()});
document.addEventListener('keydown',e=>{const t=e.target;if(!isF(t))return;const tx=t.classList.contains('cd');
 if(e.key=='Enter'){e.preventDefault();go(t,1)}else if(!tx&&e.key=='ArrowRight'){e.preventDefault();go(t,1,1)}else if(!tx&&e.key=='ArrowLeft'){e.preventDefault();go(t,-1,1)}else if(e.key=='ArrowDown'){e.preventDefault();vgo(t,1)}else if(e.key=='ArrowUp'){e.preventDefault();vgo(t,-1)}});
function applyB(t,name){const id=t.dataset.bn,x=R.find(r=>r.id==id);S.m[id]={lock:name,code:name=='KALE'?lk(x).code:''};save();t.value=bv(x);const tr=t.closest('tr'),c=tr.querySelector('.cd');tr.querySelector('.bl').textContent=name||'не указана';c.hidden=name!='KALE';c.value=lk(x).code;lite()}
let bpT=null;const bp=document.createElement('div');bp.id='bp';bp.className='inv';document.body.appendChild(bp);
function bpHide(){bpT=null;bp.classList.remove('on')}
function bpPlace(){if(!bpT)return;if(!bpT.isConnected){bpHide();return}const r=bpT.getBoundingClientRect(),vh=window.visualViewport?visualViewport.height:innerHeight,h=bp.offsetHeight,w=bp.offsetWidth;
 bp.style.left=Math.max(8,Math.min(r.left,innerWidth-w-8))+'px';bp.style.top=(vh-r.bottom>h+10||r.top<h+10?r.bottom+8:r.top-h-8)+'px'}
function bpShow(t){bpT=t;const cur=lk(R.find(r=>r.id==t.dataset.bn)).lock;bp.innerHTML=[''].concat(S.br).map((b,i)=>'<button data-bpn="'+i+'" class="'+(b==cur?'cur ':'')+(i>9?'nk':'')+'"><b>'+i+'</b>'+(esc(b)||'не указана')+'</button>').join('');bp.classList.add('on');bpPlace()}
bp.addEventListener('mousedown',e=>{const b=e.target.closest('button'),t=bpT;if(!b||!t)return;e.preventDefault();const i=+b.dataset.bpn;applyB(t,i?S.br[i-1]:'');go(t,1)});
document.addEventListener('focusin',e=>{const t=e.target;if(t.classList&&t.classList.contains('bn'))bpShow(t);else if(!bp.contains(t))bpHide()});
document.addEventListener('click',e=>{const c=e.target.classList;if(!c)return;if(c.contains('bn'))bpShow(e.target);else if(c.contains('bl')){const i=e.target.closest('td').querySelector('.bn');i.focus();bpShow(i)}});
document.addEventListener('scroll',bpPlace,true);addEventListener('resize',bpPlace);

// ───────── сводка по городкам ─────────
function summOf(T,c){let have=0,exp=0,bad=0,rooms=0,svc=0;const W=[0,0,0,0],bl=[],C=T.S.c;
 T.D.forEach(b=>{let h=0,x=0;b.rooms.forEach(r=>{const a=C[b.id+'-'+r.n]||[0,0,0,0],t=sum(a);h+=t;if(isSvc(b.id))return;if(t!=NORM)x++;a.forEach((v,i)=>W[i]+=v)});if(isSvc(b.id)){svc+=h;return}
  const e=b.rooms.length*NORM;have+=h;exp+=e;bad+=x;rooms+=b.rooms.length;bl.push({id:b.id,h,e,bad:x})});
 const hl=T.S.hist[T.S.hist.length-1];return{camp:c.id,name:c.name,have,exp,bad,rooms,svc,W,blocks:bl,last:hl?hl.due:'',ses:!!T.S.ses,lost:T.S.lost.reduce((a,x)=>a+x.qty,0),out:T.S.mv.filter(x=>!x.back).reduce((a,x)=>a+x.qty,0)}}
const mySumm=()=>summOf({D,S},CAMP);
const nf=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0');
function vAll(){const all=Object.assign({},SUMM,{[CAMP.id]:mySumm()}),ids=Object.keys(CAMPS).filter(k=>all[k]);
 let H=0,E=0,B=0;const W=[0,0,0,0];ids.forEach(k=>{const a=all[k];H+=a.have;E+=a.exp;B+=a.bad;(a.W||[]).forEach((v,i)=>W[i]+=v)});
 const pc=E?Math.round(H/E*100):0,nm=['Гости','Ресепшн','Горничные','Аварийный'];
 let h='<div class="card prof"><div><b>'+esc(window.sbEmail)+'</b><p class="mu" style="margin:2px 0 0">Ваш городок: '+esc(CAMP.name)+(ROLE=='admin'?' · администратор':'')+'</p></div><span class="sp"></span>'+(ROLE=='admin'?'<button class="sc" data-a="csvall">Итог в CSV</button>':'')+''+(window.Notification&&Notification.permission=='default'?'<button class="sc" data-a="notif">Включить уведомления</button>':'')+'<button class="sc" data-a="logout">Выйти</button></div>';
 h+='<section class="hero"><div><p class="k">Ключей на месте во всех городках</p><h1>'+nf(H)+'<small>из '+nf(E)+'</small></h1><p class="mu" style="margin:0">'+pc+'% от нормы'+(B?'. Комнат не 5/5: '+nf(B):'')+'.</p></div>'+ring(Math.min(100,pc))+'<div class="acts"><button class="pr" data-a="xall">Excel по всем городкам</button></div></section>';
 h+='<div class="card"><h3>Где сейчас ключи</h3><div class="stk">'+W.map((v,i)=>'<i class="c'+i+'" style="flex:'+(v||.01)+'"></i>').join('')+'</div><div class="lg">'+W.map((v,i)=>'<span><i class="c'+i+'"></i>'+nm[i]+' <b>'+nf(v)+'</b></span>').join('')+'</div></div>';
 h+='<h3 class="gt">По городкам</h3><div class="cmpg">'+Object.keys(CAMPS).map(k=>{const a=all[k];if(!a)return '<div class="cmp"><div class="bt"><b>'+esc(CAMPS[k].name)+'</b></div><p class="mu">Данных пока нет: городок ещё не открывали.</p></div>';
  const p=a.exp?Math.min(100,Math.round(a.have/a.exp*100)):0,d=a.have-a.exp,upd=a.at?new Date(a.at).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'';
  return '<div class="cmp'+(k==CAMP.id?' me':'')+'"><div class="bt"><b>'+esc(a.name)+'</b>'+(a.bad?pill('wa',a.bad+' не 5/5'):pill('ok','всё на месте'))+'</div><div class="bnum">'+nf(a.have)+'<small> / '+nf(a.exp)+'</small></div><div class="bar"><i style="width:'+p+'%"></i></div>'
  +'<div class="lg">'+(a.W||[]).map((v,i)=>'<span><i class="c'+i+'"></i>'+nm[i]+' <b>'+nf(v)+'</b></span>').join('')+'</div>'
  +'<p class="mu" style="margin:12px 0 0;font-size:14px">'+a.rooms+' комнат · '+(d>0?'лишних '+nf(d):d<0?'не хватает '+nf(-d):'ровно по норме')+(a.svc?' · служебные '+a.svc:'')+(a.lost?' · утеряно '+a.lost:'')+(a.out?' · на руках '+a.out:'')+'<br>'+(a.last?'Последняя инвентаризация: '+fmt(a.last)+' ('+dAgo(a.last)+')':'Инвентаризаций пока не было')+(a.ses?' · идёт сейчас':'')+(upd?'<br>Обновлено: '+upd:'')+'</p>'
  +(ROLE=='admin'&&k!=CAMP.id?'<div class="acts" style="margin-top:12px"><button class="pr" data-a="admcamp" data-cp="'+k+'">Открыть подробно</button></div>':'')+'<details><summary>По блокам</summary><table>'+(a.blocks||[]).map(b=>'<tr><td>'+esc(b.id)+'<td>'+b.h+' / '+b.e+(b.bad?' · '+b.bad+' не 5/5':'')).join('')+'</table></details></div>'}).join('')+'</div>';
 return h}

// ───────── файл проживания (запасной путь) ─────────
async function rdZ(E,n){const e=E.find(z=>z.name==n);return e?new TextDecoder().decode(e.m?await inflate(e.raw):e.raw):''}
const xu=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');
async function loadADR(f){try{
 const E=unzip(new Uint8Array(await f.arrayBuffer())),wb=await rdZ(E,'xl/workbook.xml'),rl=await rdZ(E,'xl/_rels/workbook.xml.rels'),tags=[...wb.matchAll(/<sheet\b[^>]*>/g)].map(m=>m[0]);
 const sh=tags.find(t=>/name="Список ADR\s*"/i.test(t))||tags.find(t=>/name="[^"]*ADR[^"]*"/i.test(t));if(!sh)throw new Error('в файле нет листа «Список ADR»');
 const rid=sh.match(/r:id="([^"]+)"/)[1],rel=[...rl.matchAll(/<Relationship\b[^>]*>/g)].map(m=>m[0]).find(t=>t.includes('Id="'+rid+'"')),tg=rel.match(/Target="([^"]+)"/)[1].replace(/^\//,'').replace(/^xl\//,'');
 const ss=[...(await rdZ(E,'xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m=>xu([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t=>t[1]).join(''))),x=await rdZ(E,'xl/'+tg);
 const K=s=>String(s).replace(/[-\s]/g,'').toUpperCase(),occ={},seen={};let bc='',rc='',hd=0;
 for(const rw of x.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)){const o={};
  for(const c of rw[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){const a=c[1],col=(a.match(/\br="([A-Z]+)\d+"/)||[])[1],t=(a.match(/\bt="(\w+)"/)||[])[1],b=c[2]||'';let v=(b.match(/<v>([\s\S]*?)<\/v>/)||[])[1];
   if(t=='s')v=ss[+v];else if(t=='inlineStr')v=xu([...b.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(m=>m[1]).join(''));else if(v!=null)v=xu(v);if(col&&v!=null)o[col]=v}
  if(hd<3&&!(bc&&rc)){hd++;for(const k in o){if(/block/i.test(o[k]))bc=k;if(/^room/i.test(String(o[k]).trim()))rc=k}continue}
  const b=String(o[bc]||'').trim(),r=parseInt(o[rc]);if(!b||!r)continue;const k=K(b)+'|'+r;seen[k]=1;if(String(o.A||'').trim()||String(o.B||'').trim())occ[k]=(occ[k]||0)+1}
 let n=0,res=0,miss=0;const key=x=>K(x.b)+'|'+x.r.n;R.forEach(x=>{if(isSvc(x.b))return;if(seen[key(x)]){n++;res+=occ[key(x)]||0}else miss++});
 if(!n)throw new Error('номера блоков и комнат из файла не совпали с вашими');
 if(!confirm('Файл «'+f.name+'»: найдено комнат '+n+', проживающих '+res+(miss?', комнат без данных в файле '+miss:'')+'. Записать это в поле «Гость»?'))return;
 R.forEach(x=>{if(!isSvc(x.b)&&seen[key(x)])S.c[x.id][0]=occ[key(x)]||0});
 S.adr={at:new Date().toISOString(),name:f.name};save();render();toast('Поле «Гость» обновлено: '+n+' комнат')}
 catch(err){alert('Не удалось прочитать файл: '+err.message)}}

// ───────── проживание и журнал ключей из ADR ─────────
// «не взял ключ», «не взяла ключи», «ключи не брал», «без ключа» — ключ гостя остался на ресепшн
const ADR_NOKEY=/без\s+ключ|не\s*(?:взял|взяла|брал|брала|получил|получила|выдан\w*|выдали)\s+(?:\S+\s+)?ключ|ключ\w*\s+не\s*(?:взял|взяла|брал|брала|получил|получила|выда)/i;
let ADRG=null,ADRK=null;
const adrK=k=>{const i=String(k||'').lastIndexOf('|');return i<0?'':String(k).slice(0,i).replace(/[-\s]/g,'').toUpperCase()+'|'+parseInt(String(k).slice(i+1))};
const adrRid=x=>x.b.replace(/[-\s]/g,'').toUpperCase()+'|'+x.r.n;
const adrRoom=x=>ADRG&&!isSvc(x.b)?ADRG.map[adrRid(x)]||[]:null;
const adrGuests=x=>{const L=adrRoom(x);return L?L.filter(p=>!p.nok).length:null};
const adrKRoom=r=>{const k=r.rk?adrK(r.rk):(()=>{const m=String(r.what||'').toUpperCase().replace(/[АВСЕКМНОРТХ]/g,c=>'ABCEKMHOPTX'['АВСЕКМНОРТХ'.indexOf(c)]).trim().match(/^(.+?)[\s_|–—-]+(\d+)$/);return m?adrK(m[1]+'|'+m[2]):''})();
 const x=k&&R.find(y=>!isSvc(y.b)&&adrRid(y)==k);return x?x.id:''};
const adrKWho=r=>[r.name,r.sur].filter(Boolean).join(' ')||(r.emp?'таб. '+r.emp:'—');
// перенос по журналу ADR: открытые ключи от комнат — с ресепшн к гостю; закрытые и удалённые — обратно
function adrKeysApply(full){if(!S||!ADRK)return 0;const A=S.ak||(S.ak={});let n=0;
 Object.entries(ADRK).forEach(([id,r])=>{if(r.back||A[id])return;const room=adrKRoom(r),a=room&&S.c[room];if(!a)return;
  const q=Math.max(1,+r.n||1),o1=a[1],o0=a[0],d=Math.min(q,o1);a[1]=o1-d;a[0]=Math.min(9,o0+d);
  A[id]={room,d:a[0]-o0,r:o1-a[1],at:new Date().toISOString()};logCnt(room,1,o1,a[1]);logCnt(room,0,o0,a[0]);
  logEv('mv','ADR: выдан '+(r.what||'ключ')+(q>1?' × '+q:'')+' → '+adrKWho(r)+(d<q?' (на ресепшн было '+o1+')':''),room);n++});
 Object.keys(A).forEach(id=>{const r=ADRK[id];if(r&&!r.back)return;const e=A[id],a=S.c[e.room];delete A[id];if(!a)return;
  const o0=a[0],o1=a[1],g=Math.min(e.d,o0);a[0]=o0-g;a[1]=Math.min(9,o1+(e.r||g));logCnt(e.room,0,o0,a[0]);logCnt(e.room,1,o1,a[1]);
  logEv('mv','ADR: '+(r?'ключ возвращён':'запись о выдаче удалена')+(r?' — '+adrKWho(r):''),e.room);n++});
 if(n){save();toast('Журнал ключей ADR: изменено записей '+n)}return n}
const adrKOpen=()=>ADRK?Object.entries(ADRK).filter(([,r])=>!r.back).map(([id,r])=>Object.assign({id,room:adrKRoom(r)},r)):[];
function adrKInfo(){if(!ADRK)return '<p>Журнал ключей ADR ещё не в облаке (supabase/keys.sql).</p>';const n=adrKOpen().length;
 return '<p>Журнал ключей ADR: на руках <b>'+n+'</b>. Выдачи приходят сразу: «Ресепшн» −1, «Гость» +1 в комнате ключа, при возврате — обратно.</p>'}
function adrKLine(x){const L=adrKOpen().filter(r=>r.room==x.id);return L.length?'<div class="nm adrl"><b class="adrn">🔑 выдан в ADR: '+L.map(r=>esc(adrKWho(r))+(+r.n>1?' × '+r.n:'')).join('; ')+'</b></div>':''}
// строка под номером комнаты: кто живёт и пометки («не взял ключ»)
function adrLine(x){const L=adrRoom(x);if(!L)return'';if(!L.length)return'<div class="nm adrl">ADR: никто не живёт</div>';
 return '<div class="nm adrl">ADR: '+L.map(p=>(p.nok?'<b class="adrn" title="'+esc(p.c)+'">':'<span title="'+esc(p.c)+'">')+esc(p.n)+(p.c?' · '+esc(p.c):'')+(p.nok?'</b>':'</span>')).join('; ')+(S&&S.c[x.id]&&S.c[x.id][0]!=adrGuests(x)?' <span class="pill wa" title="Гостей с ключом по ADR: живут минус «не взял ключ»">по ADR гостей с ключом: '+adrGuests(x)+'</span>':'')+'</div>'}
// записать в поле «Гость» число гостей с ключом (живут по ADR минус «не взял ключ»)
function adrApply(ask){if(!ADRG)return 0;let n=0;R.forEach(x=>{const g=adrGuests(x);if(g==null)return;const a=S.c[x.id],v=Math.min(9,g);if(a[0]!=v){logCnt(x.id,0,a[0],v);a[0]=v;n++}});
 if(n||!ask){S.adr={at:new Date().toISOString(),name:'ADR напрямую'};save()}return n}
function vAdr(){const g=ADRG;
 return '<div class="card"><b>Проживание и журнал ключей ADR</b>'+(g?'<p>Подключено, обновляется сразу. Живут: <b>'+g.n+'</b>, не взяли ключ: <b>'+g.nk+'</b>. При начале инвентаризации поле «Гость» заполняется само: живущие минус те, кто ключ не взял.</p>'+adrKInfo()+'<div class="acts"><button class="pr" data-a="adrg">Записать в «Гость» сейчас</button></div>':'<p>Данные городка ещё загружаются…</p>')+(newRooms().length?'<p style="margin-top:14px">В ADR есть комнаты, которых нет в инвентаризации: <b>'+newRooms().length+'</b> ('+esc(newRooms().slice(0,6).map(x=>x.b+'-'+x.n).join(', '))+(newRooms().length>6?'…':'')+').</p><button class="sc" data-a="addrooms">Добавить эти комнаты</button>':'')+'</div>'}
// данные городка пришли или изменились (sync.js): кто где живёт и какие ключи на руках
function adrRefresh(){const st=window.sbStatus&&sbStatus();if(!st||!st.ready||!S||!ready)return;
 const map={};let n=0,nk=0;(DB.people||[]).forEach(p=>{if(!p||p.gone||p.iso||!p.key)return;const k=adrK(p.key);if(!k)return;const nok=ADR_NOKEY.test(String(p.cmt||''));(map[k]=map[k]||[]).push({n:[p.name,p.sur].filter(Boolean).join(' '),c:String(p.cmt||''),nok});n++;if(nok)nk++});
 ADRG={map,n,nk};
 if(st.avail&&st.avail.keys===false)ADRK=null;else{ADRK={};(DB.keys||[]).forEach(r=>{if(r&&r.id!=null&&okId(String(r.id)))ADRK[r.id]=r})}
 if(D.length)adrKeysApply();soon()}
// комнаты из ADR, которых в инвентаризации нет
function newRooms(){const H=new Set(R.filter(x=>!isSvc(x.b)).map(adrRid));return Object.values(DB.rooms||{}).filter(r=>r&&r.b&&r.n!=null&&okId(String(r.b))&&okId(String(r.n))&&!H.has(adrK(r.b+'|'+r.n)))}
function addRooms(){const L=newRooms(),K=x=>x.replace(/[-\s]/g,'').toUpperCase(),nat=(a,b)=>String(a).localeCompare(String(b),'ru',{numeric:true});if(!L.length)return;
 L.forEach(r=>{let b=D.find(z=>!z.mf&&K(z.id)==K(String(r.b)));if(!b){b={id:String(r.b),rooms:[]};const i=D.findIndex(z=>z.mf||nat(z.id,b.id)>0);i<0?D.push(b):D.splice(i,0,b)}b.rooms.push({n:+r.n||String(r.n)});b.rooms.sort((x,y)=>nat(x.n,y.n))});
 R=flat(D);mig();logEv('ses','Добавлены комнаты из ADR: '+L.length);save();toast('Добавлено комнат: '+L.length)}

// ───────── оформление ─────────
/* ===== оформление: кольцо, док-навигация, эффекты ===== */
const ring=p=>'<div class="ring" style="--p:'+p+'"><span>'+p+'<small>%</small></span></div>';
const IND={x:null,w:null};
function placeInd(){const n=$('#nav'),b=n&&n.querySelector('button.on');if(!b)return;const i=document.createElement('i'),x=b.offsetLeft,w=b.offsetWidth;i.className='ind';n.prepend(i);i.style.width=(IND.w==null?w:IND.w)+'px';i.style.transform='translateX('+(IND.x==null?x:IND.x)+'px)';void i.offsetWidth;i.style.transition='transform .55s cubic-bezier(.3,1.35,.5,1),width .4s';i.style.width=w+'px';i.style.transform='translateX('+x+'px)';IND.x=x;IND.w=w}
addEventListener('resize',()=>{IND.x=IND.w=null;const o=$('#nav .ind');if(o)o.remove();placeInd()});
let FXK='';
function fx(){const k=V.t+'|'+(V.id||'')+'|'+(CAMP?CAMP.id:''),m=$('#main'),ch=k!==FXK;FXK=k;m.classList.toggle('enter',ch);if(!ch||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
 const h=m.querySelector('.hero h1'),t=h&&h.firstChild;if(!t||t.nodeType!=3)return;const to=parseInt(t.nodeValue.replace(/\D/g,''),10)||0,t0=performance.now();
 (function s(now){const p=Math.min(1,(now-t0)/1000);t.nodeValue=nf(Math.round(to*(1-Math.pow(1-p,3))));if(p<1)requestAnimationFrame(s)})(t0)}
document.addEventListener('pointermove',e=>{const t=e.target.closest&&e.target.closest('.bc,.card,.cmp');if(t){const r=t.getBoundingClientRect();t.style.setProperty('--mx',e.clientX-r.left+'px');t.style.setProperty('--my',e.clientY-r.top+'px')}},{passive:true});
addEventListener('scroll',()=>document.body.classList.toggle('scrolled',scrollY>6),{passive:true});

/* ================= РУКОВОДИТЕЛЬ: задания, просмотр городков ================= */
const NOTE_K={inventory:'Провести инвентаризацию',other:'Сообщение'};
const dAgo=d=>{const n=Math.round((Date.now()-new Date(d+'T00:00:00'))/864e5);return n<=0?'сегодня':n+' дн. назад'};
const left=due=>{const n=Math.round((new Date(due+'T00:00:00')-new Date(ymd(new Date())+'T00:00:00'))/864e5);return n<0?'просрочено на '+(-n)+' дн.':n==0?'срок сегодня':'осталось '+n+' дн.'};
function noteSt(n){if(n.done)return['ok','выполнено'];if(n.due&&n.due<ymd(new Date()))return['er','просрочено'];if(n.seen)return['wa','прочитано'];return['','отправлено']}

// ───────── задания администратора ─────────
function banner(){if(!CAMP)return'';const l=NOTES.filter(n=>n.camp==CAMP.id&&!n.done);if(!l.length)return'';
 return l.map(n=>{const st=noteSt(n);return '<div class="card nb'+(st[0]=='er'?' er':'')+'"><div><b>'+NOTE_K[n.kind||'other']+(n.due?' до '+fmt(n.due):'')+'</b> '+(n.due?pill(st[0]=='er'?'er':'wa',left(n.due)):'')+(n.text?'<p>'+esc(n.text)+'</p>':'')+'<span class="mu" style="font-size:13px">От: '+esc(n.by||'администратора')+'</span></div>'+(n.seen?'':'<button class="sc" data-a="seen" data-nid="'+n.id+'">Прочитано</button>')+'</div>'}).join('')}
let notesInit=false;
const sortN=()=>NOTES.sort((a,b)=>String(b.created).localeCompare(String(a.created)));
// новое задание пришло, пока страница открыта
function noteIn(n){toast('Новое задание: '+NOTE_K[n.kind=='inventory'?n.kind:'other']);if(window.Notification&&Notification.permission=='granted'&&document.hidden)try{new Notification('Ключи: '+NOTE_K[n.kind=='inventory'?n.kind:'other'],{body:(day(n.due)?'Срок: '+fmt(n.due)+'. ':'')+str(n.text)})}catch(e){}}
const notePut=n=>sbInv.put(CAMPS[n.camp].prefix,[{id:'n:'+n.id,data:n}]);
async function noteSet(id,f){const n=NOTES.find(x=>x.id==id);if(!n)return;Object.assign(n,f);render();try{await notePut(n)}catch(e){toast('Не сохранено: '+errT(e))}}
function markDone(){NOTES.filter(n=>n.camp==CAMP.id&&n.kind=='inventory'&&!n.done).forEach(n=>noteSet(n.id,{done:true,seen:true,doneAt:new Date().toISOString()}))}
async function noteDel(id){const n=NOTES.find(x=>x.id==id);if(!n)return;try{await sbInv.del(CAMPS[n.camp].prefix,['n:'+id]);NOTES=NOTES.filter(x=>x!=n);render()}catch(e){toast('Не удалено: '+errT(e))}}
async function sendNote(){const k=$('#nc').value,kind=$('#nk').value,due=$('#nd').value,text=$('#nt').value.trim();
 if(kind=='inventory'&&!due){toast('Укажите срок');return}
 let ok=0;for(const c of k=='*'?Object.keys(CAMPS):[k]){const n=cleanN({id:uid(),camp:c,kind,due,text,by:window.sbEmail,created:new Date().toISOString()});
  try{await notePut(n);if(!NOTES.some(x=>x.id==n.id))NOTES.push(n);ok++}catch(e){toast(CAMPS[c].name+': не отправлено — '+errT(e));sortN();render();return}}
 sortN();render();toast('Отправлено: '+ok)}
// итоги всех городков (строка sum) и — руководителю — задания других городков
async function loadSumm(){let n=0;for(const c of Object.values(CAMPS)){if(c.id==CAMP.id)continue;
  try{const L=await sbInv.pick(c.prefix,ROLE=='admin'?['sum','n:%']:['sum']);NOTES=NOTES.filter(x=>x.camp!=c.id);
   L.forEach(r=>{if(r.id=='sum')SUMM[c.id]=cleanSum({...r.data,camp:c.id});else if(okId(r.id))NOTES.push(cleanN({...r.data,camp:c.id,id:r.id.slice(2)}))});n++}catch(e){console.warn('итоги '+c.id,errT(e))}}
 sortN();const a=document.activeElement;if(n&&(V.t=='all'||V.t=='adm')&&!(a&&a.closest('#nf')))render()}
function csvAll(){const L=['Городок;На месте;Норма;Разница;Комнат не 5/5;Гость;Ресепшн;Горничные;Аварийный;Последняя инвентаризация'];
 Object.keys(CAMPS).forEach(k=>{const a=k==CAMP.id?mySumm():SUMM[k];if(!a)return;L.push([a.name,a.have,a.exp,a.have-a.exp,a.bad,...(a.W||[0,0,0,0]),a.last||''].join(';'))});
 dl('itog_'+ymd(new Date())+'.csv','\ufeff'+L.join('\r\n'),'text/csv')}
async function admLoad(k){ADM[k]=null;render();
 try{const L=await sbInv.list(CAMPS[k].prefix,''),T={D:[],S:emptyS()};
  L.filter(r=>okId(r.id)&&!/^(n:|sum$)/.test(r.id)).forEach(r=>putRow(T,r.id,r.data));
  ADM[k]=T.D.length?{ok:true,D:T.D,st:T.S,log:await fetchLog(k)}:{ok:true,empty:true}}
 catch(e){ADM[k]={ok:true,err:errT(e)}}
 render()}
function vAdm(){if(ROLE!='admin')return'';if(V.cp)return admCamp(V.cp);
 const ids=Object.keys(CAMPS),d7=new Date();d7.setDate(d7.getDate()+7);
 let h='<div class="tb"><h2>Контроль</h2><span class="mu">контроль городков и задания</span></div>';
 h+='<div class="card" id="nf"><h3>Новое задание</h3><div class="frm"><select id="nc"><option value="*">Все городки</option>'+ids.map(k=>'<option value="'+k+'">'+esc(CAMPS[k].name)+'</option>').join('')+'</select><select id="nk"><option value="inventory">Провести инвентаризацию</option><option value="other">Сообщение</option></select><label class="mu">Срок <input id="nd" type="date" value="'+ymd(d7)+'"></label></div><textarea id="nt" rows="2" placeholder="Комментарий (необязательно)"></textarea><div class="acts" style="margin-top:12px"><button class="pr" data-a="sendnote">Отправить</button></div></div>';
 h+='<h3 class="gt">Городки</h3><div class="cmpg">'+ids.map(k=>{const a=k==CAMP.id?mySumm():SUMM[k];
  if(!a)return '<div class="cmp"><div class="bt"><b>'+esc(CAMPS[k].name)+'</b></div><p class="mu">Данных пока нет.</p></div>';
  const stale=a.last?Math.round((Date.now()-new Date(a.last+'T00:00:00'))/864e5):null;
  return '<div class="cmp"><div class="bt"><b>'+esc(a.name)+'</b>'+(a.bad?pill('wa',a.bad+' не 5/5'):pill('ok','всё на месте'))+'</div><div class="bnum">'+nf(a.have)+'<small> / '+nf(a.exp)+'</small></div><p class="mu" style="margin:0 0 12px;font-size:14px">'+(a.last?'Инвентаризация: '+fmt(a.last)+' ('+dAgo(a.last)+')':'Инвентаризаций не было')+(stale!=null&&stale>30?' '+pill('er','давно'):'')+'</p>'+(k==CAMP.id?'<button class="sc" data-v="home">Этот городок</button>':'<button class="pr" data-a="admcamp" data-cp="'+k+'">Открыть подробно</button>')+'</div>'}).join('')+'</div>';
 h+='<h3 class="gt">Отправленные задания</h3>'+(NOTES.length?'<div class="w"><table class="ro"><thead><tr><th>Городок<th>Задание<th>Срок<th>Статус<th></thead>'+NOTES.map(n=>{const st=noteSt(n);return '<tr><td>'+esc((CAMPS[n.camp]||{}).name||n.camp)+'<td>'+NOTE_K[n.kind||'other']+(n.text?'<div class="mu" style="font-size:13px">'+esc(n.text)+'</div>':'')+'<td>'+(n.due?fmt(n.due):'—')+'<td>'+pill(st[0],st[1])+(n.doneAt?'<div class="mu" style="font-size:12px">'+new Date(n.doneAt).toLocaleDateString('ru-RU')+'</div>':'')+'<td><button class="sc er" data-a="delnote" data-nid="'+n.id+'">Удалить</button>'}).join('')+'</table></div>':'<p class="empty">Заданий пока не было.</p>');
 return h}
function admCamp(k){const c=CAMPS[k],A=ADM[k];
 let h='<div class="tb"><button class="gh" data-a="admback">Назад</button><h2>'+esc(c.name)+'</h2><span class="mu">только просмотр</span><span class="sp"></span><button class="sc" data-a="admref" data-cp="'+k+'">Обновить</button></div>';
 if(!A)return h+'<p class="empty">Загрузка…</p>';
 if(A.err)return h+'<p class="empty">Нет доступа или ошибка: '+esc(A.err)+'</p>';
 if(A.empty)return h+'<p class="empty">Этот городок ещё ни разу не открывали, данных нет.</p>';
 const st=A.st,tot=id=>{const a=st.c[id]||[0,0,0,0];return a[0]+a[1]+a[2]+a[3]};
 let H=0,E=0,B=0;const bs=A.D.map(b=>{const mf=isSvc(b.id);let hh=0,bad=0;b.rooms.forEach(r=>{const t=tot(b.id+'-'+r.n);hh+=t;if(!mf&&t!=NORM)bad++});if(!mf){H+=hh;E+=b.rooms.length*NORM;B+=bad}return{b,mf,h:hh,e:mf?0:b.rooms.length*NORM,bad}});
 const bl=bs.find(x=>x.b.id==V.bl)||bs.find(x=>x.bad)||bs[0],ob=V.ab!==false&&bl.bad>0;
 h+='<section class="hero" style="padding-top:18px"><div><p class="k">Ключей на месте</p><h1>'+nf(H)+'<small>из '+nf(E)+'</small></h1><p class="mu" style="margin:8px 0 0">Комнат не 5/5: '+nf(B)+(st.ses?'. Сейчас идёт инвентаризация.':'.')+'</p></div></section>';
 h+='<div class="tb"><select id="admsel" aria-label="Блок">'+bs.map(x=>'<option value="'+esc(x.b.id)+'"'+(x==bl?' selected':'')+'>'+esc(x.b.id)+' — '+x.h+(x.e?'/'+x.e:'')+(x.bad?', не 5/5: '+x.bad:'')+'</option>').join('')+'</select>'+(bl.bad?'<button class="chip'+(ob?' on':'')+'" data-a="admbad">Только не 5/5 ('+bl.bad+')</button>':'')+'</div>';
 let L=bl.b.rooms;if(ob)L=L.filter(r=>tot(bl.b.id+'-'+r.n)!=NORM);
 h+=(L.length?'<div class="w"><table class="ro">'+HEAD+L.map(r=>{const id=bl.b.id+'-'+r.n,a=st.c[id]||[0,0,0,0],t=tot(id),m=(st.m||{})[id]||{lock:'',code:''},d=NORM-t;
  return '<tr><td class="rn">'+r.n+'<td>'+(esc(m.lock)||'не указана')+(m.lock=='KALE'&&m.code?' '+esc(m.code):'')+(r.name?'<div class="mu" style="font-size:13px">'+esc(r.name)+'</div>':'')+(st.n&&st.n[id]?'<div class="mu" style="font-size:13px">'+esc(st.n[id])+'</div>':'')+a.map(v=>'<td>'+v).join('')+'<td class="sm">'+(bl.mf?pill('',t+' шт.'):d>0?pill('wa','не хватает '+d):d<0?pill('er','лишних '+(-d)):pill('ok','5/5'))}).join('')+'</table></div>':'<p class="empty">В этом блоке всё на месте.</p>');
 const hs=st.hist||[];h+='<h3 class="gt">История инвентаризаций</h3>'+(hs.length?hs.slice().reverse().map(x=>'<div class="card" style="padding:16px 22px"><b>'+fmt(x.due)+'</b> '+pill(x.issues&&x.issues.length?'wa':'ok',x.issues&&x.issues.length?x.issues.length+' комн. не 5/5':'без расхождений')+' <span class="mu">'+x.have+' из '+x.exp+' ключей</span></div>').join(''):'<p class="empty">Завершённых инвентаризаций пока нет.</p>');
 h+=admExtra(k,A);return h}
document.addEventListener('change',e=>{if(e.target.id=='admsel'){V.bl=e.target.value;render()}});

// ───────── учёт: утери, выдача, журнал ─────────
const KN=['Гость','Ресепшн','Горничные','Аварийный'],KO=KN.concat(['Другой']);
const fdt=t=>new Date(t).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const normRoom=v=>String(v||'').trim().toUpperCase().replace(/[АВСЕ]/g,c=>({'А':'A','В':'B','С':'C','Е':'E'})[c]);
const who=()=>String(window.sbEmail||'').split('@')[0];
let LOGQ=[],logT=null,LOGV=null;
function logEv(k,x,r){LOGQ.push({t:new Date().toISOString(),u:who(),k,x:x||'',r:r||''});clearTimeout(logT);logT=setTimeout(flushLog,15000)}
function logCnt(id,i,from,to){if(from==to)return;
 for(let j=LOGQ.length-1;j>=0&&j>LOGQ.length-40;j--){const e=LOGQ[j];if(e.k=='cnt'&&e.r==id&&e.o.i==i){e.o.to=to;e.t=new Date().toISOString();if(e.o.to==e.o.from)LOGQ.splice(j,1);return}}
 LOGQ.push({t:new Date().toISOString(),u:who(),k:'cnt',r:id,x:'',o:{i,from,to}});clearTimeout(logT);logT=setTimeout(flushLog,15000)}
async function flushLog(){clearTimeout(logT);if(!LOGQ.length||!ready)return;const q=LOGQ;LOGQ=[];
 try{await sbInv.put(PX,[{id:'g:'+uid(),data:{at:new Date().toISOString(),u:window.sbEmail||'',e:q}}])}
 catch(e){LOGQ=q.concat(LOGQ);clearTimeout(logT);logT=setTimeout(flushLog,30000);console.warn('журнал',e)}}
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushLog()});
const logTxt=e=>e.k=='cnt'?e.r+': '+KN[e.o.i]+' '+e.o.from+' → '+e.o.to:(e.r?e.r+': ':'')+e.x;
// автор — тот, под чьим входом записано (его ставит база), а не то, что прислала страница
async function fetchLog(k){try{const L=[];(await sbInv.log(CAMPS[k].prefix,40)).forEach(d=>((d&&d.e)||[]).forEach(e=>{if(e&&e.k&&(e.k!='cnt'||e.o))L.push({t:str(e.t,40),u:str(d.mv?e.u:String(d.u||e.u||'').split('@')[0],60),k:str(e.k,10),x:str(e.x,400),r:str(e.r,80),o:e.o&&{i:num(e.o.i,3),from:num(e.o.from),to:num(e.o.to)}})}));
 L.sort((a,b)=>a.t<b.t?1:-1);return L.slice(0,400)}catch(e){console.warn('журнал',e);return[]}}
async function loadLog(){LOGV=null;render();await flushLog();LOGV=await fetchLog(CAMP.id);render()}
function logHtml(L,f){const KL={all:'Все',cnt:'Количество',ses:'Инвентаризации',lost:'Утери',mv:'Выдача',brand:'Марки'};
 const l=(L||[]).filter(e=>f=='all'||e.k==f).slice(0,200);
 return '<div class="tb">'+Object.keys(KL).map(k=>'<button class="chip'+(f==k?' on':'')+'" data-a="logf" data-lf="'+k+'">'+KL[k]+'</button>').join('')+'</div>'
 +(l.length?'<div class="w"><table class="ro"><thead><tr><th>Когда<th>Кто<th>Что</thead>'+l.map(e=>'<tr><td>'+fdt(e.t)+'<td>'+esc(e.u||'')+'<td>'+esc(logTxt(e))).join('')+'</table></div>':'<p class="empty">Записей пока нет.</p>')}
/* ---- утери и выдача ---- */
function vReg(){const s=V.s||'lost',out=S.mv.filter(x=>!x.back);
 let h='<div class="tb"><button class="chip'+(s=='lost'?' on':'')+'" data-a="regs" data-sub="lost">Утери ('+S.lost.length+')</button><button class="chip'+(s=='mv'?' on':'')+'" data-a="regs" data-sub="mv">Выдача'+(out.length?' ('+out.length+' на руках)':'')+'</button><button class="chip'+(s=='log'?' on':'')+'" data-a="regs" data-sub="log">Журнал</button></div>';
 if(s=='log'){const L=LOGV===null?null:LOGQ.slice().reverse().concat(LOGV);return h+(L===null?'<p class="empty">Загрузка…</p>':logHtml(L,V.lf||'all'))}
 if(s=='mv'){
  h+='<div class="card" id="rf"><h3>Выдать ключ</h3><div class="frm"><input id="mvd" type="date" value="'+ymd(new Date())+'"><input id="mvr" placeholder="Комната / место" size="16"><select id="mvk">'+KO.map((k,i)=>'<option value="'+i+'">'+k+'</option>').join('')+'</select><input id="mvq" type="number" min="1" max="9" value="1" style="width:70px"><input id="mvw" placeholder="Кому (ФИО, организация)"><input id="mvp" placeholder="Зачем"></div><div class="acts"><button class="pr" data-a="mvadd">Записать выдачу</button><button class="sc" data-a="mvcsv">В CSV</button></div></div>';
  const ak=adrKOpen();if(ADRK)h+='<h3 class="gt">Выдано в ADR — на руках ('+ak.length+')</h3>'+(ak.length?'<div class="w"><table class="ro"><thead><tr><th>Выдано<th>Ключ<th>Шт.<th>Кому<th>Срок</thead>'+ak.sort((a,b)=>String(b.at).localeCompare(String(a.at))).map(r=>'<tr><td>'+fdt(r.at)+'<td>'+esc(r.what||'')+(r.room?'':' <span class="mu">(не ключ от комнаты — в счёт не входит)</span>')+'<td>'+(+r.n||1)+'<td>'+esc(adrKWho(r))+(r.emp?'<div class="mu" style="font-size:13px">таб. '+esc(r.emp)+'</div>':'')+'<td>'+(r.to?fmt(r.to):'<span class="mu">без срока</span>')).join('')+'</table></div>':'<p class="empty">Все выданные в ADR ключи возвращены.</p>')+'<p class="mu" style="font-size:13px">Выдают и принимают в ADR (страница «Ключи»). Здесь только просмотр.</p>';
  h+='<h3 class="gt">На руках ('+out.length+')</h3>'+(out.length?'<div class="w"><table class="ro"><thead><tr><th>Выдано<th>Где<th>Ключ<th>Шт.<th>Кому<th></thead>'+out.slice().reverse().map(e=>'<tr><td>'+fmt(e.at)+' <span class="mu">('+dAgo(e.at)+')</span><td>'+esc(e.room)+'<td>'+KO[e.kind]+'<td>'+e.qty+'<td>'+esc(e.to)+(e.why?'<div class="mu" style="font-size:13px">'+esc(e.why)+'</div>':'')+'<td><button class="pr" data-a="mvback" data-eid="'+e.id+'">Вернули</button>').join('')+'</table></div>':'<p class="empty">Всё возвращено.</p>');
  const bk=S.mv.filter(x=>x.back).slice(-30).reverse();
  if(bk.length)h+='<h3 class="gt">Возвращено</h3><div class="w"><table class="ro"><thead><tr><th>Выдано<th>Вернули<th>Где<th>Ключ<th>Шт.<th>Кто брал<th></thead>'+bk.map(e=>'<tr><td>'+fmt(e.at)+'<td>'+fmt(e.back)+'<td>'+esc(e.room)+'<td>'+KO[e.kind]+'<td>'+e.qty+'<td>'+esc(e.to)+'<td><button class="sc er" data-a="mvdel" data-eid="'+e.id+'">Удалить</button>').join('')+'</table></div>';
  return h}
 h+='<div class="card" id="rf"><h3>Зарегистрировать утерю</h3><div class="frm"><input id="lsd" type="date" value="'+ymd(new Date())+'"><input id="lsr" placeholder="Комната, например A1-101" size="18"><select id="lsk">'+KO.map((k,i)=>'<option value="'+i+'">'+k+'</option>').join('')+'</select><input id="lsq" type="number" min="1" max="9" value="1" style="width:70px"><select id="lsc">'+['Утеря гостем','Утеря сотрудником','Поломка','Кража','Другое'].map(x=>'<option>'+x+'</option>').join('')+'</select><input id="lsw" placeholder="Кто (ФИО)"></div><input id="lsn" placeholder="Комментарий" style="width:100%;margin-bottom:10px"><div class="frm"><label class="mu"><input type="checkbox" id="lsx" checked> вычесть из счёта комнаты</label><label class="mu"><input type="checkbox" id="lsl"> ключ уже заменён (вернуть в счёт)</label></div><div class="acts"><button class="pr" data-a="lostadd">Записать</button><button class="sc" data-a="lostcsv">В CSV</button></div></div>';
 h+='<h3 class="gt">Утерянные ключи ('+S.lost.length+')</h3>'+(S.lost.length?'<div class="w"><table class="ro"><thead><tr><th>Дата<th>Где<th>Ключ<th>Шт.<th>Причина<th>Замок<th></thead>'+S.lost.slice().reverse().map(e=>'<tr><td>'+fmt(e.at)+'<td>'+esc(e.room)+'<td>'+KO[e.kind]+'<td>'+e.qty+'<td>'+esc(e.why)+(e.who?'<div class="mu" style="font-size:13px">'+esc(e.who)+'</div>':'')+(e.note?'<div class="mu" style="font-size:13px">'+esc(e.note)+'</div>':'')+'<td><button class="'+(e.repl?'sc':'pr')+'" data-a="lostrepl" data-eid="'+e.id+'">'+(e.repl?'заменён':'не заменён')+'</button><td><button class="sc" data-a="lostact" data-eid="'+e.id+'">Акт</button> <button class="sc er" data-a="lostdel" data-eid="'+e.id+'">Удалить</button>').join('')+'</table></div>':'<p class="empty">Утерь не зарегистрировано.</p>');
 return h}

/* ---- утери: связь со счётом комнаты ---- */
const lostOpen=(id,k)=>S.lost.some(e=>e.room==id&&e.kind==k&&!e.repl);
const dedOf=e=>e.ded==null?e.qty:e.ded;
function startSes(){logEv('ses','Начата инвентаризация');S.ses={due:ymd(new Date()),start:new Date().toISOString(),ok:{},dd:1};
 R.forEach(x=>{if(isSvc(x.b))return;if(!lostOpen(x.id,2))S.c[x.id][2]=1;if(!lostOpen(x.id,3))S.c[x.id][3]=1});if(ADRG){const n=adrApply(1);logEv('ses','Гости по ADR при начале инвентаризации: изменено комнат '+n)}save()}
function toggleRepl(id){const e=S.lost.find(x=>x.id==id);if(!e)return;e.repl=!e.repl;
 const a=S.c[e.room],d=dedOf(e);let ex='';
 if(d&&a&&e.kind<4){const o=a[e.kind];a[e.kind]=e.repl?Math.min(9,o+d):Math.max(0,o-d);logCnt(e.room,e.kind,o,a[e.kind]);ex=' (счёт '+o+' → '+a[e.kind]+')'}
 logEv('lost',(e.repl?'Ключ заменён, возвращён в счёт':'Отметка о замене снята')+ex,e.room);save()}
function delLost(id){const e=S.lost.find(x=>x.id==id);if(!e)return;
 if(!e.repl){const a=S.c[e.room],d=dedOf(e);if(d&&a&&e.kind<4){const o=a[e.kind];a[e.kind]=Math.min(9,o+d);logCnt(e.room,e.kind,o,a[e.kind])}}
 S.lost=S.lost.filter(x=>x.id!=id);logEv('lost','Запись об утере удалена',e.room);save()}
function addLost(){const room=normRoom($('#lsr').value),k=+$('#lsk').value,q=Math.max(1,Math.min(99,+$('#lsq').value||1)),why=$('#lsc').value,w=$('#lsw').value.trim(),note=$('#lsn').value.trim(),at=$('#lsd').value||ymd(new Date());
 if(!room){toast('Укажите комнату или место');return}
 const le={id:uid(),at,room,kind:k,qty:q,why,who:w,note,repl:!!$('#lsl').checked,ded:0,by:who()};S.lost.push(le);
 let ex='';if($('#lsx').checked&&k<4&&S.c[room]){const o=S.c[room][k];S.c[room][k]=Math.max(0,o-q);le.ded=o-S.c[room][k];if(le.repl)S.c[room][k]=Math.min(9,S.c[room][k]+le.ded);logCnt(room,k,o,S.c[room][k]);ex=' (счёт '+o+' → '+S.c[room][k]+')'}
 logEv('lost','Утеря: '+q+' × '+KO[k]+', '+why+(w?', '+w:'')+ex,room);save();toast('Записано')}
function addMv(){const rv=$('#mvr').value.trim(),room=S.c[normRoom(rv)]?normRoom(rv):rv,k=+$('#mvk').value,q=Math.max(1,Math.min(99,+$('#mvq').value||1)),to=$('#mvw').value.trim(),why=$('#mvp').value.trim(),at=$('#mvd').value||ymd(new Date());
 if(!room||!to){toast('Укажите, что выдано и кому');return}
 S.mv.push({id:uid(),at,room,kind:k,qty:q,to,why,back:null,by:who()});logEv('mv','Выдано: '+q+' × '+KO[k]+' → '+to+(why?' ('+why+')':''),room);save();toast('Записано')}
function csvLost(){const L=['Дата;Где;Ключ;Шт.;Причина;Кто;Комментарий;Замок заменён'];S.lost.forEach(e=>L.push([e.at,e.room,KO[e.kind],e.qty,e.why,e.who||'',e.note||'',e.repl?'да':'нет'].join(';')));dl('Утери_'+CAMP.name+'_'+ymd(new Date())+'.csv','\ufeff'+L.join('\r\n'),'text/csv')}
function csvMv(){const L=['Выдано;Где;Ключ;Шт.;Кому;Зачем;Возвращено'];S.mv.forEach(e=>L.push([e.at,e.room,KO[e.kind],e.qty,e.to,e.why||'',e.back||''].join(';')));dl('Выдача_'+CAMP.name+'_'+ymd(new Date())+'.csv','\ufeff'+L.join('\r\n'),'text/csv')}
function showAct(id){const e=S.lost.find(x=>x.id==id);if(!e)return;const a=$('#act');a.hidden=false;
 a.innerHTML='<div class="noprint acts"><button class="pr" data-a="actprint">Печать</button><button class="sc" data-a="actclose">Закрыть</button></div><div class="actbody"><h2 style="text-align:center">Акт об утере ключей</h2><p style="text-align:center">'+esc(CAMP.name)+', '+fmt(e.at)+' '+e.at.slice(0,4)+' г.</p><table style="width:100%;border-collapse:collapse"><tr><td>Где<td>'+esc(e.room)+'<tr><td>Тип ключа<td>'+KO[e.kind]+'<tr><td>Количество<td>'+e.qty+'<tr><td>Причина<td>'+esc(e.why)+'<tr><td>Кто утерял<td>'+esc(e.who||'—')+'<tr><td>Комментарий<td>'+esc(e.note||'—')+'<tr><td>Замок заменён<td>'+(e.repl?'да':'нет')+'</table><p style="margin-top:48px">Составил: ____________________ / ____________________</p><p style="margin-top:28px">Проверил: ____________________ / ____________________</p></div>'}
/* ---- сравнение инвентаризаций ---- */
function cmpHtml(Dx,st){const hs=st.hist||[],opt=hs.map((h,i)=>({v:String(i),t:fmt(h.due)+' · '+h.have+' кл.'}));
 if(st.ses||hs.length<2)opt.push({v:'now',t:'Сейчас (текущие цифры)'});
 if(opt.length<2)return '<p class="empty">Для сравнения нужны две инвентаризации. Первая появится после завершения текущей.</p>';
 const ok=v=>opt.some(o=>o.v==v);let b=ok(V.c2)?V.c2:opt[opt.length-1].v,a=ok(V.c1)?V.c1:opt[opt.length-2].v;
 const get=v=>v=='now'?st.c:(hs[+v]||{}).snap||{},ca=get(a),cb=get(b),tot=x=>x?x[0]+x[1]+x[2]+x[3]:0;
 let TA=0,TB=0;const bl=[],ch=[];
 Dx.forEach(blk=>{if(isSvc(blk.id))return;let x=0,y=0,n=0;blk.rooms.forEach(r=>{const id=blk.id+'-'+r.n,p=ca[id],q=cb[id];if(!p||!q)return;x+=tot(p);y+=tot(q);if(tot(p)!=tot(q)||p.join()!=q.join()){n++;ch.push([id,p,q,tot(q)-tot(p)])}});TA+=x;TB+=y;if(x!=y||n)bl.push([blk.id,x,y,n])});
 ch.sort((m,n)=>Math.abs(n[3])-Math.abs(m[3]));const d=TB-TA,sg=v=>(v>0?'+':'')+v;
 let h='<div class="card" id="rf"><div class="frm"><label class="mu">Было <select id="cm1">'+opt.map(o=>'<option value="'+o.v+'"'+(o.v==a?' selected':'')+'>'+esc(o.t)+'</option>').join('')+'</select></label><label class="mu">Стало <select id="cm2">'+opt.map(o=>'<option value="'+o.v+'"'+(o.v==b?' selected':'')+'>'+esc(o.t)+'</option>').join('')+'</select></label></div><p style="margin:0"><b>'+nf(TA)+' → '+nf(TB)+'</b> '+pill(d<0?'er':d>0?'ok':'',sg(d)+' ключей')+' <span class="mu">изменилось комнат: '+ch.length+'</span></p></div>';
 if(bl.length)h+='<h3 class="gt">По блокам</h3><div class="w"><table class="ro"><thead><tr><th>Блок<th>Было<th>Стало<th>Разница<th>Комнат изменилось</thead>'+bl.map(z=>'<tr><td>'+esc(z[0])+'<td>'+z[1]+'<td>'+z[2]+'<td>'+pill(z[2]<z[1]?'er':z[2]>z[1]?'ok':'',sg(z[2]-z[1]))+'<td>'+z[3]).join('')+'</table></div>';
 h+='<h3 class="gt">Что изменилось (гость / ресепшн / горничные / аварийный)</h3>'+(ch.length?'<div class="w"><table class="ro"><thead><tr><th>Комната<th>Было<th>Стало<th>Разница</thead>'+ch.slice(0,300).map(z=>'<tr><td class="rn">'+esc(z[0])+'<td>'+z[1].join(' / ')+'<td>'+z[2].join(' / ')+'<td>'+pill(z[3]<0?'er':z[3]>0?'ok':'',sg(z[3]))).join('')+'</table></div>'+(ch.length>300?'<p class="mu">Показано 300 из '+ch.length+'.</p>':''):'<p class="empty">Различий нет.</p>');
 return h}
function vCmp(){return '<div class="tb"><button class="gh" data-v="hist">Назад</button><h2>Сравнение</h2></div>'+cmpHtml(D,S)}
document.addEventListener('change',e=>{if(e.target.id=='cm1'){V.c1=e.target.value;render()}else if(e.target.id=='cm2'){V.c2=e.target.value;render()}});
/* ---- блоки администратора: утери, выдача, сравнение, журнал другого городка ---- */
function admExtra(k,A){const c=CAMPS[k],st=A.st,ls=st.lost||[],mv=(st.mv||[]).filter(x=>!x.back);
 let h='<h3 class="gt">Сравнение инвентаризаций</h3>'+cmpHtml(A.D,st);
 h+='<h3 class="gt">Утерянные ключи ('+ls.length+')</h3>'+(ls.length?'<div class="w"><table class="ro"><thead><tr><th>Дата<th>Где<th>Ключ<th>Шт.<th>Причина<th>Замок</thead>'+ls.slice().reverse().slice(0,50).map(e=>'<tr><td>'+fmt(e.at)+'<td>'+esc(e.room)+'<td>'+KO[e.kind]+'<td>'+e.qty+'<td>'+esc(e.why)+(e.who?'<div class="mu" style="font-size:13px">'+esc(e.who)+'</div>':'')+'<td>'+(e.repl?pill('ok','заменён'):pill('wa','не заменён'))).join('')+'</table></div>':'<p class="empty">Утерь не зарегистрировано.</p>');
 h+='<h3 class="gt">Ключи на руках ('+mv.length+')</h3>'+(mv.length?'<div class="w"><table class="ro"><thead><tr><th>Выдано<th>Где<th>Ключ<th>Шт.<th>Кому</thead>'+mv.slice().reverse().map(e=>'<tr><td>'+fmt(e.at)+' <span class="mu">('+dAgo(e.at)+')</span><td>'+esc(e.room)+'<td>'+KO[e.kind]+'<td>'+e.qty+'<td>'+esc(e.to)).join('')+'</table></div>':'<p class="empty">Всё возвращено.</p>');
 h+='<h3 class="gt">Журнал изменений</h3>'+logHtml(A.log,V.lf||'all');return h}

// ───────── копия, перенос из старого сайта, пустой городок ─────────
function backup() { dl('keys_backup_' + CAMP.id + '_' + ymd(new Date()) + '.json', JSON.stringify(Object.assign({ kind: 'inv-copy', camp: CAMP.id, at: new Date().toISOString(), D }, S)), 'application/json'); }
function vEmpty() {
  const n = newRooms().length;
  return '<div class="card" style="margin-top:20px"><h3>Инвентаризации городка «' + esc(CAMP.name) + '» здесь пока нет</h3>'
    + (ROLE == 'admin' ? '<p>Перенесите данные из старого сайта ключей: количество, марки, номера замков, история, утери и журнал.</p>' : '<p>Перенести данные из старого сайта ключей может администратор ADR.</p>')
    + '<div class="acts">' + (ROLE == 'admin' ? '<button class="pr" data-a="move">Перенести из старого сайта</button>' : '') + (n ? '<button class="sc" data-a="addrooms">Начать с нуля по комнатам ADR (' + n + ')</button>' : '') + '</div>' + moveInfo() + '</div>';
}
const vMove = () => '<div class="card"><b>Перенос из старого сайта ключей</b><p>В старом сайте: «Данные» → «Выгрузить всё для ADR». Файл содержит все городки сразу. Перед заменой будет показано, что в файле и что сейчас в базе.</p><button class="sc" data-a="move">Выбрать файл</button>' + moveInfo() + '</div>';
let MOVE = null;                            // ход и итог переноса: { busy, err, res: [[городок, в файле, в базе]] }
function moveInfo() {
  if (!MOVE) return '';
  if (MOVE.busy) return '<p class="hint" style="margin-top:14px" id="mvi">' + esc(MOVE.busy) + '</p>';
  return (MOVE.err ? '<p class="hint" style="margin-top:14px;color:var(--er)">' + esc(MOVE.err) + '</p>' : '')
    + (MOVE.res ? '<div class="w" style="margin-top:14px"><table class="ro"><thead><tr><th>Городок<th>Комнат<th>Ключей<th>Номеров замков<th>Инвентаризаций<th>Утерь<th>Выдач<th>Записей журнала<th>Сверка с базой</thead>'
      + MOVE.res.map((r) => '<tr><td>' + esc(r.name) + '<td>' + [r.a.rooms, r.a.keys, r.a.codes, r.a.hist, r.a.lost, r.a.mv, r.a.log].join('<td>') + '<td>' + (r.bad ? pill('er', 'не совпало строк: ' + r.bad) : pill('ok', 'всё совпало'))).join('') + '</table></div>' : '');
}
// данные одного городка из файла → строки таблицы inv
function moveRows(c, x) {
  const T = { D: cleanD(x.D), S: emptyS() }, s = x.S || {}, rows = [];
  const ids = new Set(flat(T.D).map((r) => r.id));
  Object.entries(s.c || {}).forEach(([id, a]) => { if (okId(id) && (ids.has(id) || four(a).some(Boolean))) T.S.c[id] = four(a); });
  ids.forEach((id) => { if (!T.S.c[id]) T.S.c[id] = [0, 0, 0, 0]; });
  T.S.m = cleanM(s.m); Object.entries(s.n || {}).forEach(([id, t]) => { if (T.S.c[id] && t) T.S.n[id] = str(t); });
  Object.entries(s.ak || {}).forEach(([i, a]) => { if (okId(i) && a && T.S.c[a.room]) T.S.ak[i] = { room: a.room, d: num(a.d, 9), r: num(a.r, 9), at: str(a.at, 40) }; });
  T.S.br = (s.br || []).map((v) => str(v, 40)).filter(Boolean);
  if (s.ses) T.S.ses = { due: day(s.ses.due), start: str(s.ses.start, 40) };
  if (s.adr) T.S.adr = { at: str(s.adr.at, 40), name: str(s.adr.name, 200) };
  T.S.hist = (s.hist || []).map((h) => cleanH({ ...h, id: h.id && okId(String(h.id)) ? h.id : uid() }));
  T.S.lost = (s.lost || []).map((e) => cleanReg({ ...e, id: okId(String(e.id || '')) ? e.id : uid() })); T.S.mv = (s.mv || []).map((e) => cleanReg({ ...e, id: okId(String(e.id || '')) ? e.id : uid() }));
  const ak = akBy(T.S);
  idsOf(T).forEach((id) => { const d = rowOf(T, id, ak); if (d !== undefined) rows.push({ id, data: JSON.parse(stab(d)) }); });
  const log = (x.log || []).slice().sort((a, b) => (a.t < b.t ? -1 : 1));
  for (let i = 0; i < log.length; i += 200) rows.push({ id: 'g:mv' + String(i / 200).padStart(4, '0'), data: { at: log[i].t || '', mv: 1, e: log.slice(i, i + 200) } });
  (x.notes || []).forEach((n) => rows.push({ id: 'n:' + (okId(String(n.id || '')) ? n.id : uid()), data: cleanN({ ...n, camp: c.id }) }));
  const V4 = Object.values(T.S.c).reduce((a, v) => a + sum(v), 0);
  return { rows, a: { rooms: ids.size, keys: V4, codes: Object.values(T.S.m).filter((m) => m.code).length, hist: T.S.hist.length, lost: T.S.lost.length, mv: T.S.mv.length, log: log.length } };
}
async function moveFile(f) {
  if (ROLE != 'admin') return;
  const say = (t) => { MOVE = { ...(MOVE || {}), busy: t }; const e = $('#mvi'); if (e) e.textContent = t; else render(); };
  const stop = (t) => { MOVE = { err: t }; render(); };
  let J; try { J = JSON.parse(await f.text()); } catch (e) { return stop('Это не файл выгрузки: ' + f.name); }
  if (!J || J.kind !== 'inv-move' || !J.camps) return stop('Это не выгрузка старого сайта. Нужен файл ключи_для_ADR_….json');
  const L = Object.values(CAMPS).filter((c) => J.camps[c.id] && Array.isArray(J.camps[c.id].D) && J.camps[c.id].D.length).map((c) => ({ c, name: c.name, ...moveRows(c, J.camps[c.id]) }));
  if (!L.length) return stop('В файле нет ни одного городка');
  MOVE = null; say('Проверяю, что сейчас в базе…');
  const old = {};
  try { if (dirty) await push(); for (const x of L) old[x.c.id] = (await sbInv.list(x.c.prefix, '')).map((r) => r.id).filter((id) => !id.startsWith('n:')); }
  catch (e) { return stop('Перенос не начат: ' + errT(e)); }
  const busyC = L.filter((x) => old[x.c.id].some((id) => id.startsWith('r:')));
  const txt = 'Перенести данные старого сайта на ' + new Date(J.at).toLocaleString('ru-RU') + '?\n\n' + L.map((x) => x.name + ': комнат ' + x.a.rooms + ', ключей ' + x.a.keys + ', инвентаризаций ' + x.a.hist).join('\n');
  if (busyC.length) {
    if (String(prompt(txt + '\n\nВНИМАНИЕ: в ADR уже есть данные: ' + busyC.map((x) => x.name).join(', ') + '. Они будут ЗАМЕНЕНЫ.\nЧтобы продолжить, введите ЗАМЕНИТЬ') || '').trim().toUpperCase() !== 'ЗАМЕНИТЬ') return stop('Отменено, данные не изменены.');
  } else if (!confirm(txt)) return stop('Отменено, данные не изменены.');
  const res = []; ready = false;            // свои правки этой страницы на время переноса не отправляем
  try {
    for (const x of L) {
      for (let i = 0; i < x.rows.length; i += 300) { say(x.name + ': ' + i + ' из ' + x.rows.length); await sbInv.put(x.c.prefix, x.rows.slice(i, i + 300)); }
      const K = new Set(x.rows.map((r) => r.id)), gone = old[x.c.id].filter((id) => !K.has(id));
      if (gone.length) await sbInv.del(x.c.prefix, gone);
      say(x.name + ': сверяю с базой…');
      const now = new Map((await sbInv.list(x.c.prefix, '', true)).map((r) => [r.id, stab(r.data)]));
      const bad = x.rows.filter((r) => { const j = now.get(r.id); return r.id.startsWith('g:') || r.id.startsWith('n:') ? !j : j !== stab(r.data); }).length;
      const T = { D: [], S: emptyS() }; x.rows.filter((r) => !/^(g:|n:)/.test(r.id)).forEach((r) => putRow(T, r.id, r.data));
      if (!bad) await sbInv.put(x.c.prefix, [{ id: 'sum', data: { ...summOf(T, x.c), at: new Date().toISOString() } }]);
      res.push({ name: x.name, a: x.a, bad });
    }
    MOVE = { res, err: res.some((r) => r.bad) ? 'Часть строк не совпала. Выберите файл ещё раз — перенос повторится целиком.' : '' };
  } catch (e) { MOVE = { res, err: 'Перенос прервался: ' + errT(e) + '. Старый сайт не тронут — выберите файл ещё раз, перенос повторится целиком.' }; }
  try { await loadCamp(); adrRefresh(); await loadSumm(); } catch (e) { MOVE.err = (MOVE.err ? MOVE.err + ' ' : '') + 'Обновите страницу: ' + errT(e); ready = !!S; }
  logEv('ses', 'Перенос из старого сайта: ' + res.map((r) => r.name).join(', ')); flushLog();
  V = { t: 'data' }; render();
}
$('#mvf').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) moveFile(f); };
$('#adr').onchange = (e) => { const f = e.target.files[0]; if (f) loadADR(f); e.target.value = ''; };
// копия этого сайта (JSON) — только администратор и только своего городка
$('#imp').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f || ROLE != 'admin') return;
  let o; try { o = JSON.parse(await f.text()); } catch (x) { o = null; }
  if (!o || !o.c || !o.hist) return alert('Файл не похож на копию этого сайта.');
  if (o.camp && o.camp != CAMP.id) return alert('Это копия другого городка: ' + ((CAMPS[o.camp] || {}).name || o.camp));
  if (!confirm('Заменить текущие данные городка «' + CAMP.name + '» копией из файла? Текущие перед этим скачаются.')) return;
  backup();
  const L = moveRows(CAMP, { D: o.D || D, S: o }), T = own(); D = []; R = []; S = T.S = emptyS();
  L.rows.forEach((r) => putRow(own(), r.id, r.data)); mig(); logEv('ses', 'Загружена копия: ' + f.name); save(); V = { t: 'home' }; render();
};

// ───────── вход: кто вошёл, в какие городки ему можно ─────────
async function myCamps() {
  const L = []; let dir = null;
  for (const c of Object.values(CAMPS)) {
    let v;
    try { v = await sbRpc('camp_is_viewer', { prefix: c.prefix }); }      // то же правило, по которому пускает база
    catch (e) { dir = dir || (await sbDirectory()); const r = dir[c.id] || {}, me = r[window.sbEmail]; v = !window.sbIsAdmin && Object.keys(r).length > 0 && (!me || me.role === 'viewer'); }
    if (!v) L.push(c);
  }
  return L;
}
const campUrl = (id) => location.pathname + '?camp=' + id;
let started = false;
async function start() {
  if (started) return;
  started = true; setSy('Загрузка…');
  try {
    const L = await myCamps(), asked = new URLSearchParams(location.search).get('camp');
    if (!L.length) { stopT = '<p class="empty" style="margin-top:20px">Инвентаризация ключей открыта тем, кто может менять данные городка. У вашей учётной записи — только просмотр. Доступ меняет администратор: «Данные» → «Пользователи и доступ».</p>'; setSy(''); render(); return; }
    let to = L.some((c) => c.id == CAMP.id) ? null : L[0];
    if (!asked && L.length > 1 && !window.sbIsAdmin) { const dir = await sbDirectory(), mine = L.filter((c) => (dir[c.id] || {})[window.sbEmail]); if (mine.length && !mine.some((c) => c.id == CAMP.id)) to = mine[0]; }
    if (to) { location.replace(campUrl(to.id)); return; }     // вошли учётной записью другого городка — открываем его
    ROLE = window.sbIsAdmin ? 'admin' : 'user';
    const w = $('#camps');
    if (w && L.length > 1) { w.innerHTML = L.map((c) => '<option value="' + c.id + '"' + (c.id == CAMP.id ? ' selected' : '') + '>' + esc(c.name) + '</option>').join(''); w.hidden = false; w.onchange = () => invFlush().then(() => (location.href = campUrl(w.value))); }
    await loadCamp(); setSy('Загружено', 'ok'); render(); adrRefresh(); loadSumm();
  } catch (e) {
    started = false; const m = errT(e);
    stopT = /нет таблицы/.test(m) ? '<p class="empty" style="margin-top:20px">Инвентаризация ещё не подключена к базе. Администратору: Supabase → SQL Editor → выполнить <b>supabase/v104.sql</b> → обновить страницу.</p>' : '<p class="empty" style="margin-top:20px">Не удалось загрузить: ' + esc(m) + '. Повторю через несколько секунд.</p>';
    setSy('Не загружено: ' + m, 'er'); render(); stopT = '';
    if (!/нет таблицы/.test(m)) setTimeout(start, 5000);
  }
}
let rawT = null;
// sync.js: данные городка загружены или изменились (в том числе, пока курсор стоит в поле)
window.onSbRaw = () => { clearTimeout(rawT); rawT = setTimeout(() => { const st = sbStatus(); if (!st.ready) return; if (!started) start(); else adrRefresh(); }, 60); };
window.onSbData = window.onSbRaw;
setInterval(() => { if (ready && (V.t == 'all' || V.t == 'adm') && !document.hidden) loadSumm(); }, 60000);
$('#main').innerHTML = '<p class="empty" style="margin-top:20px">Загрузка…</p>';
window.__inv = { get S() { return S; }, get D() { return D; }, get R() { return R; }, get base() { return BASE; }, busy: () => dirty || busy, live: () => live, summ: () => SUMM, notes: () => NOTES };   // для тестов
})();
