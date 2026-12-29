// Запуск набора тестов: node tests/run.js <набор> [<набор> …] или node tests/run.js all — все
// Реальные имена в наборах на реальных данных заменены метками @@N1@@ …; настоящие значения —
// в tests/data/names.json (не в git). Нет файлов данных — такой набор пропускается.
const fs = require('fs'), path = require('path'), Module = require('module'), cp = require('child_process');
const DIR = __dirname, DATA = path.resolve(process.env.ADR_TEST_DATA || path.join(DIR, 'data'));
const one = process.env.ADR_RUN_ONE;
if (one) {                                                    // дочерний процесс: исполняем один набор
  const file = path.join(DIR, one + '.js');
  let src = fs.readFileSync(file, 'utf8');
  if (/@@N\d+@@/.test(src)) {
    const N = JSON.parse(fs.readFileSync(path.join(DATA, 'names.json'), 'utf8'));
    src = src.replace(/@@N\d+@@/g, (k) => N[k] ?? k);
  }
  const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(DIR);
  m._compile(src, file);
} else {
  // «all» — все наборы из папки tests: новый набор попадает в автотесты GitHub сам, списка вручную нет
  const L = process.argv.slice(2).flatMap((x) => (x !== 'all' ? [x] : fs.readdirSync(DIR).filter((f) => /\.js$/.test(f) && !/^(harness|run)\.js$/.test(f)).map((f) => f.slice(0, -3)).sort()));
  if (!L.length) { console.log('node tests/run.js <набор> …   (список: tests/README.md)'); process.exit(0); }
  // сайт для тестов: http://localhost:8765 из корня репозитория (если ещё не запущен)
  const up = () => cp.spawnSync(process.execPath, ['-e', "require('http').get('http://127.0.0.1:8765/index.html',(r)=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"]).status === 0;
  let web = null;
  if (!up()) {
    web = cp.spawn('python3', ['-m', 'http.server', '8765', '--bind', '127.0.0.1'], { cwd: path.resolve(DIR, '..'), stdio: 'ignore' });
    for (let i = 0; i < 50 && !up(); i++) cp.spawnSync('sleep', ['0.2']);
  }
  process.on('exit', () => { if (web) web.kill(); });
  fs.mkdirSync(path.join(DIR, 'out'), { recursive: true });
  let bad = 0;
  for (const s of L) {
    const src = fs.readFileSync(path.join(DIR, s + '.js'), 'utf8');
    const needData = /H\.DATA|importFile|H\.FILES|FILES\.|_t\/(permanent|kerege|site)\.xlsx|'(permanent|kerege|site)\.xlsx'/.test(src) || /@@N\d+@@/.test(src);
    if (needData && !fs.existsSync(path.join(DATA, 'names.json'))) { console.log(`— ${s}: пропущен (нет файлов данных в ${DATA})`); continue; }
    const r = cp.spawnSync(process.execPath, [__filename], { env: { ...process.env, ADR_RUN_ONE: s, SUITE: s }, encoding: 'utf8', timeout: 20 * 60e3, maxBuffer: 1 << 28 });
    const out = (r.stdout || '') + (r.stderr || '');
    const tot = (out.match(/Итого[^\n]*|^\d+ ok \/ \d+ fail.*$/gm) || []).pop() || '';
    const fails = out.split('\n').filter((l) => l.startsWith('❌'));
    const fl = /(\d+) (fail|с ошибк)/.exec(tot), ok = r.status === 0 && tot && (!fl || +fl[1] === 0);
    if (!ok) { bad++; fs.mkdirSync(path.join(DIR, 'out'), { recursive: true }); fs.writeFileSync(path.join(DIR, 'out', s + '.log'), out); }
    console.log(`${ok ? '✔' : '✘'} ${s}: ${tot || 'нет итога, код ' + r.status}`);
    fails.slice(0, 10).forEach((l) => console.log('   ' + l.slice(0, 300)));
    if (!ok && !tot) console.log(out.split('\n').slice(-15).join('\n'));
  }
  process.exit(bad ? 1 : 0);
}
