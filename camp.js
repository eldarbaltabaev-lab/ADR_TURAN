// camp.js — настройки городка. Один код на все городки: Туран, Перманент, Кереге.
// Городок выбирается в index.html / enclosement.html: window.CAMP_ID = 'permanent' перед этим файлом.
// Без CAMP_ID — Туран.
// Страницы Перманента и Кереге подключают старую библиотеку Excel (0.18.5, известные уязвимости) со стороннего адреса.
// Если загружена она — сразу за этим файлом подключаем свою, новую (lib/ на сайте Турана): она её заменяет.
// Не загрузилась никакая (тот адрес не ответил или отказал) — тоже берём свою. На страницах без Excel (инвентаризация) ничего не грузим.
// Не загрузилась и своя — страница сама пробует ещё (ui.js → uiXlsxWatch).
(function () {
  const cs = document.currentScript;
  window.UI_XLSX = !!document.querySelector('script[src*="xlsx"]');          // странице нужна библиотека Excel
  window.UI_XLSX_NO = window.UI_XLSX && !window.XLSX;                          // страница её просила, а она не пришла
  if (cs && cs.src && (window.UI_XLSX_NO || (window.XLSX && /^0\.(\d|1\d)\./.test(XLSX.version || ''))) && document.readyState === 'loading') {
    document.write('<script src="' + cs.src.replace(/[^/?#]*([?#].*)?$/, '') + 'lib/xlsx-0.20.3.full.min.js"><\/script>');
  }
})();
(function () {
  const CAMPS = {
    turan: {
      name: 'TURAN', title: 'Turan Camp', mk: 'T',
      ls: 'turan3',          // ключ данных в памяти браузера
      prefix: '',            // таблицы Supabase: rooms, people, …
      // Импорт ADR: листы-блоки, этажи рядом (смещения колонок), формат номера комнаты
      sheet: /^[ABC]\d+$/i, offs: [0, 15, 30], room: /^\d{3}$/,
      empCol: 4, col5: 'Employee Number',
      assign: [[10, 'A'], [12, 'B']],
      single: /^[BC]/i,      // блоки B и C — одноместное заселение: мест в системе 2, но «свободна» — только пустая
      singleTx: 'B и C',
      order: ['A1', 'A2', 'A3', 'B1', 'C1', 'A4', 'A5', 'A6', 'B2', 'C2', 'A7', 'A8', 'A9', 'B3', 'C3', 'A10', 'A11', 'A12', 'B4', 'C4'],
    },
    permanent: {
      name: 'PERMANENT', title: 'Permanent Camp', mk: 'P',
      ls: 'permanent3', prefix: 'permanent_',
      sheet: /^[ABC]\d+(\.\d+)?$/i, offs: [0, 15], room: /^\d{1,3}$/,
      single: /^[BC]/i,      // блоки B и C — одноместные, как в Туране
      singleTx: 'B и C',
      floors: false,         // этажей нет: комнаты блока делятся на 2 ровных ряда по номерам
      empCol: null, dateCol: 4, col5: 'Ключ',     // в шаблоне Перманента вместо таб. № — колонка «Ключ» (дата)
      cntCol: 6,             // «Number for total amount control»: 0 — Excel не считает место занятым
      assign: [[10, 'A'], [12, 'B']],
      order: null,
    },
    kerege: {
      name: 'KEREGE', title: 'Kerege Camp', mk: 'K',
      ls: 'kerege3', prefix: 'kerege_',
      sheet: /^\d[A-Z]$/i, offs: [0], room: /^\d{1,3}$/, auto: true,   // крылья и колонки — по шапке каждого листа (adrWings)
      single: /^[124]/,      // классы блоков 1, 2 и 4 (1A–1E, 2A–2E, 4A–4F) — одноместные; 3 и 5 — обычные
      singleTx: '1, 2 и 4',
      floors: false,
      empCol: 4, col5: 'Employee Number',
      posCol: 8,              // должность
      planCol: 9,             // Booking Plan: «Имя Фамилия» одной ячейкой
      assign: [],
      order: null,
    },
  };
  // все городки — для сообщений между ними
  window.CAMP_LIST = Object.entries(CAMPS).map(([id, c]) => ({ id, name: c.name, title: c.title, prefix: c.prefix }));
  const id = CAMPS[window.CAMP_ID] ? window.CAMP_ID : 'turan';
  const C = (window.CAMP = Object.assign({ id }, CAMPS[id]));
  document.title = document.title.replace('Turan Camp', C.title);
  document.addEventListener('DOMContentLoaded', () => {
    const mk = document.getElementById('camp-mk'), tx = document.getElementById('camp-tx');
    if (mk) mk.textContent = C.mk;
    if (tx) tx.innerHTML = C.name + ' <span>CAMP</span>';
  });
})();

// ───────── Копия базы на этом компьютере: IndexedDB ─────────
// Раньше база городка лежала в localStorage — там всего ~10 МБ на ВСЕ сайты с адреса eldarbaltabaev-lab.github.io
// (Туран, Перманент и Кереге — один адрес, одна память). В IndexedDB места — сотни мегабайт и больше.
// CAMP_STORE работает как localStorage (строки по ключу), но:
//  · читает из памяти сразу (get), а пишет на диск в фоне (set) — страница не ждёт диска;
//  · данные приходят с диска не мгновенно: код страницы запускается после CAMP_STORE.ready;
//  · любая ошибка записи видна работающему (красная плашка внизу) и попадает в журнал ошибок — ничего не пропадает молча;
//  · при первом открытии сам переносит базу из localStorage и освобождает там место (сообщает об этом).
// Ключи: база городка (turan3), отметки времени синхронизации (_ts), «база» для сверки (_base), отмены действий (_undo).
(function () {
  const C = window.CAMP, IDB_NAME = 'adr-store', OS = 'kv';
  const KEYS = [C.ls, C.ls + '_ts', C.ls + '_base', C.ls + '_undo'];
  const mem = new Map();             // что лежит на диске (и что будет записано) — по ключу строка
  const dirty = new Map();           // ещё не записано на диск: ключ → строка (null — удалить)
  const subs = {};                   // ключ → обработчики «соседняя вкладка записала новое»
  const st = { ok: false, mode: 'idb', err: '', moved: 0, writes: 0, fails: 0, lastAt: '' };
  let idb = null, writing = null, retryT = null, failing = false, readyRes;
  const ready = new Promise((r) => (readyRes = r));
  const T = { fail: '' };            // для тестов: имитация отказа диска
  // ── плашка внизу экрана: что происходит с сохранением на этом компьютере ──
  function note(kind, text) {
    const put = () => {
      let el = document.getElementById('st-note');
      if (!text) { if (el) el.remove(); return; }
      if (!el) { el = document.createElement('div'); el.id = 'st-note'; document.body.appendChild(el); }
      el.className = 'st-' + kind;
      el.innerHTML = '';
      const s = document.createElement('span'); s.textContent = text; el.appendChild(s);
      const x = document.createElement('button'); x.type = 'button'; x.textContent = '×'; x.title = 'Скрыть';
      x.onclick = () => el.remove(); el.appendChild(x);
      clearTimeout(note.t);
      if (kind === 'info') note.t = setTimeout(() => { if (el.className === 'st-info') el.remove(); }, 12000);
    };
    if (document.body) put(); else document.addEventListener('DOMContentLoaded', put);
  }
  const log = (m) => { try { if (window.uiErrPush) uiErrPush('store', m); } catch (e) {} console.warn('Хранилище: ' + m); };
  const why = (e) => { const n = (e && (e.name || '')) + ' ' + (e && e.message || e || ''); return /quota/i.test(n) ? 'на диске компьютера закончилось место для сайта' : n.trim() || 'неизвестная ошибка'; };
  function fail(e) {
    st.fails++; st.err = why(e); failing = true;
    note('err', '⚠ Не удалось сохранить данные на этом компьютере: ' + st.err + '. ' +
      (window.sbLive ? 'В облако изменения уходят — их не потеряете. ' : 'Пока нет связи с облаком — не закрывайте вкладку. ') +
      'Пробую ещё раз каждые 15 секунд.');
    log('запись на диск не удалась — ' + st.err);
    clearTimeout(retryT); retryT = setTimeout(kick, 15000);
  }
  function okAgain() {
    if (!failing) return;
    failing = false; st.err = '';
    note('info', '✓ Сохранение на этом компьютере снова работает.');
    log('запись на диск восстановилась');
  }
  // ── запись на диск: всё накопленное за один раз, одной транзакцией ──
  function tx(batch) {
    return new Promise((res, rej) => {
      if (T.fail) return rej(Object.assign(new Error(T.fail), { name: T.fail }));
      const t = idb.transaction(OS, 'readwrite'), s = t.objectStore(OS);
      batch.forEach(([k, v]) => (v === null ? s.delete(k) : s.put(v, k)));
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('запись прервана'));
    });
  }
  let bc = null;
  try { bc = new BroadcastChannel('adr-store'); } catch (e) { bc = null; }
  function kick() {
    clearTimeout(retryT); retryT = null;
    if (writing || !dirty.size || !idb) return writing;
    writing = (async () => {
      await Promise.resolve();       // всё, что записали в этот же момент, — одной транзакцией
      while (dirty.size) {
        const batch = [...dirty]; dirty.clear();
        try { await tx(batch); }
        catch (e) { batch.forEach(([k, v]) => { if (!dirty.has(k)) dirty.set(k, v); }); writing = null; fail(e); return; }
        st.writes++; st.lastAt = new Date().toISOString();
        okAgain();
        try { if (bc) bc.postMessage({ camp: C.id, keys: batch.map(([k]) => k) }); } catch (e) {}
      }
      writing = null;
    })();
    return writing;
  }
  // соседняя вкладка этого же браузера записала новое — перечитываем с диска (сами записи вкладки обмениваются через sync.js)
  if (bc) bc.onmessage = (ev) => {
    const m = ev.data || {};
    if (m.camp !== C.id || !idb) return;
    const keys = (m.keys || []).filter((k) => KEYS.includes(k) && !dirty.has(k));
    if (!keys.length) return;
    const t = idb.transaction(OS, 'readonly'), s = t.objectStore(OS), got = {};
    keys.forEach((k) => { const r = s.get(k); r.onsuccess = () => (got[k] = r.result); });
    t.oncomplete = () => keys.forEach((k) => {
      if (dirty.has(k)) return;
      const v = got[k] == null ? null : String(got[k]);
      if (v === null) mem.delete(k); else mem.set(k, v);
      (subs[k] || []).forEach((f) => { try { f(v); } catch (e) { console.error(e); } });
    });
  };
  // запасной путь: IndexedDB нет — работаем с localStorage, как раньше, и говорим об этом
  function useLs(e) {
    st.mode = 'ls'; st.err = e ? why(e) : '';
    KEYS.forEach((k) => { try { const v = localStorage.getItem(k); if (v != null) mem.set(k, v); } catch (x) {} });
    note('err', '⚠ Хранилище IndexedDB в этом браузере недоступно' + (st.err ? ' (' + st.err + ')' : '') +
      '. Данные хранятся в localStorage — там мало места. Откройте сайт в обычном (не приватном) окне Chrome или Edge.');
    log('IndexedDB недоступна, запасной режим localStorage' + (st.err ? ' — ' + st.err : ''));
  }
  function done() { st.ok = true; readyRes(); }
  // ── открытие: читаем свои ключи с диска; база ещё в localStorage — переносим ──
  (function open() {
    const slow = setTimeout(() => note('warn', '⏳ Загружаю данные с диска этого компьютера…'), 3000);
    let rq;
    try { rq = indexedDB.open(IDB_NAME, 1); } catch (e) { clearTimeout(slow); useLs(e); return done(); }
    rq.onupgradeneeded = () => { if (!rq.result.objectStoreNames.contains(OS)) rq.result.createObjectStore(OS); };
    rq.onerror = () => { clearTimeout(slow); useLs(rq.error); done(); };
    rq.onsuccess = () => {
      idb = rq.result;
      idb.onversionchange = () => { idb.close(); idb = null; note('warn', 'Сайт обновился в другой вкладке — обновите эту страницу (F5).'); };
      const t = idb.transaction(OS, 'readonly'), s = t.objectStore(OS);
      KEYS.forEach((k) => { const r = s.get(k); r.onsuccess = () => { if (r.result != null) mem.set(k, String(r.result)); }; });
      t.onerror = () => { clearTimeout(slow); useLs(t.error); done(); };
      t.oncomplete = async () => {
        // база в localStorage есть, только если её записала старая версия сайта (новая туда не пишет) — значит, она свежее
        const old = [];
        KEYS.forEach((k) => { try { const v = localStorage.getItem(k); if (v != null) old.push([k, v]); } catch (e) {} });
        if (old.length) {
          old.forEach(([k, v]) => mem.set(k, v));
          try {
            await tx(old);
            old.forEach(([k]) => { try { localStorage.removeItem(k); } catch (e) {} });
            st.moved = old.reduce((n, [, v]) => n + v.length * 2, 0);
            note('info', '✓ Данные этого компьютера перенесены в хранилище IndexedDB (' + (st.moved / 1048576).toFixed(1) + ' МБ). Место в памяти браузера освобождено.');
            console.info('Хранилище: перенесено из localStorage —', old.map(([k]) => k).join(', '));
          } catch (e) {
            // не получилось — работаем со старой копией в localStorage, ничего не удаляем
            clearTimeout(slow); useLs(e); return done();
          }
        }
        clearTimeout(slow);
        if (!old.length && document.getElementById('st-note')) note('', '');   // убрать «Загружаю данные…»
        done();
      };
    };
    rq.onblocked = () => note('warn', '⏳ Хранилище занято другой вкладкой со старой версией сайта — закройте её или обновите (F5).');
  })();
  // закрыть вкладку, пока данные не записаны на диск, — браузер переспросит
  window.addEventListener('beforeunload', (e) => { if (dirty.size || writing) { e.preventDefault(); e.returnValue = ''; } });
  window.CAMP_STORE = {
    ready,
    get: (k) => (mem.has(k) ? mem.get(k) : null),
    // записать строку; null — удалить. false — не записано (о причине уже сказано)
    set(k, v) {
      if (!st.ok) { log('запись до загрузки данных с диска отклонена: ' + k); return false; }
      v = v == null ? null : String(v);
      if (v === null) mem.delete(k); else mem.set(k, v);
      if (st.mode === 'ls') {
        try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); if (failing) okAgain(); return true; }
        catch (e) { fail(e); clearTimeout(retryT); return false; }
      }
      dirty.set(k, v); kick();
      return true;
    },
    remove(k) { return this.set(k, null); },
    // дождаться, пока всё записано на диск
    async flush() { await ready; for (let i = 0; i < 200 && (writing || (dirty.size && !failing)); i++) await (writing || kick() || new Promise((r) => setTimeout(r, 20))); return !dirty.size; },
    on(k, f) { (subs[k] = subs[k] || []).push(f); },
    state: () => ({ ...st, pending: dirty.size, keys: [...mem.keys()], bytes: [...mem.values()].reduce((n, v) => n + v.length * 2, 0) }),
    note,
    _t: T,
  };
})();
