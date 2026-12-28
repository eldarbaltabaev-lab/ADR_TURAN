// Крайние случаи и устойчивость: пустая база, испорченные данные, переполнение памяти, неверные файлы, сеть, двойные нажатия, границы дат.
const H = require('./harness'); const fs = require('fs');
const { check, section, settle, dlg } = H;
const S2 = (p) => settle(p, 150);
const T = H.REPO + '/_t/';
const PAGES = ['dashboard', 'board', 'employees', 'rating', 'assign', 'out', 'book', 'search', 'depts', 'comments', 'data'];
const anyDlg = async (p, ok = true, ms = 600) => { await p.waitForTimeout(ms); if (!(await p.$('#uidlg button[data-v]:visible'))) return null; const t = (await p.textContent('#uidlg')).replace(/\s+/g, ' ').trim(); const sel = ok || !(await p.$('#uidlg button[data-v="0"]')) ? '1' : '0'; await p.click(`#uidlg button[data-v="${sel}"]`); return t; };
const pagesOk = (p) => p.evaluate(async (P) => { const bad = []; for (const x of P) { try { go(x); } catch (e) { bad.push(x + ': ' + e.message); } await new Promise((r) => setTimeout(r, 20)); } return bad; }, PAGES);
(async () => {
  H.makePages(); const b = await H.launch();
  fs.writeFileSync(T + 'garbage.xlsx', Buffer.from(Array.from({ length: 5000 }, (_, i) => (i * 7919) % 256)));
  fs.writeFileSync(T + 'empty.xlsx', '');
  fs.copyFileSync(H.REPO + '/eurasia-logo.png', T + 'pic.xlsx');
  fs.copyFileSync(H.DATA + 'perm_z.xlsx', T + 'perm_z.xlsx');

  // ───────── пустая база ─────────
  section('Крайние случаи: пустая база (первый запуск)', 'all');
  for (const camp of ['turan', 'permanent', 'kerege']) {
    const srv = new H.Server(); const C = await H.computer(b, srv, 'E' + camp);
    const p = await H.open(C, camp, 'index', 'dashboard');
    const bad = await pagesOk(p);
    const dash = await p.evaluate(() => { go('dashboard'); return $('#main').textContent.includes('Данных пока нет'); });
    const e = await H.open(C, camp, 'enclosement'); const er = await e.evaluate(() => { try { render(); setDate(1); setDate(-1); openAdd(); closeAdd(); openTravel(); closePicker(); return ''; } catch (x) { return x.message; } });
    check(`${camp}: 11 страниц и Enclosement открываются на пустой базе`, !bad.length && !er && !C.errors.length, bad.concat(er ? [er] : [], C.errors).slice(0, 4).join('; ') || 'ok', { camp });
    check(`${camp}: на дашборде подсказка «Данных пока нет» и кнопка импорта`, dash, '', { camp });
  }

  // ───────── повреждённые данные в браузере ─────────
  section('Крайние случаи: повреждённые данные в памяти браузера', 'permanent');
  {
    const srv = new H.Server(); const C = await H.computer(b, srv, 'Bad');
    const p0 = await H.open(C, 'permanent', 'index');
    await p0.evaluate(() => { CAMP_STORE.set(CAMP.ls, '{это не json'); return CAMP_STORE.flush(); });
    const p = await H.open(C, 'permanent', 'index', 'dashboard');
    const r = await p.evaluate(() => ({ people: DB.people.length, rooms: Object.keys(DB.rooms).length }));
    check('Испорченный JSON в памяти браузера — сайт открывается с пустой базой', r.people === 0 && !C.errors.length, { ...r, errors: C.errors.slice(0, 3) });
    check('…и работающий видит, что копия повреждена', await p.evaluate(() => /повреждена/.test((document.getElementById('st-note') || {}).textContent || '')));
    await p.evaluate(() => { CAMP_STORE.set(CAMP.ls, JSON.stringify({ rooms: { 'A1|1': { key: 'A1|1', b: 'A1', n: 1, f: 1 } }, people: [{ id: 1, key: 'A1|1' }, { id: 2, key: 'A1|1', name: 'Only', sur: '' }, { id: 3, key: 'НЕТ|99', name: 'Ghost', sur: 'Room', out: 'не дата' }], assign: [{ id: 4, key: 'A1|1' }], book: [{ id: 5, key: 'A1|1' }] })); return CAMP_STORE.flush(); });
    const p2 = await H.open(C, 'permanent', 'index', 'dashboard'); C.errors.length = 0;
    const bad = await pagesOk(p2);
    const card = await p2.evaluate(() => { try { openRoom('A1|1'); openRoom('A1|1', 'book'); openRoom('A1|1', 'assign'); closeM(); return ''; } catch (e) { return e.message; } });
    check('Записи без имени, с несуществующей комнатой и «не датой» — страницы и карточка открываются', !bad.length && !card && !C.errors.length, bad.concat(card ? [card] : [], C.errors).slice(0, 5).join('; ') || 'ok', { sev: 'низкая' });
  }

  // ───────── основная база для остальных проверок ─────────
  const srv = new H.Server();
  const A = await H.computer(b, srv, 'A'), B = await H.computer(b, srv, 'B');
  const p = await H.open(A, 'permanent', 'index', 'data');
  const alerts = []; p.on('dialog', (d) => alerts.push(d.type() + ': ' + d.message().slice(0, 120)));
  await H.importFile(p, 'importXlsx', 'permanent.xlsx'); await p.waitForFunction(() => DB.people.length > 0, null, { timeout: 20000 }); await S2(p);
  const N0 = await p.evaluate(() => DB.people.length);
  const live = (t) => srv.dump(t).filter((x) => !x.gone);

  section('Крайние случаи: неверные файлы при импорте', 'permanent');
  const restoreAdr = async () => { if ((await p.evaluate(() => DB.people.length)) !== N0) { await H.importFile(p, 'importXlsx', 'permanent.xlsx'); await p.waitForFunction((N0) => DB.people.length === N0, N0, { timeout: 20000 }).catch(() => {}); await S2(p); } };
  for (const [f, what] of [['garbage.xlsx', 'случайные байты (5 КБ)'], ['empty.xlsx', 'пустой файл (0 байт)'], ['pic.xlsx', 'картинка PNG с расширением .xlsx'], ['perm_z.xlsx', 'файл «Закрепления» вместо ADR'], ['site.xlsx', 'Travel-календарь вместо ADR']]) {
    await restoreAdr(); alerts.length = 0;
    await H.importFile(p, 'importXlsx', f); await p.waitForTimeout(2500); await S2(p);
    const n = await p.evaluate(() => DB.people.length), sv = live('permanent_people').length, rm = await p.evaluate(() => Object.keys(DB.rooms).length);
    const msg = alerts.filter((a) => !/^confirm/.test(a)).join(' | ') || (await p.evaluate(() => $('#toast').textContent));
    check(`ADR: ${what} — база не стирается (ни здесь, ни в облаке)`, n === N0 && sv === N0, `осталось жильцов: на этом компьютере ${n}, в облаке ${sv} из ${N0}, комнат ${rm}; сообщение: «${msg.slice(0, 120)}»`, { exp: 'отказ с сообщением «в файле нет листов блоков», база без изменений', sev: 'высокая' });
  }
  await restoreAdr();
  // справочник сотрудников: не тот файл
  await H.importFile(p, 'importStaff', 'perm_z.xlsx'); await anyDlg(p, true, 1500); await S2(p);
  const st0 = await p.evaluate(() => DB.staff.length);
  await H.importFile(p, 'importStaff', 'garbage.xlsx'); await p.waitForTimeout(1200);
  const st0b = await p.evaluate(() => DB.staff.length); const gm = await anyDlg(p, true, 300);
  check('Справочник: случайные байты — справочник не тронут', st0b === st0, `было ${st0}, стало ${st0b}; окно: ${(gm || (await p.evaluate(() => $('#toast').textContent)) || '').slice(0, 140)}`, { sev: 'средняя' });
  if (st0b !== st0) { await H.importFile(p, 'importStaff', 'perm_z.xlsx'); await anyDlg(p, true, 1500); await S2(p); }
  await H.importFile(p, 'importStaff', 'permanent.xlsx'); const sm = await anyDlg(p, true, 2500); await S2(p);
  const st1 = await p.evaluate(() => ({ n: DB.staff.length, junk: DB.staff.filter((s) => /^\d+$/.test(s.n) || !s.s).length }));
  check('Справочник: файл ADR вместо «Закреплений» — справочник не заменяется мусором', st1.n === st0 && /не файл «Закрепления»|а не «Закрепления»|список активных/.test(sm || ''), `было ${st0}, стало ${st1.n} (без фамилии или с цифрами: ${st1.junk}); окно: ${(sm || '').slice(0, 120)}`, { exp: 'предупреждение и отказ', sev: 'средняя' });
  await H.importFile(p, 'importStaff', 'perm_z.xlsx'); await anyDlg(p, true, 1500); await S2(p);
  // справочник уменьшается больше чем вдвое (файл другого городка или неполный) — только после подтверждения
  {
    const X = require('./node_modules/xlsx'), wb = X.readFile(T + 'perm_z.xlsx'), sn = wb.SheetNames[0];
    const rows = X.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '' }).slice(0, 50), nb = X.utils.book_new();
    X.utils.book_append_sheet(nb, X.utils.aoa_to_sheet(rows), sn); X.writeFile(nb, T + 'perm_z_small.xlsx');
    const s0 = await p.evaluate(() => DB.staff.length);
    await H.importFile(p, 'importStaff', 'perm_z_small.xlsx'); const q1 = await anyDlg(p, false, 1500); await S2(p);
    const s1 = await p.evaluate(() => DB.staff.length);
    check('Справочник: файл на 50 человек вместо 201 — сначала вопрос «станет намного меньше», «Отмена» ничего не меняет', /намного меньше/.test(q1 || '') && s1 === s0, `было ${s0}, после «Отмена» ${s1}; окно: ${(q1 || 'нет').slice(0, 140)}`, { sev: 'средняя' });
    await H.importFile(p, 'importStaff', 'perm_z_small.xlsx'); await anyDlg(p, true, 1500); const q2 = await anyDlg(p, true, 800); await S2(p);
    const s2 = await p.evaluate(() => DB.staff.length);
    check('Справочник: то же с подтверждением — справочник заменён', s2 < s0 && s2 >= 45, `было ${s0}, стало ${s2}; итог: ${(q2 || '').slice(0, 100)}`);
    await H.importFile(p, 'importStaff', 'perm_z.xlsx'); await anyDlg(p, true, 1500); await S2(p);
  }
  // WFM
  const wfmCases = [['wfm_bad.json', '{"data": [', 'испорченный JSON → сообщение об ошибке'], ['wfm_empty.json', '[]', 'пустой список → «нет записей»'], ['wfm_obj.json', '{"rows":[1]}', 'объект без data → «нет записей»'], ['wfm_nofields.json', '[{"x":1},{"emp":null},{}]', 'строки без полей — без сбоя'], ['wfm_bom.json', '﻿' + JSON.stringify([{ emp: '000000', fio: 'Nobody Here', out: '01/01/2027' }]), 'файл с BOM читается']];
  for (const [f, body, what] of wfmCases) {
    fs.writeFileSync(T + f, body); alerts.length = 0; const e0 = A.errors.length;
    const out0 = await p.evaluate(() => DB.people.map((x) => x.out).join());
    await H.importFile(p, 'importWfmJson', f); const d = await anyDlg(p, false, 900);
    const out1 = await p.evaluate(() => DB.people.map((x) => x.out).join());
    const toast = await p.evaluate(() => $('#toast').textContent);
    const ok = out0 === out1 && (A.errors.length === e0 || f === 'wfm_bad.json') && (f === 'wfm_bad.json' ? alerts.some((a) => /Ошибка WFM/.test(a)) : f === 'wfm_nofields.json' || f === 'wfm_bom.json' ? true : /нет записей/.test(toast));
    check(`WFM: ${what}`, ok, (alerts.join(' | ') || d || toast || '').slice(0, 150));
  }
  // Travel
  const TRC = await H.computer(b, srv, 'TR'); const e = await H.open(TRC, 'permanent', 'enclosement'); await S2(e); const ea = []; e.on('dialog', (d) => ea.push(d.message().slice(0, 100)));   // отдельный компьютер: одна вкладка
  const enc0 = await e.evaluate(() => DB.enc.length);
  await e.evaluate(() => { S.tf = '2026-12-10'; S.tt = '2026-12-09'; }); await H.importFile(e, 'importTravel', 'site.xlsx'); await e.waitForTimeout(500);
  check('Travel: период «по» раньше «с» — подсказка, ничего не загружено', (await e.evaluate(() => DB.enc.length)) === enc0 && /Проверьте период/.test(await e.evaluate(() => $('#toast').textContent)));
  await e.evaluate(() => { S.tf = S.tt = '2026-12-09'; }); await H.importFile(e, 'importTravel', 'garbage.xlsx'); await e.waitForTimeout(900);
  check('Travel: случайные байты — сообщение об ошибке, ничего не загружено', (await e.evaluate(() => DB.enc.length)) === enc0, ea.join(' | ') || await e.evaluate(() => $('#toast').textContent));
  await H.importFile(e, 'importTravel', 'permanent.xlsx'); await e.waitForTimeout(1500); await anyDlg(e, false, 300);
  check('Travel: файл ADR вместо календаря — «нет прибытий и отправлений»', (await e.evaluate(() => DB.enc.length)) === enc0, await e.evaluate(() => $('#toast').textContent));
  await e.evaluate(() => { S.tf = S.tt = '2026-12-09'; }); await H.importFile(e, 'importTravel', 'site.xlsx'); const mv = await anyDlg(e, false, 1200);
  check('Travel: «Отмена» в окне переноса дат — ничего не загружено', !!mv && (await e.evaluate(() => DB.enc.length)) === enc0, (mv || '').slice(0, 100));

  section('Крайние случаи: диск компьютера не принимает запись', 'permanent');
  {
    // IndexedDB отказывает (как при нехватке места) — работающий видит красную плашку, изменение уходит в облако
    await p.evaluate(() => { CAMP_STORE._t.fail = 'QuotaExceededError'; });
    const key = await p.evaluate(() => Object.keys(DB.rooms).find((k) => !DB.people.some((x) => x.key == k)));
    await p.evaluate((k) => { DB.people.push({ id: newId(), key: k, name: 'Quota', sur: 'Test', emp: '990001', in: today(), out: '2027-01-01' }); save(); }, key);
    await p.waitForTimeout(300); await S2(p);
    const bar = await p.evaluate(() => { const el = document.getElementById('st-note'); return el ? el.className + ' ' + el.textContent : ''; });
    check('Диск не принимает запись — работающий предупреждён красной плашкой', /st-err/.test(bar) && /Не удалось сохранить/.test(bar) && /закончилось место/.test(bar), bar.slice(0, 200));
    const mem = await p.evaluate(() => DB.people.some((x) => x.emp == '990001'));
    check('…изменение не потеряно: остаётся в работе и уходит в облако', mem && !!srv.dump('permanent_people').find((x) => x.emp == '990001'));
    check('…ошибка записана в журнал ошибок', await p.evaluate(() => uiErrs().some((e) => e.k === 'store' && /запись на диск не удалась/.test(e.m))));
    await p.evaluate(() => { CAMP_STORE._t.fail = ''; save(); return CAMP_STORE.flush(); });
    const st = await p.evaluate(() => ({ bar: (document.getElementById('st-note') || {}).className || '', ok: JSON.parse(CAMP_STORE.get(CAMP.ls)).people.some((x) => x.emp == '990001'), pend: CAMP_STORE.state().pending }));
    check('…диск снова работает — сохранение прошло, плашка «снова работает»', st.ok && !st.pend && st.bar === 'st-info', st);
  }

  section('Крайние случаи: длинные, необычные имена и даты', 'permanent');
  {
    const ks = await p.evaluate(() => Object.keys(DB.rooms).filter((k) => !DB.people.some((x) => x.key == k)).slice(0, 6));
    const long = 'Оченьдлинноеимябезпробелов'.repeat(12);
    await p.evaluate(([ks, long]) => {
      const add = (k, o) => DB.people.push({ id: newId(), key: k, in: today(), out: addDays(today(), 5), ...o });
      add(ks[0], { name: long, sur: long, comp: long, dept: long, emp: '990101' });
      add(ks[1], { name: 'Әлия 😀', sur: 'Нұрболқызы', comp: 'ТОО «Қазақ»', emp: '990102' });
      add(ks[2], { name: "D'Artagnan", sur: "O'Brien", comp: 'Comp "Q"', emp: '' });
      add(ks[3], { name: 'Просрочен', sur: 'Выезд', out: addDays(today(), -3), emp: '990104' });
      add(ks[4], { name: 'Без', sur: 'Даты', out: '', emp: '990105' });
      save();
    }, [ks, long]); await S2(p);
    for (const [w, h] of [[1366, 860], [390, 844]]) {
      await p.setViewportSize({ width: w, height: h });
      const ov = await p.evaluate((k) => { const r = []; S.blk = DB.rooms[k].b; go('board'); if (document.documentElement.scrollWidth - innerWidth > 2) r.push('блоки +' + (document.documentElement.scrollWidth - innerWidth)); openRoom(k); const m = $('#md'); if (m.scrollWidth - m.clientWidth > 2) r.push('карточка +' + (m.scrollWidth - m.clientWidth)); closeM(); go('out'); const t = [...document.querySelectorAll('.tw')].map((x) => x.scrollWidth > x.clientWidth + 2 && getComputedStyle(x).overflowX === 'visible').some(Boolean); if (t || document.documentElement.scrollWidth - innerWidth > 2) r.push('выезды'); return r; }, ks[0]);
      check(`Имя из 300 букв без пробелов не ломает вёрстку (${w}px)`, !ov.length, ov.join(', ') || 'ok', { sev: 'низкая' });
    }
    await p.setViewportSize({ width: 1366, height: 860 });
    const kz = await p.evaluate(() => { S.q = 'нұрболқызы'; go('board'); const a = $('#main').textContent.includes('Нұрболқызы'); S.q = 'Nurbolkyzy'; go('board'); const b2 = $('#main').textContent.includes('Нұрболқызы'); S.q = ''; return [a, b2]; });
    check('Казахские буквы и эмодзи: поиск по-казахски и латиницей', kz[0] && kz[1], kz);
    const ob = await p.evaluate(async () => { const x = DB.people.find((y) => y.sur === "O'Brien"); go('rating'); S.rt.q = "o'brien"; listRating(); const st = [...document.querySelectorAll('#res svg, #res .stars i, #res .stars span')].find((s) => s.getAttribute('onclick')); if (st) st.dispatchEvent(new MouseEvent('click', { bubbles: true })); await new Promise((r) => setTimeout(r, 100)); openRoom(x.key); closeM(); return { r: (DB.rating || {})[rk(x)]?.s || 0, has: !!st }; });
    check('Апостроф в имени (O\'Brien): оценка звёздами и карточка работают', ob.r > 0, ob);
    const chips = await p.evaluate(() => { go('out'); const t = $('#main').textContent; return { over: /просрочен 3д/.test(t), none: /нет даты/.test(t) }; });
    check('Выезды: «просрочен 3д» и «нет даты» показаны', chips.over && chips.none, chips);
    const ex = await p.evaluate(() => { const x = DB.people.find((y) => y.emp == '990105'); ext(x.id, 3); const y = DB.people.find((y) => y.emp == '990104'); ext(y.id, 1); return [x.out === addDays(today(), 3), y.out === addDays(today(), 1)]; });
    check('Продление: без даты → сегодня + N, просроченный → сегодня + N', ex[0] && ex[1], ex);
  }

  section('Крайние случаи: проверки ввода и двойные нажатия', 'permanent');
  {
    const k = await p.evaluate(() => Object.keys(DB.rooms).find((k) => !DB.people.some((x) => x.key == k) && !(DB.book || []).some((b) => b.key == k)));
    await p.evaluate((k) => openRoom(k, 'in'), k);
    const n0 = await p.evaluate(() => DB.people.length);
    await p.click('#md button.b.p:has-text("Заселить")');
    check('Заселение без имени — «Укажите имя», никто не заселён', (await p.evaluate(() => DB.people.length)) === n0 && /Укажите имя/.test(await p.textContent('#toast')));
    await p.fill('#fn', 'Double'); await p.fill('#fu', 'Click');
    await p.dblclick('#md button.b.p:has-text("Заселить")').catch(() => {}); await p.waitForTimeout(300); await S2(p);
    check('Двойной щелчок «Заселить» — заселён один раз', (await p.evaluate(() => DB.people.filter((x) => x.sur === 'Click').length)) === 1);
    await p.evaluate((k) => openRoom(k, 'book'), k); await p.fill('#bn', 'Book'); await p.fill('#bu', 'Twice'); await p.fill('#bf', '2027-02-10'); await p.fill('#bt', '2027-02-01');
    await p.click('#md button.b.p:has-text("Забронировать")'); await p.waitForTimeout(200);
    check('Бронь «по» раньше «с» — «Проверьте даты», бронь не создана', !(await p.evaluate(() => (DB.book || []).some((x) => x.sur === 'Twice'))) && /Проверьте даты/.test(await p.textContent('#toast')));
    await p.fill('#bt', '2027-02-15'); await p.dblclick('#md button.b.p:has-text("Забронировать")').catch(() => {}); await p.waitForTimeout(300); await S2(p);
    check('Двойной щелчок «Забронировать» — одна бронь', (await p.evaluate(() => (DB.book || []).filter((x) => x.sur === 'Twice').length)) === 1);
    await p.evaluate((k) => { DB.people.push({ id: newId(), key: k, name: 'Second', sur: 'Bed', in: today(), out: '2027-12-01' }); save(); openRoom(k, 'in'); }, k);
    check('Полная комната — вкладка заселения предупреждает и предлагает «Заселить третьим»', /Комната заполнена/.test(await p.textContent('#md')) && /Заселить третьим/.test(await p.textContent('#md')));
    await p.evaluate(() => closeM());
    const D = await H.computer(b, srv, 'D'); const en = await H.open(D, 'permanent', 'enclosement'); await S2(en);
    await en.evaluate(() => { openAdd(); $('#fn').value = 'Enc'; $('#fu').value = 'Double'; });
    const c0 = await en.evaluate(() => DB.enc.length);
    await en.dblclick('#am button.b.p').catch(() => {}); await en.waitForTimeout(300); await S2(en);
    check('Enclosement: двойной щелчок «Добавить» — одна запись', (await en.evaluate(() => DB.enc.length)) === c0 + 1, (await en.evaluate(() => DB.enc.length)) - c0);
    await en.evaluate(() => { openAdd(); }); await en.click('#am button.b.p'); await en.waitForTimeout(200);
    check('Enclosement: пустая запись не добавляется', (await en.evaluate(() => DB.enc.length)) === c0 + 1 && /Укажите имя/.test(await en.textContent('#toast')));
  }

  section('Крайние случаи: потеря связи с сервером', 'permanent');
  {
    // отдельный компьютер с одной вкладкой: проверяем саму повторную отправку
    const NC = await H.computer(b, srv, 'N'); const pn = await H.open(NC, 'permanent', 'index', 'dashboard'); await S2(pn);
    srv.fail = (op) => op.k !== 'select';
    await pn.evaluate(() => { DB.people[5].out = '2027-07-07'; save(); }); await pn.waitForTimeout(1500);
    const r = await pn.evaluate(() => ({ dirty: localStorage.getItem(CAMP.ls + '_dirty'), badge: $('#sb-badge')?.textContent || '' }));
    check('Сервер не принимает изменения — значок «нет связи», изменение помечено «не отправлено»', r.dirty === '1' && /нет связи/.test(r.badge), r);
    srv.fail = null; const t0 = Date.now();
    const id5 = await pn.evaluate(() => String(DB.people[5].id));
    for (let i = 0; i < 30 && srv.tbl('permanent_people').get(id5)?.data.out !== '2027-07-07'; i++) await pn.waitForTimeout(1000);
    const sv5 = srv.tbl('permanent_people').get(id5)?.data.out, dirty5 = await pn.evaluate(() => localStorage.getItem(CAMP.ls + '_dirty'));
    check('Связь вернулась — изменение отправлено автоматически (без перезагрузки)', sv5 === '2027-07-07', `через ${Math.round((Date.now() - t0) / 1000)} с (повтор раз в 15 с); в облаке «${sv5}»`);
    // открыть сайт без связи
    srv.offline.add(B);
    const q = await H.open(B, 'permanent', 'index', 'dashboard');
    const qb = await q.evaluate(() => ({ badge: $('#sb-badge')?.textContent || '', people: DB.people.length }));
    check('Сайт открыт без связи — работает, значок «нет связи»', /нет связи/.test(qb.badge), qb);
    await q.evaluate(() => { DB.people.push({ id: newId(), key: Object.keys(DB.rooms)[0] || 'A1|1', name: 'Offline', sur: 'Boot', emp: '990777', in: today(), out: '2027-01-01' }); save(); });
    srv.offline.delete(B); const t1 = Date.now();
    await q.waitForFunction(() => localStorage.getItem(CAMP.ls + '_dirty') === '0', null, { timeout: 30000 }).catch(() => {});
    const got = !!srv.dump('permanent_people').find((x) => x.emp == '990777');
    check('…связь появилась — синхронизация возобновилась сама (без перезагрузки страницы)', got, got ? `${Math.round((Date.now() - t1) / 1000)} с` : 'за 30 с изменение не ушло в облако, другие компьютеры его не видят до перезагрузки страницы', { exp: 'повторная попытка входа в облако', sev: 'средняя' });
    // медленная сеть: интерфейс не подвисает
    srv.lat = 800;
    const ms = await p.evaluate(() => { DB.people[6].out = '2027-08-08'; save(); const t = performance.now(); go('board'); go('dashboard'); return Math.round(performance.now() - t); });
    check('Медленная сеть (0,8 с на запрос): страницы открываются, не дожидаясь ответа сервера', ms < 800, ms + ' мс');
    await S2(p); srv.lat = 0;
  }

  section('Крайние случаи: одновременная правка одной записи', 'permanent');
  {
    const q = await H.open(B, 'permanent', 'index', 'dashboard'); await S2(q);
    const id = await p.evaluate(() => DB.people[30].id);
    await Promise.all([p.evaluate((id) => { const x = DB.people.find((y) => y.id == id); x.out = '2027-09-09'; save(); }, id), q.evaluate((id) => { const x = DB.people.find((y) => y.id == id); x.cmt = 'правка B'; save(); }, id)]);
    await S2(p); await S2(q); await p.waitForTimeout(1200);
    const fin = srv.tbl('permanent_people').get(String(id)).data;
    const a = await p.evaluate((id) => DB.people.find((y) => y.id == id), id), bq = await q.evaluate((id) => DB.people.find((y) => y.id == id), id);
    check('Два компьютера пришли к одному значению', JSON.stringify(a) === JSON.stringify(bq) && JSON.stringify(a) === JSON.stringify(fin));
    check('Правки разных полей одного человека в одну секунду — сохранились обе', fin.out === '2027-09-09' && fin.cmt === 'правка B', `дата выезда ${fin.out}, комментарий «${fin.cmt || ''}»${fin.out === '2027-09-09' && fin.cmt === 'правка B' ? ' — правки объединены по полям' : ' — сохранилась только последняя запись целиком'}`, { sev: 'низкая' });
  }

  section('Крайние случаи: переход через Новый год', 'permanent');
  {
    const srv2 = new H.Server(); const Y = await H.computer(b, srv2, 'Y');
    await Y.clock.install({ time: new Date('2026-12-31T16:30:00') });
    const y = await H.open(Y, 'permanent', 'index', 'data');
    await H.importFile(y, 'importXlsx', 'permanent.xlsx'); await y.waitForFunction(() => DB.people.length > 0, null, { timeout: 30000 }); await settle(y, 300);
    const t = await y.evaluate(() => today());
    check('31.12 после 15:00 без «Закрыть отчёт» — рабочий день всё ещё 31.12.2026', t === '2026-12-31', t);
    const k = await y.evaluate(() => Object.keys(DB.rooms).find((k) => !DB.people.some((x) => x.key == k)));
    await y.evaluate((k) => { openRoom(k, 'in'); $('#fn').value = 'New'; $('#fu').value = 'Year'; doIn(k); }, k); await settle(y, 200);
    const ny = await y.evaluate(() => DB.people.find((x) => x.sur == 'Year'));
    check('Заселённый 31.12 в 16:30 до закрытия отчёта получает дату заезда 31.12.2026', ny && ny.in === '2026-12-31', ny && ny.in);
    const dl = []; y.on('download', (d) => dl.push(d.suggestedFilename()));
    await y.evaluate(() => { closeM(); go('dashboard'); }); await y.click('text=Закрыть отчёт за'); await dlg(y, true); await y.waitForTimeout(4000); await settle(y, 300);
    const nd = await y.evaluate(() => today());
    check('Закрытие отчёта за 31.12.2026 → рабочий день 01.01.2027, файлы с датой 31_12_2026', nd === '2027-01-01' && dl.length === 2 && dl.every((n) => n.startsWith('31_12_2026')), nd + ' · ' + dl.join(', '));
  }

  section('Крайние случаи: ошибки JavaScript', 'all');
  const errs = [A, B].flatMap((c) => c.errors).filter((x) => !/network error \(test\)|Failed to load|sync:|Unexpected end of JSON input/.test(x));   // испорченный WFM-файл: ошибка перехвачена и показана
  check('Нет необработанных ошибок JavaScript', !errs.length, errs.slice(0, 6));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`);
  await b.close(); process.exit(0);
})().catch((e) => { H.crash(e); console.error(e); process.exit(1); });
