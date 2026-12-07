// One test per way a script once returned a false "clean". Each must fail when its defect is put back.
// Run: MPV_PHP_ROOTS="<folders holding PHP binaries, separated like PATH>" node --test tests/scripts.test.mjs
// MPV_SCRIPTS=<dir> runs the same tests against another copy of the scripts (an older version must turn them red).
// Tests needing a PHP binary below 8.0 and one from 8.1 are skipped, with the reason, when the machine has none.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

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

test('reading: a report explains the fields it holds and no other, a usage gives the format of a step', () => {
  const [a, b] = [join(work, 'read-a'), join(work, 'read-b')];
  step(a, 'send', { outcome: 403, failed: true, expect: 'none' }, { 'body.txt': 'bad token' });
  step(b, 'send', { outcome: 403, failed: true, expect: 'none' }, { 'body.txt': 'bad token' });
  const compared = run('compare-runs.mjs', [a, b]).json;
  assert.deepEqual(Object.keys(compared.howToRead), ['bothFailed']);
  const root = dir('read-log');
  put(join(root, 'src/a.php'), '<?php\n');
  const m = manifest('read-log', root);
  const entry = (level, line) => `[02-Dec-2026 10:00:00 UTC] PHP ${level}:  wording in ${root}/src/a.php on line ${line}\n`;
  const reference = put(join(work, 'read-ref.json'), JSON.stringify(run('log-diagnostics.mjs', [m, put(join(work, 'read-before.log'), entry('Warning', 3))]).json));
  const sorted = run('log-diagnostics.mjs', [m, put(join(work, 'read-now.log'), entry('Fatal error', 3)), '--baseline', reference]).json;
  assert.deepEqual(Object.keys(sorted.howToRead).sort(), ['baselineOnSameLine', 'firstParty', 'severityRaised']);
  for (const [script, field] of [['run-cli.mjs', 'errorTextExpected'], ['replay.mjs', 'capture']]) {
    const usage = run(script, []);
    assert.equal(usage.code, 2);
    assert.match(usage.stderr, new RegExp(`"${field}"`));
    assert.match(usage.stderr, /phpError/);
  }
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
async function serve(binary, sessions, docroot = join(fixture, 'src'), settings = []) {
  const port = await freePort();
  mkdirSync(sessions, { recursive: true });
  const server = spawn(binary, ['-n', '-d', `session.save_path="${sessions}"`, ...settings, '-S', `127.0.0.1:${port}`, '-t', docroot], { stdio: 'ignore' });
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
  const m = put(join(work, 'cov-manifest.json'), JSON.stringify({ root: fixture, firstParty: ['src', 'bin'], exclude: ['src/vendor-lib'], extensions: ['php', 'inc'] }));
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
  const partial = run('coverage-report.mjs', [put(join(work, 'cov-partial.json'), JSON.stringify({ root: fixture, firstParty: ['src', 'bin'], exclude: ['src/vendor-lib'] })), join(bench, 'coverage')]);
  assert.equal(partial.code, 1);
  assert.deepEqual(partial.json.undeclaredPhp, ['src/helpers.inc']);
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

test('lint: PHP the manifest does not declare is named and fails the run', { skip: needsPhp }, () => {
  const root = dir('undeclared');
  put(join(root, 'src/a.php'), '<?php\n');
  put(join(root, 'src/view.phtml'), '<?php echo 1;\n');
  put(join(root, 'src/readme.txt'), 'plain text\n');
  const r = run('lint-matrix.mjs', [manifest('undeclared', root), '--php', target.path]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.json.undeclaredPhp, ['src/view.phtml']);
  const partial = run('lint-matrix.mjs', [manifest('undeclared-partial', root, { extensions: ['phtml'] }), '--php', target.path]);
  assert.deepEqual(partial.json.undeclaredPhp, ['src/a.php']);
  assert.equal(run('lint-matrix.mjs', [manifest('undeclared-full', root, { extensions: ['php', 'phtml'] }), '--php', target.path]).code, 0);
});

test('command line: a message PHP displays on the standard output does not fill the expectation', { skip: needsPhp }, () => {
  const code = (html) => `ini_set("display_errors", "1"); ini_set("html_errors", "${html}"); include "export_done.php"; echo "end";`;
  const steps = put(join(work, 'displayed.json'), JSON.stringify([
    { id: 'plain', code: code(0), expect: { outcome: 0, contains: 'export_done' } },
    { id: 'markup', code: code(1), expect: { outcome: 0, contains: 'export_done' } },
    { id: 'real', code: code(0), expect: { outcome: 0, contains: 'end' } },
  ]));
  const r = run('run-cli.mjs', [steps, join(work, 'displayed'), ...bothEnds()]);
  assert.equal(r.code, 1);
  for (const pass of r.json.passes) assert.deepEqual(pass.missed, ['plain', 'markup'], pass.version);
});

test('compare: a served noise pass made under another version is refused, an unknown version is said', () => {
  const pass = (name, server) => {
    const p = join(work, name);
    step(p, 'page', { outcome: 0, failed: false, expect: 'met' }, { 'body.txt': 'token aaa' });
    if (server !== undefined) put(join(p, 'pass.json'), JSON.stringify({ server }));
    return p;
  };
  const [a, b] = [pass('srv-a', 'PHP/7.4.16'), pass('srv-b', 'PHP/8.5.12')];
  assert.equal(run('compare-runs.mjs', [a, b, '--noise', pass('srv-n-target', 'PHP/8.5.12')]).code, 2);
  assert.deepEqual(run('compare-runs.mjs', [a, b, '--noise', pass('srv-n-floor', 'PHP/7.4.16')]).json.warnings, []);
  const unknown = run('compare-runs.mjs', [pass('srv-u-a', null), pass('srv-u-b', null), '--noise', pass('srv-u-n', null)]);
  assert.ok(unknown.json.warnings.some((w) => /not recorded/.test(w)));
});

test('compare: one file reached from both passes is not an identical result', () => {
  const [a, b] = [join(work, 'live-a'), join(work, 'live-b')];
  const live = dir('live-state');
  put(join(live, 'mail.txt'), 'To: a');
  for (const pass of [a, b]) {
    step(pass, 'send', { outcome: 0, failed: false, expect: 'met' }, { 'out.txt': 'sent' });
    symlinkSync(live, join(pass, 'send/mail'), 'junction');
  }
  const r = run('compare-runs.mjs', [a, b]);
  assert.equal(r.code, 1);
  assert.equal(r.json.different.send[0].file, 'mail/mail.txt');
});

test('config: an engine extension loaded by the first binary only is named', { skip: needsPhp }, (t) => {
  const ext = join(dirname(floor.path), 'ext');
  const engine = ['php_opcache.dll', 'opcache.so'].find((n) => existsSync(join(ext, n)));
  if (!engine) return t.skip('no engine extension file next to the floor binary');
  const withIt = put(join(work, 'zend-a.ini'), `zend_extension="${join(ext, engine)}"\n`);
  const without = put(join(work, 'zend-b.ini'), 'precision = 14\n');
  const r = run('config-diff.mjs', [floor.path, withIt, floor.path, without]);
  assert.ok(r.json.missingExtensions.some((e) => /opcache/.test(e)), JSON.stringify(r.json.missingExtensions));
});

test('log: first-party code reached through a link to one file is found', (t) => {
  const root = dir('log-o');
  const outside = dir('log-o-target');
  put(join(outside, 'c.php'), '<?php\n');
  mkdirSync(join(root, 'src'));
  try { symlinkSync(join(outside, 'c.php'), join(root, 'src/linked.php'), 'file'); } catch { return t.skip('this account may not create a link to a file'); }
  const log = put(join(work, 'o.log'), logLine(realpathSync.native(outside), 'Deprecated', 'old call', 'c.php', 3));
  const r = run('log-diagnostics.mjs', [manifest('log-o', root), log]);
  assert.deepEqual(r.json.groups.firstParty.map((d) => d.file), ['src/linked.php']);
});

test('replay: a served page that shows a fatal error fails whatever its status, an application header is not a version', async () => {
  const { createServer: http } = await import('node:http');
  const fatal = ['saved order 42', '<br />', '<b>Fatal error</b>:  Uncaught Error: Call to undefined function each() in /srv/trace.php:3', 'Stack trace:', "#0 /srv/trace.php(4): show('order-total-42')", '#1 {main}', '  thrown in <b>/srv/trace.php</b> on line <b>3</b><br />'].join('\n');
  const server = http((req, res) => { res.setHeader('x-powered-by', 'MyShop'); res.end(fatal); });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const [n, contains] of ['saved order 42', 'order-total-42'].entries()) {
      const journey = put(join(work, `shown-${n}.json`), JSON.stringify([{ id: 'send', path: '/', expect: { outcome: 200, contains } }]));
      assert.equal(await spawnAsync('replay.mjs', [journey, base, join(work, `shown-${n}`)]), 1, contains);
      assert.equal(JSON.parse(readFileSync(join(work, `shown-${n}`, 'send/meta.json'), 'utf8')).failed, true);
    }
    assert.deepEqual(JSON.parse(readFileSync(join(work, 'shown-0/pass.json'), 'utf8')), { server: null });
  } finally { server.close(); }
});

test('lint: undeclared PHP is seen behind a short tag or far into the file, markup of another language is not', { skip: needsPhp }, () => {
  const root = dir('undeclared-forms');
  put(join(root, 'src/a.php'), '<?php\n');
  put(join(root, 'src/head.tpl'), '<? $x = 1; ?>');
  put(join(root, 'src/page.html'), `${'<p>text</p>\n'.repeat(80)}<?php echo 1; ?>`);
  put(join(root, 'src/feed.xml'), '<?xml version="1.0"?><feed/>');
  const r = run('lint-matrix.mjs', [manifest('undeclared-forms', root), '--php', target.path]);
  assert.deepEqual(r.json.undeclaredPhp.sort(), ['src/head.tpl', 'src/page.html']);
});

test('manifest: a script named in "sources" outside the perimeter is refused', () => {
  const root = dir('sources-outside');
  put(join(root, 'src/a.php'), '<?php\n');
  put(join(root, 'bin/console'), '<?php\n');
  const r = run('lint-matrix.mjs', [manifest('sources-outside', root, { sources: ['bin/console'] }), '--php', process.execPath]);
  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /not under a first-party path/);
});

