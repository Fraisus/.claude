#!/usr/bin/env node
// Lints every first-party source file of a manifest with each PHP binary given.
// It sees parse errors and compile-time deprecations only: runtime deprecations need log-diagnostics.mjs.
// Usage: node lint-matrix.mjs <manifest.json> --php <binary> [--php <binary> ...] [--jobs 8]
import { join } from 'node:path';
import { execPhp, isFirstParty, isSource, loadManifest, parseArgs, phpLevels, pool, under, walk } from './lib.mjs';

const args = parseArgs(process.argv.slice(2), ['php']);
const jobs = Number(args.jobs ?? 8);
const diagnostic = new RegExp(`^(?:PHP )?(${phpLevels}):\\s+(.*) in .*? on line (\\d+)$`);
if (!args._[0] || !args.php || !(jobs >= 1)) {
  console.error('usage: lint-matrix.mjs <manifest.json> --php <binary> [--php <binary> ...] [--jobs 8]');
  process.exit(2);
}
const manifest = loadManifest(args._[0]);
const files = [...walk(manifest)].filter((rel) => isFirstParty(manifest, rel) && isSource(manifest, rel));
const empty = manifest.firstParty.filter((p) => !files.some((rel) => under(rel, [p])));
if (!files.length) {
  console.error(`no source file (${manifest.extensions.join(', ')}) under: ${empty.join(', ') || '.'}; nothing linted is not a clean result`);
  process.exit(2);
}
const flags = ['-n', '-d', 'error_reporting=-1', '-d', 'display_errors=1', '-d', 'log_errors=0'];

const php = async (binary, argv) => {
  const { failed, stdout, stderr } = await execPhp(binary, argv);
  return { failed, out: stdout + stderr };
};

// A declared folder may hold no PHP at all (templates of another language): named, the others are still linted.
const report = { files: files.length, ...(empty.length ? { pathsWithoutSource: empty } : {}), binaries: [] };
let failed = false;
for (const binary of args.php) {
  const probe = await php(binary, ['-n', '-r', 'echo PHP_VERSION;']);
  if (probe.failed) {
    report.binaries.push({ binary, unusable: probe.out.trim().split(/\r?\n/)[0] });
    failed = true;
    continue;
  }
  const diagnostics = [];
  await pool(files, jobs, async (rel) => {
    const { failed: exited, out } = await php(binary, [...flags, '-l', join(manifest.root, rel)]);
    let seen = 0;
    for (const line of out.split(/\r?\n/)) {
      const m = line.match(diagnostic);
      if (m) seen = diagnostics.push({ file: rel, line: Number(m[3]), level: m[1], message: m[2] });
    }
    if (exited && !seen) diagnostics.push({ file: rel, line: 0, level: 'Fatal error', message: out.trim().split(/\r?\n/)[0] || 'lint exited with an error' });
  });
  diagnostics.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  const errors = diagnostics.filter((d) => d.level.endsWith('error')).length;
  report.binaries.push({ binary: binary.replace(/\\/g, '/'), version: probe.out.trim(), errors, deprecations: diagnostics.length - errors, diagnostics });
  failed ||= diagnostics.length > 0;
}
console.log(JSON.stringify(report, null, 1));
process.exit(failed ? 1 : 0);
