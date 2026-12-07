import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const toPosix = (p) => p.replace(/\\/g, '/');
const trimSlashesEnd = (p) => p.replace(/\/+$/, '');
const trimSlashes = (p) => toPosix(p).replace(/^\.?\/+|\/+$/g, '');

let manifestRead = null;
export function loadManifest(file) {
  manifestRead ??= file;
  const m = JSON.parse(readFileSync(file, 'utf8'));
  for (const key of ['root', 'firstParty']) {
    if (!m[key] || !m[key].length) throw new Error(`manifest: "${key}" is required`);
  }
  const root = toPosix(resolve(m.root));
  const firstParty = m.firstParty.map(declaredPath);
  const exclude = (m.exclude ?? []).map(declaredPath);
  const sources = (m.sources ?? []).map(declaredPath);
  // A mistyped path would otherwise match no file and read as a clean result.
  const notSource = (m.notSource ?? []).map(declaredPath);
  for (const p of [...firstParty, ...exclude, ...sources, ...notSource]) {
    if (!existsSync(join(root, p))) throw new Error(`manifest: "${p}" does not exist under ${root}`);
  }
  // "sources" says what a file is, not where the perimeter goes: outside it, the script would be read by no tool.
  for (const p of sources) {
    if (!under(p, firstParty) || under(p, exclude)) throw new Error(`manifest: source "${p}" is not under a first-party path`);
  }
  return {
    ...m,
    root,
    firstParty,
    exclude,
    extensions: (m.extensions ?? ['php']).map(declaredExtension),
    sources,
    notSource,
    skip: (m.skip ?? ['.git']).map(trimSlashes),
  };
}

/** ".inc" and "INC" both name the extension "inc": written otherwise it would match no file, in silence. */
function declaredExtension(e) {
  const t = String(e).replace(/^\./, '').toLowerCase();
  if (!/^[a-z0-9]+$/.test(t)) throw new Error(`manifest: extension "${e}" is not a file extension; a script without one is listed in "sources"`);
  return t;
}
/** "." and "" both name the root itself. */
const declaredPath = (p) => { const t = trimSlashes(p); return t === '.' ? '' : t; };
// Only Linux tells "Src" from "src": elsewhere a path declared in another case names the same folder.
const fold = process.platform === 'linux' ? (s) => s : (s) => s.toLowerCase();

export function under(rel, paths) {
  const r = fold(rel);
  return paths.some((p) => { const q = fold(p); return q === '' || r === q || r.startsWith(q + '/'); });
}

export const phpLevels = 'Deprecated|Warning|Notice|Strict Standards|Parse error|Fatal error|Recoverable fatal error|Catchable fatal error|Unknown error';

/** A path is first-party when it sits under a declared path and under none of the embedded third-party ones. */
export const isFirstParty = (m, rel) => under(rel, m.firstParty) && !under(rel, m.exclude);

/** A file PHP interprets: by its extension, or named in "sources" (a script without extension). */
export function isSource(m, rel) {
  const name = rel.split('/').pop();
  return (name.includes('.') && m.extensions.includes(name.split('.').pop().toLowerCase())) || under(rel, m.sources);
}

/** First-party files that hold PHP code and that neither "extensions" nor "sources" declares: no tool would read them.
 *  Any opening tag counts, short ones included (a server may allow them), wherever it is in the file; a file with a
 *  zero byte at its start is not text. "notSource" names the files that only quote PHP (documentation). */