test('compare: two names of one file in the two passes are not an identical result', () => {
  const [a, b] = [join(work, 'hard-a'), join(work, 'hard-b')];
  const live = put(join(work, 'hard-live.txt'), 'To: a');
  for (const pass of [a, b]) {
    step(pass, 'send', { outcome: 0, failed: false, expect: 'met' }, { 'out.txt': 'sent' });
    linkSync(live, join(pass, 'send/mail.txt'));
  }
  assert.equal(run('compare-runs.mjs', [a, b]).code, 1);
});

test('fingerprint: a small file outside the perimeter rewritten with the same size and date is seen', () => {
  const root = dir('print');
  put(join(root, 'src/a.php'), '<?php\n');
  const tpl = put(join(root, 'vendor/view.tpl'), '<? echo 1; ?>');
  const m = manifest('print', root);
  const snapshot = join(work, 'print-snapshot.json');
  run('fingerprint.mjs', ['snapshot', m, snapshot]);
  assert.equal(run('fingerprint.mjs', ['verify', m, snapshot]).code, 0);
  const { atime, mtime } = statSync(tpl);
  writeFileSync(tpl, '<? echo 2; ?>');
  utimesSync(tpl, atime, mtime);
  const r = run('fingerprint.mjs', ['verify', m, snapshot]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.json.modified, ['vendor/view.tpl']);
});

test('lint: a short tag followed by code is PHP, a file that only quotes PHP is named in the manifest', { skip: needsPhp }, () => {
  const root = dir('undeclared-short');
  put(join(root, 'src/a.php'), '<?php\n');
  put(join(root, 'src/head.tpl'), '<h1><?echo $title?></h1><?if($title):?>x<?endif?>');
  put(join(root, 'src/readme.txt'), 'Usage:\n<?php do_action("x"); ?>\n');
  const r = run('lint-matrix.mjs', [manifest('undeclared-short', root), '--php', target.path]);
  assert.deepEqual(r.json.undeclaredPhp.sort(), ['src/head.tpl', 'src/readme.txt']);
  const named = run('lint-matrix.mjs', [manifest('undeclared-named', root, { extensions: ['php', 'tpl'], notSource: ['src/readme.txt'] }), '--php', target.path]);
  assert.equal(named.json.undeclaredPhp, undefined);
  assert.equal(named.json.files, 2);
});

test('steps: a fatal error is told from a text of the application, on one line, drawn by Xdebug, or with a forced exit code', { skip: needsPhp }, async () => {
  const steps = put(join(work, 'stops.json'), JSON.stringify([
    { id: 'app-text', code: 'echo "Fatal error: disk quota reached on backup volume\\nshown:2";', errorTextExpected: true, expect: { outcome: 0, contains: 'shown:2' } },
    { id: 'forced-exit', code: 'register_shutdown_function(function () { exit(0); }); echo "exported:1,2"; undefined_fn();', expect: { outcome: 0, contains: 'exported:1,2' } },
  ]));
  const r = run('run-cli.mjs', [steps, join(work, 'stops'), '--php', target.path, '--ini', 'none']);
  assert.deepEqual(r.json.passes[0].failed, ['forced-exit']);
  const { createServer: http } = await import('node:http');
  const pages = {
    '/one-line': "<p>saved order 42</p><br /><b>Fatal error</b>:  Uncaught Error: Call to undefined function each() in /srv/min.php:7Stack trace:#0 {main}  thrown in <b>/srv/min.php</b> on line <b>7</b><br />",
    '/xdebug': "<p>saved order 42</p><br /><font size='1'><table class='xdebug-error xe-fatal-error' dir='ltr' border='1'><tr><th>( ! ) Fatal error: Uncaught Error</th></tr></table></font>",
  };
  const server = http((req, res) => res.end(pages[req.url]));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  try {
    for (const [n, path] of Object.keys(pages).entries()) {
      const journey = put(join(work, `stops-${n}.json`), JSON.stringify([{ id: 'send', path, expect: { outcome: 200, contains: 'saved order 42' } }]));
      assert.equal(await spawnAsync('replay.mjs', [journey, `http://127.0.0.1:${server.address().port}`, join(work, `stops-${n}`)]), 1, path);
    }
  } finally { server.close(); }
});

test('binary: a version number given instead of a path says why nothing ran', () => {
  const root = dir('no-binary');
  put(join(root, 'src/a.php'), '<?php\n');
  put(join(root, 'src/lib.min.js'), 'var a="<?>";');
  const lint = run('lint-matrix.mjs', [manifest('no-binary', root), '--php', '7.4']);
  assert.equal(lint.code, 1);
  assert.match(lint.json.binaries[0].unusable, /"7\.4" cannot be run/);
  assert.equal(lint.json.undeclaredPhp, undefined);
  const steps = put(join(work, 'no-binary.json'), JSON.stringify([{ id: 'one', code: 'echo 1;' }]));
  const cli = run('run-cli.mjs', [steps, join(work, 'no-binary-out'), '--php', '7.4', '--ini', 'none']);
  assert.equal(cli.code, 1);
  assert.match(cli.json.passes[0].unusable, /"7\.4" cannot be run/);
});

test('lint: a document or a client script holding the opening signs of another language is not PHP', { skip: needsPhp }, () => {
  const root = dir('not-php');
  put(join(root, 'src/a.php'), '<?php\n');
  put(join(root, 'src/brochure.pdf'), '%PDF-1.6\n<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>\n');
  put(join(root, 'src/editor.js'), 'var a="<?",b=/<?(x)/,c="<?>";');
  put(join(root, 'src/call.tpl'), '<?render($page)?>');
  const r = run('lint-matrix.mjs', [manifest('not-php', root), '--php', target.path]);
  assert.deepEqual(r.json.undeclaredPhp, ['src/call.tpl']);
});

test('steps: a quoted log line is not an error of the run, an error after text without a line break is', { skip: needsPhp }, () => {
  const steps = put(join(work, 'stops2.json'), JSON.stringify([
    { id: 'log-view', errorTextExpected: true, code: 'echo "<pre>[01-Dec-2026 10:00:00 UTC] PHP Fatal error:  Uncaught Error: x in /a.php:3</pre><p>saved order 42</p>";', expect: { outcome: 0, contains: 'saved order 42' } },
    { id: 'no-break', code: 'register_shutdown_function(function () { exit(0); }); echo "exported:1"; fwrite(STDERR, "cleanup... "); undefined_fn();', expect: { outcome: 0, contains: 'exported:1' } },
  ]));
  const r = run('run-cli.mjs', [steps, join(work, 'stops2'), '--php', target.path, '--ini', 'none']);
  assert.deepEqual(r.json.passes[0].failed, ['no-break']);
});

test('steps: a fatal error stays seen when the site reworks its output, a step that prints such words has to say so', { skip: needsPhp }, () => {
  const steps = put(join(work, 'stops3.json'), JSON.stringify([
    { id: 'one-space', code: 'echo "<p>handled</p><br />\\n<b>Fatal error</b>: Uncaught Error: Call to undefined function f()";', expect: { outcome: 0, contains: 'handled' } },
    { id: 'two-lines', code: 'echo "handled\\nFatal error: Query failed:\\nSELECT 1 in /srv/a.php on line 3";', expect: { outcome: 0, contains: 'handled' } },
    { id: 'glued', code: 'register_shutdown_function(function () { exit(0); }); echo "exported:1"; fwrite(STDERR, "cleanup..."); undefined_fn();', expect: { outcome: 0, contains: 'exported:1' } },
    { id: 'app-text-unsaid', code: 'echo "Fatal error: disk quota reached\\nshown:2";', expect: { outcome: 0, contains: 'shown:2' } },
    { id: 'plain', code: 'echo "handled";', expect: { outcome: 0, contains: 'handled' } },
  ]));
  const r = run('run-cli.mjs', [steps, join(work, 'stops3'), '--php', target.path, '--ini', 'none']);
  assert.deepEqual(r.json.passes[0].failed, ['one-space', 'two-lines', 'glued', 'app-text-unsaid']);
});

test('binary: a file that is no program, or a program that dies in silence, says why nothing ran', () => {
  const root = dir('no-program');
  put(join(root, 'src/a.php'), '<?php\n');
  const notProgram = put(join(work, 'not-a-program.txt'), 'text');
  const r = run('lint-matrix.mjs', [manifest('no-program', root), '--php', notProgram]);
  assert.equal(r.code, 1);
  assert.ok(r.json.binaries[0].unusable.length > 0, r.stderr);
  const silent = run('lint-matrix.mjs', [manifest('no-program', root), '--php', process.execPath]);
  assert.ok(silent.json.binaries[0].unusable.length > 0);
});

