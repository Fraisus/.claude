#!/usr/bin/env node
// Compares two passes written by run-cli.mjs or replay.mjs (one folder per step id, any file an agent added to it
// included, at any depth: exported rows, captured messages). Exit 1 when a step differs, is missing, failed in both
// passes, or when nothing was compared.
// Files are compared byte for byte: they are only cut into pieces to name where they differ.
// --noise <pass>: a second pass made exactly like <pass-a>; a word that differs between the two is volatile.
// What each field holds is said in the report itself, under howToRead.
// Usage: node compare-runs.mjs <pass-a> <pass-b> [--noise <pass-a-again>] [--ignore <id> ...]
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { explain, finish, hunks, parseArgs, sameFile, statOrNull } from './lib.mjs';

const args = parseArgs(process.argv.slice(2), ['ignore']);
const [passA, passB] = args._;
if (!passA || !passB) {
  console.error('usage: compare-runs.mjs <pass-a> <pass-b> [--noise <pass-a-again>] [--ignore <id> ...]');
  process.exit(2);
}
if (sameFile(passA, passB)) {
  console.error('<pass-a> and <pass-b> are the same folder: a pass compared to itself is always identical');
  process.exit(2);
}
// What the tool that wrote the pass recorded about it (the PHP version, for run-cli.mjs).
const passRecord = (dir) => (existsSync(join(dir, 'pass.json')) ? JSON.parse(readFileSync(join(dir, 'pass.json'), 'utf8')) : null);
const passFacts = (dir) => { const record = passRecord(dir); return record && JSON.stringify({ ...record, perimeter: undefined }); };
if (args.noise && passFacts(args.noise) !== passFacts(passA)) {
  console.error(`--noise was not made like <pass-a> (${passFacts(args.noise)} against ${passFacts(passA)}): it would mask what differs between the two versions`);
  process.exit(2);
}
if (args.noise && (sameFile(args.noise, passA) || sameFile(args.noise, passB))) {
  console.error('--noise has to be a third pass, made like <pass-a>: given one of the two passes compared, it would mask the difference looked for');
  process.exit(2);
}
const shown = 20;
const width = 300;
const howToRead = {
  different: 'Par étape, chaque fichier de son dossier (sous-dossiers compris) qui diffère à l\'octet, ou chaque valeur de meta.json : tout ce que l\'étape a relevé compte, statut et adresse de redirection compris.',
  bothFailed: 'Échec des deux côtés : le traitement n\'a pas été atteint. Corriger le parcours ou le banc, ne rien conclure.',
  ignored: 'Écartées par --ignore, jamais comptées.',
  masked: 'Fragments masqués par étape, chacun à lire : une valeur qui varie entre A et --noise masque toute valeur à cette place sous B, même devenue fixe (vérifié 2026-12 : un identifiant d\'objet aléatoire sous 7.4, constant sous 8.5). B n\'y peut porter qu\'un autre mot : une valeur vidée, un ajout ou un morceau trop long pour être aligné mot à mot reste un écart.',
  onVolatilePiece: 'Le morceau qui diffère porte aussi un fragment volatil : l\'écart est à lire.',
};

