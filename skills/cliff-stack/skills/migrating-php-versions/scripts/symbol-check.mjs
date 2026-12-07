#!/usr/bin/env node
// Crosses the classes, functions, constants and static members the first-party code uses with what defines them,
// without running any file.
// Definitions are read in every source file under the root (third-party included) and under each --defined-in folder
// (code living outside the root that the project runs with); each binary says what it provides with its configuration.
// What each list holds is said in the report itself, under howToRead.
// Exit 1 when missing, definedNowhere or definedOnlyInUnloaded is not empty, a file could not be read or a binary is
// unusable; 2 when nothing was checked.
// Usage: node symbol-check.mjs <manifest.json> --php <binary> --ini <php.ini|none> [--php ... --ini ...]
//        [--defined-in <folder> ...] [--coverage <report of coverage-report.mjs, as a file>]
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { alsoLoadedNote, execPhp, explain, finish, isFirstParty, isSource, loadManifest, parseArgs, probePhp, undeclaredPhp, uniqueName, walk, whyFailed } from './lib.mjs';

const usesShown = 20;
const outsideExitCode = 'Hors du code de sortie.';
const howToRead = {
  alsoLoaded: alsoLoadedNote,
  missing: 'Employé, défini par aucun fichier, fourni par une partie des binaires seulement (providedBy, missingUnder) : fonction ou classe retirée de PHP, extension que cette configuration ne charge plus, fonction désactivée. Seule liste des constantes, méthodes statiques et constantes de classe (kind) : contrôlées quand la classe est celle de PHP et qu\'une partie des binaires les fournit, donc jamais avec un seul binaire ; écrites seulement dans un attribut, comptées sous PHP 8 seulement, où la ligne n\'est pas un commentaire. Un mot nu du même nom qu\'une telle constante (clé "$a[mot]" dans un texte, cas d\'enum) y figure à tort.',
  definedNowhere: 'Employé, défini par aucun fichier lu, fourni par aucun binaire ; avec un seul binaire, tout ce qui lui manque est ici. Le code avec lequel le projet tourne hors de la racine se donne par --defined-in ; ce qui reste est l\'appel d\'un composant absent de cette installation, ou un nom faux.',
  definedOnlyInUnloaded: 'Employé dans un fichier que la passe a chargé, défini seulement dans des fichiers qu\'elle n\'a jamais chargés ; le code tiers et celui de --defined-in ne comptent comme chargés que si la passe les a inclus sous le nom lu ici. La branche qui l\'emploie s\'arrêtera si rien ne charge ce fichier : l\'exercer avec la donnée qui y mène, sous la version actuelle d\'abord, le défaut pouvant précéder le chantier.',
  onlyAsTextInAnotherCase: `Le nom n'apparaît que comme texte, dans une autre casse que la définition : le plus souvent un mot ordinaire. ${outsideExitCode}`,
  definedOnlyFromPhp8: `Fichiers où du code suit un attribut sur une ligne commençant par #[ (lines), et les classes, fonctions et constantes qu'il définit (names ; une méthode ou une constante de classe n'y figure que par sa ligne). ${outsideExitCode}`,
  attributeLinesAlsoReadBy: 'Binaire antérieur à 8.0 qui relit les fichiers portant un #[ ; ce qu\'il y lit en plus s\'ajoute aux emplois. Un fichier que sa grammaire refuse n\'est pas relu, le contrôle de syntaxe le nomme ; antérieur à 7.0, il dit ce qu\'une ligne #[ cache sans ajouter ses emplois.',
  namedOnly: `Un attribut de compatibilité posé pour une version récente reste sans effet sous une ancienne. ${outsideExitCode}`,
  quoted: `Nom absent d'une partie des binaires, écrit seulement en texte ('nom', 'Classe::méthode') : rappel passé en chaîne, ou simple mot. ${outsideExitCode}`,
  how: 'new, static, extends, trait, call, method, constant : PHP s\'arrête si le symbole manque. type, catch, instanceof : PHP continue tant qu\'aucune valeur ne rencontre le type, puis s\'arrête sur une erreur de type, ou la branche ne correspond plus jamais (une exception retirée n\'est plus attrapée), sans message. attribute : cherché seulement quand le code lit l\'attribut, jamais avant PHP 8. string : nom écrit en texte. name : Nom::class, qui ne charge rien seul mais compose un rappel ou une création d\'objet, compté comme un emploi. Un mot qu\'une version récente réserve reste un appel sous celles qui ne le réservent pas : chaque binaire en juge.',
  nameQuotedInFile: 'Le fichier cite aussi ce nom en texte, souvent un test d\'existence : à lire, la garde n\'est pas prouvée.',
  fileNeverLoaded: 'Emploi dans un fichier que la passe de --coverage n\'a jamais chargé.',
  readWithoutGrammar: 'Ces fichiers se relisent ; le contrôle de syntaxe dit le plus souvent ce qui les arrête. Un fichier dont la syntaxe passe et que la compilation refuse n\'y figure pas.',
  strictArguments: `Appels de fonctions de PHP à un paramètre déclaré tableau, objet, ou seulement nombre. Quand la valeur est autre chose (null, false, une chaîne ; pour un nombre, une chaîne qui n'en est pas un, dont PHP 7 garde ce qu'il lit en tête), PHP 7 avertit et continue le plus souvent, quelques fonctions s'arrêtant déjà ; à partir de 8.0 l'appel s'arrête. Pour un nombre, seuls les arguments qui n'en sont pas un par leur écriture sont listés. Types lus dans les déclarations du binaire le plus récent, qui doit être un PHP 8 ; aucune fonction n'est appelée. refused et toExercise : ${outsideExitCode.toLowerCase()}`,
  refused: 'La valeur écrite dans l\'appel est elle-même refusée (littéral, null à un paramètre qui ne l\'admet pas, ancien ordre des arguments, tableau à un paramètre objet, objet neuf à un paramètre tableau) : chaque entrée se lit et s\'exécute aux deux bouts.',
  toExercise: 'Par fonction et paramètre, les endroits dont l\'argument n\'est écrit ni comme un tableau ni comme un objet neuf, null compris quand la déclaration l\'admet (placesInFilesNeverLoaded : fichiers jamais chargés). La liste ne dit pas ce que vaut la valeur : chaque endroit s\'exerce aux deux bouts avec la valeur vide que le socle rend réellement, et ce qui n\'est pas exercé entre au rapport comme non exécuté.',
  notChecked: 'Ce qu\'une liste vide ne prouve pas, ici comme dans strictArguments ; ce que seul le serveur web fournit ou retire se lit dans une page servie.',
};
const stop = (message) => { console.error(message); process.exit(2); };
const args = parseArgs(process.argv.slice(2), ['php', 'ini', 'defined-in']);
if (!args._[0] || !args.php || args.php.length !== args.ini?.length) {
  stop('usage: symbol-check.mjs <manifest.json> --php <binary> --ini <php.ini|none> [--php ... --ini ...] [--defined-in <folder> ...] [--coverage <coverage-report.json>]');
}
const manifest = loadManifest(args._[0]);
const posix = (p) => p.replace(/\\/g, '/');

