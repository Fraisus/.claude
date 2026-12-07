#!/usr/bin/env node
// Sorts what a real run reported, read in a PHP error log or in the folder coverage-prepend.php wrote: first-party, other code inside the project, outside the project.
// Without --baseline it produces the reference (exit 0). With --baseline (this script's output for the run under
// the current PHP version) it keeps only what the target version adds (exit 1 when first-party entries remain,
// when an entry could not be parsed, or when no entry of the project was read at all). "--baseline none" keeps every
// entry: exit 1 as long as one is first-party.
// The folder of coverage-prepend.php also holds what the project hides (masked: its own log would not show it), keeps
// what the @ operator silences apart (silenced, never counted), and proves a silence: the runs are there, with the
// files they loaded and the level they ended with (recorded).
// --symbols <report of symbol-check.mjs>: an entry on a line where an argument stops PHP 8 when its type is another
// carries it (strictArguments). An entry without this mark may still announce a stop further down.
// --before <dir> (the copy made by fingerprint.mjs snapshot --keep) maps each line back to where it was before
// the fixes, so an old entry moved by an edit is not counted as new.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { align, explain, finish, isFirstParty, loadManifest, parseArgs, phpLevels as levels, relativeToRoot, statOrNull, withRunRoot } from './lib.mjs';

const usage = 'usage: log-diagnostics.mjs <manifest.json> <php_error.log|folder of coverage-prepend.php> [--baseline <previous-output.json|none>] [--symbols <symbol-check.json>] [--since "YYYY-MM-DD HH:MM[+HH:MM]"] [--log-root <path the log was written from>] [--before <dir>]';
const args = parseArgs(process.argv.slice(2));
if (args._.length < 2) {
  console.error(usage);
  process.exit(2);
}
const manifest = loadManifest(args._[0]);
const pathBase = withRunRoot(manifest, args['log-root']);
const entryStart = new RegExp(`^(?:\\[[^\\]]*\\] )?PHP (?:${levels}):`);
// The message may span several lines (an uncaught exception keeps its own line breaks); the location never does.
const entry = new RegExp(`^(?:\\[([^\\]]*)\\] )?PHP (${levels}):\\s+([\\s\\S]*) in ([^\\n]+?)(?: on line |:)(\\d+)$`);
// A dated line that is not a PHP message (the application writing to the same log) ends the entry before it.
const otherDated = /^\[\d{2}-\w{3}-\d{4} /;
// Another writer's format (web server, process manager) wraps the PHP message: seen, but not read.
const wrapped = new RegExp(`PHP (?:${levels}):`);
const maxMessageLines = 200;
const howToRead = {
  firstParty: 'Code maison, entrées dédoublonnées, moins ce que la référence contenait à l\'identique.',
  otherInProject: 'Code tiers du projet : lire la pile avant de classer en « code tiers à mettre à jour », une valeur fautive passée par le code maison se corrigeant chez l\'appelant.',
  outsideProject: 'Outil ou environnement : un outil de ligne de commande peut émettre ses propres dépréciations sous la cible, sans rapport avec le projet. Un avertissement de démarrage sur une extension relève de l\'étape des blocages, pas du code.',
  severityRaised: 'La référence ne portait sur cette ligne que des avertissements, la cible y arrête l\'exécution : à traiter en premier.',
  baselineOnSameLine: 'Même ligne dans la référence, autre formulation ou autre niveau, fréquent à la traversée d\'une version majeure : relire les deux avant de compter l\'entrée comme nouvelle. Ne vaut que si les deux journaux viennent du même parcours.',
  lineBefore: 'Ligne d\'avant les correctifs (--before) ; null : la ligne elle-même a été ajoutée ou modifiée, l\'entrée est à lire.',
};

const months = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
/** "02-Dec-2026 15:25:18 UTC" as { written: "2026-12-02 15:25:18", zone: "UTC" }: sortable, time zone kept apart. */
function readStamp(stamp) {
  const m = stamp?.match(/^(\d{2})-(\w{3})-(\d{4}) (\d{2}:\d{2}:\d{2})(?: (\S+))?/);
  return m && months[m[2]] ? { written: `${m[3]}-${months[m[2]]}-${m[1]} ${m[4]}`, zone: m[5] ?? '' } : null;
}

/** The instant a stamp names, null when its zone is unknown to this machine. */
function instant({ written, zone }) {
  const wall = Date.parse(`${written.replace(' ', 'T')}Z`);
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(wall));
    const p = Object.fromEntries(parts.map((x) => [x.type, Number(x.value)]));
    return wall - (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - wall);
  } catch { return null; }
}

