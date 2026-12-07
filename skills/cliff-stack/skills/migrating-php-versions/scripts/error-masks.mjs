#!/usr/bin/env node
// Lists the places that change what PHP reports: a project that lowers the level at run time overrides every setting
// given to the binary, and its log stays empty whatever its code does. No file of the project is run.
// masks: first-party code, and the configuration files that govern it. kind: level (error_reporting lowered, hides says
// what), log (logging cut), logMoved (written elsewhere), handler (messages handed to code of the project, to be read).
// displays: places that show errors to the visitor. silenced: lines holding the @ operator.
// outsidePerimeter: the same places in other code of the project, never edited. Those three do not change the exit code.
// Exit 1 when masks is not empty or a file could not be read. An empty list locates nothing, it does not prove that the
// level was full during a run: log-diagnostics.mjs says the level each recorded run really had.
// Usage: node error-masks.mjs <manifest.json> --php <binary>
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execPhp, isFirstParty, isSource, loadManifest, parseArgs, undeclaredPhp, under, walk, whyFailed } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const stop = (message) => { console.error(message); process.exit(2); };
if (!args._[0] || !args.php) stop('usage: error-masks.mjs <manifest.json> --php <binary>');
const manifest = loadManifest(args._[0]);

const configuration = /(?:^|\/)(?:\.htaccess|\.user\.ini|php\.ini)$/i;
/** A configuration file acts on its folder and below: one above a first-party path governs it too. */
const governs = (rel) => {
  const folder = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
  return isFirstParty(manifest, rel) || manifest.firstParty.some((p) => under(p, [folder]));
};
const worthReading = /error_reporting|log_errors|error_log|display_errors|set_(?:error|exception)_handler/i;
const asked = new Map();
const walked = [...walk(manifest)];
let sources = 0;
for (const rel of walked) {
  const own = isFirstParty(manifest, rel);
  const isConfiguration = configuration.test(rel);
  if (!isConfiguration && !isSource(manifest, rel)) continue;
  if (own && !isConfiguration) sources++;
  const text = readFileSync(join(manifest.root, rel), 'latin1');
  if (worthReading.test(text) || (own && text.includes('@'))) asked.set(`${manifest.root}/${rel}`, { rel, own: isConfiguration ? governs(rel) : own, as: isConfiguration ? 'c' : own ? 's' : 'o' });
}
if (!sources) stop(`no first-party source file (${manifest.extensions.join(', ')}): nothing read is not a clean result`);

const marker = '@@masks@@';
let read = {};
if (asked.size) {
  const helper = join(dirname(fileURLToPath(import.meta.url)), 'error-masks.php');
  // Short tags read as code: a file the server interprets that way is read the same.
  const run = await execPhp(args.php, ['-n', '-d', 'short_open_tag=1', '-d', 'memory_limit=-1', '-d', 'display_errors=stderr', helper, marker], { input: [...asked].map(([path, f]) => `${f.as}|${path}`).join('\n'), timeout: 300000 });
  const at = run.stdout.indexOf(marker);
  if (at < 0) stop(`${args.php}: ${whyFailed(run, args.php)}`);
  read = JSON.parse(run.stdout.slice(at + marker.length));
}

const report = { sourceFiles: sources, masks: [], displays: [], silenced: [], outsidePerimeter: [], unreadable: [], warnings: [] };
for (const [path, { rel, own }] of asked) {
  if (!read[path]) { report.unreadable.push(rel); continue; }
  for (const place of read[path].places) {
    const entry = { file: rel, ...place };
    if (!own) report.outsidePerimeter.push(entry);
    else (place.kind === 'display' ? report.displays : report.masks).push(entry);
  }
  if (read[path].silenced) report.silenced.push({ file: rel, lines: read[path].silenced });
}
const undeclared = undeclaredPhp(manifest, walked);
if (undeclared.length) {
  report.undeclaredPhp = undeclared;
  report.warnings.push(`${undeclared.length} first-party files hold PHP that the manifest does not declare (extensions, sources): they were not read`);
}
report.maskingFiles = new Set(report.masks.map((m) => m.file)).size;
if (report.masks.length) report.warnings.push('an empty or short error log proves nothing about this project while a mask is in place: record the runs with coverage-prepend.php, which sees what it hides');
if (report.displays.length) report.warnings.push('errors are shown to the visitor by the code or the configuration of the project: once a mask is lifted, its warnings reach the page, with paths and addresses');
if (report.outsidePerimeter.some((m) => m.kind !== 'display')) report.warnings.push('other code of the project also changes what PHP reports (often the CMS or framework, after its own setting): the level a recorded run ended with tells whether it acted');
report.notChecked = [
  'a function called by a name built at run time, a directive whose name is in a variable',
  'code kept outside the source files, and the configuration of the server itself',
  'what a handler does with the messages it receives, and an exception the code catches and drops',
];
console.log(JSON.stringify(report, null, 1));
process.exit(report.masks.length || report.unreadable.length || undeclared.length ? 1 : 0);