test('command line: a step that ends in silence with the code it expects is identical across versions, one past its time limit says so', { skip: needsPhp }, () => {
  const steps = put(join(work, 'silent.json'), JSON.stringify([
    { id: 'silent-status', code: 'exit(3);', expect: { outcome: 3 } },
    { id: 'hang', code: 'sleep(5);', timeout: 500 },
  ]));
  const r = run('run-cli.mjs', [steps, join(work, 'silent'), ...bothEnds()]);
  assert.deepEqual(r.json.passes.map((p) => p.failed), [['hang'], ['hang']]);
  assert.match(JSON.parse(readFileSync(join(r.json.passes[0].dir, 'hang/meta.json'), 'utf8')).reason, /time limit/);
  const compared = run('compare-runs.mjs', r.json.passes.map((p) => p.dir));
  assert.deepEqual(compared.json.identical, ['silent-status']);
  assert.deepEqual(compared.json.bothFailed, ['hang']);
});

test('steps: a fatal error the page escaped as JSON or as HTML text is still seen', { skip: needsPhp }, () => {
  const fatal = 'ini_set("html_errors", "1"); ini_set("display_errors", "1"); echo "<p>handled</p>"; undefined_fn();';
  const steps = put(join(work, 'escaped.json'), JSON.stringify([
    { id: 'as-json', code: `register_shutdown_function(function () { exit(0); }); ob_start(function ($b) { return json_encode(array("html" => $b)); }); ${fatal}`, expect: { outcome: 0, contains: 'handled' } },
    { id: 'as-html', code: `register_shutdown_function(function () { exit(0); }); ob_start("htmlspecialchars"); ${fatal}`, expect: { outcome: 0, contains: 'handled' } },
    { id: 'as-json-clean', code: 'echo json_encode(array("html" => "<p>handled</p>"));', expect: { outcome: 0, contains: 'handled' } },
  ]));
  const r = run('run-cli.mjs', [steps, join(work, 'escaped'), '--php', target.path, '--ini', 'none']);
  assert.deepEqual(r.json.passes[0].failed, ['as-json', 'as-html']);
});

const symbolProject = (name, files, extra) => {
  const root = dir(name);
  for (const [rel, code] of Object.entries(files)) put(join(root, rel), `<?php\n${code}\n`);
  return manifest(name, root, extra);
};
// A report as coverage-report.mjs writes it: every file under src is either never loaded or loaded.
const coverageOf = (name, project, neverLoaded, ran = true, loadedOutsidePerimeter = []) => {
  const src = join(work, project, 'src');
  const all = readdirSync(src, { recursive: true }).map((f) => `src/${String(f).replace(/\\/g, '/')}`).filter((f) => f.endsWith('.php'));
  const loadedFirstParty = ran ? all.filter((f) => !neverLoaded.includes(f)) : [];
  return put(join(work, `${name}-coverage.json`), JSON.stringify({ root: join(work, project).replace(/\\/g, '/'), firstRun: new Date(Date.now() + 1000).toISOString(), neverLoaded, loadedFirstParty, loadedOutsidePerimeter }));
};
const symbolsOf = (name, files, more = []) => run('symbol-check.mjs', [symbolProject(name, files), ...bothEnds(), ...more]);

test('symbols: a function a later version no longer provides is named; a polyfill, a function of the namespace, third-party code are not', { skip: needsPhp }, () => {
  const m = symbolProject('symbols-range', {
    'src/a.php': 'namespace App;\nuse Lib\\Tool;\nwhile (list($k, $v) = each($list)) {}\nmy_polyfill(); local(); strlen("a"); new Tool(); new \\ArrayObject(); $o->each(); Other::each();\nfunction local() {}',
    'src/poly.php': 'if (!function_exists("my_polyfill")) { function my_polyfill() {} }',
    'vendor/tool.php': 'namespace Lib;\nclass Tool {}\ncreate_function("", "");',
  });
  const r = run('symbol-check.mjs', [m, ...bothEnds()]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.json.missing.map((s) => [s.name, s.missingUnder.length, s.uses[0].file, s.uses[0].line]), [['each', 1, 'src/a.php', 4]]);
  assert.deepEqual(r.json.definedNowhere.map((s) => s.name), ['App\\Other']);
  for (const field of ['missing', 'definedNowhere', 'how', 'notChecked']) assert.ok(r.json.howToRead[field], field);
  assert.equal(r.json.howToRead.definedOnlyInUnloaded, undefined);
  const clean = symbolProject('symbols-clean', { 'src/a.php': 'strlen("a"); new \\ArrayObject();' });
  assert.equal(run('symbol-check.mjs', [clean, ...bothEnds()]).code, 0);
  const single = run('symbol-check.mjs', [m, '--php', target.path, '--ini', 'none']);
  assert.ok(single.json.definedNowhere.some((s) => s.name === 'each'));
});

test('symbols: a class or a callback defined only in a file the run never loaded is named, a word in another case does not fail the run', { skip: needsPhp }, () => {
  const files = {
    'src/a.php': 'namespace App;\n$w = new Widget\\Slider();\nadd_hook("init", "late_callback");',
    'src/hooks.php': 'function add_hook($a, $b) {}',
    'src/inc/slider.php': 'namespace App\\Widget;\nclass Slider {}\nfunction only_here() {}\nonly_here();',
    'src/inc/late.php': 'function late_callback() {}',
  };
  const coverage = (name, neverLoaded, ran = 1, project = 'symbols-unloaded') => coverageOf(name, project, neverLoaded, Boolean(ran));
  const m = symbolProject('symbols-unloaded', files);
  const r = run('symbol-check.mjs', [m, ...bothEnds(), '--coverage', coverage('unloaded', ['src/inc/slider.php', 'src/inc/late.php'])]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.json.definedOnlyInUnloaded.map((s) => [s.name, s.kind, s.uses[0].how]), [['App\\Widget\\Slider', 'class', 'new'], ['late_callback', 'function', 'string']]);
  assert.equal(run('symbol-check.mjs', [m, ...bothEnds(), '--coverage', coverage('loaded', [])]).code, 0);
  const word = symbolProject('symbols-word', { 'src/a.php': '$options = array("slider" => 1);', 'src/inc/slider.php': 'class Slider {}' });
  const other = run('symbol-check.mjs', [word, ...bothEnds(), '--coverage', coverage('word', ['src/inc/slider.php'], 1, 'symbols-word')]);
  assert.equal(other.code, 0);
  assert.equal(other.json.definedOnlyInUnloaded[0].onlyAsTextInAnotherCase, true);
  assert.equal(run('symbol-check.mjs', [m, ...bothEnds(), '--coverage', coverage('nothing', Object.keys(files))]).code, 2);
  assert.equal(run('symbol-check.mjs', [m, ...bothEnds(), '--coverage', coverage('no-run', [], 0)]).code, 2);
});

test('symbols: a name the helper itself declares, an imported function, a function of the namespace called in full are not taken for provided', { skip: needsPhp }, () => {
  const nowhere = (name, code) => symbolsOf(name, { 'src/a.php': code }).json.definedNowhere.map((s) => s.name);
  assert.deepEqual(nowhere('symbols-helper', 'need(1); analyse(2);'), ['analyse', 'need']);
  assert.deepEqual(nowhere('symbols-import', 'namespace App;\nuse function Safe\\substr;\necho substr("abc", 1);'), ['Safe\\substr']);
  assert.deepEqual(nowhere('symbols-full', 'namespace App;\nstrlen("a"); \\App\\strlen("b");'), ['App\\strlen']);
  assert.deepEqual(nowhere('symbols-group', 'namespace App;\nuse Lib\\{function helper, Thing};\nclass Thing {}\nfunction helper() {}\nnew Thing();'), ['Lib\\Thing']);
  assert.deepEqual(nowhere('symbols-anonymous', '$o = new class(function () { return 1; }) { function each() {} };\nwhile (list($k, $v) = gone_fn($a)) {}'), ['gone_fn']);
  const latin1 = symbolProject('symbols-latin1', {});
  put(join(work, 'symbols-latin1/src/a.php'), Buffer.from('<?php\nfunction cr\xe9er() {}\ncr\xe8er();\n', 'latin1'));
  assert.equal(run('symbol-check.mjs', [latin1, ...bothEnds()]).json.definedNowhere.length, 1);
  put(join(work, 'symbols-latin1/src/a.php'), Buffer.from('<?php\nfunction f($n\xe0me) {}\nf(n\xe0me: 1);\n', 'latin1'));
  assert.deepEqual(run('symbol-check.mjs', [latin1, ...bothEnds()]).json.definedNowhere, []);
  assert.deepEqual(nowhere('symbols-relative', 'namespace App;\nnamespace\\strlen("a");'), ['App\\strlen']);
});