// label: how a file is named in the report. Files of the root keep their project-relative path.
// A file reached under several names (a folder given twice, a link, a short name) is one file, first-party as soon
// as one of its names is; every name is kept to read a coverage report.
const files = new Map();
const walked = [...walk(manifest)];
const meet = (path, label, own) => {
  const key = realpathSync.native(path).toLowerCase();
  const known = files.get(key);
  if (!known) { files.set(key, { path, label, own, names: [{ label, own }] }); return; }
  known.names.push({ label, own });
  if (own && !known.own) Object.assign(known, { path, label, own });
};
for (const rel of walked) {
  if (isSource(manifest, rel)) meet(join(manifest.root, rel), rel, isFirstParty(manifest, rel));
}
for (const folder of args['defined-in'] ?? []) {
  const root = posix(resolve(folder));
  if (!existsSync(root)) stop(`--defined-in "${folder}" does not exist`);
  const outside = { ...manifest, root, sources: [] };
  for (const rel of walk(outside)) {
    if (isSource(outside, rel)) meet(join(root, rel), `${root}/${rel}`, false);
  }
}
const own = [...files.values()].filter((f) => f.own);
if (!own.length) stop(`no first-party source file (${manifest.extensions.join(', ')}): nothing checked is not a clean result`);

// neverLoaded: labels of the files the run of --coverage did not load, first-party or not.
let neverLoaded = null;
if (args.coverage) {
  const coverage = JSON.parse(readFileSync(args.coverage, 'utf8'));
  if (![coverage.neverLoaded, coverage.loadedFirstParty, coverage.loadedOutsidePerimeter].every(Array.isArray)) stop(`${args.coverage}: not a report of this version of coverage-report.mjs`);
  if (String(coverage.root).toLowerCase() !== manifest.root.toLowerCase()) stop(`${args.coverage}: made for the root ${coverage.root}, not for ${manifest.root}`);
  // The report and this run must name the same first-party files: one more or one less (a file added since the
  // run, another manifest) and a file would count as loaded without having been looked at.
  const reported = new Set([...coverage.neverLoaded, ...coverage.loadedFirstParty]);
  const ownNames = new Set(own.flatMap((f) => f.names.filter((n) => n.own).map((n) => n.label)));
  const unknown = [...reported].filter((label) => !ownNames.has(label));
  const unreported = [...ownNames].filter((label) => !reported.has(label));
  if (unknown.length) stop(`${args.coverage}: ${unknown.length} files it names are not first-party source files of this manifest (${unknown[0]}): made with another manifest`);
  if (unreported.length) stop(`${args.coverage}: ${unreported.length} first-party files are not in it (${unreported[0]}): added since the run, or made with another manifest; run the pass again`);
  // A file changed since the run may no longer load what it loaded.
  const ranAt = Date.parse(coverage.firstRun);
  const changed = own.filter((f) => !(statSync(f.path).mtimeMs <= ranAt)).map((f) => f.label);
  if (changed.length) stop(`${args.coverage}: ${changed.length} first-party files changed since its first run (${changed[0]}), or it carries no date: run the pass again`);
  if (!coverage.loadedFirstParty.length) stop(`${args.coverage}: the run loaded no first-party file, nothing can be crossed with it`);
  // Code outside the perimeter is loaded only when the run says so, under one of the names it is read by here.
  const loaded = new Set([...coverage.loadedFirstParty, ...coverage.loadedOutsidePerimeter].map((label) => label.toLowerCase()));
  neverLoaded = new Set([...files.values()].filter((f) => !f.names.some((n) => loaded.has(n.label.toLowerCase()))).map((f) => f.label));
}

