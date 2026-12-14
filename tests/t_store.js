// Копия базы на компьютере в IndexedDB (camp.js → CAMP_STORE): перенос из localStorage, большие данные,
// соседние вкладки, отказ диска виден работающему (вымышленные данные)
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const errs = [];

  H.section('Перенос из localStorage', 'turan');
  const srv = new H.Server(); const C = await H.computer(b, srv, 'A');
  let p = await H.open(C, 'turan', 'index', 'dashboard', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  // так базу хранила прежняя версия сайта
  await p.evaluate(() => {
    const D = { rooms: { 'A1|101': { key: 'A1|101', b: 'A1', n: 101, f: 1 } }, people: [{ id: 1, key: 'A1|101', name: 'Тест', sur: 'Перенос', emp: '880001', in: '2026-12-01', out: '' }], assign: [], book: [], hist: [] };
    localStorage.setItem(CAMP.ls, JSON.stringify(D));
  });
  await p.close();
  p = await H.open(C, 'turan', 'index', 'dashboard', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  let r = await p.evaluate(() => ({ ppl: DB.people.map((x) => x.emp).join(), ls: localStorage.getItem(CAMP.ls), st: JSON.parse(CAMP_STORE.get(CAMP.ls) || '{}').people?.length, mode: CAMP_STORE.state().mode, note: (document.getElementById('st-note') || {}).textContent || '' }));
  H.check('база из localStorage открылась на сайте', r.ppl === '880001', r.ppl);
  H.check('перенесена в IndexedDB, в localStorage её больше нет', r.st === 1 && r.ls === null && r.mode === 'idb', JSON.stringify({ st: r.st, ls: r.ls, mode: r.mode }));
  H.check('работающему сказано о переносе', /перенесены в хранилище IndexedDB/.test(r.note), r.note);
  await H.settle(p, 300);
  await p.close();
  p = await H.open(C, 'turan', 'index', 'dashboard', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  r = await p.evaluate(() => ({ ppl: DB.people.map((x) => x.emp).join(), note: (document.getElementById('st-note') || {}).textContent || '' }));
  H.check('после повторного открытия база читается из IndexedDB, плашки о переносе нет', r.ppl === '880001' && !r.note, JSON.stringify(r));

  H.section('Больше 10 МБ (больше, чем помещалось в localStorage)', 'turan');
  r = await p.evaluate(async () => {
    const big = JSON.stringify({ x: 'я'.repeat(6 * 1048576) });          // 6 млн символов = 12 МБ
    const ok = CAMP_STORE.set(CAMP.ls + '_undo', big); await CAMP_STORE.flush();
    return { ok, pend: CAMP_STORE.state().pending, mb: CAMP_STORE.state().bytes / 1048576 };
  });
  H.check('12 МБ записались без ошибки', r.ok && !r.pend && r.mb > 12, JSON.stringify(r));
  await p.close();
  p = await H.open(C, 'turan', 'index', 'dashboard', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  r = await p.evaluate(() => (CAMP_STORE.get(CAMP.ls + '_undo') || '').length);
  H.check('…и прочитались после перезагрузки', r > 6e6, String(r));
  await p.evaluate(() => { CAMP_STORE.remove(CAMP.ls + '_undo'); return CAMP_STORE.flush(); });

  H.section('Две вкладки одного компьютера', 'turan');
  const q = await H.open(C, 'turan', 'enclosement', '', 'ed@test.kz'); q.on('pageerror', (e) => errs.push(e.message));
  await p.evaluate(() => { DB.people.push({ id: newId(), key: 'A1|101', name: 'Второй', sur: 'Вкладка', emp: '880002', in: '2026-12-01', out: '' }); save(); return CAMP_STORE.flush(); });
  await q.waitForFunction(() => (CAMP_STORE.get(CAMP.ls) || '').includes('880002'), null, { timeout: 5000 }).catch(() => {});
  H.check('копия на диске у соседней вкладки обновилась', await q.evaluate(() => (CAMP_STORE.get(CAMP.ls) || '').includes('880002')));
  await H.settle(q, 300);
  H.check('Enclosement видит изменение из «Проживания»', await q.evaluate(() => DB.people.some((x) => x.emp === '880002')));
  await q.close();

  H.section('Диск не принимает запись — работающий видит', 'turan');
  await p.evaluate(() => { CAMP_STORE._t.fail = 'QuotaExceededError'; DB.people.push({ id: newId(), key: 'A1|101', name: 'Третий', sur: 'Отказ', emp: '880003', in: '2026-12-01', out: '' }); save(); });
  await H.settle(p, 300);
  r = await p.evaluate(() => ({ cls: (document.getElementById('st-note') || {}).className || '', t: (document.getElementById('st-note') || {}).textContent || '', log: uiErrs().some((e) => e.k === 'store'), pend: CAMP_STORE.state().pending }));
  H.check('красная плашка: не удалось сохранить, причина — нет места', r.cls === 'st-err' && /Не удалось сохранить/.test(r.t) && /закончилось место/.test(r.t), r.t.slice(0, 160));
  H.check('плашка говорит, что облако получило изменения', /В облако изменения уходят/.test(r.t), r.t.slice(0, 200));
  H.check('ошибка в журнале ошибок, запись ждёт повтора', r.log && r.pend > 0, JSON.stringify(r).slice(0, 160));
  H.check('изменение ушло в облако', !!srv.dump('people').find((x) => x.emp === '880003'));
  await p.evaluate(() => { CAMP_STORE._t.fail = ''; save(); return CAMP_STORE.flush(); });
  r = await p.evaluate(() => ({ cls: (document.getElementById('st-note') || {}).className || '', ok: (CAMP_STORE.get(CAMP.ls) || '').includes('880003'), pend: CAMP_STORE.state().pending }));
  H.check('диск снова работает — записано, плашка «снова работает»', r.ok && !r.pend && r.cls === 'st-info', JSON.stringify(r));

  H.section('Значок связи', 'turan');
  r = await p.evaluate(() => /синхронизировано/.test((document.getElementById('sb-badge') || {}).textContent || ''));
  H.check('значок внизу: «синхронизировано»', r);

  H.check('нет ошибок JS', errs.length === 0 && C.errors.length === 0, errs.concat(C.errors).join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
