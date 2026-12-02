#!/usr/bin/env node
// Sorts a PHP error log produced by a real run: first-party, other code inside the project, outside the project.
// Without --baseline it produces the reference (exit 0). With --baseline (this script's output for the run under
// the current PHP version) it keeps only what the target version adds (exit 1 when first-party entries remain).
// --before <dir> (the copy made by fingerprint.mjs snapshot --keep) maps each line back to where it was before
// the fixes, so an old entry moved by an edit is not counted as new.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isFirstParty, loadManifest, parseArgs, relativeToRoot } from './lib.mjs';

const usage = 'usage: log-diagnostics.mjs <manifest.json> <php_error.log> [--baseline <previous-output.json>] [--since "YYYY-MM-DD HH:MM"] [--log-root <path the log was written from>] [--before <dir>]';
const args = parseArgs(process.argv.slice(2));
if (args._.length < 2) {
  console.error(usage);
  process.exit(2);
}
const manifest = loadManifest(args._[0]);
const pathBase = args['log-root'] ? { ...manifest, root: args['log-root'].replace(/\\/g, '/').replace(/\/+$/, '') } : manifest;
const entry = /^(?:\[([^\]]*)\] )?PHP (Deprecated|Warning|Notice|Strict Standards|Parse error|Fatal error|Recoverable fatal error):\s+(.*) in (.+?)(?: on line |:)(\d+)$/;

const months = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
/** "02-Dec-2026 15:25:18 UTC" as "2026-12-02 15:25:18": sortable, time zone left as written. */
function sortableStamp(stamp) {
  const m = stamp?.match(/^(\d{2})-(\w{3})-(\d{4}) (\d{2}:\d{2}:\d{2})/);
  return m && months[m[2]] ? `${m[3]}-${months[m[2]]}-${m[1]} ${m[4]}` : null;
}

/** For each line of `after` (1-based index), its line in `before`, or null when the line was added or changed. */
function lineMap(before, after) {
  const a = before.split(/\r?\n/);
  const b = after.split(/\r?\n/);
  const map = new Array(b.length + 1).fill(null);
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) { map[head + 1] = head + 1; head++; }
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) {
    map[b.length - tail] = a.length - tail;
    tail++;
  }
  const n = a.length - head - tail;
  const m = b.length - head - tail;
  // Longest common subsequence of the differing middle; a huge rewrite is left unmapped instead of guessed.
  if (n && m && n * m <= 25e6) {
    const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[i][j] = a[head + i] === b[head + j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
      }
    }
    for (let i = 0, j = 0; i < n && j < m;) {
      if (a[head + i] === b[head + j]) { map[head + j + 1] = head + i + 1; i++; j++; }
      else if (lcs[i + 1][j] >= lcs[i][j + 1]) i++;
      else j++;
    }
  }
  return map;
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
for (const line of readFileSync(args._[1], 'utf8').split(/\r?\n/)) {
  const m = line.match(entry);
  if (!m) continue;
  const [, stamp, level, message, file, lineNo] = m;
  const at = sortableStamp(stamp);
  // An undated entry (CLI stderr) cannot be placed in time: it is kept.
  if (args.since && at && at < args.since) { beforeSince++; continue; }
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

const baseline = args.baseline ? JSON.parse(readFileSync(args.baseline, 'utf8')) : null;
const before = baseline ? Object.values(baseline.groups).flat() : [];
const known = new Set(before.map((d) => d.key));
// PHP rewords and relevels messages between versions: a baseline entry on the same line is shown, never used to drop.
const sameLine = Map.groupBy(before, (d) => `${d.file}|${d.line}`);
const report = { entriesRead: read, entriesBeforeSince: beforeSince, warnings: [], summary: {}, groups: {} };
if (!read) report.warnings.push('no PHP entry read: wrong file, error logging off, or everything is older than --since; an empty result is not a clean result');
else if (!groups.firstParty.size && !groups.otherInProject.size) {
  report.warnings.push(`none of the ${read} entries is under ${pathBase.root}: the log was written from another path (copy, container, symlink), pass --log-root`);
}
for (const [name, group] of Object.entries(groups)) {
  const all = [...group.values()].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  const kept = all.filter((d) => !known.has(d.key)).map((d) => {
    const earlier = sameLine.get(`${d.file}|${d.lineBefore === undefined ? d.line : d.lineBefore}`);
    return earlier ? { ...d, baselineOnSameLine: earlier.map((e) => `${e.level}: ${e.message}`) } : d;
  });
  report.groups[name] = kept;
  report.summary[name] = {
    distinct: kept.length,
    errors: kept.filter((d) => d.level.endsWith('error')).length,
    alreadyInBaseline: all.length - kept.length,
    toReviewAgainstBaseline: kept.filter((d) => d.baselineOnSameLine).length,
  };
}
console.log(JSON.stringify(report, null, 1));
process.exit(baseline && report.groups.firstParty.length ? 1 : 0);