// What the tokens of a file cannot tell: said in every report, so that an empty list is never read as a proof.
const notChecked = [
  'what is reached through an object (->): methods and properties',
  'a member reached by self::, static:: or parent::, whatever class of PHP it comes from',
  'a constant, a static method or a class constant that no binary given provides: defined at run time or absent, it cannot be told; with one binary none is checked',
  'a constant some file defines counts as defined, whatever its namespace, its class or the condition around it',
  'a name built at run time: a variable used as a class or a function, a name passed in a variable to a function that calls it',
  'a name written only as a text (a callback given as a string) that no file defines and no binary provides: a text is listed only when a file or a binary knows the name, any other text would be',
  'a class named by a word a later version reserves, and any name of a namespace made of such a word: only a global call is followed, the syntax check of that version reports the file',
  'a definition written under a condition counts as defined, whatever the condition (a version test, a function declared only when another is missing)',
  'a definition in a loaded file counts as loaded, even when the lines that hold it did not run',
  'what the web server alone provides or lacks: the binaries answer as the command line',
  'code the project keeps outside its source files (in a database, in a setting) and runs',
  'code written as a text in a source file and compiled at run time (eval)',
];
const report = { files: { firstParty: own.length, readForDefinitions: files.size }, binaries: [], notChecked, warnings: [] };
const binaries = [];
const labels = new Set();
for (const [n, binary] of args.php.entries()) {
  const probe = await probePhp(binary, args.ini[n]);
  if (probe.unusable) { report.binaries.push({ binary, unusable: probe.unusable }); continue; }
  const label = uniqueName(labels, probe.version);
  binaries.push({ binary, label, ...probe });
  report.binaries.push({ binary: posix(binary), version: label, ini: args.ini[n] === 'none' ? null : posix(args.ini[n]), ...(probe.alsoLoaded.length ? { alsoLoaded: probe.alsoLoaded } : {}) });
}
if (!binaries.length) finish(report, 2);
if (args.ini.includes('none')) report.warnings.push('--ini none: a binary answers without the extensions the server loads, so their functions are under definedNowhere and their calls are not in strictArguments; give the configuration file of the server');

