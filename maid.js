// «Готовность комнат» — страница и приложение для горничных. Работает в браузере телефона и внутри APK (папка android/):
// там эти же файлы лежат в самом приложении, поэтому оно открывается сразу и без загрузки сайта.
// Из базы приходят только номера комнат к заезду, время и сколько человек в комнате живёт — без имён (supabase/v106.sql: hk_list).
// Отметка идёт через hk_ready и сразу видна в Enclosement. Нет связи — отметка ждёт на телефоне и уходит сама.
(function () {
  const URL_ = 'https://icvivxzjqegkmyblohxm.supabase.co', KEY = 'sb_publishable_TNIXU5f0j7TTGeeYAjbopQ_55Rt2mq_';
  const NAMES = { '': 'Туран', permanent_: 'Перманент', kerege_: 'Кереге' };
  const $ = (s) => document.querySelector(s), app = $('#app');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const get = (k, d) => { try { const v = JSON.parse(localStorage.getItem('hk_' + k)); return v == null ? d : v; } catch (e) { return d; } };
  const put = (k, v) => { try { localStorage.setItem('hk_' + k, JSON.stringify(v)); } catch (e) {} };
  let sb = window.__hkSb || null, email = '', camps = [], camp = null, L = null, day = 0, left = false, blk = '', err = '', at = 0, busy = false, again = false, inLogin = false;
  // очередь отметок: { 'городок|номер записи': { on, u: кто } } — переживает закрытие приложения
  let Q = get('q', {});
  const saveQ = () => put('q', Q);
  const qk = (id) => camp + '|' + id;
  const timeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('network')), ms))]);
  async function rpc(fn, a) {
    const { data, error } = await timeout(sb.rpc(fn, a), 15000);
    if (error) throw Object.assign(new Error(error.message || 'ошибка'), { srv: !!error.code && !/fetch|network/i.test(error.message || ''), no: error.code === 'P0001' });   // no — отказ самой базы (правило), а не сбой
    return data;
  }

  // ───────── экран ─────────
  function login(msg) {
    inLogin = true;
    const prev = ($('#e') || {}).value || get('mail', '');
    app.innerHTML = `<form class="lg"><h1>Готовность комнат</h1><p>Войдите с учётной записью, которую дал администратор.</p>
      <label><span>Почта</span><input id="e" type="email" autocomplete="username" autocapitalize="none" required value="${esc(prev)}"></label>
      <label><span>Пароль</span><input id="p" type="password" autocomplete="current-password" required></label>
      <button id="go">Войти</button>${msg ? `<div class="msg" style="margin:16px 0 0">${esc(msg)}</div>` : ''}</form>`;
    $('form').onsubmit = async (ev) => {
      ev.preventDefault();
      const b = $('#go'), e = $('#e').value.trim().toLowerCase(); b.disabled = true; b.textContent = 'Вход…';
      try {
        const { data, error } = await timeout(sb.auth.signInWithPassword({ email: e, password: $('#p').value }), 20000);
        if (error) return login(/invalid/i.test(error.message) ? 'Неверная почта или пароль' : /rate|too many/i.test(error.message) ? 'Слишком много попыток. Подождите несколько минут.' : 'Не удалось войти. Проверьте связь.');
        put('mail', e); enter(data.user);
      } catch (x) { login('Нет связи с сервером. Проверьте интернет.'); }
    };
  }
  // записи одной комнаты за день — одной карточкой
  function cards() {
    const M = new Map(), d = iso(day);
    (L || []).filter((x) => x.date === d && !x.done).forEach((x) => { const k = x.b + '-' + x.r, c = M.get(k) || { k, b: x.b, r: x.r, L: [], live: x.live || 0 }; c.L.push(x); M.set(k, c); });
    const nat = (a, b) => String(a).localeCompare(String(b), 'ru', { numeric: true });
    return [...M.values()].map((c) => {
      const st = c.L.map((x) => (Q[qk(x.id)] ? Q[qk(x.id)].on : x.ready));
      return { ...c, ok: st.every(Boolean), wait: c.L.some((x) => Q[qk(x.id)]), t: [...new Set(c.L.map((x) => x.time).filter(Boolean))].sort().join(', '), n: c.L.length };
    }).sort((a, b) => nat(a.b, b.b) || nat(a.r, b.r));
  }
  function draw() {
    if (inLogin) return;
    const y = scrollY, C = cards(), B = [...new Set(C.map((c) => c.b))];
    if (blk && !B.includes(blk)) blk = '';
    const V = C.filter((c) => (!blk || c.b === blk)), done = V.filter((c) => c.ok).length, S = V.filter((c) => !left || !c.ok), wq = Object.keys(Q).length;
    let h = `<div class="top"><div class="r"><h1>${camps.length > 1 ? `<select id="cs">${camps.map((c) => `<option value="${c}"${c === camp ? ' selected' : ''}>${NAMES[c]}</option>`).join('')}</select>` : esc(NAMES[camp] || 'Готовность комнат')}</h1>
      <button data-a="re">Обновить</button></div>
      <div class="tabs">${[0, 1].map((n) => `<button data-a="day" data-v="${n}" class="${day === n ? 'on' : ''}">${n ? 'Завтра' : 'Сегодня'}, ${iso(n).split('-').reverse().slice(0, 2).join('.')}</button>`).join('')}</div></div>`;
    if (err) h += `<div class="msg">${esc(err)}</div>`;
    if (wq) h += `<div class="msg">Не отправлено отметок: ${wq}. Отправим сами, когда появится связь.</div>`;
    if (!L) h += `<div class="em">${err ? '' : 'Загрузка…'}</div>`;
    else if (!C.length) h += `<div class="em">На этот день комнат к заезду нет</div>`;
    else {
      h += `<div class="pr"><b>Готово ${done} из ${V.length}</b><i><u style="width:${V.length ? Math.round(done / V.length * 100) : 0}%"></u></i></div>
        <div class="fl"><button data-a="left" class="${left ? 'on' : ''}">Только неготовые</button>${B.length > 1 ? `<button data-a="blk" data-v="" class="${blk ? '' : 'on'}">Все блоки</button>${B.map((b) => `<button data-a="blk" data-v="${esc(b)}" class="${blk === b ? 'on' : ''}">${esc(b)}</button>`).join('')}` : ''}</div>`;
      let p = '';
      S.forEach((c) => {
        if (c.b !== p) h += `<h2>Блок ${esc(p = c.b)}</h2>`;
        h += `<div class="c${c.ok ? ' ok' : ''}"><div class="t"><b>${esc(c.k)}</b><span>${[c.t ? 'заезд ' + esc(c.t) : 'время не указано', c.n > 1 ? 'приедут: ' + c.n : '', c.live ? `живёт: ${c.live}` : ''].filter(Boolean).join(' · ')}</span>${c.wait ? '<br><span class="w">ждёт связи</span>' : ''}</div>
          <button data-a="ok" data-v="${esc(c.k)}" aria-pressed="${c.ok}">${c.ok ? '✓ Готова' : 'Отметить готовой'}</button></div>`;
      });
      if (!S.length) h += `<div class="em">Все комнаты готовы</div>`;
    }
    h += `<div class="ft">${at ? 'Обновлено в ' + new Date(at).toTimeString().slice(0, 5) : ''}<br>${esc(email)} · <a href="#" data-a="out" style="color:inherit">выйти</a></div>`;
    app.innerHTML = h; scrollTo(0, y);
  }

  // ───────── данные ─────────
  // вход завершён владельцем сайта — просим войти заново, отметки остаются на телефоне
  async function dead() {
    let ok = true; try { ok = await rpc('session_ok'); } catch (e) {}
    if (ok !== false) return false;
    inLogin = true; try { await timeout(sb.auth.signOut({ scope: 'local' }), 4000); } catch (e) {}
    camp = null; L = null; login('Вход завершён. Войдите снова.'); return true;
  }
  async function flush() {
    for (const k of Object.keys(Q)) {
      const q = Q[k], i = k.indexOf('|');
      if (!q || q.u !== email) continue;                       // отметку другого человека отправит он сам, когда войдёт
      try { await rpc('hk_ready', { p_prefix: k.slice(0, i), p_ids: [k.slice(i + 1)], p_on: q.on }); }
      catch (e) {
        if (!e.no) throw e;                                    // связь, истёкший вход, сбой сервера — отметка остаётся в очереди
        if (await dead()) return false;
        err = 'Отметка не принята: ' + e.message; delete Q[k]; saveQ(); continue;
      }
      const x = (L || []).find((y) => qk(y.id) === k); if (x) x.ready = q.on;
      if (Q[k] === q) { delete Q[k]; saveQ(); }                // пока отправляли, нажали ещё раз — новая отметка остаётся в очереди
    }
    return true;
  }
  async function sync() {
    if (busy) { again = true; return; }
    if (inLogin || camp == null) return;
    busy = true; again = false;
    const was = camp;
    try {
      err = '';
      if (!(await flush())) return;
      const R = await rpc('hk_list', { p_prefix: camp, p_days: [iso(0), iso(1)] });
      if (was === camp) { L = R || []; at = Date.now(); put('l', { camp, email, L, at }); }
    } catch (e) { if (e.no && (await dead())) return; err = e.srv ? (/нет доступа/i.test(e.message) ? 'Нет доступа к этому городку. Обратитесь к администратору.' : 'Ошибка сервера: ' + e.message) : 'Нет связи. Показан последний список.'; }
    finally { busy = false; draw(); if (again) sync(); }           // пока ждали ответ, нажали ещё или сменили городок
  }
  function mark(k) {
    const c = cards().find((x) => x.k === k);
    if (!c || (c.ok && !confirm('Комната ' + k + ': снять отметку «готова»?'))) return;
    c.L.forEach((x) => { Q[qk(x.id)] = { on: !c.ok, u: email }; });
    saveQ(); draw(); sync();
  }
  function pick(c) {
    camp = c; put('camp', c); L = null; blk = '';
    const k = get('l', null); if (k && k.camp === c && k.email === email) { L = k.L; at = k.at; }   // последний список — сразу, свежий — следом
    draw(); sync();
  }
  async function enter(user) {
    inLogin = false; email = String((user && user.email) || '').toLowerCase();
    const known = get('camps', null);
    if (known && known.email === email && known.L.length) { camps = known.L; pick(camps.includes(get('camp', '')) ? get('camp', '') : camps[0]); } else app.innerHTML = '<div class="em">Загрузка…</div>';
    try {
      const R = await rpc('hk_camps');
      put('camps', { email, L: R || [] }); camps = R || [];
      if (!camps.length) { camp = null; put('l', null); app.innerHTML = `<div class="em">У учётной записи ${esc(email)} нет доступа к готовности комнат.<br>Обратитесь к администратору.<br><br><button data-a="out" style="min-height:48px;padding:0 24px">Выйти</button></div>`; }
      else if (!camps.includes(camp)) pick(camps[0]); else draw();
    } catch (e) {
      if (camp == null) { app.innerHTML = `<div class="em">${/could not find|schema cache/i.test(e.message) ? 'Приложение ещё не подключено к базе (supabase/v106.sql).' : 'Нет связи с сервером.'}<br><br><button data-a="again" style="min-height:48px;padding:0 24px">Повторить</button></div>`; }
    }
  }
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a, v = b.dataset.v;
    if (a === 'ok') mark(v);
    else if (a === 're') { b.textContent = 'Обновляю…'; sync(); }
    else if (a === 'day') { day = +v; draw(); }
    else if (a === 'left') { left = !left; draw(); }
    else if (a === 'blk') { blk = v; draw(); }
    else if (a === 'again') start();
    else if (a === 'out') {
      ev.preventDefault();
      const n = Object.values(Q).filter((q) => q.u === email).length;
      if (n && !confirm(`Не отправлено отметок: ${n}. Они уйдут, когда вы войдёте снова. Выйти?`)) return;
      try { await timeout(sb.auth.signOut({ scope: 'local' }), 4000); } catch (e) {}
      put('l', null); camp = null; L = null; login('');
    }
  });
  document.addEventListener('change', (ev) => { if (ev.target.id === 'cs') pick(ev.target.value); });
  setInterval(() => { if (!document.hidden) sync(); }, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  addEventListener('online', () => sync());

  async function start() {
    if (!sb) {
      if (!window.supabase) return void (app.innerHTML = '<div class="em">Не загрузилась библиотека. Проверьте связь и откройте страницу снова.</div>');
      sb = window.supabase.createClient(URL_, KEY, { auth: { lock: async (n, t, fn) => fn() } });
    }
    sb.auth.onAuthStateChange && sb.auth.onAuthStateChange((e) => { if (e === 'SIGNED_OUT' && !inLogin) { camp = null; L = null; login('Вход завершён. Войдите снова.'); } });
    let s = null;
    try { s = (await timeout(sb.auth.getSession(), 10000)).data.session; } catch (e) {}
    if (s) enter(s.user); else login('');
  }
  start();
})();