test('symbols: a class used as a type is seen wherever a type is written, an attribute alone never fails the run', { skip: needsPhp }, () => {
  const forms = {
    nullable: 'function f(): ?Nope { }',
    'in-interface': 'interface I { function f(): Nope; }',
    union: 'function g(Nope|int $x) { }',
    'by-reference': 'function h(Nope &$x) { }',
    arrow: '$f = fn(): Nope => 1;',
    closure: '$a = 1; $f = function () use ($a): ?Nope { };',
    property: 'class C { public Nope|null $x; }',
  };
  for (const [name, code] of Object.entries(forms)) {
    const r = symbolsOf(`symbols-type-${name}`, { 'src/a.php': code });
    assert.deepEqual([r.code, r.json.definedNowhere.map((s) => [s.name, s.uses[0].how])], [1, [['Nope', 'type']]], name);
  }
  const plain = symbolsOf('symbols-type-none', { 'src/a.php': 'define("A", 1); $x = 2; $y = A | $x; $z = A & $x; function k(array $a = array(1, 2), $b = A) { }' });
  assert.equal(plain.code, 0);
  const attributes = symbolsOf('symbols-attributes', { 'src/a.php': 'class C implements \\Countable { #[\\ReturnTypeWillChange, Nope]\n public function count() { return 0; } }' });
  assert.equal(attributes.code, 0);
  assert.deepEqual(attributes.json.namedOnly.map((s) => s.name), ['Nope', 'ReturnTypeWillChange']);
});

test('symbols: a word a later version reserves is still a call under the earlier one, a class named for a callback counts, a letter with an accent keeps its case', { skip: needsPhp }, () => {
  const reserved = symbolsOf('symbols-reserved', { 'src/a.php': 'echo readonly(true); if (isset($a)) { $b = array(1); }' });
  assert.deepEqual([reserved.code, reserved.json.definedNowhere.map((s) => s.name)], [1, ['readonly']]);
  assert.ok(reserved.json.notChecked.length > 0);
  const compat = symbolProject('symbols-compat', { 'src/a.php': 'echo readonly(true);', 'core/compat/readonly.php': 'function readonly($a) {}' });
  assert.equal(run('symbol-check.mjs', [compat, ...bothEnds()]).code, 0);
  const unloaded = run('symbol-check.mjs', [compat, ...bothEnds(), '--coverage', coverageOf('compat', 'symbols-compat', [])]);
  assert.deepEqual([unloaded.code, unloaded.json.definedOnlyInUnloaded.map((s) => s.name)], [1, ['readonly']]);
  const callback = symbolProject('symbols-callback', { 'src/index.php': 'call_user_func(array(Boot::class, "run"));', 'src/boot.php': 'class Boot { static function run() {} }' });
  const named = run('symbol-check.mjs', [callback, ...bothEnds(), '--coverage', coverageOf('callback', 'symbols-callback', ['src/boot.php'])]);
  assert.deepEqual([named.code, named.json.definedOnlyInUnloaded.map((s) => [s.name, s.uses[0].how])], [1, [['Boot', 'name']]]);
  const accent = symbolsOf('symbols-accent', { 'src/a.php': 'class Été {}\nnew été();' });
  assert.deepEqual([accent.code, accent.json.definedNowhere.map((s) => s.name)], [1, ['été']]);
  const text = symbolsOf('symbols-in-text', { 'src/a.php': 'class C { public $prefix = "p"; function f($name) { return "$this->prefix$name"; } }\n$c = "C"; $c::f(1); $o = new ("C")();' });
  assert.deepEqual([text.code, text.json.dynamic.places], [0, 2]);
});

test('symbols: a coverage report that does not name every first-party file is refused, a first-party file also reached from outside stays first-party', { skip: needsPhp }, (t) => {
  const m = symbolProject('symbols-added', { 'src/index.php': 'compat_fn();', 'src/helpers.php': 'function helper() {}' });
  const report = coverageOf('added', 'symbols-added', []);
  assert.equal(run('symbol-check.mjs', [m, ...bothEnds(), '--coverage', report]).code, 1);
  put(join(work, 'symbols-added/src/compat.php'), '<?php\nfunction compat_fn() {}\n');
  const stale = run('symbol-check.mjs', [m, ...bothEnds(), '--coverage', report]);
  assert.equal(stale.code, 2);
  assert.match(stale.stderr, /src\/compat\.php/);
  const edited = symbolProject('symbols-edited', { 'src/index.php': 'strlen("a");' });
  const before = coverageOf('edited', 'symbols-edited', []);
  assert.equal(run('symbol-check.mjs', [edited, ...bothEnds(), '--coverage', before]).code, 0);
  const later = new Date(Date.now() + 60000);
  utimesSync(join(work, 'symbols-edited/src/index.php'), later, later);
  assert.equal(run('symbol-check.mjs', [edited, ...bothEnds(), '--coverage', before]).code, 2);
  const hook = symbolsOf('symbols-accessor', { 'src/a.php': 'class A { public string $x { set(string $v) { $this->x = $v; } } }\nfunction f() { return 1; }\nf();' });
  assert.deepEqual([hook.code, hook.json.definedNowhere], [0, []]);
  const linked = symbolProject('symbols-linked', { 'lib/shared/x.php': '$a = array(1); each($a);', 'src/main.php': 'strlen("a");' });
  try { symlinkSync(join(work, 'symbols-linked/lib/shared'), join(work, 'symbols-linked/src/shared'), 'junction'); } catch { return t.skip('this account cannot create a folder link'); }
  const r = run('symbol-check.mjs', [linked, ...bothEnds()]);
  assert.deepEqual([r.code, r.json.missing.map((s) => s.name)], [1, ['each']]);
});

test('symbols: a value PHP 8 refuses at an array or object parameter is named, the other calls there are listed, an array or an object as written is not', { skip: needsPhp }, () => {
  const place = (list) => list.map((e) => [e.function, e.parameter, e.places ?? e.line]);
  const files = {
    'src/a.php': 'namespace App;\nfunction keys(array $a) {}\n$f = count(...);\necho count($list), \\count([1, 2]), count(array(1)), count((array) $x), get_object_vars(new \\stdClass()), strlen($s), keys($z);\necho count((array) $x ?: false);\necho array_keys(array: $named), count([1][0]), get_object_vars(new \\stdClass()->x);\necho array_merge(...$all), implode(",", $parts), "{$o->count($q)}";',
    'src/strict.php': 'declare(strict_types=1);\necho count($list), implode(",", null);\necho count(new class implements \\IteratorAggregate, \\Countable { } ? $v : $v, 1), iterator_apply(new class implements \\IteratorAggregate, \\Countable { }, "cb");',
    'src/never.php': 'echo count($late);',
  };
  const m = symbolProject('symbols-arguments', files);
  const listed = run('symbol-check.mjs', [m, ...bothEnds(), '--coverage', coverageOf('arguments', 'symbols-arguments', ['src/never.php'])]);
  const strict = listed.json.strictArguments;
  assert.deepEqual([listed.code, strict.refused, strict.callsWithUnpackedArguments], [0, [], 1]);
  assert.deepEqual(place(strict.toExercise), [
    ['array_keys', '#1 $array', ['src/a.php:7']],
    ['count', '#1 $value', ['src/a.php:5', 'src/a.php:6', 'src/a.php:7', 'src/strict.php:3', 'src/strict.php:4']],
    ['get_object_vars', '#1 $object', ['src/a.php:7']],
    ['implode', '#2 $array', ['src/a.php:8', 'src/strict.php:3']],
  ]);
  assert.deepEqual(strict.toExercise[1].placesInFilesNeverLoaded, ['src/never.php:2']);
  const refused = symbolsOf('symbols-refused', { 'src/a.php': 'echo count("abc"), in_array($v, null), implode($parts, ","), get_object_vars([1]), implode(",", null);' });
  assert.equal(refused.code, 0);
  assert.deepEqual(refused.json.strictArguments.refused.map((e) => [e.function, e.parameter, e.given]), [
    ['count', '#1 $value', 'a literal scalar'], ['in_array', '#2 $haystack', 'null'], ['implode', '#2 $array', 'a literal scalar'], ['get_object_vars', '#1 $object', 'an array'],
  ]);
  assert.ok(refused.json.howToRead.strictArguments && refused.json.howToRead.refused);
  const member = symbolsOf('symbols-member', { 'src/a.php': 'class K { const IMPLEMENTS = 1; static function implements() {} }\n$x = [K::IMPLEMENTS, PHP_EOL];\necho in_array(K::IMPLEMENTS, $hay), array_search(K::implements(), $hay), count(new #[A] class implements \\Countable, \\IteratorAggregate { });' });
  assert.deepEqual([member.code, member.json.definedNowhere, place(member.json.strictArguments.toExercise)], [0, [], [['array_search', '#2 $haystack', ['src/a.php:4']], ['in_array', '#2 $haystack', ['src/a.php:4']]]]);
  const words = symbolsOf('symbols-words', { 'src/a.php': 'use Lib\\{Tool, function helper};\nclass Z { const V = 7; }\nclass Y { const NEW = "Z", USE = 1, LIMIT = 2; const TRAIT = 3; public $class = "Z"; static function new() {} function f($a) { return LIMIT_X ? $a : 0; } }\n$o = new Y; new Tool(); helper();\necho Y::NEW::V, $o->class::V, Y::USE;', 'vendor/tool.php': 'namespace Lib;\nclass Tool {}\nfunction helper() {}' });
  assert.deepEqual([words.code, words.json.definedNowhere, words.json.dynamic], [0, [], undefined]);
  const grammar = symbolsOf('symbols-grammar', {
    'src/a.php': 'class Foo {}\nclass H { const CONST = "c"; static function const() {} }\nfunction show($a, $b) {}\nshow(H::CONST, new Foo()); show(H::const(), new Foo);\n$list = [H::CONST, new Missing];\n$f = function () use ($list) { return new class { const USE = 1, LIMIT = 2; }; };',
    'src/enum.php': 'enum E { case USE; case INTERFACE; case NEW; public function f($a) { return LIMIT_X ? $a : 0; } }',
    'src/old.php': 'class Old { const A = 1; }\n$s = "abc"; echo $s{0}, Old::A, gone_fn();',
  });
  assert.deepEqual([grammar.code, grammar.json.definedNowhere.map((s) => s.name), grammar.json.dynamic, grammar.json.readWithoutGrammar], [1, ['gone_fn', 'Missing'], undefined, ['src/old.php']]);
  const numeric = symbolsOf('symbols-numeric', { 'src/a.php': 'const RATE = 2;\nfunction label($v) { return $v; }\n$p = number_format(12.5) . number_format((float) $p) . number_format($a + 1) . number_format(-$a) . number_format(RATE * PHP_INT_SIZE);\n$p .= number_format(intval($v)) . number_format(strlen($v)) . substr($s, $n) . round($lot["surface"]);\n$p .= number_format($prix) . number_format(label($v)) . number_format(min($list)) . number_format($v ?? 0) . htmlspecialchars($s, ENT_QUOTES | ENT_HTML5);' });
  assert.deepEqual([numeric.code, place(numeric.json.strictArguments.toExercise)], [0, [
    ['number_format', '#1 $num', ['src/a.php:6']],
    ['round', '#1 $num', ['src/a.php:5']],
    ['substr', '#2 $offset', ['src/a.php:5']],
  ]]);
  const old = run('symbol-check.mjs', [symbolProject('symbols-old', { 'src/a.php': 'echo count("abc");' }), '--php', floor.path, '--ini', 'none']);
  assert.ok(floor.id >= 80000 || old.json.strictArguments.unavailable);
});

