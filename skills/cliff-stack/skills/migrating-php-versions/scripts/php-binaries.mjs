#!/usr/bin/env node
// Lists the PHP CLI binaries reachable on this machine: PATH plus the search roots given as arguments.
// Each binary is probed twice: without any configuration (what the build itself contains), then with the
// configuration it loads by default, whose startup messages are reported.
// Usage: node php-binaries.mjs [--depth 4] [root ...]
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { discardLog, parseArgs, statOrNull } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const depth = Number(args.depth ?? 4);
const name = process.platform === 'win32' ? 'php.exe' : 'php';
const found = new Set();

function search(dir, left) {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = join(dir, e.name);
    const kind = e.isSymbolicLink() ? statOrNull(full) : e;
    if (kind?.isFile() && e.name.toLowerCase() === name) found.add(full);
    else if (kind?.isDirectory() && left > 0) search(full, left - 1);
  }
}

for (const dir of (process.env.PATH ?? '').split(delimiter)) {
  if (dir && existsSync(join(dir, name))) found.add(join(dir, name));
}
for (const root of args._) search(root, depth);

const marker = '@@probe@@';
const probe = `echo '${marker}', PHP_VERSION, '|', PHP_VERSION_ID, '|', PHP_ZTS, '|', (string) php_ini_loaded_file(), '|', implode(',', get_loaded_extensions());`;

/** Runs the probe; everything PHP prints outside the marker line is a startup message. */
function run(path, flags) {
  const r = spawnSync(path, [...flags, '-d', 'display_startup_errors=1', '-d', 'display_errors=1', '-d', 'log_errors=0', ...discardLog, '-r', probe], { encoding: 'utf8', timeout: 15000 });
  const out = `${r.stdout ?? ''}\n${r.stderr ?? ''}`;
  const at = out.indexOf(marker);
  if (r.error || at < 0) return { error: (r.error?.message ?? out.trim().split('\n')[0]) || 'no output' };
  const [version, id, zts, ini, extensions] = out.slice(at + marker.length).split('\n')[0].trim().split('|');
  const messages = (out.slice(0, at) + out.slice(at).split('\n').slice(1).join('\n')).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return { version, id: Number(id), threadSafe: zts === '1', ini: ini.replace(/\\/g, '/') || null, extensions: extensions.toLowerCase().split(','), messages };
}

const binaries = [];
for (const path of found) {
  const posix = path.replace(/\\/g, '/');
  const bare = run(path, ['-n']);
  if (bare.error) { binaries.push({ path: posix, error: bare.error }); continue; }
  const configured = run(path, []);
  binaries.push({
    version: bare.version,
    id: bare.id,
    threadSafe: bare.threadSafe,
    path: posix,
    builtinExtensions: bare.extensions,
    defaultConfig: configured.error
      ? { error: configured.error }
      : { ini: configured.ini, addedExtensions: configured.extensions.filter((e) => !bare.extensions.includes(e)), startupMessages: configured.messages },
  });
}
binaries.sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
console.log(JSON.stringify(binaries, null, 1));
