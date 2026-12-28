// Интерфейс: настоящие клики по меню, адреса страниц, окна и клавиша Esc, обход всех кнопок («обезьяний» тест) — 3 городка.
const H = require('./harness');
const { check, metric, section, settle } = H;
const PAGES = { dashboard: 'Дашборд', board: 'Блоки', employees: 'Сотрудники', rating: 'Рейтинг жильцов', assign: 'Закрепления', out: 'Выезды', book: 'Брони', search: 'Поиск мест и овертайм', depts: 'Департаменты', comments: 'Комментарии', data: 'Данные' };
const CAMPS = [['permanent', 'permanent.xlsx'], ['kerege', 'kerege.xlsx'], ['turan', null]];
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] || 0; };
(async () => {
  H.makePages(); const b = await H.launch();
  for (const [camp, file] of CAMPS) {
    const srv = new H.Server(); const C = await H.computer(b, srv, camp.toUpperCase());
    const p = await H.open(C, camp, 'index', 'data');
    if (file) { await H.importFile(p, 'importXlsx', file); await p.waitForFunction(() => DB.people.length > 0, null, { timeout: 25000 }).catch(() => {}); }
    else await H.seedTuran(p);   // Туран: реального файла ADR нет — база по шаблону Турана
    await settle(p, 150);
    const nPeople = await p.evaluate(() => DB.people.length);

    section('Интерфейс: меню слева — настоящие клики', camp);
    check('Данные для проверки интерфейса загружены', nPeople > 0, `${nPeople} жильцов`);
    const times = [];
    for (const [pg, title] of Object.entries(PAGES)) {
      const t0 = Date.now();
      await p.click(`#side nav button[data-p="${pg}"]`);
      await p.waitForFunction((t) => document.querySelector('#ptitle').textContent.startsWith(t.slice(0, 5)) || document.querySelector('#ptitle').textContent.startsWith('Блок'), title, { timeout: 5000 }).catch(() => {});
      times.push(Date.now() - t0);
      const st = await p.evaluate(() => ({ title: $('#ptitle').textContent, on: [...document.querySelectorAll('#side nav button.on')].map((x) => x.dataset.p), hash: location.hash, main: (document.querySelector('#main') || document.querySelector('main')).innerText.length }));
      const okT = pg === 'board' ? /^Блок/.test(st.title) : st.title === title;
      check(`Меню → «${title}»: открылась нужная страница, пункт подсвечен, адрес #${pg}`, okT && st.on.length === 1 && st.on[0] === pg && st.hash === '#' + pg && st.main > 20, st);
    }
    metric('Переход по меню: медиана от клика до готовой страницы', med(times), 'мс', 300);
    metric('Переход по меню: самая медленная страница', Math.max(...times), 'мс', 1000, { note: Object.keys(PAGES)[times.indexOf(Math.max(...times))] });

    section('Интерфейс: адреса страниц и кнопка «Назад»', camp);
    for (const pg of ['rating', 'out', 'book']) {
      const q = await C.newPage(); q.on('dialog', (d) => d.accept());
      await q.goto(`http://localhost:8765/_t/${camp}_index.html#${pg}`); await q.waitForFunction(() => typeof S !== 'undefined' && S.page && window.__sbTest, null, { timeout: 8000 }).catch(() => {});
      const got = await q.evaluate(() => S.page).catch(() => '?');
      check(`Прямая ссылка …#${pg} открывает страницу «${PAGES[pg]}»`, got === pg, got);
      await q.close();
    }
    await p.evaluate(() => { location.hash = 'employees'; }); await p.waitForTimeout(250);
    check('Смена адреса вручную (#employees) переключает страницу', (await p.evaluate(() => S.page)) === 'employees');
    await p.click('#side nav button[data-p="dashboard"]'); await p.click('#side nav button[data-p="rating"]'); await p.waitForTimeout(150);
    await p.waitForTimeout(150);
    const backUrl = await p.goBack({ timeout: 3000 }).then(async () => { await p.waitForTimeout(300); return p.evaluate(() => (typeof S !== 'undefined' ? 'сайт, страница ' + S.page : location.href)); }).catch(() => 'не сработало');
    check('Кнопка «Назад» в браузере возвращает на предыдущую страницу сайта', /страница dashboard/.test(backUrl), `путь: Сотрудники (адрес вручную) → Дашборд → Рейтинг (меню) → «Назад»: ${backUrl.replace('сайт, страница ', 'открылась страница ')}`, { sev: 'низкая', exp: 'вернуться на «Дашборд»' });
    if (!/^сайт/.test(backUrl)) { await p.goto(`http://localhost:8765/_t/${camp}_index.html#dashboard`); await p.waitForFunction(() => window.__sbTest); await p.evaluate(async () => { __sbTest.setClient(mockSb); __sbTest.setEmail('admin@test.kz'); await __sbTest.boot(true); }); }

    section('Интерфейс: карточка комнаты, вкладки, закрытие окон', camp);
    await p.click('#side nav button[data-p="board"]'); await p.waitForTimeout(150);
    const key = await p.evaluate(() => { const k = DB.people[0] ? DB.people[0].key : Object.keys(DB.rooms)[0]; S.blk = DB.rooms[k].b; go('board'); return k; });
    const cell = await p.$(`[onclick*="openRoom('${key}'"]`);
    if (cell) await cell.click(); else await p.evaluate((k) => openRoom(k), key);
    const open1 = await p.evaluate(() => $('#ov').classList.contains('on'));
    check('Клик по комнате на схеме блока открывает карточку', open1 && !!cell, cell ? '' : 'на схеме нет кнопки этой комнаты');
    const tabs = await p.$$eval('#md .mtabs button', (x) => x.map((b) => b.textContent.trim()));
    let tabOk = 0;
    for (let i = 0; i < tabs.length; i++) { const before = await p.$eval('#md', (m) => m.innerHTML.length); await p.click(`#md .mtabs button:nth-child(${i + 1})`); await p.waitForTimeout(80); const on = await p.$eval('#md .mtabs button.on', (x) => x.textContent.trim()).catch(() => ''); if (on === tabs[i]) tabOk++; }
    check(`Все вкладки карточки переключаются (${tabs.length}: ${tabs.map((t) => t.replace(/\s*\d.*$/, '')).join(', ')})`, tabOk === tabs.length && tabs.length >= 4, `${tabOk} из ${tabs.length}`);
    await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    check('Esc закрывает карточку комнаты', !(await p.evaluate(() => $('#ov').classList.contains('on'))));
    await p.evaluate((k) => openRoom(k), key); await p.mouse.click(5, 300); await p.waitForTimeout(100);
    check('Клик по затемнённому фону закрывает карточку', !(await p.evaluate(() => $('#ov').classList.contains('on'))));
    await p.evaluate(() => { uiDialog({ title: 'Тест', body: '<p>x</p>' }).then((v) => (window.__dv = v)); }); await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    check('Esc в окне подтверждения = «Отмена» (ничего не выполняется)', (await p.evaluate(() => window.__dv)) === false && !(await p.isVisible('#uidlg button')));
    await p.evaluate(() => { uiDialog({ title: 'Тест', body: '<p>x</p>' }).then((v) => (window.__dv2 = v)); }); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
    check('Enter в окне подтверждения = кнопка «OK» (фокус на ней)', (await p.evaluate(() => window.__dv2)) === true);

    section('Интерфейс: поиск в шапке', camp);
    const who = await p.evaluate(() => DB.people.find((x) => x.sur && x.sur.length > 3));
    await p.fill('#q', who.sur.slice(0, 5)); await p.waitForTimeout(450);
    const sr = await p.evaluate(() => ({ title: $('#ptitle').textContent, n: document.querySelectorAll('#main [onclick*="openRoom"]').length, txt: $('#main').innerText.slice(0, 20000) }));
    check(`Поиск «${who.sur.slice(0, 5)}» в шапке показывает результаты и нужного человека`, sr.title === 'Результаты поиска' && sr.txt.includes(who.sur), `${sr.n} совпадений`);
    await p.fill('#q', ''); await p.waitForTimeout(450);
    check('Очистка поиска возвращает обычную страницу блока', /^Блок/.test(await p.textContent('#ptitle')));
    await p.fill('#q', 'zzqqxx12345'); await p.waitForTimeout(450);
    const nf = await p.evaluate(() => $('#main').innerText.replace(/\s+/g, ' ').trim());
    check('Поиск без совпадений показывает понятное сообщение, а не пустой экран', /ничего не найдено|не найден/i.test(nf), nf.slice(0, 160));
    await p.fill('#q', ''); await p.waitForTimeout(400);

    section('Интерфейс: Enclosement', camp);
    // как у пользователя: Enclosement открывается из меню «Проживания» (вкладки связаны), в тестовой папке подставляем страницы городка
    await C.route('**/_t/enclosement.html', (r) => r.fulfill({ path: `${H.REPO}/_t/${camp}_enclosement.html`, contentType: 'text/html' }));
    await C.route(/localhost:8765\/index\.html/, (r) => r.fulfill({ path: `${H.REPO}/_t/${camp}_index.html`, contentType: 'text/html' }));
    const [pop] = await Promise.all([C.waitForEvent('page', { timeout: 5000 }).catch(() => null), p.click('#side nav button[data-p="enc"]')]);
    if (pop) await pop.waitForURL(/enclosement/, { timeout: 5000 }).catch(() => {});   // вкладка создаётся пустой и сразу переходит
    check('Пункт меню «Enclosement» открывает Enclosement в новой вкладке', !!pop && /enclosement/.test(pop ? pop.url() : ''), pop ? pop.url().split('/').pop() : 'вкладка не открылась');
    if (pop) {
      await pop.waitForFunction(() => window.__sbTest, null, { timeout: 8000 }).catch(() => {});
      await pop.evaluate(async () => { __sbTest.setClient(mockSb); __sbTest.setEmail('admin@test.kz'); await __sbTest.boot(true); }).catch(() => {});
      const [again] = await Promise.all([C.waitForEvent('page', { timeout: 1500 }).catch(() => null), p.click('#side nav button[data-p="enc"]')]);
      check('Повторное нажатие «Enclosement» не открывает вторую вкладку Enclosement', !again, again ? 'открылась ещё одна вкладка' : 'переключилось на открытую');
      if (again) await again.close();
      const tgt = await pop.$eval('header a[href*="index.html"]', (a) => a.target).catch(() => '');
      const mainName = await p.evaluate(() => window.name);
      await p.evaluate(() => { window.__mark = 1; go('rating'); });
      const n0 = C.pages().length, url0 = p.url();
      for (let i = 0; i < 2; i++) { const [np] = await Promise.all([C.waitForEvent('page', { timeout: 2500 }).catch(() => null), pop.click('header a[href*="index.html"]')]); if (np) await np.waitForLoadState().catch(() => {}); await pop.waitForTimeout(400); }
      const added = C.pages().length - n0;
      check('Кнопка «Проживание» в Enclosement переключает на уже открытую вкладку «Проживания» (новые не открываются)', added === 0, `цель ссылки «${tgt}», имя вкладки «Проживания» «${mainName}»; после 2 нажатий новых вкладок «Проживания»: ${added}`, { sev: 'средняя', exp: 'новых вкладок 0' });
      const kept = await p.evaluate(() => (window.__mark === 1 ? S.page : 'перезагрузилась')).catch(() => 'недоступна');
      check('…и не перезагружает её: в «Проживании» остаётся открытая страница', kept === 'rating', `страница «Проживания» после нажатий: ${kept}`, { sev: 'низкая', exp: 'rating без перезагрузки' });
      for (const x of C.pages()) if (x !== p) await x.close();
      if (p.url() !== url0 || !(await p.evaluate(() => typeof S !== 'undefined' && !!window.__sbTest).catch(() => false))) {
        await p.goto(`http://localhost:8765/_t/${camp}_index.html#board`); await p.waitForFunction(() => window.__sbTest);
        await p.evaluate(async () => { __sbTest.setClient(mockSb); __sbTest.setEmail('admin@test.kz'); await __sbTest.boot(true); });
      }
    }
    await C.unroute('**/_t/enclosement.html'); await C.unroute(/localhost:8765\/index\.html/);
    const e = await H.open(C, camp, 'enclosement'); await settle(e, 150);
    const d0 = await e.evaluate(() => S.date);
    await e.evaluate(() => setDate(1)); const d1 = await e.evaluate(() => S.date); await e.evaluate(() => setDate(-1));
    check('Переключение дня вперёд/назад', d1 > d0 && (await e.evaluate(() => S.date)) === d0, `${d0} → ${d1}`);
    await e.evaluate(() => openAdd()); await e.waitForTimeout(120);
    const foc = await e.evaluate(() => document.activeElement && document.activeElement.id);
    check('«Добавить вручную»: курсор сразу в поле «Таб. №»', foc === 'fe', foc);
    await e.keyboard.press('Escape'); await e.waitForTimeout(100);
    const amOpen = await e.evaluate(() => { const m = document.getElementById('am'); return !!m && m.style.display !== 'none'; });
    check('Esc закрывает окно «Новая запись» в Enclosement', !amOpen, amOpen ? 'окно осталось открытым — закрывается только крестиком/«Отмена»/кликом по фону' : '', { sev: 'низкая' });
    await e.evaluate(() => closeAdd());
    await e.evaluate(() => openPicker && openPicker()); await e.waitForTimeout(100); await e.keyboard.press('Escape'); await e.waitForTimeout(100);
    const pkOpen = await e.evaluate(() => [...document.querySelectorAll('.pk')].some((m) => m.style.display === 'block' && m.id !== 'uidlg'));
    check('Esc закрывает окно выбора комнаты в Enclosement', !pkOpen, pkOpen ? 'окно осталось открытым' : '', { sev: 'низкая' });
    await e.evaluate(() => { document.querySelectorAll('.pk').forEach((m) => (m.style.display = 'none')); });
    await e.close();

    section('Интерфейс: обход всех кнопок на каждой странице (обезьяний тест)', camp);
    p.removeAllListeners('dialog'); p.on('dialog', (d) => d.dismiss().catch(() => {}));
    p.on('filechooser', () => {});
    const errs0 = C.errors.length; let clicked = 0, skipped = 0, pagesBroken = [];
    const SKIP = /выйти|logout|удалить|очистить|закрыть отчёт|выселить|снять|сбросить|заменить|импорт/i;
    for (const pg of Object.keys(PAGES)) {
      await p.evaluate((pg) => { closeM(); go(pg); }, pg); await p.waitForTimeout(80);
      const n = await p.$$eval('#main button, #main [onclick]', (x) => x.length);
      const step = Math.max(1, Math.floor(n / 30));
      for (let i = 0; i < n; i += step) {
        await p.evaluate((pg) => { if (S.page !== pg || $('#ov').classList.contains('on')) { closeM(); go(pg); } }, pg);
        const el = (await p.$$('#main button, #main [onclick]'))[i];
        if (!el) continue;
        const txt = ((await el.textContent().catch(() => '')) || '').trim();
        if (SKIP.test(txt) || !(await el.isVisible().catch(() => false))) { skipped++; continue; }
        await el.click({ timeout: 1500 }).catch(() => {}); clicked++;
        await p.waitForTimeout(60);
        if (await p.isVisible('#uidlg button[data-v]').catch(() => false)) await p.keyboard.press('Escape');
        const ok = await p.evaluate(() => !!document.querySelector('#ptitle') && document.body.innerText.length > 50).catch(() => false);
        if (!ok) pagesBroken.push(pg + ':' + txt.slice(0, 20));
      }
    }
    await p.evaluate(() => closeM());
    const monkeyErr = C.errors.slice(errs0);
    check(`Обезьяний тест: нажато ${clicked} кнопок на 11 страницах — ни одной ошибки JavaScript`, !monkeyErr.length, monkeyErr.slice(0, 4));
    check('Обезьяний тест: страница ни разу не «сломалась» (пустой экран, пропала шапка)', !pagesBroken.length, pagesBroken.slice(0, 5));
    metric('Обезьяний тест: нажато кнопок', clicked, 'шт', null, { note: `пропущено опасных/скрытых: ${skipped}` });
    const dataSame = await p.evaluate(() => DB.people.length);
    check('После обезьяньего теста данные целы (подтверждения отменялись)', dataSame === nPeople, `${dataSame} из ${nPeople}`);

    section('Интерфейс: ошибки JavaScript', camp);
    check('Нет ошибок JavaScript за весь набор', !C.errors.length, C.errors.slice(0, 5));
    await C.close();
  }
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`);
  await b.close(); process.exit(0);
})().catch((e) => { H.crash(e); console.error(e); process.exit(1); });
