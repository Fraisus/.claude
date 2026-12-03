// One test per way a script once returned a false "clean". Each must fail when its defect is put back.
// Run: MPV_PHP_ROOTS="<folders holding PHP binaries, separated like PATH>" node --test tests/scripts.test.mjs
// MPV_SCRIPTS=<dir> runs the same tests against another copy of the scripts (an older version must turn them red).
// Tests needing a PHP binary below 8.0 and one from 8.1 are skipped, with the reason, when the machine has none.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const scripts = resolve(process.env.MPV_SCRIPTS ?? join(here, '../scripts'));
const fixture = join(here, '../evals/fixture/project');
const work = mkdtempSync(join(tmpdir(), 'mpv-test-'));
after(() => rmSync(work, { recursive: true, force: true }));

function run(script, args, env) {
  const r = spawnSync(process.execPath, [join(scripts, script), ...args], { encoding: 'utf8', env: env ? { ...process.env, ...env } : undefined });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* not every exit prints a report */ }
  return { code: r.status, json, stderr: r.stderr };
}
// For a script that calls a server living in this very process, which a blocking run would starve.
const spawnAsync = (script, args) => new Promise((done) => spawn(process.execPath, [join(scripts, script), ...args], { stdio: 'ignore' }).on('exit', done));
const dir = (name) => { const d = join(work, name); mkdirSync(d, { recursive: true }); return d; };
const put = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); return file; };
const manifest = (name, root, extra = {}) => put(join(work, `${name}.json`), JSON.stringify({ root, firstParty: ['src'], ...extra }));
const step = (pass, id, meta, files) => {
  put(join(pass, id, 'meta.json'), JSON.stringify(meta));
  for (const [name, text] of Object.entries(files)) put(join(pass, id, name), text);
};

const roots = (process.env.MPV_PHP_ROOTS ?? '').split(delimiter).filter(Boolean);
const binaries = run('php-binaries.mjs', ['--depth', '2', ...roots]).json?.filter((b) => b.id) ?? [];
const floor = binaries.filter((b) => b.id < 80000).at(-1);
const target = binaries.filter((b) => b.id >= 80100).at(-1);
const needsPhp = floor && target ? false : 'needs a PHP binary below 8.0 and one from 8.1: set MPV_PHP_ROOTS';
const bothEnds = () => ['--php', floor.path, '--ini', 'none', '--php', target.path, '--ini', 'none'];

test('log: a fatal error whose message spans several lines is read', () => {
  const root = dir('log-a');
  put(join(root, 'src/a.php'), '<?php\n');
  const log = put(join(work, 'a.log'), [
    `[02-Dec-2026 10:00:00 UTC] PHP Fatal error:  Uncaught Exception: first line`,
    `second line in ${root}/src/a.php:2`,
    'Stack trace:',
    '#0 {main}',
    `  thrown in ${root}/src/a.php on line 2`,
  ].join('\n'));
  const { json } = run('log-diagnostics.mjs', [manifest('log-a', root), log]);
  assert.equal(json.groups.firstParty.length, 1);
  assert.equal(json.groups.firstParty[0].line, 2);
});

test('log: an entry without a readable location is counted and fails a comparison', () => {
  const root = dir('log-b');
  put(join(root, 'src/a.php'), '<?php\n');
  const log = put(join(work, 'b.log'), '[02-Dec-2026 10:00:00 UTC] PHP Warning:  cut entry\n');
  const m = manifest('log-b', root);
  const reference = put(join(work, 'b-ref.json'), JSON.stringify(run('log-diagnostics.mjs', [m, log]).json));
  const compared = run('log-diagnostics.mjs', [m, log, '--baseline', reference]);
  assert.equal(compared.json.entriesUnparsed, 1);
  assert.equal(compared.code, 1);
});

test('log: a line that only warned in the reference and now stops the run is marked', () => {
  const root = dir('log-c');
  put(join(root, 'src/a.php'), '<?php\n');
  const m = manifest('log-c', root);
  const entry = (level, message, line) => `[02-Dec-2026 10:00:00 UTC] PHP ${level}:  ${message} in ${root}/src/a.php on line ${line}\n`;
  const before = put(join(work, 'c-before.log'), entry('Warning', 'old wording', 3) + entry('Notice', 'old notice', 5));
  const reference = put(join(work, 'c-ref.json'), JSON.stringify(run('log-diagnostics.mjs', [m, before]).json));
  const now = put(join(work, 'c-now.log'), entry('Fatal error', 'Uncaught TypeError: new wording', 3) + entry('Warning', 'new wording', 5));
  const { json } = run('log-diagnostics.mjs', [m, now, '--baseline', reference]);
  assert.deepEqual(json.groups.firstParty.map((d) => [d.line, Boolean(d.severityRaised)]), [[3, true], [5, false]]);
  assert.equal(json.summary.firstParty.severityRaised, 1);
});

