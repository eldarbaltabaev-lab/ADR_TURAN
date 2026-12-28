// Permanent и Kerege берут библиотеку входа (supabase-js) со стороннего сайта cdn.jsdelivr.net. Если он отказал или закрыт —
// страница берёт свою, с сайта Турана (lib/), и вход работает. Настоящая библиотека против поддельной базы. Вымышленные данные.
const H = require('./harness');
const fs = require('fs');
const LIB = 'lib/supabase-2.121.0.js', CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
(async () => { H.makePages(); const b = await H.launch(), srv = new H.Server(), errs = [];
  const T0 = '2026-01-01T00:00:00+00:00', E = 'worker@test.kz';
  const ROWS = { rooms: [{ id: 'A1|101', data: { n: 1 }, updated_at: T0 }], people: [{ id: '1', data: { id: '1', key: 'A1|101', name: 'Ivan', sur: 'Testov', in: '2026-01-01', out: '2099-01-01' }, updated_at: T0 }] };
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), user = { id: 'u1', aud: 'authenticated', email: E };
  const ses = () => { const exp = Math.floor(Date.now() / 1000) + 3600; return { access_token: [b64({ alg: 'HS256', typ: 'JWT' }), b64({ sub: 'u1', email: E, aal: 'aal1', exp }), 'sig'].join('.'), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user }; };
  // страница городка в том виде, как она лежит в его репозитории: библиотека входа — с чужого адреса. cdn — что он отвечает
  const open = async (camp, kind, cdn) => {
    const C = await H.computer(b, srv, camp), own = { n: 0, off: false, pfx: new Set() };
    await C.addInitScript(() => { window.__SB_NO_START = false; const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms === 15000 ? 1000 : ms, ...a); });   // повтор через 15 с — в тесте через 1 с
    await C.route(/supabase\.co/, (r) => {
      const q = r.request(), u = new URL(q.url()), t = u.pathname.split('/').pop();
      const out = (j, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }, body: JSON.stringify(j) });
      if (q.method() === 'OPTIONS') return out({});
      if (t === 'token') return out(ses());
      if (t === 'user') return out(user);
      if (u.pathname.includes('/rpc/')) return out(t === 'mfa_ok' ? true : {});
      if (q.method() !== 'GET' && q.method() !== 'HEAD') return out([], 201);
      const m = /^(permanent_|kerege_)?(rooms|people)$/.exec(t); if (m) own.pfx.add(m[1] || '');
      return out(m && m[1] === camp + '_' && !(u.searchParams.get('updated_at') || '').startsWith('gt.') ? ROWS[m[2]] : []);
    });
    await C.route(CDN, cdn);
    await C.route('**/' + LIB, (r) => { own.n++; return own.off ? r.abort() : r.continue(); });
    const name = `${camp}_${kind}.html`, html = fs.readFileSync(`${H.REPO}/_t/${name}`, 'utf8').replace(`src="../${LIB}"`, `src="${CDN}"`);
    H.check(`${camp}/${kind}: в проверке библиотека со стороннего адреса`, html.includes(CDN) && !html.includes(LIB));
    const p = await C.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(`${name}: ${e.message}`)); p.on('dialog', (d) => d.accept());
    await p.route('**/_t/' + name, (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await p.goto('http://localhost:8765/_t/' + name); return { p, own, C };
  };
  const has = (p, s) => p.waitForSelector(s).then(() => true, () => false);
  const enter = async (p) => { await p.fill('#sb-e', E); await p.fill('#sb-p', 'good-pass'); await p.press('#sb-p', 'Enter'); return p.waitForFunction(() => !document.getElementById('sb-login') && __sbTest.state().ready).then(() => true, () => false); };
  const refuse = (r) => r.fulfill({ status: 403, contentType: 'text/html', body: '<!DOCTYPE html><title>Just a moment...</title>' });   // так отказывает защита от роботов

  H.section('Сторонний сайт отказал', 'permanent');
  const one = async (camp, kind, cdn, how) => {
    const { p, own, C } = await open(camp, kind, cdn);
    const w = await has(p, '#sb-e'); H.check(`${camp}/${kind}: ${how} — окно входа есть, библиотека своя`, w && own.n === 1, `окно ${w}, запросов своей ${own.n}`);
    const ok = w && (await enter(p)); H.check(`${camp}/${kind}: вход проходит, данные своего городка`, ok && own.pfx.has(camp + '_') && (await p.evaluate(() => typeof DB === 'undefined' || !DB.people || DB.people.length === 1)), [...own.pfx].join());
    await C.close();
  };
  await Promise.all([one('permanent', 'index', refuse, 'отказ 403'), one('kerege', 'index', refuse, 'отказ 403'), one('permanent', 'enclosement', refuse, 'отказ 403'), one('kerege', 'enclosement', (r) => r.abort(), 'адрес закрыт'), one('permanent', 'index', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }), 'пустой ответ')]);

  H.section('Сторонний сайт отвечает', 'kerege');
  { const { p, own, C } = await open('kerege', 'index', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(`${H.REPO}/${LIB}`, 'utf8') }));
    H.check('окно входа есть, свою библиотеку зря не грузим', (await has(p, '#sb-e')) && own.n === 0, own.n); await C.close(); }

  H.section('Не загрузилось ничего', 'permanent');
  { const { p, own, C } = await open('permanent', 'index', (r) => r.abort('failed')); own.off = true; await p.reload();
    const t = await p.waitForFunction(() => { const x = document.getElementById('sb-badge'); return x && x.title.includes('не загрузилась библиотека') && x.textContent; }).then((h) => h.jsonValue(), () => '');
    H.check('внизу страницы написано, что связи нет', /⚠/.test(t), t);
    own.off = false; H.check('интернет вернулся — окно входа появилось само, без обновления страницы', await has(p, '#sb-e'));
    H.check('и вход проходит', await enter(p)); await C.close(); }

  H.check('ошибок JS нет', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
  console.log(`Итого: ${H.R.ok} ok / ${H.R.fail} fail`); process.exit(H.R.fail ? 1 : 0);
})().catch((e) => { console.log('СБОЙ', e); process.exit(1); });
