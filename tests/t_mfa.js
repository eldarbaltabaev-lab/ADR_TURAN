// Вход разработчика по коду с телефона: НАСТОЯЩАЯ библиотека supabase-js (lib/) против поддельного сервера входа.
// Подключение телефона в кабинете, запрос кода в кабинете и на сайте, неверный код, остальных не касается,
// вкладка без кода не принимает пустой ответ базы за «всё удалено». Плюс версии библиотек. Вымышленные данные.
const H = require('./harness');
const OWN = 'chief@test.kz', ED = 'ed@test.kz', CODE = '123456';
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [], ext = [];
  // ── сервер входа и базы (как Supabase): телефон, уровень входа aal1/aal2, без кода — пустые таблицы ──
  const A = { f: {}, n: 0, gate: true, reqs: [], rows: { rooms: [{ id: 'A1|101', data: { n: 1 }, updated_at: '2026-01-01T00:00:00+00:00' }], people: [{ id: '1', data: { id: '1', key: 'A1|101', name: 'Ivan', sur: 'Testov', in: '2026-01-01', out: '2099-01-01' }, updated_at: '2026-01-01T00:00:00+00:00' }] } };
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const user = (e) => ({ id: 'u-' + e, aud: 'authenticated', email: e, factors: Object.values(A.f).filter((f) => f.e === e).map(({ e: _, ...f }) => f) });
  const ses = (e, aal) => { const exp = Math.floor(Date.now() / 1000) + 3600; return { access_token: [b64({ alg: 'HS256', typ: 'JWT' }), b64({ sub: 'u-' + e, email: e, aal, exp, amr: [{ method: 'password', timestamp: 1 }] }), 'sig'].join('.'), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r' + aal + e, user: user(e) }; };
  const verified = (e) => Object.values(A.f).some((f) => f.e === e && f.status === 'verified');
  const api = async (ctx) => {
    await ctx.addInitScript(() => { window.__SB_NO_START = false; });
    ctx.on('request', (r) => { const u = new URL(r.url()); if (/^http/.test(u.protocol) && !/localhost|supabase\.co|api\.github|fonts\./.test(u.host)) ext.push(r.url()); });
    await ctx.route(/supabase\.co/, async (r) => {
      const q = r.request(), u = new URL(q.url()), m = q.method(), body = (() => { try { return q.postDataJSON(); } catch (e) { return null; } })();
      const out = (j, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }, body: status === 204 ? '' : JSON.stringify(j) });
      if (m === 'OPTIONS') return out({});
      let J = {}; try { J = JSON.parse(Buffer.from(q.headers().authorization.split('.')[1], 'base64url')); } catch (e) {}
      const e = J.email, p = u.pathname;
      if (p.endsWith('/token')) { if (u.searchParams.get('grant_type') === 'password') return body.password === 'good-pass' ? out(ses(body.email, 'aal1')) : out({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400); const x = /^r(aal\d)(.*)$/.exec(body.refresh_token); return out(ses(x[2], x[1])); }
      if (p.endsWith('/user')) return out(user(e));
      if (p.endsWith('/logout')) return out({}, 204);
      let k = /\/factors(?:\/([^/]+))?(?:\/(challenge|verify))?$/.exec(p);
      if (k) {
        if (!k[1]) { const id = 'f' + ++A.n; A.f[id] = { id, e, status: 'unverified', factor_type: 'totp', friendly_name: body.friendly_name, created_at: 'x', updated_at: 'x' }; return out({ id, type: 'totp', friendly_name: body.friendly_name, totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9"/></svg>', secret: 'SECRETKEY234', uri: 'otpauth://totp/x' } }); }
        if (m === 'DELETE') { if (A.f[k[1]].status === 'verified' && J.aal !== 'aal2') return out({ msg: 'AAL2 required' }, 400); delete A.f[k[1]]; return out({ id: k[1] }); }
        if (k[2] === 'challenge') return out({ id: 'c1', type: 'totp', expires_at: 9e9 });
        if (body.code !== CODE) return out({ code: 422, error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' }, 422);
        A.f[k[1]].status = 'verified'; return out(ses(e, 'aal2'));
      }
      const ok = J.aal === 'aal2' || e !== OWN || !verified(e);
      if (p.includes('/rpc/')) { const fn = p.split('/').pop(); return fn === 'mfa_ok' ? (A.gate ? out(ok) : out({ code: 'PGRST202', message: 'Could not find the function public.mfa_ok' }, 404)) : out({}); }
      const t = p.split('/').pop(); A.reqs.push([m, t, e, J.aal]);
      if (m !== 'GET' && m !== 'HEAD') return ok ? out([], 201) : out({ message: 'row-level security' }, 403);
      if (t === 'owner') return out(e === OWN ? [{ id: OWN }] : []);
      if (t === 'keys') return out({ code: 'PGRST205', message: 'schema cache' }, 404);
      const L = ok ? A.rows[t] || [] : []; const since = (u.searchParams.get('updated_at') || '').startsWith('gt.');
      return out(since ? [] : L);
    });
  };
  const url = (p) => 'http://localhost:8765/_t/' + p;
  const page = async (C, u) => { const p = await C.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(url(u)); return p; };
  const enter = async (p, e, i = '#sb') => { await p.fill(i + '-e', e); await p.fill(i + '-p', 'good-pass'); await p.press(i + '-p', 'Enter'); };

  H.section('Библиотеки лежат на своём сайте', 'turan');
  const C1 = await H.computer(b, srv, 'A'); await api(C1);
  let p = await page(C1, 'turan_index.html');
  await p.waitForSelector('#sb-e');
  let t = await p.evaluate(() => [XLSX.version, !!ExcelJS.Workbook, typeof supabase.createClient].join('|'));
  H.check('XLSX 0.20.3, ExcelJS и Supabase загружены из lib/', t === '0.20.3|true|function', t);
  H.check('ни один скрипт не загружен с чужих сайтов', ext.length === 0, ext.join(' '));
  t = await p.evaluate(async () => { delete window.ExcelJS; await uiNeedExcelJS(); return !!ExcelJS.Workbook; });
  H.check('ExcelJS подгружается по требованию из lib/', t === true);
  // страница Перманента/Кереге: сначала чужая старая библиотека, потом camp.js с сайта Турана
  const o1 = await C1.newPage(); await o1.route('**/old.html', (r) => r.fulfill({ contentType: 'text/html', body: `<script>var XLSX={version:'0.18.5'};window.CAMP_ID='kerege'</script><script src="http://localhost:8765/camp.js?v=8"></script><script>window.V=XLSX.version+'|'+typeof XLSX.read</script>` }));
  await o1.goto(url('old.html')); t = await o1.evaluate(() => window.V);
  H.check('старая библиотека на страницах других городков заменяется новой', t === '0.20.3|function', t); await o1.close();

  H.section('Телефон не подключён', 'turan');
  await enter(p, OWN); await p.waitForFunction(() => !document.getElementById('sb-login') && DB.people.length === 1);
  H.check('разработчик входит только по паролю, данные загружены', true);
  A.gate = false;
  let o = await page(C1, 'owner.html'); await o.waitForFunction(() => window.OWN && OWN.at && !OWN.busy && OWN.mfa); await o.evaluate(() => ownTab('ctl'));
  t = await o.evaluate(() => document.querySelector('.own-mfac').textContent);
  H.check('скрипт в базе не выполнен — подключить нельзя, написано почему', /owner_mfa_restore\.sql/.test(t) && !/Подключить телефон/.test(t), t);
  A.gate = true; await o.reload(); await o.waitForFunction(() => window.OWN && OWN.at && !OWN.busy && OWN.mfa); await o.evaluate(() => ownTab('ctl'));

  H.section('Подключение телефона', 'turan');
  await o.click('.own-mfac button.p'); await o.waitForSelector('#own-mc');
  t = await o.evaluate(async () => { const i = document.querySelector('#own-qr'); await i.decode(); return [i.naturalWidth > 0, document.querySelector('.own-mfa code').textContent].join('|'); });
  H.check('показан QR-код и ключ для ручного ввода', t === 'true|SECRETKEY234', t);
  if (process.env.SHOT) await o.locator('.own-mfac').screenshot({ path: process.env.SHOT + '/mfa.png' });
  await o.fill('#own-mc', '000000'); await o.press('#own-mc', 'Enter'); await o.waitForFunction(() => /Неверный код/.test(document.querySelector('#own-mm').textContent));
  H.check('неверный код — телефон не подключён', !verified(OWN));
  await o.fill('#own-mc', CODE); await o.press('#own-mc', 'Enter'); await o.waitForFunction(() => /Подключён/.test(document.querySelector('.own-mfac').textContent) && !document.querySelector('#own-mc'));
  H.check('верный код — подключён', verified(OWN));
  H.check('событие «Вход по телефону» записано в историю', A.reqs.some((r) => r[0] === 'POST' && r[1] === 'hist'));

  H.section('Вход с кодом', 'turan');
  const C2 = await H.computer(b, srv, 'B'); await api(C2);
  A.reqs.length = 0;
  p = await page(C2, 'turan_index.html'); await p.waitForSelector('#sb-e'); await enter(p, OWN); await p.waitForSelector('#sb-c');
  H.check('сайт после пароля просит код и ничего не загружает', A.reqs.length === 0 && await p.evaluate(() => !DB.people.length), JSON.stringify(A.reqs));
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '/code.png' });
  await p.reload(); await p.waitForSelector('#sb-c');
  H.check('обновление страницы код не обходит', true);
  await p.fill('#sb-c', '999999'); await p.press('#sb-c', 'Enter'); await p.waitForFunction(() => /Неверный код/.test(document.querySelector('#sb-m').textContent));
  await p.fill('#sb-c', '123 456'); await p.press('#sb-c', 'Enter'); await p.waitForFunction(() => !document.getElementById('sb-login') && DB.people.length === 1);
  H.check('неверный код отклонён, верный (можно с пробелом) — вход', true);
  await p.reload(); await p.waitForFunction(() => typeof DB !== "undefined" && DB.people.length === 1 && window.sbIsOwner);
  H.check('до выхода код повторно не спрашивается', await p.evaluate(() => !document.getElementById('sb-login')));
  const C3 = await H.computer(b, srv, 'C'); await api(C3);
  o = await page(C3, 'owner.html'); await o.waitForSelector('#ow-e'); await enter(o, OWN, '#ow'); await o.waitForSelector('#ow-c');
  await o.fill('#ow-c', '111111'); await o.press('#ow-c', 'Enter'); await o.waitForFunction(() => /Неверный код/.test(document.querySelector('#ow-m').textContent));
  await o.fill('#ow-c', CODE); await o.press('#ow-c', 'Enter'); await o.waitForFunction(() => window.OWN && OWN.at && !OWN.busy);
  H.check('кабинет: тоже просит код и открывается после верного', true);

  H.section('Остальных не касается; вкладка без кода', 'turan');
  const C4 = await H.computer(b, srv, 'D'); await api(C4);
  p = await page(C4, 'turan_index.html'); await p.waitForSelector('#sb-e'); await enter(p, ED); await p.waitForFunction(() => !document.getElementById('sb-login') && DB.people.length === 1);
  H.check('обычный пользователь входит по паролю, код не просят', true);
  // вкладка разработчика открыта по паролю ДО подключения телефона: база перестаёт отдавать данные
  const C5 = await H.computer(b, srv, 'E'); await api(C5); const F = A.f; A.f = {};
  p = await page(C5, 'turan_index.html'); await p.waitForSelector('#sb-e'); await enter(p, OWN); await p.waitForFunction(() => !document.getElementById('sb-login') && DB.people.length === 1);
  A.f = F; A.reqs.length = 0;                 // считаем только вкладку без кода (aal1): другой пользователь рядом сохраняет своё
  await p.evaluate(() => __sbTest.boot(true)); await p.waitForSelector('#sb-c');
  t = await p.evaluate(() => [DB.people.length, Object.keys(DB.rooms).length].join());
  H.check('пустой ответ базы не принят за «всё удалено»: данные на месте, просит код', t.startsWith('1,') && !A.reqs.some((r) => r[0] !== 'GET' && r[1] !== 'errlog' && r[2] === OWN && r[3] === 'aal1'), t + JSON.stringify(A.reqs));
  await p.fill('#sb-c', CODE); await p.press('#sb-c', 'Enter'); await p.waitForFunction(() => !document.getElementById('sb-login') && __sbTest.state().ready);
  H.check('после кода работа продолжается', await p.evaluate(() => DB.people.length === 1));

  H.section('Отключение', 'turan');
  await o.evaluate(() => ownTab('ctl')); await o.waitForFunction(() => /Отключить/.test(document.querySelector('.own-mfac').textContent));
  await o.click('.own-mfac .own-li button'); await o.waitForFunction(() => /Не подключён/.test(document.querySelector('.own-mfac').textContent));
  H.check('разработчик может отключить телефон', !verified(OWN));
  H.check('нет ошибок JS', errs.length === 0, errs.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