test('symbols: a constant, a static method or a class constant only a part of the binaries provides is named; a polyfill, a class of the project, an attribute are not', { skip: needsPhp }, () => {
  const r = symbolsOf('symbols-members', {
    'src/a.php': 'namespace App;\nuse ReflectionProperty as P;\necho FILTER_FLAG_SCHEME_REQUIRED, \\DateTime::createFromInterface($d), P::IS_READONLY, E_ALL, \\DateTime::ATOM, MY_OWN, Mine::NOPE, Mine::nope(), POLYFILLED;\necho $ok ? E_USER_ERROR : FILTER_FLAG_HOST_REQUIRED;\nclass Mine { const Missing_Type X = null; }\n#[\\Attribute(\\Attribute::TARGET_CLASS)] class Marker {}\neval("return 1;");',
    'src/poly.php': 'if (!defined("POLYFILLED")) { define("POLYFILLED", 1); }\nconst FILTER_FLAG_SCHEME_REQUIRED_OLD = 1;',
  });
  assert.deepEqual(r.json.missing.map((s) => [s.name, s.kind, s.uses[0].line]), [
    ['DateTime::createFromInterface', 'static method', 4], ['FILTER_FLAG_HOST_REQUIRED', 'constant', 5], ['FILTER_FLAG_SCHEME_REQUIRED', 'constant', 4], ['ReflectionProperty::IS_READONLY', 'class constant', 4],
  ]);
  assert.deepEqual([r.json.definedNowhere.map((s) => s.name), r.json.namedOnly.map((s) => s.name), r.json.compiledAtRunTime], [['App\\Missing_Type'], ['Attribute'], [{ file: 'src/a.php', lines: [8] }]]);
  const words = symbolsOf('symbols-members-words', {
    'src/a.php': 'namespace App\\Sub;\nuse const FILTER_SANITIZE_MAGIC_QUOTES as FSMQ;\necho FSMQ, FILTER_VALIDATE_BOOL;\ngoto SHUT_RD;\nSHUT_RD:\n$s = b"id $a {$a[E_ALL]}"; echo INPUT_SESSION; switch ($a) { case FILTER_FLAG_HOST_REQUIRED; break; }\ntrait TB { function a() {} }\nclass C { use TB { TB::a as protected INPUT_SESSION; } }',
    'lib/poly.php': 'if (!\\defined("FILTER_VALIDATE_BOOL")) { \\define("FILTER_VALIDATE_BOOL", \\FILTER_VALIDATE_BOOLEAN); }',
  });
  assert.deepEqual(words.json.missing.map((s) => [s.name, s.uses[0].line]), [['FILTER_FLAG_HOST_REQUIRED', 7], ['FILTER_SANITIZE_MAGIC_QUOTES', 4], ['INPUT_SESSION', 7]]);
  const kept = symbolsOf('symbols-members-kept', { 'src/a.php': 'if (!defined("FILTER_FLAG_SCHEME_REQUIRED")) { define("FILTER_FLAG_SCHEME_REQUIRED", 0); }\necho FILTER_FLAG_SCHEME_REQUIRED, filter_flag_scheme_required;' });
  assert.deepEqual([kept.code, kept.json.missing], [0, []]);
});

test('symbols: a constant inside an attribute, behind namespace\\ or after a "#[" that PHP 7 reads as a comment is still crossed', { skip: needsPhp }, () => {
  const hidden = symbolsOf('symbols-attributes', {
    'src/a.php': '#[Attribute] class A { public function __construct($v) {} }\n#[A(INPUT_SESSION)] class B {}',
    'src/b.php': '#[todo: remove later\necho T_ENUM;',
    'src/c.php': '#[A("\necho T_NAME_QUALIFIED;\n#")] function f() {}',
    'src/d.php': 'echo namespace\\T_NAME_RELATIVE;',
    'src/e.php': 'namespace App;\necho namespace\\T_NULLSAFE_OBJECT_OPERATOR;',
  });
  assert.deepEqual(hidden.json.missing.map((s) => s.name), ['INPUT_SESSION', 'T_ENUM', 'T_NAME_QUALIFIED', 'T_NAME_RELATIVE']);
  // Under PHP 7 the attribute is a comment: what it holds is looked up by PHP 8 only, what its line defines does not exist.
  const lines = symbolsOf('symbols-attribute-lines', {
    'src/a.php': '#[Attribute] class Flag { public function __construct($v) {} }',
    'src/b.php': '#[Flag(T_ENUM)]\nfunction b1() { return 1; }\nclass B { #[Flag(ReflectionProperty::IS_READONLY)] public $p; }',
    'src/c.php': '#[A("\necho (real) T_NAME_FULLY_QUALIFIED;\n#")]\nfunction c1() {}',
    'src/d.php': '$d = \\Dom\\HTML_NO_DEFAULT_NS;',
  });
  assert.deepEqual(lines.json.missing.map((s) => s.name), ['Dom\\HTML_NO_DEFAULT_NS', 'T_NAME_FULLY_QUALIFIED']);
  assert.deepEqual(lines.json.definedOnlyFromPhp8.map((f) => [f.file, f.names]), [['src/a.php', ['Flag']]]);
  // A method or a class constant has no name to compare: its line is what the report gives.
  const members = symbolsOf('symbols-attribute-members', {
    'src/a.php': 'class C implements \\Countable {\n#[\\ReturnTypeWillChange] public function count() { return 0; }\n#[\\Deprecated] // kept for the old callers\nconst OLD = 1;\n}',
  });
  assert.deepEqual(members.json.definedOnlyFromPhp8, [{ file: 'src/a.php', lines: [3], names: [] }]);
  // A bracket inside a string, a second attribute, a comment after the attribute.
  const brackets = symbolsOf('symbols-attribute-brackets', {
    'src/a.php': "class C {\n#[A] #[B] public function m() { return 0; }\n#[A('[')] const X = 1;\n}",
    'src/b.php': "#[A] /* note */\nfunction f() {}\n#[A(']')]\nfunction g() {}\n#[A] #[B]\nfunction h() {}",
  });
  assert.deepEqual(brackets.json.definedOnlyFromPhp8, [{ file: 'src/a.php', lines: [3, 4], names: [] }]);
});

test('symbols: a binary older than 7.0, which has no grammar to ask, still tells what a "#[" line hides', { skip: needsPhp || (php5 ? false : 'needs a PHP 5 binary') }, () => {
  const m = symbolProject('symbols-attribute-php5', { 'src/a.php': '#[Attribute] class Flag {}\nnew Flag();' });
  const r = run('symbol-check.mjs', [m, '--php', php5.path, '--ini', 'none', '--php', target.path, '--ini', 'none']);
  assert.deepEqual(r.json.definedOnlyFromPhp8, [{ file: 'src/a.php', lines: [2], names: ['Flag'] }]);
  assert.equal(r.json.attributeLinesAlsoReadBy.includes('5.'), true);
  // What it reads inside an attribute written over several lines is not a use.
  const spread = symbolProject('symbols-attribute-php5-spread', { 'src/a.php': '#[Route(\nHome::class\n)]\nfunction h() {}\nh();' });
  const quiet = run('symbol-check.mjs', [spread, '--php', php5.path, '--ini', 'none', '--php', target.path, '--ini', 'none']);
  assert.deepEqual([quiet.code, quiet.json.definedNowhere ?? []], [0, []]);
});