test('manifest: a path that does not exist is refused', () => {
  const root = dir('typo');
  mkdirSync(join(root, 'lib'));
  const r = run('lint-matrix.mjs', [put(join(work, 'typo.json'), JSON.stringify({ root, firstParty: ['libs'] })), '--php', process.execPath]);
  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /does not exist/);
});

test('lint: a perimeter without any source file is not a clean result', () => {
  const root = dir('empty');
  mkdirSync(join(root, 'src'));
  assert.equal(run('lint-matrix.mjs', [manifest('empty', root), '--php', process.execPath]).code, 2);
});

test('lint: a broken file with a declared extension other than php is reported', { skip: needsPhp }, () => {
  const root = dir('inc');
  put(join(root, 'src/ok.php'), '<?php\n');
  put(join(root, 'src/broken.inc'), '<?php\nfunction f( {\n');
  const r = run('lint-matrix.mjs', [manifest('inc', root, { extensions: ['php', 'inc'] }), '--php', target.path]);
  assert.equal(r.json.binaries[0].errors, 1);
  assert.equal(r.json.binaries[0].diagnostics[0].file, 'src/broken.inc');
});

test('lint: a linked folder is walked, a link back to the root is not followed forever', { skip: needsPhp }, () => {
  const root = dir('links');
  const outside = dir('links-target');
  put(join(outside, 'broken.php'), '<?php\nfunction f( {\n');
  mkdirSync(join(root, 'src'));
  symlinkSync(outside, join(root, 'src/linked'), 'junction');
  symlinkSync(root, join(root, 'src/loop'), 'junction');
  const r = run('lint-matrix.mjs', [manifest('links', root), '--php', target.path]);
  assert.equal(r.json.files, 1);
  assert.equal(r.json.binaries[0].diagnostics[0].file, 'src/linked/broken.php');
});

test('command line: a result that changes without any message is found between the two ends', { skip: needsPhp }, () => {
  const steps = put(join(work, 'cli.json'), JSON.stringify([
    { id: 'text-code', file: join(fixture, 'bin/task.php'), args: ['abc'], expect: { outcome: 0, contains: 'abc:' } },
    { id: 'number-code', file: join(fixture, 'bin/task.php'), args: ['10'], expect: { outcome: 0, contains: 'known' } },
    { id: 'no-expectation', code: 'echo 1;' },
  ]));
  const out = join(work, 'cli');
  const ran = run('run-cli.mjs', [steps, out, ...bothEnds()]);
  assert.equal(ran.code, 0);
  assert.deepEqual(ran.json.passes[0].unproven, ['no-expectation']);
  const compared = run('compare-runs.mjs', [join(out, floor.version), join(out, target.version)]);
  assert.equal(compared.code, 1);
  assert.deepEqual(Object.keys(compared.json.different), ['text-code']);
  assert.deepEqual(compared.json.identical, ['no-expectation', 'number-code']);
  assert.deepEqual(compared.json.unproven, ['no-expectation']);
});

test('command line: a configuration file that was not loaded makes the pass unusable', { skip: needsPhp }, () => {
  const steps = put(join(work, 'cli-ini.json'), JSON.stringify([{ id: 'one', code: 'echo 1;' }]));
  const r = run('run-cli.mjs', [steps, join(work, 'cli-ini'), '--php', target.path, '--ini', join(work, 'absent.ini')]);
  assert.equal(r.code, 1);
  assert.match(r.json.passes[0].unusable, /configuration not loaded/);
});

test('config: comparing without the configuration file of each binary is refused', { skip: needsPhp }, () => {
  const absent = join(work, 'absent.ini');
  assert.equal(run('config-diff.mjs', [floor.path, absent, target.path, absent]).code, 2);
  const ini = put(join(work, 'loaded.ini'), 'precision = 10\n');
  const r = run('config-diff.mjs', [floor.path, ini, target.path, ini]);
  assert.equal(r.code, 0);
  assert.ok(r.json.removedDirectives.length > 0);
});

test('compare: two passes that both failed are never identical', () => {
  const [a, b] = [join(work, 'bf-a'), join(work, 'bf-b')];
  step(a, 'send', { outcome: 403, failed: true, expect: 'none' }, { 'body.txt': 'bad token' });
  step(b, 'send', { outcome: 403, failed: true, expect: 'none' }, { 'body.txt': 'bad token' });
  const r = run('compare-runs.mjs', [a, b]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.json.bothFailed, ['send']);
  assert.deepEqual(r.json.identical, []);
});

