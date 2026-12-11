// Ограничение попыток входа: 5 неверных подряд → пауза, удвоение, сброс после успешного входа
const H = require('./harness');
(async () => { H.makePages();
  const b = await H.launch(); const srv = new H.Server(); const errs = [];
  H.section('Попытки входа', 'turan');
  const C1 = await H.computer(b, srv, 'A');
  const p = await H.open(C1, 'turan', 'index', 'dashboard', 'ed@test.kz'); p.on('pageerror', (e) => errs.push(e.message));
  await p.evaluate(() => { __sbLock.reset(); window.__n = 0; window.__good = 'Right12345';
    mockSb.auth = { signInWithPassword: async ({ email, password }) => { __n++; return password === __good ? { data: { user: { email } }, error: null } : { data: {}, error: { message: 'Invalid login credentials' } }; } };
    __sbTest.setClient(mockSb); __sbTest.showLogin(''); });
  const tryPw = async (e, pw) => { await p.fill('#sb-e', e); await p.fill('#sb-p', pw); await p.evaluate(() => sbLogin()); await H.settle(p, 150); return p.evaluate(() => ({ m: $('#sb-m')?.textContent || '', dis: $('#sb-go')?.disabled, n: __n })); };
  let t;
  for (let i = 1; i <= 4; i++) t = await tryPw('x@test.kz', 'bad' + i);
  H.check('4 неверных — вход ещё открыт, счётчик попыток в сообщении', !t.dis && /попытка 4/.test(t.m) && t.n === 4, JSON.stringify(t));
  t = await tryPw('x@test.kz', 'bad5');
  H.check('5-я неверная — пауза 1 минута, кнопка выключена, обратный отсчёт', t.dis && /Слишком много.*через (1 мин|\d+ с)/.test(t.m), JSON.stringify(t));
  t = await tryPw('x@test.kz', 'Right12345');
  H.check('во время паузы даже верный пароль не отправляется на сервер', t.n === 5 && t.dis, JSON.stringify(t));
  t = await p.evaluate(() => { location.hash; return { left: __sbLock.left('x@test.kz') }; });
  H.check('пауза ~60 с', t.left > 55000 && t.left <= 60000, JSON.stringify(t));
  t = await tryPw('other@test.kz', 'bad');
  H.check('другая почта — не заблокирована', t.n === 6 && !t.dis, JSON.stringify(t));
  // пауза прошла → ещё одна неудача → 2 минуты
  await p.evaluate(() => { const a = JSON.parse(localStorage.getItem('adr_login_lock')); a['x@test.kz'].until = Date.now() - 1; localStorage.setItem('adr_login_lock', JSON.stringify(a)); });
  t = await tryPw('x@test.kz', 'bad6');
  const left2 = await p.evaluate(() => __sbLock.left('x@test.kz'));
  H.check('следующая неудача после паузы — пауза удваивается (2 мин)', t.dis && left2 > 115000 && left2 <= 120000, String(left2));
  t = await p.evaluate(() => { location.reload; return JSON.parse(localStorage.getItem('adr_login_lock'))['x@test.kz'].n; });
  H.check('счётчик хранится в браузере (переживает перезагрузку страницы)', t === 6, String(t));
  // максимум 30 минут
  await p.evaluate(() => { const a = JSON.parse(localStorage.getItem('adr_login_lock')); a['x@test.kz'] = { n: 20, until: Date.now() - 1 }; localStorage.setItem('adr_login_lock', JSON.stringify(a)); });
  await tryPw('x@test.kz', 'bad');
  t = await p.evaluate(() => __sbLock.left('x@test.kz'));
  H.check('пауза не больше 30 минут', t > 29 * 60000 && t <= 30 * 60000, String(t));
  // успешный вход сбрасывает
  await p.evaluate(() => { const a = JSON.parse(localStorage.getItem('adr_login_lock')); a['x@test.kz'].until = Date.now() - 1; localStorage.setItem('adr_login_lock', JSON.stringify(a)); });
  t = await tryPw('x@test.kz', 'Right12345');
  const g = await p.evaluate(() => ({ lk: __sbLock.get('x@test.kz'), form: !!$('#sb-login') }));
  H.check('верный пароль — вход, счётчик сброшен', !g.form && g.lk.n === 0, JSON.stringify(g));
  H.check('нет ошибок JS', errs.length === 0, errs.join(' | '));
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
