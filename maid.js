// «Готовность комнат» — страница и приложение для горничных. Работает в браузере телефона и внутри APK (папка android/):
// там эти же файлы лежат в самом приложении, поэтому оно открывается сразу и без загрузки сайта.
// Почты и пароля нет: один раз — личный код с ресепшена (hk_login), дальше телефон помнит свой ключ (hk_tok).
// Профиль работает, пока горничная числится жильцом любого из трёх городков; это решает база при каждом запросе (supabase/v108.sql).
// Приходят только номера комнат к заезду, время и сколько человек в комнате живёт — без имён. Отметка сразу видна в Enclosement.
// Нет связи — отметка ждёт на телефоне и уходит сама.
(function () {
  const API = 'https://icvivxzjqegkmyblohxm.supabase.co/rest/v1/rpc/', KEY = 'sb_publishable_TNIXU5f0j7TTGeeYAjbopQ_55Rt2mq_';
  const NAMES = { '': 'Туран', permanent_: 'Перманент', kerege_: 'Кереге' }, DAY = 864e5;
  const $ = (s) => document.querySelector(s), app = $('#app');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const get = (k, d) => { try { const v = JSON.parse(localStorage.getItem('hk_' + k)); return v == null ? d : v; } catch (e) { return d; } };
  const put = (k, v) => { try { if (v == null) localStorage.removeItem('hk_' + k); else localStorage.setItem('hk_' + k, JSON.stringify(v)); } catch (e) {} };
  const nat = (a, b) => String(a).localeCompare(String(b), 'ru', { numeric: true });
  let tok = get('tok', ''), me = get('me', null), L = get('l', null), at = get('at', 0);
  let day = 0, left = false, mine = true, err = '', busy = false, again = false, view = '', pick = null;
  // очередь отметок: { 'городок|номер записи': { on, t: когда } } — переживает закрытие приложения
  let Q = get('q', {});
  const saveQ = () => put('q', Q);
  const qk = (id) => me.camp + '|' + id;
  async function rpc(fn, a) {
    let r, d;
    try {
      r = await Promise.race([fetch(API + fn, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify(a) }), new Promise((_, no) => setTimeout(() => no(new Error('t')), 15000))]);
      d = await r.json();
    } catch (e) { throw Object.assign(new Error('Нет связи'), { net: true }); }
    if (r.ok) return d;
    const m = (d && d.message) || 'код ' + r.status;
    // no — отказ самой базы (правило), а не сбой; nofn — supabase/v108.sql ещё не выполнен
    throw Object.assign(new Error(m), { no: d && d.code === 'P0001', nofn: d && d.code === 'PGRST202' });
  }
  const errT = (e) => (e.net ? 'Нет связи с интернетом.' : e.nofn ? 'Приложение ещё не подключено к базе. Сообщите администратору.' : 'Ошибка сервера: ' + e.message);
  const keep = (o) => { me = o; put('me', o); };
  // was — прежний ключ: вышла и вошла снова на этом же телефоне — ресепшен не нужен
  function wipe() { if (tok) put('was', tok); tok = ''; me = null; L = null; at = 0; Q = {}; ['tok', 'me', 'l', 'at', 'q'].forEach((k) => put(k, null)); }

  // ───────── айфон: сначала значок на экран «Домой» ─────────
  // Память Safari и память значка на экране раздельные: код, введённый в Safari, в приложении не действует. Поэтому
  // в Safari показываем, как поставить значок, а вход — уже в нём. Код из ссылки остаётся в адресе и подставится сам.
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const inApp = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  const urlCode = () => (/^#(\d{4})$/.exec(location.hash) || [])[1] || '';
  function guide() {
    view = 'guide';
    const c = urlCode();
    app.innerHTML = `<div class="lg"><h1>Готовность комнат</h1><p>Поставьте приложение на экран айфона. Это нужно один раз.</p>
      <ol><li>Нажмите «Поделиться»<small>Share, квадрат со стрелкой вверх. Если его не видно, сначала нажмите «•••».</small></li>
      <li>Выберите «На экран «Домой»», затем «Добавить»<small>Add to Home Screen, Add. Такой строки нет? Откройте эту ссылку в Safari.</small></li>
      <li>Закройте Safari и откройте «Комнаты» с экрана${c ? `<small>Ваш код:</small><span class="cd">${c}</span>` : '<small>Там введите свой код с ресепшена.</small>'}</li></ol>
      <button class="alt c" data-a="here">Войти в браузере, без значка</button></div>`;
  }
  // ───────── вход по личному коду ─────────
  const digits = (x) => String(x || '').replace(/\D/g, '').slice(0, 4);
  function login(msg) {
    view = 'login';
    const c = ($('#jc') || {}).value || urlCode();   // ссылка с ресепшена: maid.html#код
    app.innerHTML = `<form class="lg"><h1>Готовность комнат</h1><p>Введите свой код. Его выдаёт ресепшен. Телефон запомнит вас.</p>
      <label><span>Ваш код</span><input id="jc" class="code" inputmode="numeric" autocomplete="off" maxlength="12" placeholder="0000" required value="${esc(digits(c))}"></label>
      <button id="go">Войти</button>${msg ? `<div class="msg" style="margin:16px 0 0">${esc(msg)}</div>` : ''}<p style="margin-top:20px">Забыли код? Подойдите на ресепшен, его найдут по фамилии.</p></form>`;
    const i = $('#jc');
    $('form').onsubmit = async (ev) => {
      ev.preventDefault();
      if (digits(i.value).length < 4) return login('В коде 4 цифры. Проверьте, все ли введены.');
      const b = $('#go'); b.disabled = true; b.textContent = 'Проверяю…';
      try {
        const o = await rpc('hk_login', { p_code: digits(i.value), p_was: get('was', null) });
        if (o.err === 'used') return login('Для этого телефона код нужно разрешить. Подойдите на ресепшен: там нажмут «Разрешить вход».');
        if (o.err) return login(o.err === 'wait' ? 'Слишком много неверных кодов. Попробуйте через 15 минут или подойдите на ресепшен.' : 'Код не подошёл. Проверьте цифры. Если вас ещё не заселили, введите его снова после заселения.');
        tok = o.tok; put('tok', tok);
        if (location.hash) history.replaceState(null, '', location.pathname);
      } catch (e) { return login(errT(e)); }
      open();
    };
  }
  const GONE = 'Этот код больше не действует. Новый выдаст ресепшен.';
  // ───────── профиль закрыт: среди проживающих её нет ─────────
  function closed() {
    view = 'closed';
    app.innerHTML = `<div class="lg"><h1>${me.off ? 'Профиль отключён' : 'Профиль закрыт'}</h1>
      <p>${esc(me.name)}${me.off ? ', ваш профиль отключил ресепшен.' : ', вас сейчас нет среди проживающих в Туране, Перманенте и Кереге. Когда вас заселят, профиль откроется сам.'}</p>
      ${me.off ? '' : '<p>Уже живёте в городке? Подойдите на ресепшен.</p>'}
      ${err ? `<div class="msg" style="margin:0 0 16px">${esc(err)}</div>` : ''}
      <button data-a="open">Проверить снова</button>
      <button class="alt c" data-a="out">Войти с другим кодом</button></div>`;
  }
  // ───────── где работает сейчас ─────────
  function work(msg) {
    view = 'work';
    if (!pick) pick = { camp: me.camp, b: (me.blocks || []).slice() };
    const B = ((me.all || {})[pick.camp] || []).slice().sort(nat);
    pick.b = pick.b.filter((x) => B.includes(x));
    app.innerHTML = `<div class="lg"><h1>Где вы сейчас работаете?</h1><p>${esc(me.name.split(' ')[0])}, выберите свои блоки. Их можно сменить в любой день.</p>
      <div class="ch">${Object.keys(NAMES).map((c) => `<button type="button" data-a="wc" data-v="${c}" class="${c === pick.camp ? 'on' : ''}">${NAMES[c]}</button>`).join('')}</div>
      <div class="ch">${B.map((b) => `<button type="button" data-a="wb" data-v="${esc(b)}" class="${pick.b.includes(b) ? 'on' : ''}" aria-pressed="${pick.b.includes(b)}">${esc(b)}</button>`).join('') || 'В этом городке пока нет блоков'}</div>
      ${msg ? `<div class="msg" style="margin:0 0 16px">${esc(msg)}</div>` : ''}
      <button data-a="ws" ${pick.b.length ? '' : 'disabled'}>${pick.b.length ? 'Готово: ' + esc(pick.b.slice().sort(nat).join(', ')) : 'Выберите блок'}</button></div>`;
  }
  async function workSave(b) {
    b.disabled = true; b.textContent = 'Сохраняю…';
    try {
      await flush();                                           // отметки прежнего блока — до смены
      const o = await rpc('hk_work', { p_tok: tok, p_prefix: pick.camp, p_blocks: pick.b });
      if (o.no) { wipe(); return login(GONE); }
      keep(o); L = null; pick = null; mine = true;
      if (o.on && o.ask) return work('Не сохранилось. Выберите блок ещё раз.');
      show(); sync();
    } catch (e) { work(errT(e)); }
  }
  // ───────── список комнат ─────────
  // записи одной комнаты за день — одной карточкой
  function cards() {
    const M = new Map(), d = iso(day);
    (L || []).filter((x) => x.date === d && !x.done).forEach((x) => { const k = x.b + '-' + x.r, c = M.get(k) || { k, b: x.b, r: x.r, L: [], live: x.live || 0 }; c.L.push(x); M.set(k, c); });
    return [...M.values()].map((c) => {
      const st = c.L.map((x) => (Q[qk(x.id)] ? Q[qk(x.id)].on : x.ready));
      return Object.assign({}, c, { ok: st.every(Boolean), wait: c.L.some((x) => Q[qk(x.id)]), t: [...new Set(c.L.map((x) => x.time).filter(Boolean))].sort().join(', '), n: c.L.length });
    }).sort((a, b) => nat(a.b, b.b) || nat(a.r, b.r));
  }
  let shown = '';                                              // что сейчас на экране: ничего не изменилось — не перерисовываем, чтобы не сбить нажатие
  function draw() {
    if (view !== 'list') shown = '';
    view = 'list';
    const y = scrollY, C = cards(), my = me.blocks || [];
    const V = C.filter((c) => !mine || my.includes(c.b)), done = V.filter((c) => c.ok).length, S = V.filter((c) => !left || !c.ok), wq = Object.keys(Q).length;
    let h = `<div class="top"><div class="r"><h1>${esc(NAMES[me.camp])}<small>${esc(my.join(', '))}</small></h1><button data-a="work">Сменить блок</button></div>
      <div class="tabs">${[0, 1].map((n) => `<button data-a="day" data-v="${n}" class="${day === n ? 'on' : ''}">${n ? 'Завтра' : 'Сегодня'}, ${iso(n).split('-').reverse().slice(0, 2).join('.')}</button>`).join('')}</div></div>`;
    if (err) h += `<div class="msg">${esc(err)}</div>`;
    if (wq) h += `<div class="msg">Не отправлено отметок: ${wq}. Отправим сами, когда появится связь.</div>`;
    if (!L) h += `<div class="em">${err ? '' : 'Загрузка…'}</div>`;
    else {
      h += `<div class="fl"><button data-a="mine" data-v="1" class="${mine ? 'on' : ''}">Мои блоки</button><button data-a="mine" data-v="" class="${mine ? '' : 'on'}">Все блоки</button><button data-a="left" class="${left ? 'on' : ''}">Неготовые</button></div>`;
      if (!V.length) h += `<div class="em">${mine && C.length ? 'В ваших блоках заездов на этот день нет' : 'На этот день комнат к заезду нет'}</div>`;
      else h += `<div class="pr"><b>Готово ${done} из ${V.length}</b><i><u style="width:${Math.round(done / V.length * 100)}%"></u></i></div>`;
      let p = '';
      S.forEach((c) => {
        if (c.b !== p) h += `<h2>Блок ${esc(p = c.b)}</h2>`;
        h += `<div class="c${c.ok ? ' ok' : ''}"><div class="t"><b>${esc(c.k)}</b><span>${[c.t ? 'заезд ' + esc(c.t) : 'время не указано', c.n > 1 ? 'приедут: ' + c.n : '', c.live ? `живёт: ${c.live}` : ''].filter(Boolean).join(' · ')}</span>${c.wait ? '<br><span class="w">ждёт связи</span>' : ''}</div>
          <button data-a="ok" data-v="${esc(c.k)}" aria-pressed="${c.ok}">${c.ok ? '✓ Готова' : 'Отметить готовой'}</button></div>`;
      });
      if (V.length && !S.length) h += `<div class="em">Все комнаты готовы</div>`;
    }
    h += `<div class="ft">${at ? 'Обновлено в ' + new Date(at).toTimeString().slice(0, 5) + ' · ' : ''}<a href="#" data-a="re">обновить</a><br>${esc(me.name)} · <a href="#" data-a="out">выйти</a></div>`;
    if (h === shown) return;
    app.innerHTML = shown = h; scrollTo(0, y);
  }
  // какой экран показать: решает ответ базы
  function show() {
    if (!tok) return ios && !inApp ? guide() : login();
    if (!me) return void (app.innerHTML = `<div class="em">${err ? esc(err) + '<br><br><button data-a="open" style="min-height:48px;padding:0 24px">Повторить</button>' : 'Загрузка…'}</div>`);
    if (!me.on) return closed();
    if (me.ask && me.all) return work();
    draw();
  }

  // ───────── данные ─────────
  async function flush() {
    let old = 0;
    for (const k of Object.keys(Q)) {
      const q = Q[k], i = k.indexOf('|');
      if (!q || Date.now() - q.t > DAY) { if (q) old++; delete Q[k]; saveQ(); continue; }     // вчерашняя отметка уже ни о чём не говорит
      try { await rpc('hk_ready', { p_tok: tok, p_prefix: k.slice(0, i), p_ids: [k.slice(i + 1)], p_on: q.on }); }
      catch (e) {
        if (!e.no || /Профиль закрыт/.test(e.message)) throw e;                              // связь, сбой, профиль закрыт — отметка остаётся в очереди
        err = 'Отметка не принята: ' + e.message; delete Q[k]; saveQ(); continue;
      }
      const x = (L || []).find((y) => qk(y.id) === k); if (x) x.ready = q.on;
      if (Q[k] === q) { delete Q[k]; saveQ(); }                // пока отправляли, нажали ещё раз — новая отметка остаётся в очереди
    }
    if (old) err = `Отметки старше суток не отправлены: ${old}. Проверьте эти комнаты.`;
  }
  // профиль и список блоков: при открытии и когда база ответила иначе, чем знает телефон
  let opening = false;
  async function open() {
    err = ''; opening = true;
    try {
      const o = await rpc('hk_me', { p_tok: tok });
      if (o.no) { wipe(); return login(GONE); }
      pick = null;
      keep(o); show(); if (o.on && !o.ask) sync();
    } catch (e) { err = errT(e); show(); }
    finally { opening = false; }
  }
  // открыт выбор блока: выселили, переселили или в городке изменились блоки — экран меняется сам
  async function workSync() {
    try {
      const o = await rpc('hk_me', { p_tok: tok });
      if (view !== 'work' || !pick || $('[data-a=ws]').textContent === 'Сохраняю…') return;     // пока ждали, экран сменился или сохраняют выбор
      if (o.no) { wipe(); return login(GONE); }
      const was = me; keep(o);
      if (!o.on) { pick = null; L = null; put('l', null); return closed(); }
      if (o.live !== was.live) { pick = null; return work(); }
      if (JSON.stringify(o.all) !== JSON.stringify(was.all)) work();
    } catch (e) {}                                             // нет связи: о ней скажет кнопка «Готово»
  }
  async function sync() {
    if (busy) { again = true; return; }
    if (tok && !me && !document.hidden && !opening) return void open();                  // первый запуск был без связи — повторяем сами
    if (tok && me && view === 'work') return void workSync();
    if (!tok || !me || (view !== 'list' && view !== 'closed')) return;
    busy = true; again = false;
    try {
      err = '';
      if (me.on) { try { await flush(); } catch (e) { if (!e.no) throw e; } }
      const o = await rpc('hk_list', { p_tok: tok, p_days: [iso(0), iso(1)] });
      if (view !== 'list' && view !== 'closed') return;        // пока ждали, открыли выбор блока
      if (o.no) { wipe(); return login(GONE); }
      if (o.on !== me.on || o.off !== me.off || (o.on && (o.ask || o.camp !== me.camp))) { if (!o.on) { L = null; put('l', null); } return void open(); }   // выселили, заселили, отключили, новая вахта
      if (o.on) { L = o.rooms || []; at = Date.now(); put('l', L); put('at', at); keep(Object.assign({}, me, { blocks: o.blocks })); }
    } catch (e) { err = e.net ? 'Нет связи. Показан последний список.' : errT(e); }
    finally { busy = false; if (view === 'list') draw(); if (again) sync(); }                // пока ждали ответ, нажали ещё
  }
  function mark(k) {
    const c = cards().find((x) => x.k === k);
    if (!c || (c.ok && !confirm('Комната ' + k + ': снять отметку «готова»?'))) return;
    c.L.forEach((x) => { Q[qk(x.id)] = { on: !c.ok, t: Date.now() }; });
    saveQ(); draw(); sync();
  }
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a, v = b.dataset.v;
    if (b.tagName === 'A') ev.preventDefault();
    if (a === 'ok') mark(v);
    else if (a === 're') { shown = ''; b.textContent = 'обновляю…'; sync(); }
    else if (a === 'day') { day = +v; draw(); }
    else if (a === 'left') { left = !left; draw(); }
    else if (a === 'mine') { mine = !!v; draw(); }
    else if (a === 'here') login();
    else if (a === 'open') { b.disabled = true; b.textContent = 'Проверяю…'; open(); }
    else if (a === 'work') { if (me.all) { pick = null; work(); } else open(); }
    else if (a === 'wc') { if (pick.camp !== v) pick = { camp: v, b: v === me.camp && !me.ask ? (me.blocks || []).slice() : [] }; work(); }
    else if (a === 'wb') { pick.b = pick.b.includes(v) ? pick.b.filter((x) => x !== v) : pick.b.concat(v); work(); }
    else if (a === 'ws') workSave(b);
    else if (a === 'out') {
      const n = Object.keys(Q).length;
      if (!confirm((n ? `Не отправлено отметок: ${n}, они пропадут. ` : '') + 'Выйти? Чтобы войти снова, понадобится ваш код.')) return;
      wipe(); login();
    }
  });
  setInterval(() => { if (!document.hidden) sync(); }, 10000);   // всё обновляется само, пока приложение на экране
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  addEventListener('online', () => sync());

  show(); if (tok) open();
})();