test('compare: a volatile fragment is masked, a result sharing its line is still compared', () => {
  const body = (token, total) => `<p>order</p>\n<p>token ${token} total ${total}</p>\n`;
  const pass = (name, token, total) => {
    const p = join(work, name);
    step(p, 'page', { outcome: 200, failed: false, expect: 'met' }, { 'body.txt': body(token, total) });
    return p;
  };
  const [a, again] = [pass('noise-a', 'aaa111', 40), pass('noise-a2', 'bbb222', 40)];
  const same = run('compare-runs.mjs', [a, pass('noise-b-same', 'ccc333', 40), '--noise', again]);
  assert.equal(same.code, 0);
  assert.equal(same.json.masked.page.fragments, 1);
  const changed = run('compare-runs.mjs', [a, pass('noise-b-changed', 'ccc333', 41), '--noise', again]);
  assert.equal(changed.code, 1);
  assert.ok(changed.json.different.page[0].onVolatilePiece);
  assert.equal(run('compare-runs.mjs', [a, pass('noise-b-plain', 'ccc333', 40)]).code, 1);
});

test('compare: a redirection to another address under the same status is a difference', () => {
  const [a, b] = [join(work, 'redirect-a'), join(work, 'redirect-b')];
  step(a, 'login', { outcome: 302, failed: false, expect: 'met', location: '/account' }, { 'body.txt': '' });
  step(b, 'login', { outcome: 302, failed: false, expect: 'met', location: '/login?error=1' }, { 'body.txt': '' });
  const r = run('compare-runs.mjs', [a, b]);
  assert.equal(r.code, 1);
  assert.match(r.json.different.login[0].a[0], /location/);
});

test('compare: texts are compared as written, nothing is reformatted away', () => {
  const cases = {
    'big-number': ['{"id":9007199254740992}', '{"id":9007199254740993}'],
    'escaping': ['{"t":"a b"}', '{"t":"a\\u2028b"}'],
    'line-ends': ['To: a\nSubject: b\n', 'To: a\r\nSubject: b\r\n'],
    'markup-space': ['<span>1</span><span>2</span>', '<span>1</span>\n<span>2</span>'],
  };
  const [a, b] = [join(work, 'raw-a'), join(work, 'raw-b')];
  for (const [id, [ta, tb]] of Object.entries(cases)) {
    step(a, id, { outcome: 0, failed: false, expect: 'met' }, { 'out.txt': ta });
    step(b, id, { outcome: 0, failed: false, expect: 'met' }, { 'out.txt': tb });
  }
  const r = run('compare-runs.mjs', [a, b]);
  assert.deepEqual(Object.keys(r.json.different).sort(), Object.keys(cases).sort());
  assert.deepEqual(r.json.identical, []);
});

test('compare: a step declared as differing by construction is listed, not counted', () => {
  const [a, b] = [join(work, 'ignore-a'), join(work, 'ignore-b')];
  step(a, 'version', { outcome: 0, failed: false, expect: 'met' }, { 'out.txt': '7.4' });
  step(b, 'version', { outcome: 0, failed: false, expect: 'met' }, { 'out.txt': '8.5' });
  step(a, 'page', { outcome: 0, failed: false, expect: 'met' }, { 'out.txt': 'same' });
  step(b, 'page', { outcome: 0, failed: false, expect: 'met' }, { 'out.txt': 'same' });
  assert.equal(run('compare-runs.mjs', [a, b]).code, 1);
  const r = run('compare-runs.mjs', [a, b, '--ignore', 'version']);
  assert.equal(r.code, 0);
  assert.deepEqual(r.json.ignored, ['version']);
});

const logLine = (root, level, message, file, line, stamp = '02-Dec-2026 10:00:00 UTC') => `[${stamp}] PHP ${level}:  ${message} in ${root}/${file} on line ${line}\n`;
const emptyReference = (name, m) => put(join(work, `${name}-ref.json`), JSON.stringify(run('log-diagnostics.mjs', [m, put(join(work, `${name}-empty.log`), '')]).json));

test('log: the fatal error label of PHP 5 and 7.0 is read', () => {
  const root = dir('log-d');
  put(join(root, 'src/a.php'), '<?php\n');
  const m = manifest('log-d', root);
  const log = put(join(work, 'd.log'), logLine(root, 'Catchable fatal error', 'Argument 1 passed to total() must be of the type array, null given', 'src/a.php', 3));
  const r = run('log-diagnostics.mjs', [m, log, '--baseline', emptyReference('log-d', m)]);
  assert.equal(r.code, 1);
  assert.equal(r.json.groups.firstParty[0].level, 'Catchable fatal error');
});

test('log: a perimeter declared as the whole project, or in another case, still names its files', () => {
  const root = dir('log-e');
  put(join(root, 'src/a.php'), '<?php\n');
  const log = put(join(work, 'e.log'), logLine(root, 'Deprecated', 'old call', 'src/a.php', 2));
  const declared = process.platform === 'linux' ? ['.', './', ''] : ['.', './', '', 'SRC'];
  for (const [n, firstParty] of declared.entries()) {
    const m = put(join(work, `log-e-${n}.json`), JSON.stringify({ root, firstParty: [firstParty] }));
    const r = run('log-diagnostics.mjs', [m, log]);
    assert.equal(r.json.groups.firstParty.length, 1, `firstParty ${JSON.stringify(firstParty)}`);
  }
});