/** Cut after each line end, between two adjacent tags and after a comma that opens a new value, losing nothing. */
const pieces = (text) => text.split(/(?<=\n)|(?<=>)(?=<)|(?<=,)(?=["{[])/);
const words = (piece) => piece.split(/(\W)/).filter(Boolean);
const isWord = (token) => /^\w+$/.test(token);

/** A long piece is shown around the first place it differs from its counterpart. */
function excerpt(piece, other) {
  const visible = JSON.stringify(piece).slice(1, -1);
  if (visible.length <= width) return visible;
  let at = 0;
  while (other !== undefined && at < piece.length && piece[at] === other[at]) at++;
  const from = Math.max(0, Math.min(at, piece.length) - width / 2);
  return `${from ? '…' : ''}${JSON.stringify(piece.slice(from, from + width)).slice(1, -1)}…`;
}

/** The words of a piece that a second rendering of the same pass replaced one for one; null when it did more. */
function volatileWords(piece, again) {
  const tokens = words(piece);
  const { hunks: runs, skipped } = hunks(tokens, words(again));
  if (skipped || runs.some((run) => run.a.length !== run.b.length)) return null;
  const at = new Set(runs.flatMap((run) => run.a));
  return { tokens, at, whole: tokens.every((t, i) => !isWord(t) || at.has(i)) };
}

/** True when `other` is the piece with other words at its volatile places, and nothing else changed. */
function sameButVolatile(known, other) {
  const tokens = words(other);
  const { hunks: runs, skipped } = hunks(known.tokens, tokens);
  if (skipped) return null;
  const allowed = runs.every((run) => run.a.length === run.b.length
    && run.a.every((i, k) => known.at.has(i) && isWord(known.tokens[i]) === isWord(tokens[run.b[k]])));
  return allowed ? runs.length : null;
}

function compareText(a, b, noise, out) {
  const A = pieces(a);
  const B = pieces(b);
  const known = new Map();
  const volatile = new Set();
  if (noise !== undefined) {
    const N = pieces(noise);
    for (const run of hunks(A, N).hunks) {
      for (const [k, i] of run.a.entries()) {
        volatile.add(i);
        const words = run.a.length === run.b.length ? volatileWords(A[i], N[run.b[k]]) : null;
        if (words) known.set(i, words);
      }
    }
  }
  const { hunks: runs, skipped } = hunks(A, B);
  if (skipped) out.warnings.push('too large to align piece by piece: reported as one difference, read the files');
  for (const run of runs) {
    const fragments = run.a.length > 0 && run.a.length === run.b.length
      ? run.a.map((i, k) => (known.has(i) ? sameButVolatile(known.get(i), B[run.b[k]]) : null))
      : [null];
    if (fragments.includes(null)) {
      const paired = run.a.length === run.b.length;
      out.differences.push({
        piece: run.at + 1,
        a: run.a.slice(0, shown).map((i, k) => excerpt(A[i], paired ? B[run.b[k]] : undefined)),
        b: run.b.slice(0, shown).map((j, k) => excerpt(B[j], paired ? A[run.a[k]] : undefined)),
        ...(run.a.some((i) => volatile.has(i)) ? { onVolatilePiece: true } : {}),
      });
      continue;
    }
    out.maskedFragments += fragments.reduce((sum, n) => sum + n, 0);
    out.wholePiecesMasked += run.a.filter((i) => known.get(i).whole).length;
  }
}

// A folder whose name starts with a dot belongs to the tool that wrote the pass, not to a step.
const ids = (dir) => readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name);
function files(dir, under = '') {
  if (!existsSync(join(dir, under))) return [];
  return readdirSync(join(dir, under), { withFileTypes: true }).flatMap((e) => {
    const rel = under ? `${under}/${e.name}` : e.name;
    // A linked folder or file is read like any other.
    const kind = e.isSymbolicLink() ? statOrNull(join(dir, rel)) : e;
    if (kind?.isDirectory()) return files(dir, rel);
    return kind?.isFile() && rel !== 'meta.json' ? [rel] : [];
  });
}
const meta = (dir) => JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));
const bytes = (dir, name) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name)) : undefined);
const isUtf8 = (buffer) => Buffer.from(buffer.toString('utf8')).equals(buffer);