// --since with an offset is an instant; without, it is compared to each stamp as written, which only holds when the
// whole log is written in one zone (an application that sets its own zone mixes two in the same log).
const sinceForm = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})?(Z|[+-]\d{2}:?\d{2})?$/.exec(args.since ?? '');
const sinceInstant = sinceForm?.[1] ? Date.parse(args.since.replace(' ', 'T')) : null;
if ((args.since !== undefined && !sinceForm) || Number.isNaN(sinceInstant) || (args.since && sinceInstant === null && statOrNull(args._[1])?.isDirectory())) {
  console.error(usage);
  process.exit(2);
}
const zones = new Set();

/** For each line of `after` (1-based index), its line in `before`, or null when the line was added or changed. */
function lineMap(before, after) {
  const { map } = align(before.split(/\r?\n/), after.split(/\r?\n/));
  return [null, ...Array.from(map, (i) => (i < 0 ? null : i + 1))];
}

const maps = new Map();
/** Line the entry had before the fixes: itself when the file is unchanged or no copy was kept, null on a touched line. */
function lineBefore(rel, line) {
  if (!args.before || rel === null) return line;
  if (!maps.has(rel)) {
    const kept = join(args.before, rel);
    const now = join(manifest.root, rel);
    const texts = existsSync(kept) && existsSync(now) ? [readFileSync(kept, 'utf8'), readFileSync(now, 'utf8')] : null;
    maps.set(rel, texts && texts[0] !== texts[1] ? lineMap(...texts) : null);
  }
  const map = maps.get(rel);
  return map ? map[line] ?? null : line;
}

const recordedDir = statOrNull(args._[1])?.isDirectory() ?? false;
const groups = { firstParty: new Map(), otherInProject: new Map(), outsideProject: new Map(), ...(recordedDir ? { silenced: new Map() } : {}) };
let read = 0;
let beforeSince = 0;
let unparsed = 0;
/** An entry is closed by what follows it, never by its own lines: a message may itself end like a location. */
function close(text) {
  const m = text.trimEnd().match(entry);
  if (!m) { unparsed++; return; }
  const [, stamp, level, , , lineNo] = m;
  let [, , , message, file] = m;
  // " in " may also sit in a folder name, or in the message: the leftmost cut of the last line that names an
  // existing file of the project wins.
  const last = message.lastIndexOf('\n') + 1;
  const tail = `${message.slice(last)} in ${file}`;
  for (let cut = tail.indexOf(' in '); cut !== -1; cut = tail.indexOf(' in ', cut + 1)) {
    const named = relativeToRoot(pathBase, tail.slice(cut + 4));
    if (named === null || !existsSync(join(manifest.root, named))) continue;
    [message, file] = [message.slice(0, last) + tail.slice(0, cut), tail.slice(cut + 4)];
    break;
  }
  add({ at: readStamp(stamp), level, message, file, lineNumber: Number(lineNo) });
}