const here = dirname(fileURLToPath(import.meta.url));
// The helper is the only file PHP runs: the files a configuration would add around it are left out.
// Short tags are read as code whatever the configuration: a server may allow them.
async function ask(binary, helper, lines, ...more) {
  const marker = `--symbols-${process.pid}-${helper}--`;
  const run = await execPhp(binary.binary, [...binary.config, '-d', 'memory_limit=-1', '-d', 'display_errors=stderr', '-d', 'log_errors=0', '-d', 'auto_prepend_file=', '-d', 'auto_append_file=', '-d', 'short_open_tag=1', join(here, helper), marker, ...more], { input: lines.join('\n'), timeout: 600000 });
  const at = run.stdout.indexOf(marker);
  if (run.failed || at < 0) stop(`${binary.binary}: ${whyFailed(run, binary.binary)}`);
  return run.stdout.slice(at + marker.length);
}

// Tokens are read once, by the most recent binary: it knows every syntax the others accept.
const reader = binaries.reduce((a, b) => (b.id > a.id ? b : a));
// Asked by lots: the answer for a whole large project would not fit in one output.
const lot = 400;
const wanted = [...files.values()].map((f) => `${f.own ? 'u' : 'd'}|${f.path}`);
const read = {};
for (let from = 0; from < wanted.length; from += lot) Object.assign(read, JSON.parse(await ask(reader, 'symbols.php', wanted.slice(from, from + lot))));
// Before PHP 8, "#[" opens a comment that runs to the end of its line: the files that hold one are read again by the
// most recent binary older than 8.0. A file its parser refuses does not run there, and the syntax check names it;
// before 7.0 a binary has no parser to ask: its reading tells what a "#[" line hides, its uses are not added.
const older = binaries.filter((b) => b.id < 80000).reduce((a, b) => (!a || b.id > a.id ? b : a), null);
const asOlder = {};
if (older) {
  const marked = wanted.filter((line) => read[line.slice(2)]?.attributeMark);
  for (let from = 0; from < marked.length; from += lot) Object.assign(asOlder, JSON.parse(await ask(older, 'symbols.php', marked.slice(from, from + lot))));
  if (marked.length) report.attributeLinesAlsoReadBy = older.label;
}
report.tokensReadBy = reader.label;

