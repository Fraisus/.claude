#!/usr/bin/env node
// Sorts a PHP error log produced by a real run: first-party, other code inside the project, outside the project.
// Without --baseline it produces the reference (exit 0). With --baseline (this script's output for the run under
// the current PHP version) it keeps only what the target version adds (exit 1 when first-party entries remain,
// when an entry could not be parsed, or when no entry of the project was read at all).
// --before <dir> (the copy made by fingerprint.mjs snapshot --keep) maps each line back to where it was before
// the fixes, so an old entry moved by an edit is not counted as new.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { align, isFirstParty, loadManifest, parseArgs, phpLevels as levels, relativeToRoot, withRunRoot } from './lib.mjs';

const usage = 'usage: log-diagnostics.mjs <manifest.json> <php_error.log> [--baseline <previous-output.json>] [--since "YYYY-MM-DD HH:MM[+HH:MM]"] [--log-root <path the log was written from>] [--before <dir>]';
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
if ((args.since !== undefined && !sinceForm) || Number.isNaN(sinceInstant)) {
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

const groups = { firstParty: new Map(), otherInProject: new Map(), outsideProject: new Map() };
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
  const at = readStamp(stamp);
  // An entry that cannot be placed in time (CLI stderr, zone unknown here) is kept.
  if (args.since && at) {
    zones.add(at.zone);
    const moment = sinceInstant === null ? null : instant(at);
    if (sinceInstant === null ? at.written < args.since : moment !== null && moment < sinceInstant) { beforeSince++; return; }
  }
  read++;
  const rel = relativeToRoot(pathBase, file);
  const group = rel === null ? groups.outsideProject : isFirstParty(manifest, rel) ? groups.firstParty : groups.otherInProject;
  const lineNumber = Number(lineNo);
  const was = lineBefore(rel, lineNumber);
  const key = `${level}|${message}|${rel ?? file}|${was ?? `changed:${lineNumber}`}`;
  const known = group.get(key);
  if (known) known.count++;
  else group.set(key, { key, level, message, file: rel ?? file.replace(/\\/g, '/'), line: lineNumber, ...(was === lineNumber ? {} : { lineBefore: was }), count: 1 });
}

let pending = null;
let inTrace = false;
const end = () => { if (pending !== null) close(pending); pending = null; inTrace = false; };
for (const line of readFileSync(args._[1], 'utf8').split(/\r?\n/)) {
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
const baseline = args.baseline ? JSON.parse(readFileSync(args.baseline, 'utf8')) : null;
const before = baseline ? Object.values(baseline.groups).flat() : [];
const known = new Set(before.map((d) => d.key));
// PHP rewords and relevels messages between versions: a baseline entry on the same line is shown, never used to drop.
const sameLine = Map.groupBy(before, (d) => `${d.file}|${d.line}`);
const report = { entriesRead: read, entriesBeforeSince: beforeSince, entriesUnparsed: unparsed, warnings: [], summary: {}, groups: {} };
if (unparsed) report.warnings.push(`${unparsed} entries look like a PHP message but could not be read (no location, or wrapped in another writer's format): read them in the log, they are in no group`);
const inProject = groups.firstParty.size + groups.otherInProject.size;
if (!read) report.warnings.push('no PHP entry read: wrong file, error logging off, or everything is older than --since; an empty result is not a clean result. A run that really logs nothing is proven by a witness entry left in both the reference run and this one');
else if (!groups.firstParty.size && !groups.otherInProject.size) {
  report.warnings.push(`none of the ${read} entries is under ${pathBase.root}: the log was written from another path (copy, container, symlink), pass --log-root`);
}
for (const [name, group] of Object.entries(groups)) {
  const all = [...group.values()].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  const kept = all.filter((d) => !known.has(d.key)).map((d) => {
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
console.log(JSON.stringify(report, null, 1));
process.exit(baseline && (report.groups.firstParty.length || unparsed || !inProject) ? 1 : 0);
