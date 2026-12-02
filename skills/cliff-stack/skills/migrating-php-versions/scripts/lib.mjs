import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const toPosix = (p) => p.replace(/\\/g, '/');
const trimSlashes = (p) => toPosix(p).replace(/^\.?\/+|\/+$/g, '');

export function loadManifest(file) {
  const m = JSON.parse(readFileSync(file, 'utf8'));
  for (const key of ['root', 'firstParty']) {
    if (!m[key] || !m[key].length) throw new Error(`manifest: "${key}" is required`);
  }
  return {
    ...m,
    root: toPosix(resolve(m.root)),
    firstParty: m.firstParty.map(trimSlashes),
    exclude: (m.exclude ?? []).map(trimSlashes),
    extensions: m.extensions ?? ['php'],
    skip: (m.skip ?? ['.git']).map(trimSlashes),
  };
}

const under = (rel, paths) => paths.some((p) => rel === p || rel.startsWith(p + '/'));

/** A path is first-party when it sits under a declared path and under none of the embedded third-party ones. */
export const isFirstParty = (m, rel) => under(rel, m.firstParty) && !under(rel, m.exclude);

export const isSource = (m, rel) => m.extensions.includes(rel.split('.').pop().toLowerCase());

export function* walk(m, dir = '') {
  for (const entry of readdirSync(join(m.root, dir), { withFileTypes: true })) {
    const rel = dir ? `${dir}/${entry.name}` : entry.name;
    if (under(rel, m.skip)) continue;
    if (entry.isDirectory()) yield* walk(m, rel);
    else if (entry.isFile()) yield rel;
  }
}

/** Path from a PHP message as a project-relative posix path, null when outside the root. */
export function relativeToRoot(m, file) {
  const abs = toPosix(file);
  const root = m.root + '/';
  return abs.toLowerCase().startsWith(root.toLowerCase()) ? abs.slice(root.length) : null;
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
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) await worker(items[next++]);
  }));
}