// PHP compares class and function names without case, for the letters A to Z only.
const fold = (name) => name.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
// Constants keep their case; the class that holds one does not.
const norm = (kind, name) => (kind === 'x' ? name : kind === 'n' ? `${fold(name.split('::')[0])}::${name.split('::')[1]}` : fold(name));
const members = new Set(['x', 'm', 'n']);
const defined = { c: new Map(), f: new Map(), x: new Map(), m: new Map(), n: new Map() };
const define = (kind, name, label) => {
  const known = defined[kind].get(norm(kind, name)) ?? { name, files: [] };
  known.files.push(label);
  defined[kind].set(norm(kind, name), known);
};
const unreadable = [];
const loose = [];
const groups = new Map();
const dynamic = [];
const evals = [];
const hiddenBefore8 = [];
const useKey = (use) => JSON.stringify([use.k, use.h, use.n, use.alt ?? null]);
const added = (list, more, key) => { const known = new Set(list.map(key)); return more.filter((item) => !known.has(key(item))); };
for (const file of files.values()) {
  const found = read[file.path];
  if (!found) { if (file.own) unreadable.push(file.label); continue; }
  for (const name of found.classes) define('c', name, file.label);
  for (const name of found.functions) define('f', name, file.label);
  for (const name of found.constants) define('x', name, file.label);
  const before8 = asOlder[file.path] && (!asOlder[file.path].loose || !asOlder[file.path].grammar) ? asOlder[file.path] : null;
  if (before8) {
    const names = ['classes', 'functions', 'constants'].flatMap((list) => added(before8[list], found[list], String));
    if (names.length || before8.codeAfterAttribute.length) hiddenBefore8.push({ file: file.label, lines: before8.codeAfterAttribute, names });
  }
  if (!file.own) continue;
  if (before8 && !before8.loose) {
    found.uses.push(...added(found.uses, before8.uses, useKey));
    found.calls.push(...added(found.calls, before8.calls, JSON.stringify));
    found.evals.push(...added(found.evals, before8.evals, String));
  }
  if (found.loose) loose.push(file.label);
  if (found.dynamic) dynamic.push({ file: file.label, places: found.dynamic });
  if (found.evals.length) evals.push({ file: file.label, lines: found.evals });
  for (const use of found.uses) {
    // Each use is satisfied by any of its readings: a quoted name is a class or a function, an unqualified call
    // is the function of its namespace or the global one.
    // k: a word the reader reserves, a function call under the binaries that do not.
    const readings = use.k === 's' ? [['c', use.n], ['f', use.n]] : use.k === 'k' ? [['f', use.n]] : [[use.k, use.n], ...(use.alt ? [[use.k, use.alt]] : [])];
    const key = `${use.k}|${readings.map(([kind, name]) => norm(kind, name)).join('|')}`;
    const group = groups.get(key) ?? { name: use.alt ?? use.n, kind: { c: 'class', f: 'function', k: 'function', s: 'quoted', x: 'constant', m: 'static method', n: 'class constant' }[use.k], member: members.has(use.k), reserved: use.k === 'k', readings, uses: [] };
    group.uses.push({ file: file.label, line: use.l, how: use.h, ...(use.c > 1 ? { times: use.c } : {}), written: use.n });
    groups.set(key, group);
  }
}

// The class that holds a member is asked too: a member is missing only where its class is not.
const holder = (group) => fold(group.readings[0][1].split('::')[0]);
const asked = [...new Set([...groups.values()].flatMap((g) => [...g.readings.map(([kind, name]) => `${kind}|${norm(kind, name)}`), ...(g.reserved ? [`k|${fold(g.name)}`] : []), ...(g.member && g.readings[0][0] !== 'x' ? [`c|${holder(g)}`] : [])]))];
for (const binary of binaries) {
  const yes = (await ask(binary, 'symbols-provided.php', asked)).split(/\r?\n/);
  // Under a binary that reserves the word, "word(" is the language itself: nothing is missing there.
  binary.provides = new Set(yes.map((line) => line.replace(/^k\|/, 'f|')));
}