test('log: first-party code reached through a link is not filed as outside the project', () => {
  const root = dir('log-f');
  const outside = dir('log-f-target');
  put(join(outside, 'c.php'), '<?php\n');
  mkdirSync(join(root, 'src'));
  symlinkSync(outside, join(root, 'src/linked'), 'junction');
  // PHP reports the real path of a linked file, never the path through the link.
  const log = put(join(work, 'f.log'), logLine(realpathSync.native(outside), 'Deprecated', 'old call', 'c.php', 3));
  const r = run('log-diagnostics.mjs', [manifest('log-f', root), log]);
  assert.deepEqual(r.json.groups.firstParty.map((d) => d.file), ['src/linked/c.php']);
});

test('log: --since across two time zones is refused without an offset, exact with one', () => {
  const root = dir('log-g');
  put(join(root, 'src/a.php'), '<?php\n');
  const m = manifest('log-g', root);
  const log = put(join(work, 'g.log'),
    logLine(root, 'Deprecated', 'written in the server zone', 'src/a.php', 2, '03-Dec-2026 00:37:04 Europe/Paris')
    + logLine(root, 'Deprecated', 'written after the application set its zone', 'src/a.php', 3, '02-Dec-2026 23:37:04 UTC'));
  assert.equal(run('log-diagnostics.mjs', [m, log, '--since', '2026-12-03 00:37']).code, 2);
  const r = run('log-diagnostics.mjs', [m, log, '--since', '2026-12-03 00:37+01:00']);
  assert.equal(r.json.entriesRead, 2);
  assert.equal(run('log-diagnostics.mjs', [m, log, '--since', '2026-12-03 00:38+01:00']).json.entriesBeforeSince, 2);
});

test('log: a PHP message wrapped in another writer\'s format fails a comparison instead of reading as empty', () => {
  const root = dir('log-h');
  put(join(root, 'src/a.php'), '<?php\n');
  const m = manifest('log-h', root);
  const log = put(join(work, 'h.log'), `[Wed Dec 02 10:00:00.000000 2026] [php:error] [pid 4] [client 127.0.0.1:1] PHP Fatal error:  boom in ${root}/src/a.php on line 2\n`);
  const r = run('log-diagnostics.mjs', [m, log, '--baseline', emptyReference('log-h', m)]);
  assert.equal(r.json.entriesUnparsed, 1);
  assert.equal(r.code, 1);
});

test('lint: a number of jobs that would run nothing is refused', () => {
  const root = dir('jobs');
  put(join(root, 'src/broken.php'), '<?php\nfunction f( {\n');
  for (const jobs of ['0', 'auto']) assert.equal(run('lint-matrix.mjs', [manifest('jobs', root), '--php', process.execPath, '--jobs', jobs]).code, 2);
});

const php5 = binaries.filter((b) => b.id < 70000).at(-1);
test('lint: a diagnostic PHP 5 labels "Strict Standards" is reported', { skip: php5 ? false : 'needs a PHP 5 binary' }, () => {
  const root = dir('strict');
  put(join(root, 'src/a.php'), '<?php\nclass Repo { function find($id, $opts = array()) {} }\nclass UserRepo extends Repo { function find($id) {} }\n');
  const r = run('lint-matrix.mjs', [manifest('strict', root), '--php', php5.path]);
  assert.equal(r.code, 1);
  assert.equal(r.json.binaries[0].diagnostics[0].level, 'Strict Standards');
});

test('steps: an id that leaves the pass folder, or is used twice, is refused', () => {
  for (const [n, ids] of [['..'], ['.'], ['cart', 'Cart']].entries()) {
    const steps = put(join(work, `ids-${n}.json`), JSON.stringify(ids.map((id) => ({ id, code: 'echo 1;', path: '/' }))));
    for (const [script, rest] of [['run-cli.mjs', [join(work, `ids-${n}`), '--php', process.execPath, '--ini', 'none']], ['replay.mjs', ['http://127.0.0.1:9', join(work, `ids-${n}`)]]]) {
      const r = run(script, [steps, ...rest]);
      assert.notEqual(r.code, 0, `${script} ${ids}`);
      assert.match(r.stderr, /step id/);
    }
  }
});

test('command line: two passes of one version keep two folders, code runs from a file, a crash fails the run', { skip: needsPhp }, () => {
  const steps = put(join(work, 'twice.json'), JSON.stringify([{ id: 'where', code: 'echo basename(__FILE__);', expect: { contains: 'where.php' } }]));
  const r = run('run-cli.mjs', [steps, join(work, 'twice'), '--php', target.path, '--ini', 'none', '--php', target.path, '--ini', 'none']);
  assert.equal(r.code, 0);
  assert.equal(new Set(r.json.passes.map((p) => p.dir)).size, 2);
  const crash = put(join(work, 'crash.json'), JSON.stringify([{ id: 'boom', code: 'undefined_fn();' }]));
  assert.equal(run('run-cli.mjs', [crash, join(work, 'crash'), '--php', target.path, '--ini', 'none']).code, 1);
});

