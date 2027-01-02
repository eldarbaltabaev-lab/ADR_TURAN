// Кабинет разработчика → «Восстановление из копии»: ночная копия открывается в том виде, в каком её отдаёт GitHub (zip с .gpg внутри).
// Копию делает настоящий .github/scripts/backup.sh (подменены только pg_dump и psql), шифрует настоящий gpg. Вымышленные данные.
const H = require('./harness'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const OWN = 'chief@test.kz', PASS = 'Пробный пароль-2026 №7';
(async () => { H.makePages(); const b = await H.launch(); const srv = new H.Server(); const errs = [], calls = [], asked = [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adr-nt-')), bin = path.join(dir, 'bin'), F = (n) => path.join(dir, n);
  srv.tbl('owner').set(OWN, { id: OWN, data: {}, updated_at: srv.now() });
  srv.rpcs = { owner_server: () => ({}), owner_stats: () => ({}), owner_restore: (pg, a) => { calls.push(a); return 0; } };
  const C = await H.computer(b, srv, 'A'), p = await H.open(C, 'turan', 'index', 'dashboard', 'ed@test.kz');
  await H.seedTuran(p); await H.settle(p, 400);
  const o = await (await H.computer(b, srv, 'C')).newPage(); o.setDefaultTimeout(20000); o.on('pageerror', (e) => errs.push(e.message)); o.on('dialog', (d) => d.accept());
  o.on('request', (r) => { if (r.method() !== 'GET') asked.push(r.url() + ' ' + (r.postData() || '')); if (/openpgp/.test(r.url())) asked.push('lib'); });
  await o.goto('http://localhost:8765/_t/owner.html'); await o.waitForFunction(() => window.__own);
  await o.evaluate((e) => __own.start(mockSb, e), OWN); await o.waitForFunction(() => OWN.at && !OWN.busy); await o.evaluate(() => ownTab('ctl'));
  const txt = () => o.evaluate(() => document.querySelector('.own-rs').textContent.replace(/\s+/g, ' '));
  const file = async (f) => { await o.setInputFiles('#own-rsf', f); await o.waitForFunction(() => OWN.rs && !OWN.rs.busy); return txt(); };
  const open = async (w) => { await o.fill('#own-rsp', w); await o.press('#own-rsp', 'Enter'); await o.waitForFunction(() => OWN.rs && !OWN.rs.busy); return txt(); };

  // ── ночная копия: база → backup.sh → gpg → zip, как у GitHub (upload-artifact) ──
  const [dl] = await Promise.all([o.waitForEvent('download'), o.evaluate(() => { ownDump(); })]); await dl.saveAs(F('now.json')); await o.waitForFunction(() => !OWN.dump.busy);
  const J = JSON.parse(fs.readFileSync(F('now.json'), 'utf8')), rows = Object.values(J.tables).reduce((s, L) => s + L.length, 0);
  fs.mkdirSync(bin); fs.mkdirSync(F('gnupg'), { mode: 0o700 });
  fs.writeFileSync(path.join(bin, 'pg_dump'), `#!/usr/bin/env python3
import sys
open(sys.argv[sys.argv.index('-f') + 1], 'w').write('CREATE SCHEMA "public";\\nCOPY "public"."people" (id) FROM stdin;\\n' if '--schema=public' in sys.argv else '-- auth\\n')`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'psql'), `#!/usr/bin/env python3
import json, os, sys
T = json.load(open(${JSON.stringify(F('now.json'))}))['tables']
if '-c' in sys.argv: print('people 1'); sys.exit()
if os.environ.get('NOJSON'): sys.exit(1)
q = sys.stdin.read()
if 'pg_tables' in q: print('\\n'.join(T))
else:
    for t in T:
        if "select '" + t + "|'" in q:
            for r in T[t]: print(t + '|' + json.dumps(r, ensure_ascii=False))`, { mode: 0o755 });
  const night = (zip, env) => {
    const out = F(zip + '.d'); fs.mkdirSync(out);
    cp.execFileSync('bash', [H.REPO + '/.github/scripts/backup.sh'], { stdio: 'pipe', env: { ...process.env, PATH: bin + ':' + process.env.PATH, GNUPGHOME: F('gnupg'), SUPABASE_DB_URL: 'x', BACKUP_PASS: PASS, OUT_DIR: out, GITHUB_OUTPUT: '/dev/null', GITHUB_STEP_SUMMARY: '/dev/null', ...env } });
    const g = path.join(out, fs.readdirSync(out)[0]);
    fs.writeFileSync(F(zip), cp.execFileSync('python3', ['-c', 'import sys,zipfile\nz=zipfile.ZipFile(sys.stdout.buffer,"w",zipfile.ZIP_DEFLATED); z.write(sys.argv[1],sys.argv[2]); z.close()', g, path.basename(g)], { maxBuffer: 1e9 }));
    return g;
  };
  const gpg = night('adr-backup.zip'), Z = fs.readFileSync(F('adr-backup.zip')); night('old.zip', { NOJSON: '1' });

  H.section('Открыть ночную копию', 'turan');
  H.check('библиотека расшифровки заранее не загружается', !asked.includes('lib'));
  let t = await file(F('adr-backup.zip'));
  H.check('zip с GitHub принят как есть, спрошен пароль', /Ночная копия adr_\d{4}-\d\d-\d\d\.tar\.gz\.gpg/.test(t) && await o.isVisible('#own-rsp'), t);
  H.check('курсор уже в поле пароля, набранное скрыто', await o.evaluate(() => document.activeElement.id === 'own-rsp' && getComputedStyle(document.activeElement).webkitTextSecurity === 'disc'));
  await o.check('.own-shw input'); H.check('«показать» открывает набранное', await o.evaluate(() => getComputedStyle(document.getElementById('own-rsp')).webkitTextSecurity === 'none')); await o.uncheck('.own-shw input');
  H.check('пустой пароль — просьба ввести', /Введите пароль/.test(await open('  ')));
  t = await open('не тот пароль');
  H.check('неверный пароль — сказано, какой нужен', /Пароль не подошёл/.test(t) && /BACKUP_PASS/.test(t), t);
  H.check('файл выбирать заново не нужно, набранное осталось для правки', await o.inputValue('#own-rsp') === 'не тот пароль');
  await o.fill('#own-rsp', 'начал наби'); await o.evaluate(() => ownNight()); await o.waitForTimeout(300); await o.evaluate(() => ownRun()); await o.waitForFunction(() => !OWN.busy);
  H.check('обновление кабинета не стирает набираемый пароль', await o.evaluate(() => document.getElementById('own-rsp').value === 'начал наби' && document.activeElement.id === 'own-rsp'));
  const t0 = Date.now(); t = await open(' ' + PASS + ' '); H.metric && console.log('   расшифровка, мс:', Date.now() - t0);
  H.check('верный пароль (пробелы по краям не мешают) — копия открыта', /Данные на .*ADR_full_backup_.*ночная копия/.test(t), t);
  H.check('видно, сколько строк в копии', (await o.evaluate(() => OWN.rs.n)) === rows && /строк: \d/.test(t), t);
  H.check('пароль и файл в памяти страницы не остались', await o.evaluate((w) => !OWN.rs.gpg && !JSON.stringify(OWN.rs).includes(w) && !document.body.innerHTML.includes(w) && !JSON.stringify({ ...localStorage, ...sessionStorage }).includes(w), PASS));
  H.check('пароль никуда не отправлен', !asked.some((x) => x.includes(PASS) || x.includes(encodeURIComponent(PASS))));

  H.section('Сравнение с базой', 'turan');
  const cmp = async () => { await o.evaluate(() => ownRsCmp()); await o.waitForFunction(() => OWN.rs.diff && !OWN.rs.busy); return o.evaluate(() => OWN.rs.diff.L.filter((x) => x.put.length || x.del.length).map((x) => [x.t, x.put.length - x.chg, x.chg, x.del.length].join(':')).join()); };
  t = await cmp(); H.check('сразу после копии отличается только запись о скачивании', t === '' || /^hist:/.test(t), t);
  const P = srv.tbl('people'), ids = [...P.keys()]; P.delete(ids[0]); P.get(ids[1]).data = { ...P.get(ids[1]).data, comment: 'правка' }; P.set('zz1', { id: 'zz1', data: { id: 'zz1' }, updated_at: srv.now() });
  t = await cmp(); H.check('пропавший, изменённый и новый жилец посчитаны', t.split(',').includes('people:1:1:1'), t);
  H.check('сравнение ничего не записало в базу', calls.length === 0 && !P.has(ids[0]));

  H.section('Другие виды файла', 'turan');
  const re = async (f) => { await o.evaluate(() => ownRsX()); return file(f); };
  await re(gpg); t = await open(PASS); H.check('.gpg, распакованный из zip', /ночная копия/.test(t), t);
  cp.execFileSync('gpg', ['--batch', '--yes', '--pinentry-mode', 'loopback', '--passphrase', PASS, '-o', F('dec.tar.gz'), '-d', gpg], { stdio: 'pipe', env: { ...process.env, GNUPGHOME: F('gnupg') } });
  t = await re(F('dec.tar.gz')); H.check('уже расшифрованный архив — без пароля', /ночная копия/.test(t) && !(await o.$('#own-rsp')), t);
  cp.execFileSync('tar', ['-C', dir, '-xzf', F('dec.tar.gz')]); const js = fs.readdirSync(dir).find((x) => /^ADR_full_backup/.test(x));
  t = await re(F(js)); H.check('сам JSON — как раньше', /ночная копия/.test(t), t);
  await re(F('old.zip')); t = await open(PASS); H.check('копия без файла для сайта — объяснено, а не «файл сломан»', /нет файла для сравнения/.test(t) && /более новую/.test(t), t);

  H.section('Испорченный файл', 'turan');
  fs.writeFileSync(F('cut.zip'), Z.subarray(0, Z.length >> 1)); t = await re(F('cut.zip')); H.check('скачан не полностью — сказано', /скачан не полностью/.test(t), t);
  const G = fs.readFileSync(gpg); const X = Buffer.from(G); X[X.length >> 1] ^= 1; fs.writeFileSync(F('x.gpg'), X);
  await re(F('x.gpg')); t = await open(PASS); H.check('изменён один бит — копия не принимается', /не подошёл/.test(t) && !(await o.evaluate(() => OWN.rs.T)), t);
  fs.writeFileSync(F('no.zip'), cp.execFileSync('python3', ['-c', 'import sys,zipfile\nz=zipfile.ZipFile(sys.stdout.buffer,"w"); z.writestr("a.txt","x"); z.close()'])); t = await re(F('no.zip')); H.check('чужой zip — сказано, какой нужен', /adr-backup\.zip/.test(t), t);
  fs.writeFileSync(F('foto.jpg'), Buffer.from([0xff, 0xd8, 1, 2, 3])); t = await re(F('foto.jpg')); H.check('посторонний файл — отказ', /не файл копии/.test(t), t);

  H.section('Нет связи', 'turan');
  await o.reload(); await o.waitForFunction(() => window.__own); await o.evaluate((e) => __own.start(mockSb, e), OWN); await o.waitForFunction(() => OWN.at && !OWN.busy); await o.evaluate(() => ownTab('ctl'));
  await o.route('**/openpgp*', (r) => r.abort()); await file(F('adr-backup.zip')); t = await open(PASS); H.check('библиотека не загрузилась — сказано про интернет', /проверьте интернет/.test(t), t);
  await o.unroute('**/openpgp*'); await o.press('#own-rsp', 'Enter'); await o.waitForFunction(() => OWN.rs.T && !OWN.rs.busy); H.check('связь вернулась — открылось с того же места', true);
  await o.evaluate(() => ownRsX());
  H.check('в базу за весь набор ничего не записано', calls.length === 0);
  H.check('нет ошибок JS', errs.length === 0 && C.errors.length === 0, errs.concat(C.errors).join(' | '));
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\nИтого: ${H.R.ok} ok / ${H.R.fail} fail`); await b.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
