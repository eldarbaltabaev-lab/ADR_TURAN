// Вёрстка: 9 размеров экрана × все страницы × 3 городка. Ищем горизонтальную прокрутку страницы, вылезающие элементы,
// обрезанные кнопки, перекрытие шапки; снимки экрана для отчёта.
const H = require('./harness');
const fs = require('fs');
const { check, metric, section, settle } = H;
const SHOT = require('path').join(__dirname, 'out', 'shots') + '/';
fs.mkdirSync(SHOT, { recursive: true });
const VPS = [[320, 640, 'телефон 320'], [375, 812, 'iPhone 375'], [390, 844, 'телефон 390'], [768, 1024, 'планшет 768'], [1024, 768, 'ноутбук 1024'], [1280, 800, '1280'], [1366, 768, '1366'], [1920, 1080, 'Full HD 1920'], [2560, 1440, '2K 2560']];
const PAGES = ['dashboard', 'board', 'employees', 'rating', 'assign', 'out', 'book', 'search', 'depts', 'comments', 'data'];
const CAMPS = [['permanent', 'permanent.xlsx'], ['kerege', 'kerege.xlsx'], ['turan', null]];
// что вылезает за ширину окна (кроме элементов внутри прокручиваемых таблиц)
const PROBE = () => {
  const W = document.documentElement.clientWidth, out = [];
  const scrollX = document.documentElement.scrollWidth - W;
  const inScroller = (el) => { for (let p = el.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) return true; if (p.id === 'md' || p.classList.contains('pkb')) break; } return false; };
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const s = getComputedStyle(el); if (s.position === 'fixed' && el.id === 'sb-badge') continue;
    if (r.right > W + 2 && !inScroller(el)) out.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '')) + ' +' + Math.round(r.right - W) + 'px');
  }
  // кнопки, текст которых обрезан (не помещается)
  const cut = [...document.querySelectorAll('button')].filter((b) => b.offsetParent && b.scrollWidth > b.clientWidth + 2 && getComputedStyle(b).overflow === 'hidden').map((b) => b.textContent.trim().slice(0, 20));
  const top = document.querySelector('header.top'); const th = top ? top.getBoundingClientRect().height : 0;
  return { scrollX, out: [...new Set(out)].slice(0, 6), cut: cut.slice(0, 5), th, W };
};
(async () => {
  H.makePages(); const b = await H.launch();
  const summary = [];
  for (const [camp, file] of CAMPS) {
    const srv = new H.Server(); const C = await H.computer(b, srv, camp, { width: 1366, height: 768 });
    const p = await H.open(C, camp, 'index', 'data');
    if (file) { await H.importFile(p, 'importXlsx', file); await p.waitForFunction(() => DB.people.length > 0, null, { timeout: 25000 }).catch(() => {}); } else await H.seedTuran(p);
    await settle(p, 150);
    // длинные значения, как в жизни: длинная компания, департамент, комментарий
    await p.evaluate(() => { const x = DB.people[0]; x.comp = 'Товарищество с ограниченной ответственностью «Казахстанская горнодобывающая компания»'; x.dept = 'Департамент технического обслуживания и ремонта горного оборудования'; x.cmt = 'Очень длинный комментарий к жильцу, чтобы проверить перенос строк в таблицах и карточке комнаты'; save(); });
    const e = await H.open(C, camp, 'enclosement'); await settle(e, 120);
    await e.evaluate(() => { for (let i = 0; i < 6; i++) { openAdd(); $('#fn').value = 'Константин-Александр'; $('#fu').value = 'Длиннофамильный-Тестовый ' + i; $('#fc').value = 'ТОО «Очень длинное название подрядной организации»'; addEvM(); } });
    for (const [w, h, label] of VPS) {
      section(`Вёрстка: ${label} (${w}×${h})`, camp);
      await p.setViewportSize({ width: w, height: h }); await e.setViewportSize({ width: w, height: h });
      const bad = [];
      for (const pg of PAGES) {
        await p.evaluate((pg) => { closeM(); go(pg); }, pg); await p.waitForTimeout(60);
        const r = await p.evaluate(PROBE);
        const ok = r.scrollX <= 2 && !r.out.length;
        if (!ok) bad.push(`${pg}: прокрутка +${r.scrollX}px ${r.out.join(', ')}`);
        if (r.cut.length) bad.push(`${pg}: обрезан текст кнопок ${r.cut.join(' | ')}`);
        if ((w === 390 || w === 1366) && ['dashboard', 'board', 'employees'].includes(pg) && camp === 'permanent') await p.screenshot({ path: `${SHOT}${camp}_${pg}_${w}.png` });
      }
      check(`«Проживание»: 11 страниц без горизонтальной прокрутки и вылезающих элементов`, !bad.length, bad.slice(0, 6), { sev: w < 768 ? 'низкая' : 'средняя' });
      // карточка комнаты и окна
      const key = await p.evaluate(() => DB.people[0].key);
      const modal = [];
      for (const t of ['res', 'in', 'book', 'assign', 'cm']) {
        await p.evaluate(([k, t]) => openRoom(k, t), [key, t]); await p.waitForTimeout(60);
        const r = await p.evaluate(() => { const m = document.querySelector('#md'), R = m.getBoundingClientRect(), W = document.documentElement.clientWidth; const scr = (x) => { for (let q = x.parentElement; q && q !== m; q = q.parentElement) if (/(auto|scroll)/.test(getComputedStyle(q).overflowX)) return true; return false; }; const wide = [...m.querySelectorAll('*')].filter((x) => { const q = x.getBoundingClientRect(); return q.width && q.right > R.right + 2 && !scr(x); }).map((x) => x.tagName.toLowerCase() + (x.className && typeof x.className === 'string' ? '.' + x.className.split(' ')[0] : '') + ' «' + x.textContent.trim().slice(0, 30) + '»'); return { mx: m.scrollWidth - m.clientWidth, off: Math.round(R.right - W), wide: [...new Set(wide)].slice(0, 4) }; });
        if (r.mx > 2 || r.off > 2 || r.wide.length) modal.push(`${t}: ${r.mx > 2 ? 'прокрутка +' + r.mx + 'px ' : ''}${r.off > 2 ? 'окно шире экрана на ' + r.off + 'px ' : ''}${r.wide.join(', ')}`);
        if (w === 390 && t === 'res' && camp === 'permanent') await p.screenshot({ path: `${SHOT}${camp}_room_${w}.png` });
      }
      await p.evaluate(() => closeM());
      check('Карточка комнаты помещается по ширине экрана на всех 5 вкладках (длинные компания, департамент, комментарий)', !modal.length, modal.slice(0, 5), { sev: w < 768 ? 'низкая' : 'средняя' });
      // меню доступно
      const nav = await p.evaluate(() => { const n = document.querySelector('#side nav'); const btns = [...n.querySelectorAll('button')].filter((x) => getComputedStyle(x).display !== 'none'); const vis = btns.filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).length; return { vis, all: btns.length, scrollable: n.scrollWidth > n.clientWidth || n.scrollHeight > n.clientHeight }; });
      check('Меню: все пункты доступны (видны или прокручиваются)', nav.vis === nav.all || nav.scrollable, nav);
      // Enclosement
      await e.evaluate(() => render()); await e.waitForTimeout(60);
      const re = await e.evaluate(PROBE);
      await e.evaluate(() => openAdd()); await e.waitForTimeout(60);
      const ra = await e.evaluate(() => { const m = document.querySelector('#am .pkb'); const R = m.getBoundingClientRect(); return { off: Math.round(R.right - document.documentElement.clientWidth), left: Math.round(R.left), hidden: R.bottom > innerHeight && getComputedStyle(document.querySelector('#am')).overflowY !== 'auto' }; });
      await e.evaluate(() => closeAdd());
      if (w === 390 && camp === 'permanent') { await e.screenshot({ path: `${SHOT}${camp}_enc_${w}.png` }); }
      check('Enclosement: список без горизонтальной прокрутки страницы', re.scrollX <= 2 && !re.out.length, re.scrollX > 2 || re.out.length ? `прокрутка +${re.scrollX}px ${re.out.join(', ')}` : '', { sev: w < 768 ? 'низкая' : 'средняя' });
      check('Enclosement: окно «Новая запись» помещается в экран', ra.off <= 2 && ra.left >= -2, ra, { sev: 'низкая' });
      summary.push([camp, w, bad.length, modal.length]);
    }
    section('Вёрстка: ошибки JavaScript', camp);
    check('Нет ошибок JavaScript при смене размеров экрана', !C.errors.length, C.errors.slice(0, 4));
    await C.close();
  }
  section('Вёрстка: снимки экрана', 'all');
  check('Снимки экрана для отчёта сохранены', fs.readdirSync(SHOT).length >= 6, fs.readdirSync(SHOT).length + ' снимков');
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`);
  await b.close(); process.exit(0);
})().catch((e) => { H.crash(e); console.error(e); process.exit(1); });