test('fingerprint: the copy kept holds every first-party file, configuration included', () => {
  const root = dir('keep');
  put(join(root, 'src/a.php'), '<?php\n');
  put(join(root, 'src/.user.ini'), 'precision = 10\n');
  run('fingerprint.mjs', ['snapshot', manifest('keep', root), join(work, 'keep-snapshot.json'), '--keep', join(work, 'kept')]);
  assert.ok(existsSync(join(work, 'kept/src/.user.ini')));
});

const freePort = () => new Promise((done) => {
  const probe = createServer().listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => done(port)); });
});
async function serve(binary, sessions) {
  const port = await freePort();
  mkdirSync(sessions, { recursive: true });
  const server = spawn(binary, ['-n', '-d', `session.save_path="${sessions}"`, '-S', `127.0.0.1:${port}`, '-t', join(fixture, 'src')], { stdio: 'ignore' });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    try { await fetch(base); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  return { base, stop: () => server.kill() };
}

test('replay: a guarded submission reaches its processing only with the captured value', { skip: needsPhp }, async () => {
  const send = { id: 'send', path: '/form.php', headers: { 'content-type': 'application/x-www-form-urlencoded' } };
  const guarded = put(join(work, 'guarded.json'), JSON.stringify([
    { id: 'page', path: '/index.php', capture: { token: 'name="token" value="([^"]+)"' }, expect: { outcome: 200 } },
    { ...send, body: 'token={{token}}&items[]=a&items[]=b', expect: { outcome: 200, contains: 'handled a,b' } },
  ]));
  const blind = put(join(work, 'blind.json'), JSON.stringify([{ ...send, body: 'token=recorded-long-ago&items[]=a' }]));
  const passes = {};
  for (const [name, binary] of [['floor', floor], ['target', target]]) {
    const server = await serve(binary.path, join(work, `sessions-${name}`));
    try {
      passes[name] = run('replay.mjs', [guarded, server.base, join(work, `replay-${name}`)]);
      if (name === 'floor') run('replay.mjs', [guarded, server.base, join(work, 'replay-floor-again')]);
      run('replay.mjs', [blind, server.base, join(work, `blind-${name}`)]);
    } finally { server.stop(); }
  }
  assert.equal(passes.floor.code, 0, 'the submission is processed under the floor');
  assert.deepEqual(passes.target.json.missed, ['send'], 'and breaks under the target');
  const compared = run('compare-runs.mjs', [join(work, 'replay-floor'), join(work, 'replay-target'), '--noise', join(work, 'replay-floor-again')]);
  assert.ok(compared.json.different.send);
  assert.deepEqual(run('compare-runs.mjs', [join(work, 'blind-floor'), join(work, 'blind-target')]).json.bothFailed, ['send']);
});

test('replay: a step aimed at another origin than the test server is refused', async () => {
  const journey = put(join(work, 'elsewhere.json'), JSON.stringify([{ id: 'out', path: 'http://example.invalid/' }]));
  const r = run('replay.mjs', [journey, 'http://127.0.0.1:9', join(work, 'elsewhere')]);
  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /is not the test server/);
});

test('coverage: files and lines a run never executed are named, no driver is not full coverage', { skip: needsPhp }, (t) => {
  const xdebug = ['php_xdebug.dll', 'xdebug.so'].map((n) => join(dirname(target.path), 'ext', n)).find(existsSync);
  const bench = dir('coverage-bench');
  cpSync(join(scripts, 'coverage-prepend.php'), join(bench, 'coverage-prepend.php'));
  const steps = put(join(work, 'cov.json'), JSON.stringify([{ id: 'task', file: join(fixture, 'bin/task.php'), args: ['10'] }]));
  const m = put(join(work, 'cov-manifest.json'), JSON.stringify({ root: fixture, firstParty: ['src', 'bin'], exclude: ['src/vendor-lib'] }));
  const prepend = ['--define', `auto_prepend_file=${join(bench, 'coverage-prepend.php')}`];
  run('run-cli.mjs', [steps, join(work, 'cov-plain'), '--php', target.path, '--ini', 'none', ...prepend]);
  assert.equal(run('coverage-report.mjs', [m, join(bench, 'coverage')]).code, 2);
  if (!xdebug) return t.skip('no Xdebug file next to the target binary');
  run('run-cli.mjs', [steps, join(work, 'cov-run'), '--php', target.path, '--ini', 'none', ...prepend, '--define', `zend_extension=${xdebug}`, '--define', 'xdebug.mode=coverage']);
  const r = run('coverage-report.mjs', [m, join(bench, 'coverage')]);
  assert.equal(r.code, 0);
  assert.ok(r.json.neverLoaded.includes('src/form.php'));
  assert.ok(!r.json.neverLoaded.includes('src/lib/codes.php'));
  assert.ok(!r.json.neverLoaded.some((f) => f.startsWith('src/vendor-lib/')));
});