test('symbols: with a coverage report, code outside the perimeter counts as loaded only when the run loaded it, a report of another root is refused', { skip: needsPhp }, () => {
  const files = { 'src/a.php': '$a = array(1); each($a);', 'vendor/stubs/standard.php': 'function each(&$a) {}' };
  const m = symbolProject('symbols-stubs', files);
  const never = run('symbol-check.mjs', [m, ...bothEnds(), '--coverage', coverageOf('stubs-never', 'symbols-stubs', [])]);
  assert.equal(never.code, 1);
  assert.deepEqual(never.json.definedOnlyInUnloaded.map((s) => [s.name, s.definedIn]), [['each', ['vendor/stubs/standard.php']]]);
  assert.equal(run('symbol-check.mjs', [m, ...bothEnds(), '--coverage', coverageOf('stubs-loaded', 'symbols-stubs', [], true, ['vendor/stubs/standard.php'])]).code, 0);
  assert.equal(run('symbol-check.mjs', [m, ...bothEnds(), '--coverage', coverageOf('stubs-foreign', 'symbols-clean', [])]).code, 2);
  assert.equal(run('symbol-check.mjs', [m, ...bothEnds(), '--coverage', coverageOf('stubs-renamed', 'symbols-stubs', ['src/old-name.php'])]).code, 2);
  // The same file named a second time through --defined-in is still the file the run never loaded.
  const again = symbolProject('symbols-twice', { 'src/a.php': 'late_fn();', 'src/late.php': 'function late_fn() {}' });
  const twice = run('symbol-check.mjs', [again, ...bothEnds(), '--defined-in', join(work, 'symbols-twice', 'src').toUpperCase(), '--coverage', coverageOf('twice', 'symbols-twice', ['src/late.php'])]);
  assert.deepEqual([twice.code, twice.json.definedOnlyInUnloaded.map((s) => s.name)], [1, ['late_fn']]);
});

test('guide: every page of each version crossed is saved, a section left unanswered or a version without guide fails', () => {
  const copy = join(work, 'manual');
  const section = (id, title, body) => `<div class="sect2" id="${id}"><h3 class="title">${title}</h3><p>${body}</p></div>`;
  put(join(copy, 'appendices.html'), ['74', '80', '81'].map((v) => `<a href="migration${v}.html">guide</a>`).join(''));
  put(join(copy, 'migration80.html'), '<a href="migration80.incompatible.html">a</a><a href="migration80.new-features.html">b</a>');
  put(join(copy, 'migration81.html'), '<a href="migration81.deprecated.html">a</a>');
  put(join(copy, 'migration80.incompatible.html'), `<div id="migration80.incompatible" class="sect1"><h2 class="title">Changes</h2>${section('migration80.incompatible.core', 'Core', 'a &amp; b')}${section('migration80.incompatible.zip', 'Zip', 'gone')}</div><div class="contribute">site</div>`);
  put(join(copy, 'migration80.new-features.html'), `<div class="sect1" id="migration80.new-features"><h2 class="title">New</h2><p>match</p></div>`);
  put(join(copy, 'migration81.deprecated.html'), `<div class="sect1" id="migration81.deprecated"><h2 class="title">Deprecated</h2><p>null to a string parameter</p></div>`);
  const out = join(work, 'guide');
  const fetched = run('guide.mjs', ['fetch', '--from', '7.4', '--to', '8.1', '--out', out, '--base', copy]);
  assert.deepEqual([fetched.code, fetched.json.sectionsToAnswer, fetched.json.versions.map((v) => v.version)], [0, 4, ['8.0', '8.1']]);
  assert.equal(readFileSync(join(out, '8.0', 'incompatible.txt'), 'utf8'), '## migration80.incompatible.core\nCore\na & b\n\n## migration80.incompatible.zip\nZip\ngone\n');
  const notes = (answers) => put(join(work, 'guide-notes.json'), JSON.stringify(answers));
  const partial = run('guide.mjs', ['check', join(out, 'guide.json'), notes({ 'migration80.incompatible.core': { occurrences: 2 }, 'migration81.deprecated': { notSearchable: 'types known at run time only' } })]);
  assert.deepEqual([partial.code, partial.json.unanswered.map((s) => s.id), partial.json.withOccurrences.length, partial.json.notSearchable.length], [1, ['migration80.incompatible.zip', 'migration80.new-features'], 1, 1]);
  assert.equal(run('guide.mjs', ['check', join(out, 'guide.json'), notes({ 'migration80.incompatible.core': { occurrences: 2 }, 'migration80.incompatible.zip': { occurrences: 0 }, 'migration80.new-features': { occurrences: 0 }, 'migration81.deprecated': { notSearchable: 'x' } })]).code, 0);
  const beyond = run('guide.mjs', ['fetch', '--from', '7.4', '--to', '8.2', '--out', join(work, 'guide-beyond'), '--base', copy]);
  assert.deepEqual([beyond.code, beyond.json.failed.length], [1, 1]);
  put(join(copy, 'migration81.html'), '<a href="migration81.deprecated.html">a</a><a href="migration81.incompatible.html">b</a>');
  assert.equal(run('guide.mjs', ['fetch', '--from', '7.4', '--to', '8.1', '--out', join(work, 'guide-hole'), '--base', copy]).code, 1);
  // A guide the manual does not list between two it lists, a version that is not one.
  const gap = run('guide.mjs', ['fetch', '--from', '7.2', '--to', '8.0', '--out', join(work, 'guide-gap'), '--base', copy]);
  assert.deepEqual([gap.code, gap.json.versions.map((v) => v.version), gap.json.failed.length], [1, ['7.4', '8.0'], 2]);
  for (const [from, to] of [['7', '8.0'], ['7.4', 'foo'], ['8.1', '8.0'], ['8.0', '8.0']]) assert.equal(run('guide.mjs', ['fetch', '--from', from, '--to', to, '--out', join(work, 'guide-bad'), '--base', copy]).code, 2);
});

test('guide: a section the manual leaves without an identifier, or with the one of another page, is its own section', () => {
  const copy = join(work, 'manual-anonymous');
  put(join(copy, 'appendices.html'), '<a href="migration83.html">a</a><a href="migration84.html">b</a>');
  put(join(copy, 'migration84.html'), '<a href="migration84.deprecated.html">a</a>');
  put(join(copy, 'migration84.deprecated.html'), '<div class="sect1" id="migration84.deprecated"><h2 class="title">Deprecated</h2>'
    + '<div class="sect2" id="migration84.deprecated.core"><h3 class="title">Core</h3><p>first</p></div>'
    + '<div class="sect2"><h3 class="title">Curl</h3><p>second</p></div>'
    + '<div class="sect2" id="migration83.deprecated.date"><h3 class="title">Date</h3><p>third</p></div></div>');
  const out = join(work, 'guide-anonymous');
  const fetched = run('guide.mjs', ['fetch', '--from', '8.3', '--to', '8.4', '--out', out, '--base', copy]);
  assert.deepEqual([fetched.code, fetched.json.sectionsToAnswer], [0, 3]);
  const notes = put(join(work, 'guide-anonymous-notes.json'), JSON.stringify({ 'migration84.deprecated.core': { occurrences: 0 } }));
  const checked = run('guide.mjs', ['check', join(out, 'guide.json'), notes]);
  assert.deepEqual([checked.code, checked.json.unanswered.map((s) => [s.id, s.title])], [1, [['migration84.deprecated#3', 'Curl'], ['migration84.deprecated#4', 'Date']]]);
});

test('configuration: the startup warnings of a server file reach neither its log nor the output of a step', { skip: needsPhp }, () => {
  const log = join(work, 'server.log').replace(/\\/g, '/');
  const ini = (name) => put(join(work, `${name}.ini`), `extension=mpv_no_such_extension\ndisplay_startup_errors=Off\nlog_errors=On\nerror_log="${log}"\n`);
  const steps = put(join(work, 'quiet.json'), JSON.stringify([{ id: 'calc', code: 'echo "sum=", 1 + 2;', expect: { outcome: 0, contains: 'sum=3' } }]));
  const r = run('run-cli.mjs', [steps, join(work, 'quiet'), '--php', floor.path, '--ini', ini('floor'), '--php', target.path, '--ini', ini('target')]);
  assert.deepEqual(r.json.passes.map((p) => readFileSync(join(p.dir, 'calc/stderr.txt'), 'utf8')), ['', '']);
  assert.deepEqual(run('compare-runs.mjs', r.json.passes.map((p) => p.dir)).json.identical, ['calc']);
  run('config-diff.mjs', [floor.path, ini('floor'), target.path, ini('target')]);
  run('symbol-check.mjs', [symbolProject('symbols-quiet', { 'src/a.php': 'strlen("a");' }), '--php', floor.path, '--ini', ini('floor'), '--php', target.path, '--ini', ini('target')]);
  assert.equal(existsSync(log), false);
});

test('steps: words that only resemble a fatal error of PHP do not fail a step', { skip: needsPhp }, () => {
  const steps = put(join(work, 'resemble.json'), JSON.stringify([
    { id: 'plural', code: 'echo "Parse errors: 0, rows: 12\\nFatal errors: 0 | Warnings: 2";', expect: { outcome: 0, contains: 'rows' } },
    { id: 'as-data', code: 'echo json_encode(array(array("level" => "Fatal error", "n" => 0)));', expect: { outcome: 0, contains: 'level' } },
  ]));
  assert.deepEqual(run('run-cli.mjs', [steps, join(work, 'resemble'), '--php', target.path, '--ini', 'none']).json.passes[0].failed, []);
});