function add({ at, level, message, file, lineNumber, silenced, masked, times = 1 }) {
  // Code compiled at run time is named after the place that compiles it.
  const compiled = /^(.+?)\((\d+)\) : (?:eval\(\)'d code|runtime-created function)/.exec(file);
  if (compiled) [file, lineNumber] = [compiled[1], Number(compiled[2])];
  // An entry that cannot be placed in time (CLI stderr, zone unknown here) is kept.
  if (args.since && at) {
    zones.add(at.zone);
    const moment = sinceInstant === null ? null : instant(at);
    if (sinceInstant === null ? at.written < args.since : moment !== null && moment < sinceInstant) { beforeSince++; return; }
  }
  read++;
  const rel = relativeToRoot(pathBase, file);
  const group = silenced ? groups.silenced : rel === null ? groups.outsideProject : isFirstParty(manifest, rel) ? groups.firstParty : groups.otherInProject;
  const was = lineBefore(rel, lineNumber);
  const key = `${level}|${message}|${rel ?? file}|${was ?? `changed:${lineNumber}`}`;
  const known = group.get(key);
  if (known) { known.count += times; if (masked) known.masked = true; }
  else group.set(key, { key, level, message, file: rel ?? file.replace(/\\/g, '/'), line: lineNumber, ...(was === lineNumber ? {} : { lineBefore: was }), ...(masked ? { masked } : {}), count: times });
}

const labels = { 1: 'Fatal error', 2: 'Warning', 4: 'Parse error', 8: 'Notice', 16: 'Fatal error', 32: 'Warning', 64: 'Fatal error', 128: 'Warning', 256: 'Fatal error', 512: 'Warning', 1024: 'Notice', 2048: 'Strict Standards', 4096: 'Recoverable fatal error', 8192: 'Deprecated', 16384: 'Deprecated' };
/** The runs coverage-prepend.php recorded. A run proves its silence when it loaded first-party code and kept the recorder in place. */
function readRuns(dir) {
  const recorded = { runs: 0, neverEnded: 0, loadedFirstParty: 0, silenceProvenBy: 0, handlerReplaced: 0, exceptionHandler: 0, php: [], levelAtEnd: {} };
  for (const name of readdirSync(dir)) {
    if (name.endsWith('.started')) recorded.neverEnded++;
    if (!name.endsWith('.json')) continue;
    const run = JSON.parse(readFileSync(join(dir, name), 'utf8'));
    if (!run?.messages) throw new Error(`${name}: not written by this version of coverage-prepend.php`);
    recorded.runs++;
    firstRun = Math.min(firstRun, run.startedAt * 1000);
    if (!recorded.php.includes(run.php)) recorded.php.push(run.php);
    recorded.levelAtEnd[run.levelAtEnd] = (recorded.levelAtEnd[run.levelAtEnd] ?? 0) + 1;
    const own = run.files.some((file) => { const rel = relativeToRoot(pathBase, file); return rel !== null && isFirstParty(manifest, rel); });
    if (own) recorded.loadedFirstParty++;
    if (run.handlerReplaced) recorded.handlerReplaced++;
    if (run.exceptionHandler) recorded.exceptionHandler++;
    if (own && !run.handlerReplaced) recorded.silenceProvenBy++;
    const at = { written: new Date(run.startedAt * 1000).toISOString().slice(0, 19).replace('T', ' '), zone: 'UTC' };
    for (const m of run.messages) {
      const message = m.message.split(/\r?\nStack trace:/)[0];
      const place = ` in ${m.file}:${m.line}`;
      add({ at, level: labels[m.type] ?? 'Unknown error', message: message.endsWith(place) ? message.slice(0, -place.length) : message, file: m.file, lineNumber: m.line, silenced: m.silenced, masked: m.masked, times: m.count });
    }
  }
  return recorded;
}

let firstRun = Infinity;
let pending = null;
let inTrace = false;
const end = () => { if (pending !== null) close(pending); pending = null; inTrace = false; };
const recorded = recordedDir ? readRuns(args._[1]) : null;
for (const line of recorded ? [] : readFileSync(args._[1], 'utf8').split(/\r?\n/)) {
  if (entryStart.test(line)) { end(); pending = line; }
  else if (otherDated.test(line) || pending === null) { end(); if (wrapped.test(line)) unparsed++; }
  else if (inTrace) continue;
  else if (line === 'Stack trace:') inTrace = true;
  else if (pending.split('\n').length >= maxMessageLines) { unparsed++; pending = null; }
  else pending += `\n${line}`;
}
end();

if (sinceInstant === null && zones.size > 1) {
  console.error(`the log is written in several time zones (${[...zones].join(', ')}): give --since with an offset, as in "2026-12-03 00:37+01:00"`);
  process.exit(2);
}
const baseline = args.baseline === 'none' ? { groups: {} } : args.baseline ? JSON.parse(readFileSync(args.baseline, 'utf8')) : null;
const before = baseline ? Object.values(baseline.groups).flat() : [];
const known = new Set(before.map((d) => d.key));
// PHP rewords and relevels messages between versions: a baseline entry on the same line is shown, never used to drop.
const sameLine = Map.groupBy(before, (d) => `${d.file}|${d.line}`);
const strict = new Map();
if (args.symbols) {
  const found = JSON.parse(readFileSync(args.symbols, 'utf8')).strictArguments;
  if (!found) throw new Error(`${args.symbols}: no strictArguments, symbol-check.mjs needs a PHP 8 binary to list them`);
  const mark = (place, e) => strict.set(place, [...new Set([...(strict.get(place) ?? []), `${e.function}() ${e.parameter}: ${e.type}`])]);
  for (const e of found.refused) mark(`${e.file}:${e.line}`, e);
  for (const e of found.toExercise) for (const place of [...e.places, ...(e.placesInFilesNeverLoaded ?? [])]) mark(place, e);
}
const silenceProven = recorded !== null && recorded.silenceProvenBy > 0;
const report = { ...(recorded ? { recorded } : {}), entriesRead: read, entriesBeforeSince: beforeSince, entriesUnparsed: unparsed, warnings: [], summary: {}, groups: {} };
if (unparsed) report.warnings.push(`${unparsed} entries look like a PHP message but could not be read (no location, or wrapped in another writer's format): read them in the log, they are in no group`);
const inProject = groups.firstParty.size + groups.otherInProject.size;
if (recorded) {
  if (!recorded.loadedFirstParty) report.warnings.push(`${recorded.runs} runs recorded, none loaded a first-party file: nothing of the perimeter was run, or it ran from another path (--log-root)`);
  if (recorded.neverEnded) report.warnings.push(`${recorded.neverEnded} runs were stopped from outside, or in a shutdown function of the project, or are still running: what they reported last is lost, the log of PHP may hold it`);
  if (recorded.handlerReplaced) report.warnings.push(`${recorded.handlerReplaced} runs ended with another error handler in place: what was emitted after it was set went to it alone; error-masks.mjs locates it`);
  if (recorded.exceptionHandler) report.warnings.push(`${recorded.exceptionHandler} runs ended with an exception handler in place: an error that stopped them may be known to it alone`);
  report.notSeen = ['messages emitted while the code had its own error handler in place, even when it restored the previous one', 'an exception or a TypeError the code catches and drops', 'an error that stops a destructor, an output buffer or a session handler once the run is over', 'what the runs did not execute'];
}
if (recorded) { if (!read && !silenceProven) report.warnings.push('no message recorded, and no run proves that silence'); }
else if (!read) report.warnings.push('no PHP entry read: wrong file, error logging off, or everything is older than --since; an empty result is not a clean result. A run that really logs nothing is proven by a witness entry left in both the reference run and this one');
else if (!groups.firstParty.size && !groups.otherInProject.size) {
  report.warnings.push(`none of the ${read} entries is under ${pathBase.root}: the log was written from another path (copy, container, symlink), pass --log-root`);
}
for (const [name, group] of Object.entries(groups)) {
  const all = [...group.values()].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  const kept = all.filter((d) => !known.has(d.key)).map((entryRead) => {
    const arguments8 = strict.get(`${entryRead.file}:${entryRead.line}`);
    const d = arguments8 ? { ...entryRead, strictArguments: arguments8 } : entryRead;
    const earlier = sameLine.get(`${d.file}|${d.lineBefore === undefined ? d.line : d.lineBefore}`);
    if (!earlier) return d;
    // Rewording alone is noise across a major version; a line that only warned and now stops the run is not.
    const raised = d.level.endsWith('error') && !earlier.some((e) => e.level.endsWith('error'));
    return { ...d, baselineOnSameLine: earlier.map((e) => `${e.level}: ${e.message}`), ...(raised ? { severityRaised: true } : {}) };
  });
  report.groups[name] = kept;
  report.summary[name] = {
    distinct: kept.length,
    errors: kept.filter((d) => d.level.endsWith('error')).length,
    alreadyInBaseline: all.length - kept.length,
    toReviewAgainstBaseline: kept.filter((d) => d.baselineOnSameLine).length,
    severityRaised: kept.filter((d) => d.severityRaised).length,
  };
}
explain(report, howToRead);
// A log says when it was last written, not when its first entry was made nor by which version.
finish(report, baseline && (report.groups.firstParty.length || unparsed || (recorded ? recorded.neverEnded || recorded.handlerReplaced || !silenceProven : !inProject)) ? 1 : 0,
  [recorded ? { versions: recorded.php, from: recorded.runs ? firstRun : 0 } : { versions: [], from: statSync(args._[1]).mtimeMs }]);