test('compare: bytes that are not valid text are still told apart', () => {
  const [a, b] = [join(work, 'bytes-a'), join(work, 'bytes-b')];
  step(a, 'page', { outcome: 0, failed: false, expect: 'met' }, { 'out.txt': Buffer.from([0x63, 0x61, 0x66, 0xe9]) });
  step(b, 'page', { outcome: 0, failed: false, expect: 'met' }, { 'out.txt': Buffer.from([0x63, 0x61, 0x66, 0xe8]) });
  const r = run('compare-runs.mjs', [a, b]);
  assert.equal(r.code, 1);
  assert.notDeepEqual(r.json.different.page[0].a, r.json.different.page[0].b);
});

test('compare: a file an agent exported in a subfolder of the step is compared', () => {
  const [a, b] = [join(work, 'sub-a'), join(work, 'sub-b')];
  step(a, 'order', { outcome: 0, failed: false, expect: 'met' }, { 'out.txt': 'saved', 'rows/orders.json': '[{"total":40}]' });
  step(b, 'order', { outcome: 0, failed: false, expect: 'met' }, { 'out.txt': 'saved', 'rows/orders.json': '[{"total":41}]' });
  const r = run('compare-runs.mjs', [a, b]);
  assert.equal(r.code, 1);
  assert.equal(r.json.different.order[0].file, 'rows/orders.json');
});

test('compare: a volatile place may hold another word, never nothing or more', () => {
  const pass = (name, body) => {
    const p = join(work, name);
    step(p, 'page', { outcome: 0, failed: false, expect: 'met' }, { 'body.txt': body });
    return p;
  };
  const [a, again] = [pass('word-a', 'token aaa111 total 40\n'), pass('word-a2', 'token bbb222 total 40\n')];
  assert.equal(run('compare-runs.mjs', [a, pass('word-other', 'token ccc333 total 40\n'), '--noise', again]).code, 0);
  assert.equal(run('compare-runs.mjs', [a, pass('word-emptied', 'token  total 40\n'), '--noise', again]).code, 1);
  assert.equal(run('compare-runs.mjs', [a, pass('word-more', 'token ccc333 <b>error</b> total 40\n'), '--noise', again]).code, 1);
  const [w, wAgain] = [pass('whole-a', 'aaa111\n'), pass('whole-a2', 'bbb222\n')];
  const whole = run('compare-runs.mjs', [w, pass('whole-b', 'ccc333\n'), '--noise', wAgain]);
  assert.equal(whole.json.masked.page.wholePieces, 1);
  assert.ok(whole.json.warnings.some((x) => /nothing on them was compared/.test(x)));
});

test('compare: a noise pass that is one of the two passes, or a comparison of nothing, is not a clean result', () => {
  const [a, b] = [join(work, 'none-a'), join(work, 'none-b')];
  step(a, 'page', { outcome: 0, failed: false, expect: 'met' }, { 'out.txt': 'token aaa' });
  step(b, 'page', { outcome: 0, failed: false, expect: 'met' }, { 'out.txt': 'token bbb' });
  assert.equal(run('compare-runs.mjs', [a, b, '--noise', b]).code, 2);
  assert.equal(run('compare-runs.mjs', [a, b, '--noise', a]).code, 2);
  assert.equal(run('compare-runs.mjs', [a, b, '--ignore', 'page']).code, 1);
  assert.equal(run('compare-runs.mjs', [dir('none-empty-a'), dir('none-empty-b')]).code, 1);
});

test('log: a message whose first line ends like a location keeps its real location', () => {
  const root = dir('log-i');
  put(join(root, 'src/a.php'), '<?php\n');
  const log = put(join(work, 'i.log'), [
    '[02-Dec-2026 10:00:00 UTC] PHP Fatal error:  Uncaught Exception: cannot read the export in /srv/elsewhere/export.php:7',
    `retry later in ${root}/src/a.php:2`,
    'Stack trace:',
    '#0 {main}',
    `  thrown in ${root}/src/a.php on line 2`,
    '',
  ].join('\n'));
  const { json } = run('log-diagnostics.mjs', [manifest('log-i', root), log]);
  assert.deepEqual(json.groups.firstParty.map((d) => [d.file, d.line]), [['src/a.php', 2]]);
  assert.equal(json.groups.outsideProject.length, 0);
});

