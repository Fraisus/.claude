#!/usr/bin/env node
// Compares what two PHP binaries offer once each has loaded the configuration file of the server for its version.
// Without that file a directive owned by an extension the server loads is missing on both sides and is never reported.
// removedDirectives: known to A, unknown to B (a project or server setting of that name no longer does anything).
// defaultChanged: built-in default differs. valueChanged: effective value differs under the two server files.
// alsoLoaded: files PHP read on top of the one asked for (a scanned folder): what is compared includes them.
// missingExtensions: loaded by A, not by B. notCompared: forced here so that startup messages are shown instead of
// being written to the log the configuration file names.
// Usage: node config-diff.mjs <php-a> <php.ini-a> <php-b> <php.ini-b>
import { discardLog, execPhp, finish, sameFile, whyFailed } from './lib.mjs';

const [phpA, iniA, phpB, iniB] = process.argv.slice(2);
if (!iniB) {
  console.error('usage: config-diff.mjs <php-a> <php.ini-a> <php-b> <php.ini-b>');
  process.exit(2);
}
const marker = '@@config@@';
// error_log is among them: discardLog sets it, so that the server's log is left alone.
const forced = { display_startup_errors: '1', display_errors: '1', log_errors: '0', error_log: '' };
const forcing = [...Object.entries(forced).flatMap(([k, v]) => ['-d', `${k}=${v}`]), ...discardLog];
const probe = `echo '${marker}', json_encode(array(PHP_VERSION, (string) php_ini_loaded_file(), ini_get_all(null, false), array_map('strtolower', array_merge(get_loaded_extensions(), get_loaded_extensions(true))), (string) php_ini_scanned_files()));`;

async function read(binary, flags) {
  const run = await execPhp(binary, [...flags, ...forcing, '-r', probe]);
  const at = run.stdout.indexOf(marker);
  if (at < 0) throw new Error(`${binary}: ${whyFailed(run, binary)}`);
  const [version, ini, directives, extensions, scanned] = JSON.parse(run.stdout.slice(at + marker.length));
  const alsoLoaded = scanned.split(',').map((f) => f.trim().replace(/\\/g, '/')).filter(Boolean);
  for (const name of Object.keys(forced)) delete directives[name];
  return { version, ini, directives, extensions, alsoLoaded, startup: (run.stdout.slice(0, at) + run.stderr).trim().split(/\r?\n/).filter(Boolean) };
}

async function side(binary, ini) {
  const configured = await read(binary, ['-c', ini]);
  if (!sameFile(configured.ini, ini)) {
    throw new Error(`${binary}: asked to load ${ini}, loaded ${configured.ini || 'no file'}`);
  }
  return { configured, bare: await read(binary, ['-n']) };
}

try {
  const [a, b] = [await side(phpA, iniA), await side(phpB, iniB)];
  const changed = (x, y) => Object.keys(x).filter((k) => k in y && x[k] !== y[k]).sort().map((k) => ({ directive: k, a: x[k], b: y[k] }));
  finish({
    a: { version: a.configured.version, ini: a.configured.ini.replace(/\\/g, '/'), alsoLoaded: a.configured.alsoLoaded, startupMessages: a.configured.startup },
    b: { version: b.configured.version, ini: b.configured.ini.replace(/\\/g, '/'), alsoLoaded: b.configured.alsoLoaded, startupMessages: b.configured.startup },
    removedDirectives: Object.keys(a.configured.directives).filter((k) => !(k in b.configured.directives)).sort(),
    missingExtensions: a.configured.extensions.filter((e) => !b.configured.extensions.includes(e)).sort(),
    defaultChanged: changed(a.bare.directives, b.bare.directives),
    valueChanged: changed(a.configured.directives, b.configured.directives),
    notCompared: Object.keys(forced),
  }, 0, [{ versions: [a.configured.version, b.configured.version] }]);
} catch (error) {
  console.error(error.message);
  process.exit(2);
}