const ignored = new Set(args.ignore ?? []);
const report = { steps: 0, identical: [], different: {}, bothFailed: [], missing: [], unproven: [], ignored: [], masked: {} };
const noiseUnusable = [];
for (const id of [...new Set([...ids(passA), ...ids(passB)])].sort()) {
  report.steps++;
  if (ignored.has(id)) { report.ignored.push(id); continue; }
  const [dirA, dirB] = [join(passA, id), join(passB, id)];
  if (!existsSync(join(dirA, 'meta.json')) || !existsSync(join(dirB, 'meta.json'))) { report.missing.push(id); continue; }
  const [a, b] = [meta(dirA), meta(dirB)];
  if (a.failed && b.failed) { report.bothFailed.push(id); continue; }
  if (a.expect === 'none') report.unproven.push(id);
  // A noise pass that did not end like <pass-a> is not a second rendering of it: it masks nothing.
  const dirN = args.noise ? join(args.noise, id) : null;
  const noisy = dirN !== null && existsSync(join(dirN, 'meta.json')) && JSON.stringify(meta(dirN)) === JSON.stringify(a);
  if (dirN !== null && !noisy) noiseUnusable.push(id);
  const found = [];
  let masked = 0;
  let whole = 0;
  // Everything the step recorded beside its files counts: a redirection to another address is the same status.
  for (const key of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    const [va, vb] = [JSON.stringify(a[key]), JSON.stringify(b[key])];
    if (va !== vb) found.push({ file: 'meta.json', a: [`${key} ${va}`], b: [`${key} ${vb}`] });
  }
  for (const name of [...new Set([...files(dirA), ...files(dirB)])].sort()) {
    // One file reached from both passes (a link to state they share) says nothing about either.
    if (sameFile(join(dirA, name), join(dirB, name))) { found.push({ file: name, a: ['(the very same file in both passes)'], b: ['(the very same file in both passes)'] }); continue; }
    const [ba, bb] = [bytes(dirA, name), bytes(dirB, name)];
    if (ba === undefined || bb === undefined) { found.push({ file: name, a: [ba === undefined ? '(absent)' : '(present)'], b: [bb === undefined ? '(absent)' : '(present)'] }); continue; }
    if (ba.equals(bb)) continue;
    const bn = noisy ? bytes(dirN, name) : undefined;
    // Bytes that are not UTF-8 are read one character per byte, so that no two different bytes show as the same.
    const encoding = [ba, bb, bn].every((x) => x === undefined || isUtf8(x)) ? 'utf8' : 'latin1';
    const out = { differences: [], warnings: [], maskedFragments: 0, wholePiecesMasked: 0 };
    compareText(ba.toString(encoding), bb.toString(encoding), bn?.toString(encoding), out);
    found.push(...out.differences.map((d) => ({ file: name, ...d })), ...out.warnings.map((w) => ({ file: name, warning: w })));
    masked += out.maskedFragments;
    whole += out.wholePiecesMasked;
  }
  if (masked) report.masked[id] = { fragments: masked, ...(whole ? { wholePieces: whole } : {}) };
  if (found.length) report.different[id] = found;
  else report.identical.push(id);
}
const compared = report.steps - report.ignored.length;
report.warnings = [];
if (!compared) report.warnings.push('no step was compared (no step folder, or every step ignored): an empty comparison is not an identical result');
if (report.unproven.length) report.warnings.push(`${report.unproven.length} steps carry no expectation: identical output does not prove their processing ran`);
if (Object.values(report.masked).some((m) => m.wholePieces)) report.warnings.push('pieces made only of volatile words were masked: nothing on them was compared');
const recorded = args.noise ? passFacts(passA) : '{}';
if (recorded === null || Object.values(JSON.parse(recorded)).includes(null)) report.warnings.push('the PHP version of <pass-a> and of the noise pass is not recorded: check by hand that both were made under the same');
if (noiseUnusable.length) report.warnings.push(`--noise masked nothing for ${noiseUnusable.join(', ')}: the noise pass lacks the step or did not end like <pass-a>`);
for (const id of ignored) if (!report.ignored.includes(id)) report.warnings.push(`--ignore ${id}: no such step in either pass`);
/** The version a pass was made under, when its tool recorded it, and when its first step was written. */
const origin = (dir) => {
  const facts = passRecord(dir) ?? {};
  const written = readdirSync(dir).map((id) => join(dir, id, 'meta.json')).filter(existsSync).map((f) => statSync(f).mtimeMs);
  return { versions: [facts.version ?? facts.server?.slice(4)].filter(Boolean), from: written.length ? Math.min(...written) : 0, perimeter: facts.perimeter };
};
explain(report, howToRead);
finish(report, !compared || Object.keys(report.different).length || report.bothFailed.length || report.missing.length ? 1 : 0, [origin(passA), origin(passB)]);
