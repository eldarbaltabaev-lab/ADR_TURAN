// Безопасность: вредоносный текст во всех полях ввода и файлах (XSS), формулы в Excel, «отравленная» резервная копия.
const H = require('./harness'); const fs = require('fs'); const X = require('xlsx');
const { check, section, settle, dlg } = H;
const S2 = (p) => settle(p, 150);
const PX = '<img src=x onerror="window.__xss=(window.__xss||0)+1"><xinj></xinj>';     // скрипт + метка внедрённого HTML
const PQ = "x');window.__xss=1;//";                                                    // выход из строки в onclick
const T = H.REPO + '/_t/';
async function grab(p, fn, to) { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.evaluate(fn)]); await d.saveAs(to); return to; }
// обойти страницы и вернуть, где сработал скрипт или появился чужой HTML
const sweep = (p, extra = '') => p.evaluate(async (extra) => {
  const bad = []; const st = () => ({ x: window.__xss || 0, i: document.querySelectorAll('xinj').length });
  const mark = (w) => { const s = st(); if (s.x || s.i) bad.push(w + (s.x ? ' скрипт×' + s.x : '') + (s.i ? ' HTML×' + s.i : '')); window.__xss = 0; document.querySelectorAll('xinj').forEach((n) => n.remove()); };
  const wait = () => new Promise((r) => setTimeout(r, 60));
  if (typeof go === 'function') {
    for (const pg of ['dashboard', 'board', 'employees', 'rating', 'assign', 'out', 'book', 'search', 'depts', 'comments', 'data']) { go(pg); await wait(); mark(pg); }
    const k = window.__injKey;
    if (k) { S.blk = DB.rooms[k]?.b || S.blk; go('board'); await wait(); mark('board ' + S.blk); for (const t of ['res', 'in', 'book', 'assign', 'cm']) { openRoom(k, t); await wait(); mark('карточка ' + t); } closeM(); }
    S.q = 'Inj'; go('board'); await wait(); mark('поиск в шапке'); S.q = '';
    S.dashDept = (DB.depts || []).find((d) => d.includes('xinj')) || ''; go('dashboard'); await wait(); mark('дашборд с фильтром'); S.dashDept = '';
    S.qOt = 'Inj'; go('search'); await wait(); mark('овертайм-поиск'); S.qOt = '';
    S.emp.q = 'Inj'; go('employees'); await wait(); mark('сотрудники-поиск'); S.emp.q = '';
    const r = Object.keys(DB.rating || {}).find((x) => /inj/i.test(x)); if (r) { rateNote(encodeURIComponent(r)); await wait(); mark('окно оценки'); closeM(); }
    const se = (DB.staff || []).findIndex((x) => /xinj/.test(x.n)); if (se >= 0) { staffEdit(se); await wait(); mark('карточка справочника'); closeM(); }
    const pp = DB.people.find((x) => /xinj/.test(x.name)); if (pp) { editPerson(pp.id); await wait(); mark('правка жильца'); closeM(); }
    const bb = (DB.book || []).find((x) => /xinj/.test(x.name)); if (bb) { checkInBook(bb.id); await wait(); mark('заселение по брони'); closeM(); }
    if (typeof openMsgs === 'function') { openMsgs(true); await wait(); mark('сообщения'); closeM && closeM(); }
  } else {
    render(); await wait(); mark('Enclosement список');
    const e = DB.enc.find((x) => /xinj/.test(x.name)); if (e) { editEnc(e.id); await wait(); mark('Enclosement правка'); closePicker(); arrive(e.id); await wait(); mark('Enclosement «Приехал»'); closePicker(); }
    openAdd(); await wait(); mark('Enclosement добавить'); closeAdd();
    editCompanies(); await wait(); mark('Enclosement компании'); closePicker();
    S.q = 'Inj'; render(); await wait(); mark('Enclosement поиск'); S.q = ''; render();
  }
  return bad;
}, extra);
(async () => {
  H.makePages(); const b = await H.launch(); const srv = new H.Server();
  const A = await H.computer(b, srv, 'A'), B = await H.computer(b, srv, 'B'), K = await H.computer(b, srv, 'K');
  const p = await H.open(A, 'permanent', 'index', 'data');
  await H.importFile(p, 'importXlsx', 'permanent.xlsx'); await p.waitForFunction(() => DB.people.length > 0, null, { timeout: 20000 }); await S2(p);

  section('Безопасность: вредоносный текст в формах (Перманент)', 'permanent');
  const key = await p.evaluate(() => Object.keys(DB.rooms).filter((k) => !DB.people.some((x) => x.key == k))[0]);
  await p.evaluate((k) => { window.__injKey = k; }, key);
  // администратор с «вредным» именем (имя показывается в карточке пользователей, у броней, комментариев)
  await p.evaluate((PX) => { S.dt = 'users'; go('data'); $('#u-e').value = 'admin@test.kz'; $('#u-n').value = 'Admin ' + PX; $('#u-r').value = 'editor'; usrAdd(); }, PX); await S2(p);
  check('Имя пользователя с HTML сохранено как текст', await p.evaluate(() => (DB.roles || {})['admin@test.kz']?.name.includes('xinj')));
  // заселение
  await p.evaluate(([k, PX]) => { openRoom(k, 'in'); $('#fn').value = 'Inj' + PX; $('#fu').value = 'Sur' + PX; $('#fe').value = '770001'; $('#fc').value = 'Comp' + PX; $('#fd').value = 'Dept' + PX; doIn(k); }, [key, PX]); await S2(p);
  check('Заселение с HTML в имени, компании, департаменте', await p.evaluate(() => DB.people.some((x) => x.emp == '770001' && x.name.includes('xinj'))));
  await p.evaluate(([PX]) => { const x = DB.people.find((y) => y.emp == '770001'); editPerson(x.id); $('#ep_cmt').value = 'Cmt' + PX; savePerson(x.id); }, [PX]); await S2(p);
  await p.evaluate(([k, PX]) => { openRoom(k); $('#rd').value = 'RoomDept' + PX; setDept(k); }, [key, PX]); await S2(p);
  await p.evaluate(([k, PX]) => { openRoom(k, 'book'); $('#bn').value = 'Inj' + PX; $('#bu').value = 'Book'; $('#bf').value = '2027-03-01'; $('#bt').value = '2027-03-05'; $('#bc').value = 'BComp' + PX; addBook(k); }, [key, PX]); await S2(p);
  await p.evaluate(([k, PX]) => { openRoom(k, 'assign'); $('#an').value = 'Inj' + PX; $('#au').value = 'Asg'; addA(k); }, [key, PX]); await S2(p);
  await p.evaluate(([k, PX]) => { openRoom(k, 'cm'); $('#cm-t').value = 'Комментарий ' + PX; cmAdd(k); }, [key, PX]); await S2(p);
  await p.evaluate(([PX]) => { go('depts'); $('#nd').value = 'Деп' + PX; addDept(); }, [PX]); await S2(p);
  await p.evaluate(([PX]) => { const x = DB.people.find((y) => y.emp == '770001'); rateNote(encodeURIComponent(rk(x))); $('#rt-s').dataset.s = 2; $('#rt-n').value = 'Note' + PX; rateSave(encodeURIComponent(rk(x))); }, [PX]); await S2(p);
  await p.evaluate(([PX]) => { go('employees'); staffEdit(-1); $('#se_n').value = 'Inj' + PX; $('#se_s').value = 'Staff'; $('#se_c').value = 'SC' + PX; $('#se_x').value = 'X' + PX; $('#se_w').value = ''; staffSave(); }, [PX]); await S2(p);
  await p.evaluate(([PX]) => { openMsgs(true); $('#ms-to').value = 'all'; $('#ms-t').value = 'Msg ' + PX; sendMsg(); }, [PX]); await S2(p);
  const saved = await p.evaluate(() => ({ cm: (DB.comments || []).some((c) => c.text.includes('xinj')), dep: (DB.depts || []).some((d) => d.includes('xinj')), rt: Object.values(DB.rating || {}).some((r) => (r.note || '').includes('xinj')), st: (DB.staff || []).some((s) => s.n.includes('xinj')), msg: (DB.msgs || []).some((m) => m.text.includes('xinj')), bk: (DB.book || []).some((x) => x.name.includes('xinj')), as: DB.assign.some((x) => x.name.includes('xinj')), rd: DB.rooms[window.__injKey].dept.includes('xinj') }));
  check('Все 8 видов записей с HTML сохранены (комментарий, департамент, оценка, справочник, сообщение, бронь, закрепление, деп. комнаты)', Object.values(saved).every(Boolean), saved);
  let bad = await sweep(p);
  check('Компьютер автора: ни на одной странице и в окнах HTML не выполняется (33 экрана)', !bad.length, bad.length ? bad : 'чисто', { exp: 'весь текст показан как текст' });

  section('Безопасность: те же данные на другом компьютере и в другом городке', 'all');
  const q = await H.open(B, 'permanent', 'index', 'dashboard'); await S2(q); await q.evaluate((k) => { window.__injKey = k; }, key);
  bad = await sweep(q);
  check('Второй компьютер Перманента (данные пришли из облака)', !bad.length, bad.length ? bad : 'чисто');
  const k = await H.open(K, 'kerege', 'index', 'dashboard'); await S2(k);
  const km = await k.evaluate(async () => { openMsgs(true); await new Promise((r) => setTimeout(r, 100)); return { got: myMsgs().some((m) => m.text.includes('xinj')), x: window.__xss || 0, i: document.querySelectorAll('xinj').length }; });
  check('Кереге: сообщение «всем» с HTML пришло и показано как текст', km.got && !km.x && !km.i, km);

  section('Безопасность: Enclosement (поля, компании, Travel-файл)', 'permanent');
  const e = await H.open(A, 'permanent', 'enclosement');
  await e.evaluate(([PX, PQ]) => { openAdd(); $('#fn').value = 'Inj' + PX; $('#fu').value = 'Enc' + PX; $('#fc').value = 'EComp' + PX; $('#fb').value = PQ; $('#fr').value = PQ + PX; $('#fm').value = 'T' + PX; addEvM(); }, [PX, PQ]); await S2(e);
  await e.evaluate(([PX]) => { editCompanies(); $('#cl').value = 'Нормальная\nКомп' + PX; saveCompanies(); }, [PX]); await S2(e);
  // Travel-файл с HTML в ФИО и компании (собран в браузере в формате календаря)
  await e.evaluate(([PX]) => {
    const R = [['SITE'], [''], [''], []]; const h = []; h[1] = 'Дата / Date'; h[2] = 46365; h[9] = 'Дата / Date'; h[10] = 46365; R.push(h);
    for (let i = 0; i < 3; i++) { const r = []; r[1] = 'Травел' + i + ' Inj<xinj></xinj>'; r[2] = 'ТОО <xinj></xinj>'; r[5] = 0.3; r[9] = 'Приезд' + i + ' Inj<xinj></xinj>'; r[10] = '7700' + i; r[13] = 0.6; R.push(r); }
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(R), 'Рассылка на SITE');
    S.tf = S.tt = '2026-12-09'; window.__tf = new File([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], 'travel_inj.xlsx'); importTravel(window.__tf);
  }, [PX]);
  await e.waitForTimeout(600); if (await e.$('#uidlg button[data-v]:visible')) await dlg(e, true); await e.waitForTimeout(300); if (await e.$('#uidlg button[data-v]:visible')) await dlg(e, true); await S2(e);
  const tr = await e.evaluate(() => DB.enc.filter((x) => /Inj/.test(x.name + x.sur)).length);
  check('Travel-файл с HTML загружен', tr >= 4, tr + ' записей с меткой');
  await e.evaluate(() => { S.date = '2026-12-09'; render(); });
  bad = await sweep(e);
  check('Enclosement: список, правка, «Приехал», добавление, компании, поиск — HTML не выполняется', !bad.length, bad.length ? bad : 'чисто');
  const eb = await e.evaluate(() => { const r = [...document.querySelectorAll('[onclick]')].map((x) => x.getAttribute('onclick')).filter((s) => s.includes("window.__xss=1")); return r.slice(0, 3); });
  check('В обработчиках onclick нет внедрённого кода (блок/комната с кавычкой)', !eb.length, eb);
  // клик по всем кнопкам строки с «вредной» комнатой
  const clicked = await e.evaluate(async () => { let n = 0; const tr = [...document.querySelectorAll('#main tr')].filter((t) => /Inj/.test(t.textContent)); for (const t of tr) for (const bt of t.querySelectorAll('button')) { if (/Удалить/.test(bt.title + bt.textContent)) continue; try { bt.click(); n++; } catch (x) {} await new Promise((r) => setTimeout(r, 30)); document.querySelectorAll('#pk,#am').forEach((m) => (m.style.display = 'none')); } return { n, x: window.__xss || 0, i: document.querySelectorAll('xinj').length }; });
  if (await e.$('#uidlg button[data-v]:visible')) await dlg(e, false);
  check('Нажатие кнопок в строках с HTML не запускает код', !clicked.x && !clicked.i, clicked);

  section('Безопасность: WFM-файл и ADR-файл с HTML', 'permanent');
  fs.writeFileSync(T + 'wfm_inj.json', JSON.stringify({ data: [{ emp: '000000', fio: 'Inj' + PX + ', Wfm', out: '20/12/2026', comp: 'C' + PX }, { emp: '000000', fio: await p.evaluate(() => { const x = DB.people.find((y) => /^[A-Z][a-z]+$/.test(y.name) && /^[A-Z][a-z]{5,}$/.test(y.sur)); window.__wfmP = x.id; return x.name.slice(0, -1) + (x.name.slice(-1) === 'a' ? 'o' : 'a') + ' ' + x.sur + ' <xinj></xinj>'; }), out: '21/12/2026', comp: 'X' }] }));
  await p.evaluate(() => go('data')); await H.importFile(p, 'importWfmJson', 'wfm_inj.json'); await p.waitForSelector('#uidlg button[data-v]', { timeout: 10000 });
  const wd = await p.evaluate(() => ({ x: window.__xss || 0, i: document.querySelectorAll('xinj').length, txt: document.querySelector('#uidlg').textContent.includes('<xinj>') }));
  await p.click((await p.$('#uidlg button[data-v="0"]')) ? '#uidlg button[data-v="0"]' : '#uidlg button[data-v="1"]');
  check('Окно WFM показывает ФИО из файла как текст', !wd.x && !wd.i, wd);
  await p.evaluate(() => { window.__xss = 0; });
  await grab(p, () => { exportADR(); }, T + 'adr_inj.xlsx');
  const q2 = await H.open(B, 'permanent', 'index', 'data'); await S2(q2);
  await H.importFile(q2, 'importXlsx', 'adr_inj.xlsx'); await q2.waitForTimeout(3500); await S2(q2);
  const fromFile = await q2.evaluate(() => DB.people.filter((x) => /xinj/.test(nm(x) + x.comp + x.dept)).length);
  await q2.evaluate((k) => { window.__injKey = k; }, key);
  bad = await sweep(q2);
  check('ADR-файл с HTML (выгрузка → импорт): все страницы чистые', fromFile > 0 && !bad.length, `${fromFile} жильцов с меткой; ${bad.length ? bad.join('; ') : 'чисто'}`);

  section('Безопасность: формулы в Excel (CSV/Excel-инъекция)', 'permanent');
  const F = ['=HYPERLINK("http://evil.example","click")', '=1+2', '+SUM(1,2)', '-2+3', '@SUM(1)'];
  await p.evaluate((F) => { const ks = Object.keys(DB.rooms).filter((k) => !DB.people.some((x) => x.key == k)).slice(0, F.length); F.forEach((f, i) => DB.people.push({ id: newId(), key: ks[i], name: f, sur: 'Formula' + i, comp: f, dept: f, emp: '88800' + i, in: today(), out: '2027-01-10' })); save(); go('data'); }, F); await S2(p);
  await grab(p, () => { exportADR(); }, T + 'adr_formula.xlsx');
  const wb = X.readFile(T + 'adr_formula.xlsx', { cellFormula: true }); let fcells = [], scells = 0;
  wb.SheetNames.forEach((n) => { const ws = wb.Sheets[n]; for (const a in ws) { if (a[0] === '!') continue; const c = ws[a]; if (typeof c.v === 'string' && F.some((f) => c.v.includes(f.slice(1, 8)))) { if (c.f && /HYPERLINK|1\+2|SUM\(1/.test(c.f)) fcells.push(n + '!' + a + ' ' + c.f); else scells++; } } });
  check('ADR: ФИО вида «=HYPERLINK(...)», «=1+2» записаны как текст, не как формулы', !fcells.length && scells >= 5, fcells.length ? fcells.slice(0, 5) : `${scells} ячеек — текст`);
  const e2 = await H.open(A, 'permanent', 'enclosement');
  await e2.evaluate((F) => { mut(() => F.forEach((f, i) => DB.enc.push({ id: newId(), n: 900 + i, type: i % 2 ? 'out' : 'in', date: S.date, name: f, sur: 'Formula', comp: f, emp: '', block: '', room: '', done: false }))); }, F); await S2(e2);
  await grab(e2, () => { report(); }, T + 'enc_formula.xlsx');
  const wb2 = X.readFile(T + 'enc_formula.xlsx', { cellFormula: true }); let f2 = [], s2 = 0;
  wb2.SheetNames.forEach((n) => { const ws = wb2.Sheets[n]; for (const a in ws) { if (a[0] === '!') continue; const c = ws[a]; if (c.f && /HYPERLINK|1\+2|SUM\(1/.test(c.f)) f2.push(n + '!' + a + ' ' + c.f); else if (typeof c.v === 'string' && /HYPERLINK|=1\+2/.test(c.v)) s2++; } });
  check('Отчёт Enclosement: формулы из ФИО не выполняются', !f2.length && s2 >= 2, f2.length ? f2.slice(0, 5) : `${s2} ячеек — текст`);

  section('Безопасность: резервная копия и адрес страницы', 'permanent');
  const pol = await p.evaluate(async () => { const n0 = DB.people.length; restore(new File(['{"__proto__":{"polluted":"yes"},"people":[{"id":1,"key":"A1|1","name":"P","sur":"Q"}],"rooms":{},"constructor":{"prototype":{"polluted2":"yes"}}}'], 'evil.json')); await new Promise((r) => setTimeout(r, 400)); return { a: ({}).polluted, b: ({}).polluted2, c: Object.prototype.polluted, n: DB.people.length }; });
  check('Копия с «__proto__» не портит объекты JavaScript (prototype pollution)', pol.a === undefined && pol.b === undefined && pol.c === undefined, pol);
  const bad1 = await p.evaluate(async () => { const n0 = DB.people.length; restore(new File(['не json {'], 'bad.json')); await new Promise((r) => setTimeout(r, 300)); return DB.people.length === n0; });
  check('Повреждённая копия — «Неверный файл», данные не тронуты', bad1);
  const hp = await H.open(B, 'permanent', 'index', encodeURIComponent('<img src=x onerror=window.__xss=1>'));
  const hv = await hp.evaluate(() => ({ x: window.__xss || 0, page: S.page, title: $('#ptitle').textContent }));
  check('Адрес страницы с «#<img onerror>» → открывается дашборд, код не выполняется', !hv.x && hv.page === 'dashboard', hv);
  for (const h of ['constructor', 'toString', '__proto__']) {
    const hp2 = await H.open(B, 'permanent', 'index', h);
    const r = await hp2.evaluate(() => ({ page: S.page, title: $('#ptitle').textContent, main: $('#main').textContent.trim().slice(0, 40) }));
    check(`Адрес «#${h}» (служебное имя JavaScript) открывает дашборд`, r.page === 'dashboard', r, { sev: 'низкая' });
  }
  section('Безопасность: ошибки JavaScript', 'all');
  const errs = [A, B, K].flatMap((c) => c.errors).filter((x) => !/Failed to load resource|net::ERR|404/.test(x));
  check('Нет ошибок JavaScript во время атак', !errs.length, errs.slice(0, 6));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`);
  await b.close(); process.exit(0);
})().catch((e) => { H.crash(e); console.error(e); process.exit(1); });