// A file that also quotes the name it uses often tests it first (function_exists, class_exists): said, never assumed.
const quotedIn = new Set([...groups.values()].filter((g) => g.kind === 'quoted').flatMap((g) => g.uses.map((use) => `${use.file}|${fold(use.written)}`)));
const shown = (uses) => ({
  occurrences: uses.reduce((sum, u) => sum + (u.times ?? 1), 0),
  uses: uses.slice(0, usesShown).map(({ written, ...use }) => ({ ...use, ...(neverLoaded?.has(use.file) ? { fileNeverLoaded: true } : {}), ...(use.how !== 'string' && quotedIn.has(`${use.file}|${fold(written.split('\\').pop())}`) ? { nameQuotedInFile: true } : {}) })),
});
const byName = (a, b) => a.name.localeCompare(b.name);
report.missing = [];
report.definedNowhere = [];
report.quoted = [];
report.namedOnly = [];
if (neverLoaded) report.definedOnlyInUnloaded = [];
let onlyOtherCase = 0;
for (const group of groups.values()) {
  // A constant some file defines counts as defined whatever its namespace.
  const definitions = group.readings.map(([kind, name]) => ({ kind, ...defined[kind].get(kind === 'x' ? name.split('\\').pop() : norm(kind, name)) })).filter((d) => d.files);
  const providedBy = binaries.filter((b) => group.readings.some(([kind, name]) => b.provides.has(`${kind}|${norm(kind, name)}`))).map((b) => b.label);
  if (providedBy.length === binaries.length) continue;
  const lacking = binaries.map((b) => b.label).filter((label) => !providedBy.includes(label));
  if (group.member) {
    // Told apart only when a part of the binaries provides it; a class some file defines is not PHP's own, and
    // where the class itself is missing the class is what the report names.
    const ofFile = group.readings[0][0] !== 'x' && defined.c.has(holder(group));
    const withClass = group.readings[0][0] === 'x' ? lacking : lacking.filter((label) => binaries.find((b) => b.label === label).provides.has(`c|${holder(group)}`));
    // Written only inside attributes, it is looked up by PHP 8 alone: before, the line is a comment.
    const lookedUp = group.uses.every((use) => use.how === 'attribute') ? withClass.filter((label) => binaries.find((b) => b.label === label).id >= 80000) : withClass;
    if (providedBy.length && !definitions.length && !ofFile && lookedUp.length) {
      report.missing.push({ name: group.name, kind: group.kind, providedBy, missingUnder: lookedUp, ...shown(group.uses) });
    }
    continue;
  }
  // An attribute nobody reads never makes PHP look the class up: listed, not counted.
  if (group.uses.every((use) => use.how === 'attribute')) {
    if (!definitions.length) report.namedOnly.push({ name: group.name, ...(providedBy.length ? { providedBy, missingUnder: lacking } : {}), ...shown(group.uses) });
    continue;
  }
  if (!definitions.length) {
    if (group.kind === 'quoted') { if (providedBy.length) report.quoted.push({ name: group.name, providedBy, missingUnder: lacking, ...shown(group.uses) }); continue; }
    if (providedBy.length) report.missing.push({ name: group.name, kind: group.kind, providedBy, missingUnder: lacking, ...shown(group.uses) });
    else report.definedNowhere.push({ name: group.name, kind: group.kind, ...shown(group.uses) });
    continue;
  }
  const definedIn = [...new Set(definitions.flatMap((d) => d.files))];
  if (!neverLoaded || !definedIn.every((label) => neverLoaded.has(label))) continue;
  const loaded = group.uses.filter((use) => !neverLoaded.has(use.file));
  if (!loaded.length) continue;
  // A text in another case than the definition is more often a word than this name: said, and counted apart.
  const otherCase = (use) => use.how === 'string' && !definitions.some((d) => d.name === use.written);
  if (loaded.every(otherCase)) onlyOtherCase++;
  report.definedOnlyInUnloaded.push({ name: definitions[0].name, kind: definitions[0].kind === 'c' ? 'class' : 'function', definedIn, ...(lacking.length < binaries.length ? { missingUnder: lacking } : {}), ...(loaded.every(otherCase) ? { onlyAsTextInAnotherCase: true } : {}), ...shown(loaded) });
}
for (const list of [report.missing, report.definedNowhere, report.quoted, report.namedOnly, report.definedOnlyInUnloaded ?? []]) list.sort(byName);
if (report.definedOnlyInUnloaded?.some((s) => s.kind === 'class')) report.warnings.push('a class that an autoloader loads on demand is listed under definedOnlyInUnloaded like any other: each is read against the autoloader');
if (report.namedOnly.length) report.warnings.push(`${report.namedOnly.length} classes defined nowhere are only named by an attribute: PHP never looks them up unless the code reads the attribute`);