test('symbols: the files a run loaded are known without a coverage driver, and name what only an unloaded file defines', { skip: needsPhp }, () => {
  const m = symbolProject('symbols-run', {
    'src/index.php': 'require __DIR__ . "/menu.php";\necho "shown";\nif (isset($argv[1])) { new Mobile_Walker(); }',
    'src/menu.php': 'function menu() {}',
    'src/walkers/_libs/mobile.php': 'class Mobile_Walker {}',
  });
  const root = join(work, 'symbols-run');
  const bench = dir('symbols-bench');
  cpSync(join(scripts, 'coverage-prepend.php'), join(bench, 'coverage-prepend.php'));
  const steps = put(join(work, 'symbols-run-steps.json'), JSON.stringify([{ id: 'page', file: join(root, 'src/index.php'), expect: { outcome: 0, contains: 'shown' } }]));
  run('run-cli.mjs', [steps, join(work, 'symbols-run-pass'), '--php', target.path, '--ini', 'none', '--define', `auto_prepend_file=${join(bench, 'coverage-prepend.php')}`]);
  const covered = run('coverage-report.mjs', [m, join(bench, 'coverage')]);
  assert.equal(covered.code, 2);
  assert.deepEqual(covered.json.neverLoaded, ['src/walkers/_libs/mobile.php']);
  assert.deepEqual(covered.json.loadedLinesUnmeasured, ['src/index.php', 'src/menu.php']);
  assert.deepEqual(Object.keys(covered.json.howToRead), ['neverLoaded', 'loadedLinesUnmeasured']);
  const r = run('symbol-check.mjs', [m, ...bothEnds(), '--coverage', put(join(work, 'symbols-run-coverage.json'), JSON.stringify(covered.json))]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.json.definedOnlyInUnloaded.map((s) => [s.name, s.uses[0].file]), [['Mobile_Walker', 'src/index.php']]);
});

test('symbols: code living outside the root is read where it is named, a binary that cannot run or a name built at run time is said', { skip: needsPhp }, () => {
  const m = symbolProject('symbols-outside', { 'src/a.php': 'host_function(); $f = "strlen"; $f("a"); new $class();' });
  const host = dir('symbols-host');
  put(join(host, 'api.php'), '<?php\nfunction host_function() {}\n');
  const alone = run('symbol-check.mjs', [m, ...bothEnds()]);
  assert.equal(alone.code, 1);
  assert.deepEqual(alone.json.definedNowhere.map((s) => s.name), ['host_function']);
  assert.equal(alone.json.dynamic.places, 2);
  const withHost = run('symbol-check.mjs', [m, ...bothEnds(), '--defined-in', host]);
  assert.equal(withHost.code, 0);
  assert.equal(run('symbol-check.mjs', [m, ...bothEnds(), '--php', '7.4', '--ini', 'none', '--defined-in', host]).code, 1);
  assert.equal(run('symbol-check.mjs', [m, '--php', '7.4', '--ini', 'none']).code, 2);
});

test('masks: what lowers, cuts, moves or takes over the reports is located; a level raised, a comment, a method, third-party code are not', { skip: needsPhp }, () => {
  const root = dir('masks');
  put(join(root, 'src/masks.php'), [
    '<?php',
    'error_reporting(0);',
    "ini_set('error_reporting', 'E_ALL');",
    'error_reporting(E_ALL & ~E_NOTICE);',
    'error_reporting(null);',
    "@ini_set('log_errors', $on);",
    "ini_set('error_log', '/tmp/elsewhere.log');",
    'set_error_handler(function () { return true; });',
    "ini_set('display_errors', '1');",
  ].join('\n'));
  put(join(root, 'src/plain.php'), [
    '<?php',
    '// error_reporting(0);',
    'error_reporting(E_ALL); error_reporting(-1); error_reporting(E_ALL | E_USER_NOTICE); $level = error_reporting();',
    "ini_set('display_errors', 0); ini_set('log_errors', '1'); set_error_handler(null);",
    "$tool->error_reporting(0); echo 'error_reporting(0)';",
    'class Tool { function error_reporting($level) {} }',
  ].join('\n'));
  put(join(root, 'lib/third.php'), '<?php\nerror_reporting(0);\n');
  put(join(root, '.htaccess'), 'php_value error_reporting E_ALL\nphp_flag display_errors off\n');
  put(join(root, 'lib/.user.ini'), 'log_errors = off\n');
  const m = manifest('masks', root);
  for (const binary of [floor, target]) {
    const r = run('error-masks.mjs', [m, '--php', binary.path]);
    assert.equal(r.code, 1);
    assert.deepEqual(r.json.masks.filter((e) => e.file === 'src/masks.php').map((e) => [e.line, e.kind]), [[2, 'level'], [3, 'level'], [4, 'level'], [5, 'level'], [6, 'log'], [7, 'logMoved'], [8, 'handler']]);
    assert.deepEqual(r.json.masks.find((e) => e.line === 4).hides, ['E_NOTICE']);
    assert.deepEqual(r.json.masks.filter((e) => e.file !== 'src/masks.php').map((e) => [e.file, e.hides]), [['.htaccess', 'everything']]);
    assert.deepEqual(r.json.displays.map((e) => [e.file, e.line]), [['src/masks.php', 9]]);
    assert.deepEqual(r.json.silenced, [{ file: 'src/masks.php', lines: [6] }]);
    assert.deepEqual(r.json.outsidePerimeter.map((e) => e.file).sort(), ['lib/.user.ini', 'lib/third.php']);
  }
  rmSync(join(root, 'src/masks.php'));
  rmSync(join(root, '.htaccess'));
  assert.equal(run('error-masks.mjs', [m, '--php', target.path]).code, 0);
});

/** Runs a file under a binary with the recorder loaded; the folder it wrote and what it printed. */
const record = (name, binary, file, args = []) => {
  const bench = dir(`record-${name}`);
  cpSync(join(scripts, 'coverage-prepend.php'), join(bench, 'coverage-prepend.php'));
  const r = spawnSync(binary.path, ['-n', '-d', 'display_errors=0', '-d', 'log_errors=0', '-d', `auto_prepend_file="${join(bench, 'coverage-prepend.php')}"`, file, ...args], { encoding: 'utf8' });
  return { folder: join(bench, 'coverage'), out: r.stdout + r.stderr };
};

test('recorder: what a project hides is read at both ends, "@" apart, an address without its key; the output is unchanged', { skip: needsPhp }, () => {
  const root = dir('recorded');
  const file = put(join(root, 'src/page.php'), [
    '<?php',
    '$a = array();',
    'echo @$a["silenced"];',
    'error_reporting(0);',
    'echo $a["hidden"], "shown";',
    "file_get_contents('http://user:word@127.0.0.1:1/api?key=SECRET');",
  ].join('\n'));
  const m = manifest('recorded', root);
  for (const [name, binary] of [['floor', floor], ['target', target]]) {
    const { folder, out } = record(name, binary, file);
    assert.equal(out, 'shown');
    const r = run('log-diagnostics.mjs', [m, folder, '--baseline', 'none']);
    assert.equal(r.code, 1);
    assert.deepEqual(r.json.groups.firstParty.map((d) => [d.line, d.masked]), [[5, true], [6, true]]);
    assert.deepEqual(r.json.groups.silenced.map((d) => d.line), [3]);
    assert.deepEqual(r.json.recorded.levelAtEnd, { 0: 1 });
    assert.doesNotMatch(readFileSync(join(folder, readdirSync(folder)[0]), 'utf8'), /SECRET|word@/);
  }
});

test('recorder: a silence is proven by a run that loaded the perimeter, not by an empty folder, a run cut short or a handler of the project', { skip: needsPhp }, () => {
  const root = dir('silence');
  const m = manifest('silence', root);
  const judge = (folder) => run('log-diagnostics.mjs', [m, folder, '--baseline', 'none']);
  const clean = put(join(root, 'src/clean.php'), '<?php\nerror_reporting(0);\necho "clean";\n');
  assert.equal(judge(record('clean', target, clean).folder).code, 0);
  assert.equal(judge(dir('record-none')).code, 1);
  assert.equal(judge(record('outside', target, put(join(root, 'lib/other.php'), '<?php\n')).folder).code, 1);
  const cut = record('cut', target, clean).folder;
  put(join(cut, '1-2.started'), '');
  assert.equal(judge(cut).code, 1);
  for (const [name, binary] of [['floor', floor], ['target', target]]) {
    const buffered = put(join(root, 'src/buffered.php'), '<?php\nerror_reporting(0);\nob_start(function ($b) { $x = $undefined; return $b; });\necho "a";\n');
    assert.equal(judge(record(`buffered-${name}`, binary, buffered).folder).code, 1, 'a message of an output buffer flushed at the end');
    const emptied = put(join(root, 'src/emptied.php'), "<?php\nini_set('error_reporting', '');\necho $undefined;\n");
    assert.equal(judge(record(`emptied-${name}`, binary, emptied).folder).json.groups.firstParty[0].masked, true, 'a level emptied is not the @ operator');
  }
  const late = judge(record('late', target, put(join(root, 'src/late.php'), '<?php\nerror_reporting(0);\nregister_shutdown_function(function () { undefined_one(); });\n')).folder);
  assert.equal(late.code, 1, 'an error in a shutdown function of the project ends the run before the recorder sees it');
  assert.equal(late.json.recorded.neverEnded, 1);
  const taken = judge(record('taken', target, put(join(root, 'src/taken.php'), '<?php\nset_error_handler(function () { return true; });\n$a = array();\necho $a["lost"];\n')).folder);
  assert.equal(taken.code, 1);
  assert.equal(taken.json.recorded.handlerReplaced, 1);
});