test('log: a comparison that read nothing of the project, or a period it cannot read, is not a clean result', () => {
  const root = dir('log-j');
  put(join(root, 'src/a.php'), '<?php\n');
  const m = manifest('log-j', root);
  const reference = emptyReference('log-j', m);
  assert.equal(run('log-diagnostics.mjs', [m, put(join(work, 'j-empty.log'), ''), '--baseline', reference]).code, 1);
  const log = put(join(work, 'j.log'), logLine(root, 'Deprecated', 'old call', 'src/a.php', 2));
  for (const since of ['yesterday', '03/12/2026 00:37', '2026-12-03']) assert.equal(run('log-diagnostics.mjs', [m, log, '--since', since]).code, 2, since);
});

test('log: a linked folder whose target sits elsewhere in the project is still first-party', () => {
  const root = dir('log-k');
  put(join(root, 'shared/c.php'), '<?php\n');
  mkdirSync(join(root, 'src'));
  symlinkSync(join(root, 'shared'), join(root, 'src/linked'), 'junction');
  const log = put(join(work, 'k.log'), logLine(realpathSync.native(root), 'Deprecated', 'old call', 'shared/c.php', 3));
  const r = run('log-diagnostics.mjs', [manifest('log-k', root), log]);
  assert.deepEqual(r.json.groups.firstParty.map((d) => d.file), ['src/linked/c.php']);
});

test('lint: a declared folder without source is named, the others are still linted', { skip: needsPhp }, () => {
  const root = dir('partly');
  put(join(root, 'src/broken.php'), '<?php\nfunction f( {\n');
  put(join(root, 'templates/page.twig'), '{{ title }}');
  const r = run('lint-matrix.mjs', [manifest('partly', root, { firstParty: ['src', 'templates'] }), '--php', target.path]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.json.pathsWithoutSource, ['templates']);
  assert.equal(r.json.binaries[0].errors, 1);
});

test('command line: a text printed before a crash does not make the step pass', { skip: needsPhp }, () => {
  const steps = put(join(work, 'late-crash.json'), JSON.stringify([{ id: 'late', code: 'echo "saved"; undefined_fn();', expect: { contains: 'saved' } }]));
  const r = run('run-cli.mjs', [steps, join(work, 'late-crash'), '--php', target.path, '--ini', 'none']);
  assert.equal(r.code, 1);
  assert.deepEqual(r.json.passes[0].failed, ['late']);
});

test('command line: configuration files read on top of the one asked for are named', { skip: needsPhp }, () => {
  const ini = put(join(work, 'scan/main.ini'), 'precision = 10\n');
  const extra = put(join(work, 'scan/conf.d/extra.ini'), 'precision = 5\n');
  const steps = put(join(work, 'scan.json'), JSON.stringify([{ id: 'one', code: 'echo 1;' }]));
  const r = run('run-cli.mjs', [steps, join(work, 'scan-out'), '--php', target.path, '--ini', ini], { PHP_INI_SCAN_DIR: dirname(extra) });
  assert.equal(r.json.passes[0].alsoLoaded.length, 1);
  assert.match(r.json.passes[0].alsoLoaded[0], /extra\.ini$/);
});

test('log: first-party code that a link from an excluded folder points to stays first-party', () => {
  const root = dir('log-l');
  put(join(root, 'app/packages/mylib/a.php'), '<?php\n');
  mkdirSync(join(root, 'app/vendor/acme'), { recursive: true });
  symlinkSync(join(root, 'app/packages/mylib'), join(root, 'app/vendor/acme/mylib'), 'junction');
  const m = manifest('log-l', root, { firstParty: ['app'], exclude: ['app/vendor'] });
  const log = put(join(work, 'l.log'), logLine(realpathSync.native(root), 'Deprecated', 'old call', 'app/packages/mylib/a.php', 2));
  const r = run('log-diagnostics.mjs', [m, log, '--baseline', emptyReference('log-l', m)]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.json.groups.firstParty.map((d) => d.file), ['app/packages/mylib/a.php']);
});

test('log: " in " inside a folder name or inside the message does not move the location', () => {
  const root = dir('log-m');
  put(join(root, 'src/Sign in page/form.php'), '<?php\n');
  put(join(root, 'src/a.php'), '<?php\n');
  put(join(root, 'src/b.php'), '<?php\n');
  const log = put(join(work, 'm.log'),
    logLine(root, 'Deprecated', 'old call', 'src/Sign in page/form.php', 2)
    + logLine(root, 'Fatal error', `Cannot redeclare f() (previously declared in ${root}/src/a.php:3)`, 'src/b.php', 5));
  const r = run('log-diagnostics.mjs', [manifest('log-m', root), log]);
  assert.deepEqual(r.json.groups.firstParty.map((d) => [d.file, d.line]), [['src/b.php', 5], ['src/Sign in page/form.php', 2]]);
  assert.equal(r.json.groups.outsideProject.length, 0);
});