// strictArguments: calls of functions PHP provides, at the parameters it declares as an array or an object, or as
// a number only. PHP 7 mostly warns and goes on when such a parameter gets anything else; from 8.0 the call stops on
// a TypeError.
// The types are read from the declarations of the most recent binary; no function is called.
const strictTypesFrom = 80000;
const acceptsScalar = new Set(['int', 'float', 'string', 'bool', 'mixed', 'callable']);
const noValue = new Set(['null', 'false', 'true']);
if (reader.id < strictTypesFrom) {
  report.strictArguments = { unavailable: `no binary given is PHP 8.0 or later: ${reader.label} does not declare the types of its functions` };
} else {
  const calls = [];
  for (const file of own) {
    const found = read[file.path];
    if (!found) continue;
    for (const call of found.calls) {
      // A function of a namespace that a file defines is the one called; a global one may be PHP's own.
      if (call.n.includes('\\') && defined.f.has(fold(call.n))) continue;
      calls.push({ name: fold(call.alt ?? call.n), file: file.label, line: call.l, shapes: call.a });
    }
  }
  const parse = (written) => {
    const [, named = null, shape, callee = null] = written.match(/^(?:([^=:]+)=)?([a-z])(?::(.+))?$/) ?? [];
    return { named, shape, callee };
  };
  const callees = calls.flatMap((c) => c.shapes.map((w) => parse(w).callee).filter(Boolean));
  const declared = new Map();
  const returns = new Map();
  for (const line of (await ask(reader, 'symbols-provided.php', [...new Set([...calls.map((c) => `p|${c.name}`), ...callees.map((f) => `r|${f}`)])])).split(/\r?\n/)) {
    const [, kind, name, rest] = line.match(/^([pr])\|([^|]+)\|(.*)$/) ?? [];
    if (kind === 'p') declared.set(name, JSON.parse(rest).map(([parameter, type, variadic], n) => ({ parameter, type, variadic, n: n + 1 })));
    if (kind === 'r') returns.set(name, rest);
  }
  // A number by its declaration: null and booleans pass a numeric parameter without stopping.
  const numericOnly = (type, extra = []) => {
    const atoms = type.replace(/^\?/, '').toLowerCase().split('|').filter((a) => a && !noValue.has(a) && !extra.includes(a));
    return atoms.length > 0 && atoms.every((a) => a === 'int' || a === 'float');
  };
  const refused = [];
  const places = new Map();
  const placeOf = (where, call) => {
    const key = `${where.function}|${where.parameter}`;
    const entry = places.get(key) ?? { ...where, places: new Set(), ...(neverLoaded ? { placesInFilesNeverLoaded: new Set() } : {}) };
    (neverLoaded?.has(call.file) ? entry.placesInFilesNeverLoaded : entry.places).add(`${call.file}:${call.line}`);
    places.set(key, entry);
  };
  let unpacked = 0;
  for (const call of calls) {
    const parameters = declared.get(call.name);
    if (!parameters) continue;
    let position = 0;
    for (const written of call.shapes) {
      if (written === 's') { unpacked++; break; }
      const { named, shape, callee } = parse(written);
      const p = named ? parameters.find((q) => q.parameter === named) : parameters[position++] ?? parameters.findLast((q) => q.variadic);
      if (!p?.type) continue;
      const where = { function: call.name, parameter: `#${p.n} $${p.parameter}`, type: p.type };
      const atoms = p.type.replace(/^\?/, '').toLowerCase().split('|');
      const kinds = atoms.filter((a) => !noValue.has(a));
      if (numericOnly(p.type)) {
        // A string that is no number stops here from 8.0; PHP 7 warned and kept what it could read ("250 000" gave 250).
        if (shape === 'o' || (shape === 'c' && !numericOnly(returns.get(callee) ?? '', ['bool']))) placeOf(where, call);
        continue;
      }
      if (!kinds.length || atoms.some((a) => acceptsScalar.has(a))) continue;
      const nullable = p.type.startsWith('?') || atoms.includes('null');
      const takesArray = kinds.includes('array') || kinds.includes('iterable');
      if ((shape === 'a' && takesArray) || (shape === 'n' && kinds.some((a) => a !== 'array'))) continue;
      // null where the declaration admits it is still listed: a function may refuse it by the other arguments given.
      if (shape === 'l' || (shape === 'z' && !nullable) || shape === 'a' || shape === 'n') {
        refused.push({ ...where, given: { l: 'a literal scalar', z: 'null', a: 'an array', n: 'a new object' }[shape], file: call.file, line: call.line });
        continue;
      }
      placeOf(where, call);
    }
  }
  const toExercise = [...places.values()].map((e) => ({ ...e, places: [...e.places], ...(e.placesInFilesNeverLoaded ? { placesInFilesNeverLoaded: [...e.placesInFilesNeverLoaded] } : {}) }))
    .sort((a, b) => `${a.function}${a.parameter}`.localeCompare(`${b.function}${b.parameter}`));
  report.strictArguments = {
    typesReadBy: reader.label,
    refused,
    toExercise,
    callsWithUnpackedArguments: unpacked,
    notChecked: [
      'the value each place receives: a place is listed because its argument is not written in the type declared, only a run with the data that reaches the line tells what it gets',
      'whether PHP 7 already stopped there: a few functions did, and a refused value may break under every version',
      'a new object of another class than the one declared',
      'a function of a namespace defined only in a file that is not loaded: PHP then calls its own, the call is not listed',
      'a parameter the function declares without a type or as mixed, and whose value it still checks itself',
      'null given where a scalar is declared: deprecated from 8.1 without stopping, read in the log of a run',
      'the methods of the classes PHP provides, and a function reached by a callback or by a name built at run time',
      'the arguments that follow an unpacked one (...$list)',
      'a function a file also defines (a polyfill): the declaration read is the one of PHP',
      'a value that is not a number in a calculation, and an argument outside the domain the function accepts: both stop from 8.0, only a run with such a value shows them',
      'a numeric parameter given a cast, a calculation, constants or the result of a function of PHP declared to return a number: not listed, though a constant may hold a text',
    ],
  };
  if (refused.length) report.warnings.push(`${refused.length} calls give a function of PHP a value its parameter refuses as written, a TypeError from 8.0 as soon as the line runs; listed to be read, they do not change the exit code`);
  if (toExercise.length) report.warnings.push(`strictArguments.toExercise: ${toExercise.reduce((sum, e) => sum + e.places.length + (e.placesInFilesNeverLoaded?.length ?? 0), 0)} calls stop from PHP 8.0 when the value is not of the type declared (array, object, or a number); listed to be exercised, they do not change the exit code`);
  if (binaries.every((b) => b.id >= strictTypesFrom)) report.warnings.push('every binary given is PHP 8.0 or later: strictArguments changes nothing between them, it matters for code coming from PHP 7');
}

