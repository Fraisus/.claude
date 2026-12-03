#!/usr/bin/env node
// Proves the code outside the first-party perimeter was left untouched.
// Usage: node fingerprint.mjs snapshot <manifest.json> <snapshot.json> [--keep <dir>]
//        node fingerprint.mjs verify   <manifest.json> <snapshot.json>
// --keep copies every first-party file as it is now (sources, and the configuration files kept beside them): the way
// back when the project has no version control, and the line reference log-diagnostics.mjs needs once fixes have
// moved lines (--before).
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { copyFile, mkdir, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { isFirstParty, isSource, loadManifest, parseArgs, pool, walk } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const [mode, manifestFile, snapshotFile] = args._;
if (!['snapshot', 'verify'].includes(mode) || !manifestFile || !snapshotFile) {
  console.error('usage: fingerprint.mjs snapshot|verify <manifest.json> <snapshot.json> [--keep <dir>]');
  process.exit(2);
}
const manifest = loadManifest(manifestFile);

// Source files and every file small enough to be code are compared by content. Large files (media, archives) by
// size and modification time: hashing them costs minutes. A file is compared the way its snapshot recorded it.
const hashedBelow = 1024 * 1024;
async function print(rel, recorded) {
  const abs = join(manifest.root, rel);
  const { size, mtimeMs } = await stat(abs);
  const byStat = recorded === undefined ? !isSource(manifest, rel) && size > hashedBelow : recorded.startsWith('stat:');
  if (byStat) return `stat:${size}:${Math.round(mtimeMs)}`;
  const hash = createHash('sha256');
  await pipeline(createReadStream(abs), hash);
  return hash.digest('hex');
}

const before = mode === 'verify' ? JSON.parse(readFileSync(snapshotFile, 'utf8')) : {};

async function fingerprint() {
  const outside = [];
  const kept = [];
  for (const rel of walk(manifest)) {
    if (!isFirstParty(manifest, rel)) outside.push(rel);
    else kept.push(rel);
  }
  const prints = {};
  let done = 0;
  const started = Date.now();
  const progress = setInterval(() => console.error(`${done}/${outside.length} files, ${Math.round((Date.now() - started) / 1000)} s`), 10000);
  await pool(outside, 32, async (rel) => { prints[rel] = await print(rel, before[rel]); done++; });
  clearInterval(progress);
  return { prints: Object.fromEntries(Object.entries(prints).sort(([a], [b]) => a.localeCompare(b))), kept };
}

const { prints: current, kept } = await fingerprint();
if (mode === 'snapshot') {
  writeFileSync(snapshotFile, JSON.stringify(current));
  if (args.keep) {
    await pool(kept, 32, async (rel) => {
      await mkdir(dirname(join(args.keep, rel)), { recursive: true });
      await copyFile(join(manifest.root, rel), join(args.keep, rel));
    });
  }
  console.log(JSON.stringify({ files: Object.keys(current).length, snapshot: snapshotFile, kept: args.keep ? kept.length : 0 }));
} else {
  const report = {
    files: Object.keys(before).length,
    modified: Object.keys(before).filter((rel) => rel in current && current[rel] !== before[rel]),
    removed: Object.keys(before).filter((rel) => !(rel in current)),
    added: Object.keys(current).filter((rel) => !(rel in before)),
  };
  console.log(JSON.stringify(report, null, 1));
  process.exit(report.modified.length + report.removed.length + report.added.length ? 1 : 0);
}