// A long or echo tag, or a short tag followed by what PHP code starts with: a space, a variable, a call, a statement.
// A processing instruction of another language (<?xml, <?xpacket) and the same signs inside a script are not.
const phpOpening = /<\?(?:php\b|=|[\s$]|[a-z_]\w*\s*[(;:]|(?:echo|print|include|require|return|else|endif|endforeach|endwhile|endfor|endswitch)\b)/i;
export function undeclaredPhp(m, rels) {
  const head = Buffer.alloc(512);
  return rels.filter((rel) => {
    if (!isFirstParty(m, rel) || isSource(m, rel) || under(rel, m.notSource)) return false;
    const abs = join(m.root, rel);
    const fd = openSync(abs, 'r');
    try { if (head.subarray(0, readSync(fd, head, 0, head.length, 0)).includes(0)) return false; } finally { closeSync(fd); }
    return phpOpening.test(readFileSync(abs, 'latin1'));
  });
}

/** What a path is, null when it cannot be read (missing, or a system alias that refuses to be examined). */
export function statOrNull(path) {
  try { return statSync(path); } catch { return null; }
}

/** Links are followed (a linked folder is code PHP runs); a link back to one of its own ancestors is not. */
export function* walk(m, dir = '', ancestors = []) {
  const real = realpathSync(join(m.root, dir));
  if (ancestors.includes(real)) return;
  for (const entry of readdirSync(join(m.root, dir), { withFileTypes: true })) {
    const rel = dir ? `${dir}/${entry.name}` : entry.name;
    if (under(rel, m.skip)) continue;
    const kind = entry.isSymbolicLink() ? statOrNull(join(m.root, rel)) : entry;
    if (kind?.isDirectory()) yield* walk(m, rel, [...ancestors, real]);
    else if (kind?.isFile()) yield rel;
  }
}

const prefixes = new WeakMap();
/** Every absolute prefix PHP may report for a file of the project: the root, its real path, and the real path of
 *  each linked folder of the perimeter (PHP reports where a linked file really is). */
function reportedPrefixes(m) {
  if (prefixes.has(m)) return prefixes.get(m);
  const found = [[m.root, '']];
  prefixes.set(m, found);
  if (!existsSync(m.root)) return found;
  const real = (rel) => toPosix(realpathSync.native(join(m.root, rel)));
  const realRoot = real('');
  if (realRoot.toLowerCase() !== m.root.toLowerCase()) found.push([realRoot, '']);
  const visit = (dir, ancestors) => {
    const here = real(dir);
    if (ancestors.includes(here)) return;
    for (const entry of readdirSync(join(m.root, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${entry.name}` : entry.name;
      if (under(rel, m.skip)) continue;
      const linked = entry.isSymbolicLink() && statOrNull(join(m.root, rel))?.isDirectory();
      if (linked) found.push([real(rel), rel]);
      else if (entry.isSymbolicLink() && statOrNull(join(m.root, rel))?.isFile()) found.push([real(rel), rel]);
      if (linked || entry.isDirectory()) visit(rel, [...ancestors, here]);
    }
  };
  for (const p of m.firstParty) {
    if (!statOrNull(join(m.root, p))?.isDirectory()) continue;
    if (p && real(p).toLowerCase() !== `${realRoot}/${p}`.toLowerCase()) found.push([real(p), p]);
    visit(p, []);
  }
  return found;
}

/** Path from a PHP message as a project-relative posix path, null when outside the project.
 *  A file reached through a link has several: it is first-party as soon as one of them is. */
export function relativeToRoot(m, file) {
  const names = namesUnderRoot(m, toPosix(file));
  // PHP may report another spelling of the same file (a short Windows name): its real path is tried when it exists here.
  if (!names.length && existsSync(file)) names.push(...namesUnderRoot(m, toPosix(realpathSync.native(file))));
  return names.find((rel) => isFirstParty(m, rel)) ?? names[0] ?? null;
}

function namesUnderRoot(m, abs) {
  const names = [];
  for (const [prefix, rel] of reportedPrefixes(m)) {
    // A linked file is reported as its target, whole.
    if (rel && abs.toLowerCase() === prefix.toLowerCase()) { names.push(rel); continue; }
    if (!abs.toLowerCase().startsWith(`${prefix.toLowerCase()}/`)) continue;
    const rest = abs.slice(prefix.length + 1);
    names.push(rel ? `${rel}/${rest}` : rest);
  }
  return names;
}

export function parseArgs(argv, multi = []) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { args._.push(argv[i]); continue; }
    const key = argv[i].slice(2);
    const value = argv[++i];
    if (multi.includes(key)) (args[key] ??= []).push(value);
    else args[key] = value;
  }
  return args;
}

export async function pool(items, size, worker) {
  if (!(size >= 1)) throw new Error(`pool: ${size} workers would run nothing`);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) await worker(items[next++]);
  }));
}

/** Same manifest with the root the run was made from (copy, container, link), for paths read in a log or a coverage file. */
export const withRunRoot = (m, runRoot) => (runRoot ? { ...m, root: trimSlashesEnd(toPosix(runRoot)) } : m);

/** Same file, whatever the spelling: short Windows names, case, links. A missing file is the same as nothing. */
export function sameFile(a, b) {
  try {
    if (realpathSync.native(a).toLowerCase() === realpathSync.native(b).toLowerCase()) return true;
    // Two names of one file (hard links) have two real paths and one identity.
    const [x, y] = [statSync(a, { bigint: true }), statSync(b, { bigint: true })];
    return x.ino !== 0n && x.ino === y.ino && x.dev === y.dev;
  } catch { return false; }
}

/** A `key=value` for PHP's -d: the value is quoted, PHP reads a bare ~ or a bare word as an expression. */
export const iniDefine = (pair) => pair.replace(/^([^=]+)=(?!")(.*)$/s, '$1="$2"');

/** encoding 'buffer' keeps what PHP wrote byte for byte: decoded as text, two different bytes can become the same sign.
 *  `reason` says why a run failed. It is kept apart from what PHP wrote, which two versions must be able to share. */
export function execPhp(binary, argv, { timeout = 60000, cwd, env, input = '', encoding = 'utf8' } = {}) {
  return new Promise((done) => {
    const reason = (error) => {
      if (String(error.code).startsWith('ERR_')) return `was cut short (${error.code})`;
      if (error.killed) return `was stopped after the time limit of ${timeout} ms`;
      if (typeof error.code === 'number') return `exited with code ${error.code} and wrote nothing`;
      return `cannot be run (${error.code}): give the path of a PHP binary, php-binaries.mjs lists them`;
    };
    const failure = (error, stdout, stderr) => done({ failed: true, code: typeof error.code === 'number' ? error.code : null, stdout, stderr, reason: reason(error) });
    let child;
    try {
      child = execFile(binary, argv, { encoding, timeout, cwd, env, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
        if (error) failure(error, stdout, stderr);
        else done({ failed: false, code: 0, stdout, stderr });
      });
    } catch (error) {
      // A file that is not a program is refused before any process exists.
      failure(error, encoding === 'buffer' ? Buffer.alloc(0) : '', encoding === 'buffer' ? Buffer.alloc(0) : '');
      return;
    }
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

/** For every run that loads a configuration file: its log is the server's, and PHP writes its startup warnings there
 *  whatever log_errors says. They go nowhere instead: an empty value would send them to the output of the run.
 *  "NUL" by its plain name, the device path Node gives is refused by recent PHP versions. */
export const discardLog = ['-d', `error_log=${process.platform === 'win32' ? 'NUL' : '/dev/null'}`];

/** Why a failed run of a binary gave nothing usable: what PHP said, else the reason, which is never empty. */
export const whyFailed = (run, binary) => String(run.stderr || run.stdout).trim().split(/\r?\n/)[0] || (run.reason ? `"${binary}" ${run.reason}` : 'no output');

/** The version of a binary and the configuration it really loaded; `unusable` says why when it cannot serve.
 *  ini: the configuration file of the server for that version, or 'none'. */
export async function probePhp(binary, ini) {
  const config = ini === 'none' ? ['-n'] : ['-c', ini, ...discardLog];
  const probe = await execPhp(binary, [...config, '-d', 'log_errors=0', '-r', 'echo PHP_VERSION, "|", PHP_VERSION_ID, "|", php_ini_loaded_file(), "|", str_replace(array("\r", "\n"), "", (string) php_ini_scanned_files());']);
  const [version, id, loaded, scanned = ''] = probe.stdout.trim().split('\n').pop().split('|');
  if (probe.failed || !version) return { config, unusable: whyFailed(probe, binary) };
  if (ini !== 'none' && !sameFile(loaded, ini)) return { config, unusable: `configuration not loaded: asked ${ini}, loaded ${loaded || 'none'}` };
  return { config, version, id: Number(id), alsoLoaded: scanned.split(',').map((f) => f.trim().replace(/\\/g, '/')).filter(Boolean) };
}

/** `name`, or `name-2`, `name-3`: two binaries of one version (two builds, two configurations) keep two names. */
export function uniqueName(taken, name) {
  let unique = name;
  for (let again = 2; taken.has(unique); again++) unique = `${name}-${again}`;
  taken.add(unique);
  return unique;
}

const lcsCells = 25e6;
/** For each index of `b`, its index in `a`, or -1. `skipped`: the differing middle was too large to align and is left unmapped. */
export function align(a, b) {
  const map = new Int32Array(b.length).fill(-1);
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) { map[head] = head; head++; }
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) {
    map[b.length - 1 - tail] = a.length - 1 - tail;
    tail++;
  }
  const n = a.length - head - tail;
  const m = b.length - head - tail;
  const skipped = n * m > lcsCells;
  if (n && m && !skipped) {
    const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[i][j] = a[head + i] === b[head + j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
      }
    }
    for (let i = 0, j = 0; i < n && j < m;) {
      if (a[head + i] === b[head + j]) { map[head + j] = head + i; i++; j++; }
      else if (lcs[i + 1][j] >= lcs[i][j + 1]) i++;
      else j++;
    }
  }
  return { map, skipped };
}

/** Runs of unmatched entries: `at` is where the run starts in `a`, `a` and `b` the unmatched indexes on each side. */
export function hunks(a, b) {
  const { map, skipped } = align(a, b);
  const out = [];
  let i = 0;
  let run = null;
  for (let j = 0; j <= b.length; j++) {
    const at = j < b.length ? map[j] : a.length;
    if (at === -1) { (run ??= { at: i, a: [], b: [] }).b.push(j); continue; }
    if (at > i) { run ??= { at: i, a: [], b: [] }; for (; i < at; i++) run.a.push(i); }
    if (run) { out.push(run); run = null; }
    i = at + 1;
  }
  return { hunks: out, skipped };
}

// A message PHP printed itself, plain or as markup: it quotes paths and names, it proves no processing ran.
const phpMessageLine = new RegExp(`^(?:<br />)?(?:PHP )?(?:<b>)?(?:${phpLevels})(?:</b>)?:\\s.* on line (?:<[bi]>)?\\d+(?:</[bi]>)?(?:<br />)?\\s*$`);
// One character per byte, so that any bytes can be searched line by line.
const bytesAsText = (buffer) => buffer.toString('latin1');

/** 'none' when a step declares no expectation: it ran, nothing proves it reached its processing.
 *  The expected text is looked for outside PHP's own messages: a project that displays its errors prints them too. */
export function expectation(expect, outcome, produced) {
  if (expect?.outcome === undefined && expect?.contains === undefined) return 'none';
  if (expect.outcome !== undefined && expect.outcome !== outcome) return 'missed';
  if (expect.contains === undefined) return 'met';
  const own = bytesAsText(produced).split('\n').filter((line) => !phpMessageLine.test(line)).join('\n');
  return own.includes(bytesAsText(Buffer.from(expect.contains))) ? 'met' : 'missed';
}

// An error PHP displayed that stopped the run: served, the status stays 200 and what was printed before it is still there.
// Nothing tells PHP's own wording from a text of the application once a site reworks its output (spaces collapsed,
// line breaks removed): the words alone raise the alert, and a step whose own output holds them says so.
// The closing tag before the colon may have been escaped by the page (JSON, HTML entities, once or twice).
const stoppedByPhp = /(?:Fatal error|Parse error|Recoverable fatal error|Catchable fatal error)(?:(?:<|&(?:amp;)?lt;|\\u003C)\\?\/b(?:>|&(?:amp;)?gt;|\\u003E))?:[^\n]*|xdebug-error xe-(?:fatal-error|parse-error|uncaught-exception|recoverable-fatal-error)/;

/** A pass is one folder per step id: meta.json (outcome, failed, expect) and what the step produced, as bytes.
 *  A bad outcome fails the step unless the expectation names that very outcome: a text printed before a crash does not.
 *  The expected text is looked for in the first file only, the step's own output: a warning quotes paths and names.
 *  outcome.errorTextExpected: the step itself prints the words of a PHP error (a log viewer); they are not read. */
export function writeStep(passDir, id, outcome, expect, files) {
  const dir = join(passDir, id);
  mkdirSync(dir, { recursive: true });
  const own = Buffer.from(Object.values(files)[0]);
  const stopped = outcome.errorTextExpected ? undefined : Object.values(files).map((f) => stoppedByPhp.exec(bytesAsText(Buffer.from(f)))?.[0]).find(Boolean);
  const met = expectation(expect, outcome.value, own);
  const meta = {
    outcome: outcome.value,
    failed: met === 'missed' || Boolean(stopped) || (outcome.bad && expect?.outcome === undefined),
    expect: met,
    ...(stopped ? { phpError: stopped.slice(0, 300) } : {}),
    ...(outcome.errorTextExpected ? { errorTextExpected: true } : {}),
    ...outcome.detail,
  };
  writeFileSync(join(dir, 'meta.json'), JSON.stringify(meta, null, 1));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return meta;
}

/** The first-party files that decide what a run does, as they are now: one print for their names and contents, and the
 *  instant the last of them changed (the change time too: a file put back with its old date still changed). */
export function perimeterState(m) {
  const hash = createHash('sha256');
  let changed = 0;
  for (const rel of [...walk(m)].filter((r) => isFirstParty(m, r) && (isSource(m, r) || directoryConfiguration.test(r))).sort()) {
    const abs = join(m.root, rel);
    hash.update(`${rel}\0`).update(readFileSync(abs)).update('\0');
    const { mtimeMs, ctimeMs } = statSync(abs);
    changed = Math.max(changed, mtimeMs, ctimeMs);
  }
  return { print: hash.digest('hex'), changed };
}

/** The print of the perimeter for a pass made with --proof, to be kept with it; nothing otherwise. */
export function perimeterOfPass() {
  const at = process.argv.indexOf('--proof');
  return at > 0 ? { perimeter: perimeterState(loadManifest(join(dirname(process.argv[at + 1]), 'manifest.json'))).print } : {};
}

/** Files that set PHP for their folder and below. */
export const directoryConfiguration = /(?:^|\/)(?:\.htaccess|\.user\.ini|php\.ini)$/i;

/** Adds howToRead to a report: the note of each field the report holds, at any depth, so that what a field means is
 *  read next to the data. A field counts unless it holds only empty lists, 0 or false: null is a value (a line
 *  changed by a fix). notes: { field: text for the agent }. */
export function explain(report, notes) {
  const held = new Set();
  const meaningful = (value) => value === null || (typeof value === 'object' ? Object.values(value).some(meaningful) : Boolean(value));
  const visit = (value) => {
    if (!value || typeof value !== 'object') return;
    for (const [key, inner] of Object.entries(value)) {
      if (meaningful(inner)) held.add(key);
      visit(inner);
    }
  };
  visit(report);
  const kept = Object.entries(notes).filter(([field]) => held.has(field));
  if (kept.length) report.howToRead = Object.fromEntries(kept);
}

/** One note for the files a binary read on top of --ini, in the reports and usages that name them. */
export const alsoLoadedNote = 'Fichiers de configuration que PHP a lus en plus de --ini (dossier scanné) : la passe a tourné avec eux, à confronter à ce que le serveur charge.';

/** How a step of run-cli.mjs or replay.mjs proves it ran, printed in their usage. */
export const stepsHelp = `expect : { "outcome": <code de sortie ou statut>, "contains": "<texte>" }. contains se cherche dans la sortie de l'étape (sortie standard, corps de la réponse), hors des messages que PHP affiche lui-même ; la sortie d'erreur ne compte pas. Sans attente, l'étape est unproven : son égalité ne prouvera pas que le traitement a tourné.
Une étape échoue sur une attente manquée, sur une issue en erreur que son attente ne nomme pas, et dès qu'une de ses sorties porte une erreur fatale de PHP (phpError), attente remplie ou non : un texte affiché avant un plantage ne prouve pas le traitement. Les mots d'une erreur fatale suivis de deux-points suffisent, où qu'ils soient, balise de fin échappée ou non (JSON, entités HTML), un site qui retraite sa page en changeant la forme.
"errorTextExpected": true, posé après lecture de sa sortie, sur une étape qui affiche légitimement ces mots (lecture d'un journal, message de l'application) : sa propre erreur fatale n'est plus vue que par compare-runs et le journal.`;

/** Ends a script: prints its report and exits. With --proof <work folder>/<name>.json, the report is also written there
 *  with what check-steps.mjs reads: the exit code, the state of the perimeter (manifest.json of that folder), and each
 *  input with its versions, its date and whether the perimeter changed since. A report made now from an old pass is old.
 *  inputs: [{ versions, from, perimeter }], from in milliseconds; without it, the run itself. perimeter: the print the
 *  pass recorded, which also sees a file removed since or an old pass copied; without it, the dates are compared. */
export function finish(report, code, inputs = [{ versions: [] }]) {
  console.log(JSON.stringify(report, null, 1));
  const at = process.argv.indexOf('--proof');
  if (at > 0) {
    const file = process.argv[at + 1];
    const [script, mode] = [basename(process.argv[1], '.mjs'), process.argv[2]];
    const due = join(dirname(file), 'manifest.json');
    if (manifestRead && !sameFile(manifestRead, due)) throw new Error(`--proof: made with ${manifestRead}, the work folder is checked against ${due}`);
    const state = perimeterState(loadManifest(due));
    const proof = {
      command: /^(?:snapshot|verify|fetch|check)$/.test(mode) ? `${script} ${mode}` : script,
      options: process.argv.filter((a) => a.startsWith('--')),
      exit: code,
      perimeter: state.print,
      inputs: inputs.map(({ versions, from = performance.timeOrigin, perimeter }) => ({ versions, from: new Date(from).toISOString(), perimeterChangedSince: perimeter ? perimeter !== state.print : state.changed > from })),
    };
    writeFileSync(file, JSON.stringify({ proof, ...report }, null, 1));
  }
  process.exit(code);
}

export const readSteps = (file) => {
  const steps = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(steps) || !steps.length) throw new Error(`${file}: a non-empty array of steps is expected`);
  const seen = new Set();
  for (const { id } of steps) {
    // An id is a folder name: "." and ".." would write outside the pass, two ids differing by case share a folder.
    if (!/^[\w-][\w.-]*$/.test(id ?? '')) throw new Error(`step id "${id}": letters, digits, dash, underscore, and dots after the first character`);
    if (seen.has(id.toLowerCase())) throw new Error(`step id "${id}" is used twice: the second run would overwrite the first`);
    seen.add(id.toLowerCase());
  }
  return steps;
};