const undeclared = undeclaredPhp(manifest, walked);
if (undeclared.length) {
  report.undeclaredPhp = undeclared;
  report.warnings.push(`${undeclared.length} first-party files hold PHP that the manifest does not declare (extensions, sources): their symbols are not read`);
}
if (unreadable.length) {
  report.unreadable = unreadable;
  report.warnings.push(`${unreadable.length} first-party files could not be read: their symbols are not checked`);
}
if (loose.length) {
  report.readWithoutGrammar = loose;
  report.warnings.push(`${loose.length} first-party files are refused by the parser of ${reader.label} (short tags read as code): they are read without its grammar, a reserved word used there as a name may be taken for the keyword, which may add an alert or hide one`);
}
if (hiddenBefore8.length) {
  report.definedOnlyFromPhp8 = hiddenBefore8;
  report.warnings.push(`${hiddenBefore8.length} files hold code on a line that starts with #[, a comment for ${older.label}: what the line defines (a class, a function, a method, a constant) or runs does not exist there, and still counts as defined in this report`);
}
if (evals.length) {
  report.compiledAtRunTime = evals;
  report.warnings.push(`${evals.length} first-party files compile a text at run time (eval): the code they run is not read, it is found and read by hand`);
}
if (dynamic.length) {
  report.dynamic = { places: dynamic.reduce((sum, d) => sum + d.places, 0), files: dynamic.sort((a, b) => b.places - a.places).slice(0, usesShown) };
  report.warnings.push(`${report.dynamic.places} places build a class or function name at run time (new $name, $name()): what they reach is not checked, a name absent here is not proven unused`);
}
if (report.definedNowhere.length) report.warnings.push(`${report.definedNowhere.length} names are defined by no file read and provided by no binary: code living outside the root is named with --defined-in`);
if (report.quoted.length) report.warnings.push(`${report.quoted.length} names some binaries lack appear as text only: each is read to tell a callback from a word`);
if (binaries.length === 1) report.warnings.push('one binary: nothing is compared across versions, what it lacks is under definedNowhere');
if (!neverLoaded) report.warnings.push('no --coverage: symbols defined only in files a run never loads are not looked for');

explain(report, howToRead);
const unloadedCounted = (report.definedOnlyInUnloaded?.length ?? 0) - onlyOtherCase;
const failed = report.missing.length || report.definedNowhere.length || unloadedCounted || undeclared.length || unreadable.length || binaries.length < args.php.length;
finish(report, failed ? 1 : 0, [{ versions: binaries.map((b) => b.version) }]);
