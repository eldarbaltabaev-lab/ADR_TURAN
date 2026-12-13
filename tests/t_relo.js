// Закрепление ↔ фактическое проживание: «живёт в другой комнате», переселение вместо второго заселения;
// комментарий в окне заселения Enclosement (вымышленные данные)
const H = require('./harness');
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [];
  H.section('Закрепления: человек живёт в другой комнате', 'turan');
  const C = await H.computer(b, srv, 'A');
  const p = await H.open(C, 'turan', 'index', 'dashboard', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  await H.seedTuran(p); await H.settle(p, 300);
  const K = await p.evaluate(() => {
    const E = Object.keys(DB.rooms).filter((k) => !DB.people.some((x) => x.key === k) && !DB.assign.some((a) => a.key === k) && !DB.book.some((x) => x.key === k)).slice(0, 3);
    DB.people.push({ id: newId(), key: E[1], name: 'Тест', sur: 'Переселенов', emp: '555001', in: today(), out: '' });
    DB.assign.push({ id: newId(), key: E[0], name: 'Тест', sur: 'Переселенов', emp: '555001', shift: 'A' });
    DB.people.push({ id: newId(), key: E[2], name: 'Безномера', sur: 'Пробный', emp: '', in: today(), out: '' });
    DB.assign.push({ id: newId(), key: E[0], name: 'Безномера', sur: 'Пробный', shift: 'B' });
    save(); return E;
  });
  const n0 = await p.evaluate(() => DB.people.length);
  await p.evaluate((k) => openRoom(k, 'assign'), K[0]); await H.settle(p, 200);
  let t = await p.evaluate(() => $('#md').textContent.replace(/\s+/g, ' '));
  const kd = (k) => k.replace('|', '-');
  H.check('в закреплениях своей комнаты видно: живёт в другой комнате', t.includes('живёт в ' + kd(K[1])) && t.includes('живёт в ' + kd(K[2])), t.slice(0, 300));
  H.check('кнопка «Переселить сюда» вместо «Заселить»', await p.evaluate(() => [...document.querySelectorAll('#md button')].filter((x) => x.textContent === 'Переселить сюда').length === 2));
  await p.evaluate(() => document.querySelector('#md .asg-away a').click()); await H.settle(p, 200);
  H.check('ссылка открывает комнату, где он живёт', await p.evaluate((k) => S.open === k, K[1]));
  await p.evaluate((k) => openRoom(k, 'assign'), K[0]); await H.settle(p, 200);
  await p.evaluate(() => [...document.querySelectorAll('#md button')].find((x) => x.textContent === 'Переселить сюда').click());
  t = await H.dlg(p, true); await H.settle(p, 300);
  let r = await p.evaluate(() => ({ k: DB.people.find((x) => x.emp === '555001').key, n: DB.people.length, c: DB.people.filter((x) => x.emp === '555001').length }));
  H.check('спрашивает «Переселить?» и переносит ту же запись (без дубля)', /Переселить/.test(t) && r.k === K[0] && r.n === n0 && r.c === 1, JSON.stringify(r) + ' ' + t.slice(0, 120));
  await p.evaluate((k) => openRoom(k, 'assign'), K[0]); await H.settle(p, 200);
  t = await p.evaluate(() => $('#md').textContent.replace(/\s+/g, ' '));
  H.check('после переселения — «живёт здесь»', /живёт здесь/.test(t));

  H.section('Заселение через закрепление без таб. № — предлагает переселить', 'turan');
  await p.evaluate((k) => { openRoom(k, 'assign'); fillIn('Безномера', 'Пробный', 'B', '', ''); }, K[0]); await H.settle(p, 200);
  await p.evaluate((k) => { doIn(k); }, K[0]);
  t = await H.dlg(p, false); await H.settle(p, 300);
  r = await p.evaluate(() => ({ L: DB.people.filter((x) => x.sur === 'Пробный').map((x) => x.key), toast: $('#toast').textContent }));
  H.check('спрашивает про переселение; «Отмена» — второй записи нет', /сейчас живёт в комнате/.test(t) && r.L.length === 1 && r.L[0] === K[2] && /укажите таб/.test(r.toast), JSON.stringify(r));
  await p.evaluate((k) => { openRoom(k, 'assign'); fillIn('Безномера', 'Пробный', 'B', '', ''); doIn(k); }, K[0]);
  await H.dlg(p, true); await H.settle(p, 300);
  r = await p.evaluate(() => DB.people.filter((x) => x.sur === 'Пробный').map((x) => x.key));
  H.check('«Переселить» — та же запись в закреплённой комнате', r.length === 1 && r[0] === K[0], JSON.stringify(r));

  H.section('Один человек в двух комнатах: «Данные» → «Дубли», второе заселение запрещено', 'turan');
  const K2 = await p.evaluate(() => {
    const E = Object.keys(DB.rooms).filter((k) => !DB.people.some((x) => x.key === k) && !DB.book.some((x) => x.key === k)).slice(0, 3);
    DB.people.push({ id: newId(), key: E[0], name: 'Двойной', sur: 'Жилец', emp: '555900', in: today(), out: '' });
    DB.people.push({ id: newId(), key: E[1], name: 'Двойной', sur: 'Жилец', emp: '555900', in: today(), out: '' });
    save(); S.dt = 'out'; S.dupOpen = true; go('data'); return E;
  });
  t = await p.evaluate(() => $('#main').textContent.replace(/\s+/g, ' '));
  H.check('в «Данных» видно: живёт в двух комнатах, обе комнаты', /Один человек живёт в двух комнатах: 1/.test(t) && t.includes('комн. ' + kd(K2[0])) && t.includes('комн. ' + kd(K2[1])) && t.includes('Двойной Жилец'), t.slice(0, 200));
  H.check('счётчик на вкладке «Отчёт и копии»', await p.evaluate(() => /\d/.test(document.querySelector('.dt-bar .pill.on .n')?.textContent || '')));
  await p.evaluate((k) => [...document.querySelectorAll('#main button')].find((x) => x.textContent === 'Оставить в ' + k.replace('|', '-')).click(), K2[1]); await H.settle(p, 300);
  r = await p.evaluate(() => DB.people.filter((x) => x.emp === '555900').map((x) => x.key));
  H.check('«Оставить в …» — одна запись в выбранной комнате', r.length === 1 && r[0] === K2[1], JSON.stringify(r));
  await p.evaluate((k) => { openRoom(k, 'in'); }, K2[2]); await H.settle(p, 200);
  await p.evaluate((k) => { $('#fn').value = 'Двойной'; $('#fu').value = 'Жилец'; $('#fe').value = '0555900'; doIn(k); }, K2[2]);
  t = await H.dlg(p, false); await H.settle(p, 300);
  r = await p.evaluate(() => ({ L: DB.people.filter((x) => x.emp === '555900').map((x) => x.key), toast: $('#toast').textContent }));
  H.check('повторное заселение: предупреждение «уже проживает», вторая запись не создаётся', /сейчас живёт в комнате/.test(t) && r.L.length === 1 && /уже проживает в комнате/.test(r.toast), JSON.stringify(r));

  H.section('Закрепление без таб. №: смешанные буквы и человек в двух комнатах', 'turan');
  const K3 = await p.evaluate(() => {
    const E = Object.keys(DB.rooms).filter((k) => !DB.people.some((x) => x.key === k) && !DB.assign.some((a) => a.key === k) && !DB.book.some((x) => x.key === k)).slice(0, 4);
    DB.assign.push({ id: newId(), key: E[0], name: 'Yerlan', sur: 'Testbekov', shift: 'A' });                       // латиница
    DB.people.push({ id: newId(), key: E[1], name: 'Yerlаn', sur: 'Тestbekov', emp: '555321', in: today(), out: '' });  // русские «а» и «Т»
    DB.assign.push({ id: newId(), key: E[0], name: 'Dvazhdy', sur: 'Zhivushiy', shift: 'B' });
    DB.people.push({ id: newId(), key: E[2], name: 'Dvazhdy', sur: 'Zhivushiy', emp: '', in: today(), out: '' });
    DB.people.push({ id: newId(), key: E[3], name: 'Dvazhdy', sur: 'Zhivushiy', emp: '', in: today(), out: '' });
    save(); openRoom(E[0], 'assign'); return E;
  });
  await H.settle(p, 200);
  t = await p.evaluate(() => $('#md').textContent.replace(/\s+/g, ' '));
  H.check('ФИО с русскими буквами в латинице — «живёт в …»', t.includes('живёт в ' + kd(K3[1])), t.slice(0, 300));
  H.check('живёт в двух комнатах — всё равно видно, где живёт', t.includes('живёт в ' + kd(K3[2])) || t.includes('живёт в ' + kd(K3[3])));
  await p.evaluate((k) => { fillIn('Yerlan', 'Testbekov', 'A', '', ''); doIn(k); }, K3[0]);
  t = await H.dlg(p, false); await H.settle(p, 200);
  H.check('«Заселить» его — предупреждение и вопрос о переселении', /сейчас живёт в комнате/.test(t) && await p.evaluate(() => DB.people.filter((x) => x.sur.includes('estbekov')).length === 1));

  H.section('Блоки: «Только незакреплённые»', 'turan');
  await p.evaluate(() => { closeM(); S.q = ''; S.blk = Object.values(DB.rooms)[0].b; go('board'); }); await H.settle(p, 200);
  r = await p.evaluate(() => {
    const n = () => [...document.querySelectorAll('.floor-column h3 .cnt')].reduce((s, x) => s + +x.textContent, 0);
    const all = n(); document.querySelector('#b-noasg').click();
    const rs = Object.values(DB.rooms).filter((x) => x.b == S.blk), free = rs.filter((x) => !DB.assign.some((a) => a.key === x.key)).length;
    return { all, only: n(), free, total: rs.length };
  });
  H.check('галочка оставляет только комнаты без закреплений', r.all === r.total && r.only === r.free && r.free < r.total, JSON.stringify(r));
  await p.evaluate(() => { S.noAsg = false; });

  H.section('Сотрудники: строка из списка активных (старая компания) — исправить или убрать', 'turan');
  const K5 = await p.evaluate(() => {
    const k = Object.keys(DB.rooms).find((k) => !DB.people.some((x) => x.key === k) && !DB.assign.some((a) => a.key === k));
    DB.staff = (DB.staff || []).concat({ e: '', n: 'Yelik', s: 'Testovich', c: 'NEW COMPANY LLP', k, w: CAMP.id, x: '' });
    DB.assign.push({ id: newId(), key: k, name: 'Elik', sur: 'Testovich', emp: 'Тестович Елик', shift: 'B' });
    ACT = { v: '1', at: '', by: '', file: 't', n: 2, L: [['', 'Elik', 'Testovich', 'OLD COMPANY LLC', 'CATERING', 'Тестович Елик'], ['', 'Vtoroy', 'Testovich', 'OLD COMPANY LLC', '', '']] }; ACT_IX = null; EMP_C = null;
    save(); return k;
  });
  r = await p.evaluate(() => { const a = DB.assign.find((x) => x.sur === 'Testovich'); return { c: asgComp(a), e: asgEmp(a) }; });
  H.check('закрепление «Elik» берёт компанию из справочника («Yelik» в той же комнате), а не старую', r.c === 'NEW COMPANY LLP' && r.e === '', JSON.stringify(r));
  await p.evaluate(() => { closeM(); go('employees'); S.emp.q = 'Testovich'; go('employees'); }); await H.settle(p, 300);
  const rows = () => p.evaluate(() => [...document.querySelectorAll('#res tbody tr')].map((x) => ({ t: x.textContent.replace(/\s+/g, ' '), b: [...x.querySelectorAll('button')].map((b) => b.textContent.trim()) })));
  let R = await rows();
  const old = R.find((x) => /Elik Testovich/.test(x.t));
  H.check('строка из списка активных — с кнопками ✎ и ✕', old && old.b.includes('✎') && old.b.includes('✕'), JSON.stringify(R).slice(0, 300));
  await p.evaluate(() => [...document.querySelectorAll('#res tbody tr')].find((x) => /Vtoroy/.test(x.textContent)).querySelector('button[title^="Убрать"]').click());
  await H.dlg(p, true); await H.settle(p, 300); R = await rows();
  H.check('✕ — строка убрана из списка', !R.some((x) => /Vtoroy/.test(x.t)) && await p.evaluate(() => (DB.actHide || []).length === 1));
  await p.evaluate(() => [...document.querySelectorAll('#res tbody tr')].find((x) => /Elik Testovich/.test(x.textContent)).querySelector('button[title^="Исправить"]').click()); await H.settle(p, 200);
  r = await p.evaluate(() => ({ c: $('#se_c').value, k: $('#se_k').value }));
  H.check('✎ — форма с данными строки и комнатой из ADR', r.c === 'OLD COMPANY LLC' && r.k === kd(K5), JSON.stringify(r));
  await p.evaluate(() => { $('#se_c').value = 'NEW COMPANY LLP'; staffSave(); }); await H.settle(p, 300); R = await rows();
  H.check('после сохранения — в справочнике с новой компанией, старая строка исчезла', !R.some((x) => /OLD COMPANY/.test(x.t)) && R.some((x) => /Elik Testovich/.test(x.t) && /NEW COMPANY/.test(x.t)), JSON.stringify(R.map((x) => x.t)).slice(0, 400));

  H.section('Enclosement: комментарий в окне заселения', 'turan');
  const e = await H.open(C, 'turan', 'enclosement', '', 'ed@test.kz'); e.on('pageerror', (x) => errs.push(x.message));
  const k3 = await e.evaluate(() => { const k = Object.keys(DB.rooms).find((k) => !DB.people.some((x) => x.key === k) && !DB.book.some((x) => x.key === k) && !DB.assign.some((a) => a.key === k));
    mut(() => DB.enc.push({ id: 9301, n: 1, type: 'in', date: uiOpDay(), name: 'Комент', sur: 'Ключевой', emp: '555777', comp: 'ТОО Тест' })); doArrive(9301, k, false); return k; });
  await H.settle(e, 200);
  H.check('в окне заселения есть поле «Комментарий»', await e.evaluate(() => !!document.querySelector('#ar-cmt')));
  await e.fill('#ar-cmt', 'не взял ключи');
  await e.evaluate(() => [...document.querySelectorAll('.pkb button')].find((x) => /Заселить/.test(x.textContent)).click()); await H.settle(e, 300);
  r = await e.evaluate(() => { const x = DB.people.find((q) => q.emp === '555777'); return x && { k: x.key, c: x.cmt, h: JSON.stringify(DB.hist) }; });
  H.check('комментарий сохранён у жильца и в истории', r && r.k === k3 && r.c === 'не взял ключи' && /комментарий: не взял ключи/.test(r.h), JSON.stringify(r));
  const k4 = await e.evaluate(() => { const k = Object.keys(DB.rooms).find((k) => !DB.people.some((x) => x.key === k) && !DB.book.some((x) => x.key === k) && !DB.assign.some((a) => a.key === k));
    mut(() => DB.enc.push({ id: 9302, n: 2, type: 'in', date: uiOpDay(), name: 'Комент', sur: 'Ключевой', emp: '555777', comp: 'ТОО Тест' })); doArrive(9302, k, false); return k; });
  t = await H.dlg(e, true); await H.settle(e, 300);
  r = await e.evaluate(() => DB.people.filter((q) => q.emp === '555777').map((q) => q.key));
  H.check('Enclosement: уже проживает — предлагает переселить, без второй записи', /уже живёт в комнате/.test(t) && r.length === 1 && r[0] === k4, JSON.stringify(r) + ' ' + t.slice(0, 100));
  H.check('нет ошибок JS', errs.length === 0 && C.errors.length === 0, errs.concat(C.errors).join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
