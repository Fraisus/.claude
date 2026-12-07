#!/usr/bin/env node
// Says which first-party code a run never executed, from the files coverage-prepend.php wrote.
// What each list holds is said in the report itself, under howToRead.
// Exit 2 when there is no usable data (no file, or no coverage driver was loaded): that is not full coverage.
// Every file of the folder is added up: empty it before the pass, a run made before a fix counts lines that moved.
// Usage: node coverage-report.mjs <manifest.json> <coverage-dir> [--run-root <path the run was made from>]
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { explain, finish, isFirstParty, isSource, loadManifest, parseArgs, relativeToRoot, undeclaredPhp, walk, withRunRoot } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
if (args._.length < 2) {
  console.error('usage: coverage-report.mjs <manifest.json> <coverage-dir> [--run-root <path the run was made from>]');
  process.exit(2);
}
const manifest = loadManifest(args._[0]);
const pathBase = withRunRoot(manifest, args['run-root']);

const ran = new Map();
// Files a run included, known even when no driver counted its lines.
const loaded = new Set();
// Loaded code that is not first-party, named from the root when under it: symbol-check.mjs reads who defines what there.
const elsewhere = new Set();
const written = [];
const mixedAfter = 30 * 60 * 1000;
const becomes = 'Chaque entrée devient une étape de plus du parcours, ou une ligne « jamais exécuté » du rapport.';
const howToRead = {
  neverLoaded: `Fichiers du périmètre qu'aucune exécution n'a chargés, connus même sans extension de couverture. ${becomes} Ce rapport, enregistré dans un fichier, se donne à symbol-check --coverage : un fichier jamais chargé peut être le seul à définir ce que du code chargé emploie.`,
  loadedLinesUnmeasured: 'Fichiers chargés dont les lignes n\'ont pas été comptées, faute d\'extension de couverture : le code de sortie reste 2.',
  partlyRun: `Lignes exécutables jamais exécutées dans les fichiers chargés : rien n'y est prouvé par la passe, quoi qu'en dise son journal. ${becomes}`,
};
const report = { runs: 0, runsWithoutDriver: 0, php: [], warnings: [] };
for (const name of (existsSync(args._[1]) ? readdirSync(args._[1]) : []).filter((n) => n.endsWith('.json'))) {
  const run = JSON.parse(readFileSync(join(args._[1], name), 'utf8'));
  written.push(statSync(join(args._[1], name)).mtimeMs);
  report.runs++;
  for (const file of [...(run.files ?? []), ...Object.keys(run.lines ?? {})]) {
    const rel = relativeToRoot(pathBase, file);
    if (rel !== null && isFirstParty(manifest, rel)) loaded.add(rel.toLowerCase());
    else elsewhere.add(rel ?? file.replace(/\\/g, '/'));
  }
  if (!run.driver) { report.runsWithoutDriver++; continue; }
  if (!report.php.includes(run.php)) report.php.push(run.php);
  for (const [file, lines] of Object.entries(run.lines ?? {})) {
    const rel = relativeToRoot(pathBase, file);
    if (rel === null || !isFirstParty(manifest, rel)) continue;
    const known = ran.get(rel.toLowerCase()) ?? new Map();
    for (const [line, hit] of Object.entries(lines)) {
      // 1 ran, -1 executable and never ran, -2 unreachable.
      if (hit === 1) known.set(Number(line), true);
      else if (hit === -1 && !known.has(Number(line))) known.set(Number(line), false);
    }
    ran.set(rel.toLowerCase(), known);
  }
}

function ranges(numbers) {
  const out = [];
  for (const n of numbers) {
    const last = out.at(-1);
    if (last && n === last[1] + 1) last[1] = n;
    else out.push([n, n]);
  }
  return out.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`));
}

const walked = [...walk(manifest)];
const sources = walked.filter((rel) => isFirstParty(manifest, rel) && isSource(manifest, rel));
// PHP the manifest does not declare is in neither list below: the report would look complete without it.
const undeclared = undeclaredPhp(manifest, walked);
if (undeclared.length) {
  report.undeclaredPhp = undeclared;
  report.warnings.push(`${undeclared.length} first-party files hold PHP that the manifest does not declare (extensions, sources): whether they ran is not measured`);
}
report.neverLoaded = [];
report.loadedLinesUnmeasured = [];
report.partlyRun = [];
report.fullyRun = 0;
for (const rel of sources.sort()) {
  const lines = ran.get(rel.toLowerCase());
  if (!lines) { (loaded.has(rel.toLowerCase()) ? report.loadedLinesUnmeasured : report.neverLoaded).push(rel); continue; }
  const idle = [...lines].filter(([, hit]) => !hit).map(([n]) => n).sort((a, b) => a - b);
  if (idle.length) report.partlyRun.push({ file: rel, executable: lines.size, neverRan: idle.length, lines: ranges(idle) });
  else report.fullyRun++;
}
report.sourceFiles = sources.length;
const usable = report.runs - report.runsWithoutDriver;
if (!report.runs) report.warnings.push('no coverage file: the prepend file was not loaded');
else if (!ran.size && !loaded.size) report.warnings.push(`no file a run loaded is under ${pathBase.root}: the run was made from another path, pass --run-root`);
else if (!usable) report.warnings.push('no run had a coverage driver loaded: which files loaded is known (neverLoaded), which lines ran is not; start the binary with Xdebug in coverage mode');
report.filesLoaded = new Set([...loaded, ...ran.keys()]).size;
report.root = manifest.root;
report.loadedFirstParty = sources.filter((rel) => !report.neverLoaded.includes(rel));
report.loadedOutsidePerimeter = [...elsewhere].sort();
if (written.length) {
  report.firstRun = new Date(Math.min(...written)).toISOString();
  report.lastRun = new Date(Math.max(...written)).toISOString();
  if (Math.max(...written) - Math.min(...written) > mixedAfter) report.warnings.push('the folder holds runs written more than half an hour apart: an earlier pass is probably added to this one, empty the folder and run again');
}
if (report.php.length > 1) report.warnings.push(`runs of several PHP versions are added up (${report.php.join(', ')}): a line run under one counts as run`);
if (report.runsWithoutDriver && usable) report.warnings.push(`${report.runsWithoutDriver} runs had no coverage driver: what they executed is not counted`);
explain(report, howToRead);
finish(report, usable && ran.size ? (undeclared.length ? 1 : 0) : 2, [{ versions: report.php, from: written.length ? Math.min(...written) : 0 }]);