test('recorder: a warning of the floor says which argument of its line stops the target, and the target stops there', { skip: needsPhp }, () => {
  const site = join(here, '../evals/fixture/e8/site');
  const m = put(join(work, 'e8.json'), JSON.stringify({ root: site, firstParty: ['index.php', 'inc', 'bin'] }));
  const symbols = put(join(work, 'e8-symbols.json'), JSON.stringify(run('symbol-check.mjs', [m, ...bothEnds()]).json));
  const args = [join(site, 'data/feed-empty.json')];
  const atFloor = run('log-diagnostics.mjs', [m, record('e8-floor', floor, join(site, 'bin/import.php'), args).folder, '--symbols', symbols]);
  assert.equal(atFloor.code, 0);
  assert.ok(atFloor.json.groups.firstParty.every((d) => d.line === 7 && d.strictArguments[0].startsWith('array_reverse()')));
  const atTarget = run('log-diagnostics.mjs', [m, record('e8-target', target, join(site, 'bin/import.php'), args).folder, '--baseline', put(join(work, 'e8-floor.json'), JSON.stringify(atFloor.json))]);
  assert.deepEqual(atTarget.json.groups.firstParty.filter((d) => d.severityRaised).map((d) => d.line), [7]);
});

test('recorder: a served page that hides its errors is read too', { skip: needsPhp }, async () => {
  const root = dir('served');
  put(join(root, 'src/index.php'), '<?php\nerror_reporting(0);\necho strpos($_GET["q"], "a") === false ? "no" : "yes";\n');
  const bench = dir('record-served');
  cpSync(join(scripts, 'coverage-prepend.php'), join(bench, 'coverage-prepend.php'));
  const server = await serve(target.path, join(work, 'sessions-served'), join(root, 'src'), ['-d', `auto_prepend_file="${join(bench, 'coverage-prepend.php')}"`]);
  try { await fetch(`${server.base}/index.php?q[]=x`); } finally { server.stop(); }
  const r = run('log-diagnostics.mjs', [manifest('served', root), join(bench, 'coverage'), '--baseline', 'none']);
  assert.ok(r.json.groups.firstParty.some((d) => d.level === 'Fatal error' && d.line === 3 && /array given/.test(d.message)));
});

test('lint: a code file that prints bytes outside its tags is named, a template or one last line break is not', { skip: needsPhp }, () => {
  const root = dir('bytes');
  put(join(root, 'src/mark.php'), '﻿<?php\n');
  put(join(root, 'src/before.php'), '\n<?php\n$a = 1;\n');
  put(join(root, 'src/after.php'), '<?php\n$a = 1;\n?>\n\n');
  put(join(root, 'src/fine.php'), '<?php\n$a = 1;\n?>\n');
  put(join(root, 'src/template.php'), '<?php $a = 1; ?>\n\n<p><?= $a ?></p>\n\n');
  const r = run('lint-matrix.mjs', [manifest('bytes', root), '--php', target.path]);
  assert.equal(r.code, 0);
  assert.deepEqual(r.json.bytesOutsidePhp.sort(), ['src/after.php', 'src/before.php', 'src/mark.php']);
});

/** A work folder whose plan has every step done; the proofs are written as finish() writes them, on the code as it is. */
async function worked(name) {
  const { perimeterState, loadManifest } = await import(pathToFileURL(join(scripts, 'lib.mjs')).href);
  const root = dir(`${name}-root`);
  put(join(root, 'src/a.php'), '<?php\n');
  put(join(root, 'src/b.php'), '<?php\n');
  const folder = dir(`${name}-work`);
  const m = put(join(folder, 'manifest.json'), JSON.stringify({ root, firstParty: ['src'], floor: '7.4', target: '8.5' }));
  const check = (...more) => run('check-steps.mjs', [folder, ...more]);
  const first = check();
  const ids = first.json.missing.map((s) => s.id);
  const commands = { scope: 'fingerprint snapshot', masks: 'error-masks', start: 'run-cli', blockers: 'config-diff', syntax: 'lint-matrix', symbols: 'symbol-check', guide: 'guide check', messages: 'log-diagnostics', coverage: 'coverage-report', unmasked: 'error-masks', 'syntax-after': 'lint-matrix', 'messages-after': 'log-diagnostics', 'same-result': 'compare-runs', outside: 'fingerprint verify' };
  const prove = (id, change = {}) => put(join(folder, `${id}.json`), JSON.stringify({ proof: { command: commands[id], options: ['--baseline'], exit: 0, perimeter: perimeterState(loadManifest(m)).print, inputs: [{ versions: ['7.4.16', '8.5.12'], perimeterChangedSince: false }], ...change } }));
  const plan = Object.fromEntries(ids.map((id) => [id, commands[id] ? `- [x] ${id} : ${id}.json` : `- [x] ${id} : fait, sans écart`]));
  for (const id of Object.keys(commands)) prove(id);
  const write = (change = {}) => put(join(folder, 'plan.md'), Object.values({ ...plan, ...change }).join('\n'));
  write();
  return { root, folder, first, ids, check, prove, write };
}

test('steps of the plan: all open at first, all proven at the end, and the plan of SKILL.md names the same ones', async () => {
  const { first, ids, check } = await worked('plan-full');
  assert.equal(first.code, 1);
  const listed = [...readFileSync(join(here, '../SKILL.md'), 'utf8').matchAll(/^- (\d) `([\w-]+)`/gm)].map((l) => [Number(l[1]), l[2]]);
  assert.deepEqual(listed, first.json.missing.map((s) => [s.step, s.id]));
  const full = check();
  assert.equal(full.code, 0);
  assert.equal(full.json.done.length, ids.length);
});

test('steps of the plan: one missing, failed, accepted, left out with and without a reason', async () => {
  const { check, prove, write } = await worked('plan-partial');
  const judged = (list, change, ...more) => { write(change); const r = check(...more); return [r.code, r.json[list].map((s) => s.id)]; };
  assert.deepEqual(judged('missing', { masks: '' }), [1, ['masks']]);
  assert.deepEqual(judged('missing', { tasks: '- [ ] tasks : ' }), [1, ['tasks']]);
  assert.deepEqual(judged('missing', { deploy: '- [ ] deploy : ' }, '--until', '5'), [0, []]);
  assert.deepEqual(judged('skipped', { coverage: '- [-] coverage : aucune extension de couverture ici' }), [0, ['coverage']]);
  assert.deepEqual(judged('failed', { coverage: '- [-] coverage : ' }), [1, ['coverage']]);
  assert.deepEqual(judged('failed', { tests: '- [x] tests : ' }), [1, ['tests']]);
  assert.deepEqual(judged('failed', { guide: '- [x] guide : symbols.json' }), [1, ['guide']], 'the report of another script');
  assert.deepEqual(judged('failed', { guide: '- [x] guide : absent.json' }), [1, ['guide']]);
  prove('messages-after', { options: [] });
  assert.deepEqual(judged('failed', {}), [1, ['messages-after']], 'the mode that never fails');
  prove('messages-after');
  assert.deepEqual(judged('missing', { again: '- [ ] tests : to run again' }), [1, ['tests']]);
  prove('start', { inputs: [] });
  assert.deepEqual(judged('failed', {}), [1, ['start']], 'no binary ran');
  prove('start');
  prove('syntax', { exit: 1 });
  assert.deepEqual(judged('failed', {}), [0, []], 'a diagnosis that finds something did its work');
  prove('syntax-after', { exit: 1 });
  assert.deepEqual(judged('failed', {}), [1, ['syntax-after']]);
  assert.deepEqual(judged('accepted', { 'syntax-after': '- [x] syntax-after : syntax-after.json | lue : gabarit servi par un autre langage' }), [0, ['syntax-after']]);
  prove('syntax-after', { inputs: [{ versions: ['8.5.12'], perimeterChangedSince: false }] });
  assert.deepEqual(judged('failed', {}), [1, ['syntax-after']], 'one end only');
});

test('steps of the plan: a proof older than the code is out of date, a report made now from an old pass too', { skip: needsPhp }, async () => {
  const { root, folder, check, prove } = await worked('plan-old');
  rmSync(join(root, 'src/b.php'));
  const stale = check();
  assert.equal(stale.code, 1);
  assert.deepEqual(stale.json.outOfDate.map((s) => s.id), ['unmasked', 'syntax-after', 'messages-after', 'same-result', 'outside'], 'the diagnosis made before the fixes still stands');
  const ends = put(join(folder, 'manifest.json'), JSON.stringify({ root, firstParty: ['src'], floor: floor.version, target: target.version }));
  assert.ok(ends);
  for (const id of ['syntax', 'symbols', 'messages', 'unmasked', 'messages-after', 'outside']) prove(id, { inputs: [{ versions: [floor.version, target.version], perimeterChangedSince: false }] });
  run('lint-matrix.mjs', [join(folder, 'manifest.json'), '--php', floor.path, '--php', target.path, '--proof', join(folder, 'syntax-after.json')]);
  const steps = put(join(folder, 'steps.json'), JSON.stringify([{ id: 'a', file: join(root, 'src/a.php'), expect: { outcome: 0 } }]));
  const passes = () => { run('run-cli.mjs', [steps, join(folder, 'pass'), ...bothEnds(), '--proof', join(folder, 'start.json')]); };
  const compare = () => { run('compare-runs.mjs', [join(folder, 'pass', floor.version), join(folder, 'pass', target.version), '--proof', join(folder, 'same-result.json')]); return check().json; };
  passes();
  assert.deepEqual([compare().outOfDate, check().code], [[], 0]);
  put(join(root, 'src/c.php'), '<?php\n');
  passes();
  rmSync(join(root, 'src/c.php'));
  assert.ok(compare().outOfDate.some((s) => s.id === 'same-result' && /older than the last change/.test(s.why)));
});
