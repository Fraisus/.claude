import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const toPosix = (p) => p.replace(/\\/g, '/');
const trimSlashesEnd = (p) => p.replace(/\/+$/, '');
const trimSlashes = (p) => toPosix(p).replace(/^\.?\/+|\/+$/g, '');

export function loadManifest(file) {
  const m = JSON.parse(readFileSync(file, 'utf8'));
  for (const key of ['root', 'firstParty']) {
    if (!m[key] || !m[key].length) throw new Error(`manifest: "${key}" is required`);
  }
  const root = toPosix(resolve(m.root));
  const firstParty = m.firstParty.map(declaredPath);
  const exclude = (m.exclude ?? []).map(declaredPath);
  const sources = (m.sources ?? []).map(declaredPath);
  // A mistyped path would otherwise match no file and read as a clean result.
  for (const p of [...firstParty, ...exclude, ...sources]) {
    if (!existsSync(join(root, p))) throw new Error(`manifest: "${p}" does not exist under ${root}`);
  }
  return {
    ...m,
    root,
    firstParty,
    exclude,
    extensions: (m.extensions ?? ['php']).map(declaredExtension),
    sources,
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
  try { return realpathSync.native(a).toLowerCase() === realpathSync.native(b).toLowerCase(); } catch { return false; }
}

/** A `key=value` for PHP's -d: the value is quoted, PHP reads a bare ~ or a bare word as an expression. */
export const iniDefine = (pair) => pair.replace(/^([^=]+)=(?!")(.*)$/s, '$1="$2"');

/** encoding 'buffer' keeps what PHP wrote byte for byte: decoded as text, two different bytes can become the same sign. */
export function execPhp(binary, argv, { timeout = 60000, cwd, env, input = '', encoding = 'utf8' } = {}) {
  return new Promise((done) => {
    const child = execFile(binary, argv, { encoding, timeout, cwd, env, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      done({ failed: Boolean(error), code: error ? (typeof error.code === 'number' ? error.code : null) : 0, stdout, stderr });
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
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

/** 'none' when a step declares no expectation: it ran, nothing proves it reached its processing. */
export function expectation(expect, outcome, produced) {
  if (expect?.outcome === undefined && expect?.contains === undefined) return 'none';
  if (expect.outcome !== undefined && expect.outcome !== outcome) return 'missed';
  if (expect.contains !== undefined && !produced.includes(Buffer.from(expect.contains))) return 'missed';
  return 'met';
}

/** A pass is one folder per step id: meta.json (outcome, failed, expect) and what the step produced, as bytes.
 *  A bad outcome fails the step unless the expectation names that very outcome: a text printed before a crash does not.
 *  The expected text is looked for in the first file only, the step's own output: a warning quotes paths and names. */
export function writeStep(passDir, id, outcome, expect, files) {
  const dir = join(passDir, id);
  mkdirSync(dir, { recursive: true });
  const met = expectation(expect, outcome.value, Buffer.from(Object.values(files)[0]));
  const meta = { outcome: outcome.value, failed: met === 'missed' || (outcome.bad && expect?.outcome === undefined), expect: met, ...outcome.detail };
  writeFileSync(join(dir, 'meta.json'), JSON.stringify(meta, null, 1));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return meta;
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