test('lint: an extension declared with a dot or in capitals, and a script without extension, are linted', { skip: needsPhp }, () => {
  const root = dir('ext');
  put(join(root, 'src/ok.php'), '<?php\n');
  put(join(root, 'src/broken.inc'), '<?php\nfunction f( {\n');
  put(join(root, 'src/console'), '#!/usr/bin/env php\n<?php\nfunction g( {\n');
  for (const written of ['.inc', 'INC']) {
    const r = run('lint-matrix.mjs', [manifest(`ext-${written}`, root, { extensions: ['php', written] }), '--php', target.path]);
    assert.equal(r.json.binaries[0].errors, 1, written);
  }
  assert.notEqual(run('lint-matrix.mjs', [manifest('ext-bad', root, { extensions: ['php', ''] }), '--php', target.path]).code, 0);
  const named = run('lint-matrix.mjs', [manifest('ext-sources', root, { sources: ['src/console'] }), '--php', target.path]);
  assert.deepEqual(named.json.binaries[0].diagnostics.map((d) => d.file), ['src/console']);
});

test('command line: a warning that quotes the expected text does not prove the processing ran', { skip: needsPhp }, () => {
  const steps = put(join(work, 'quoted.json'), JSON.stringify([{ id: 'export', code: 'include "export_done.php";', expect: { outcome: 0, contains: 'export_done' } }]));
  const r = run('run-cli.mjs', [steps, join(work, 'quoted'), '--php', target.path, '--ini', 'none']);
  assert.equal(r.code, 1);
  assert.deepEqual(r.json.passes[0].missed, ['export']);
});

test('compare: a noise pass made under another version than the first pass is refused', { skip: needsPhp }, () => {
  const steps = put(join(work, 'floats.json'), JSON.stringify([{ id: 'floats', code: 'var_dump(0.1 + 0.2);' }]));
  const out = join(work, 'floats');
  run('run-cli.mjs', [steps, out, ...bothEnds(), '--php', target.path, '--ini', 'none', '--php', floor.path, '--ini', 'none']);
  const [a, b] = [join(out, floor.version), join(out, target.version)];
  assert.equal(run('compare-runs.mjs', [a, b, '--noise', join(out, `${target.version}-2`)]).code, 2);
  assert.equal(run('compare-runs.mjs', [a, b, '--noise', join(out, `${floor.version}-2`)]).code, 1);
});

test('compare: a pass against itself is refused, a linked folder of a step is read', () => {
  const [a, b] = [join(work, 'self-a'), join(work, 'self-b')];
  step(a, 'order', { outcome: 0, failed: false, expect: 'met' }, { 'out.txt': 'saved' });
  step(b, 'order', { outcome: 0, failed: false, expect: 'met' }, { 'out.txt': 'saved' });
  assert.equal(run('compare-runs.mjs', [a, join(a, '../self-a')]).code, 2);
  for (const [pass, total] of [[a, 10], [b, 99]]) {
    const rows = dir(`self-rows-${total}`);
    put(join(rows, 'rows.txt'), `id 1 amount ${total}`);
    symlinkSync(rows, join(pass, 'order/db'), 'junction');
  }
  const r = run('compare-runs.mjs', [a, b]);
  assert.equal(r.code, 1);
  assert.equal(r.json.different.order[0].file, 'db/rows.txt');
});

test('replay: a step that fails without an expectation naming it fails the run', async () => {
  const { createServer: http } = await import('node:http');
  const server = http((req, res) => { res.statusCode = 500; res.end('Fatal error: handled() undefined'); });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const [n, expect] of [undefined, { contains: 'handled' }].entries()) {
      const journey = put(join(work, `fail-${n}.json`), JSON.stringify([{ id: 'send', path: '/', expect }]));
      const r = spawnAsync('replay.mjs', [journey, base, join(work, `fail-${n}`)]);
      assert.equal(await r, 1, JSON.stringify(expect));
    }
  } finally { server.close(); }
});

test('manifest: a mistyped script named in "sources" is refused', () => {
  const root = dir('typo-sources');
  put(join(root, 'src/console'), '<?php\n');
  const r = run('lint-matrix.mjs', [manifest('typo-sources', root, { sources: ['src/consol'] }), '--php', process.execPath]);
  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /does not exist/);
});

test('log: a file reported under another spelling of its path is still found in the project', { skip: process.platform === 'win32' ? false : 'short names are a Windows spelling' }, (t) => {
  const root = dir('log-n long folder name');
  put(join(root, 'src/a.php'), '<?php\n');
  const short = spawnSync('cmd', ['/c', 'for %I in (.) do @echo %~sI'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  if (!short || short.toLowerCase() === root.toLowerCase()) return t.skip('this volume keeps no short names');
  const m = manifest('log-n', realpathSync.native(root));
  const log = put(join(work, 'n.log'), logLine(short, 'Deprecated', 'old call', 'src/a.php', 2));
  const r = run('log-diagnostics.mjs', [m, log, '--baseline', emptyReference('log-n', m)]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.json.groups.firstParty.map((d) => d.file), ['src/a.php']);
});
