#!/usr/bin/env node
// Lints every first-party source file of a manifest with each PHP binary given.
// It sees parse errors and compile-time deprecations only: runtime deprecations need log-diagnostics.mjs.
// bytesOutsidePhp: code files that also hold a byte order mark or blanks before the first tag or after the last one: loading
// them prints those bytes, into a download or before a header. Listed, without effect on the exit code.
// undeclaredPhp: first-party files that hold a PHP opening tag and that neither "extensions" nor "sources" declares (exit 1).
// Usage: node lint-matrix.mjs <manifest.json> --php <binary> [--php <binary> ...] [--jobs 8]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execPhp, finish, isFirstParty, isSource, loadManifest, parseArgs, phpLevels, pool, undeclaredPhp, under, walk, whyFailed } from './lib.mjs';

const args = parseArgs(process.argv.slice(2), ['php']);
const jobs = Number(args.jobs ?? 8);
const diagnostic = new RegExp(`^(?:PHP )?(${phpLevels}):\\s+(.*) in .*? on line (\\d+)$`);
if (!args._[0] || !args.php || !(jobs >= 1)) {
  console.error('usage: lint-matrix.mjs <manifest.json> --php <binary> [--php <binary> ...] [--jobs 8]');
  process.exit(2);
}
const manifest = loadManifest(args._[0]);
const firstParty = [...walk(manifest)].filter((rel) => isFirstParty(manifest, rel));
const files = firstParty.filter((rel) => isSource(manifest, rel));
// PHP the manifest does not declare (another extension, none at all) would never be linted, in silence.
const undeclared = undeclaredPhp(manifest, firstParty);
const empty = manifest.firstParty.filter((p) => !files.some((rel) => under(rel, [p])));
if (!files.length) {
  console.error(`no source file (${manifest.extensions.join(', ')}) under: ${empty.join(', ') || '.'}; nothing linted is not a clean result`);
  process.exit(2);
}
/** PHP itself drops one line break after a closing tag. A file holding markup is a template: its blanks are part of it. */
const printsBytes = (rel) => {
  const text = readFileSync(join(manifest.root, rel), 'latin1');
  const outside = text.replace(/<\?(?:php\b|=)[\s\S]*?(?:\?>\r?\n?|$)/gi, '');
  return text.startsWith('\xEF\xBB\xBF') || (outside !== '' && outside.trim() === '' && (/^\s/.test(text) || /\?>\s*$/.test(text)));
};
const printing = files.filter(printsBytes);
const flags = ['-n', '-d', 'error_reporting=-1', '-d', 'display_errors=1', '-d', 'log_errors=0'];

const php = async (binary, argv) => {
  const run = await execPhp(binary, argv);
  return { failed: run.failed, out: run.stdout + run.stderr, why: whyFailed(run, binary) };
};

// A declared folder may hold no PHP at all (templates of another language): named, the others are still linted.
const report = { files: files.length, ...(empty.length ? { pathsWithoutSource: empty } : {}), ...(undeclared.length ? { undeclaredPhp: undeclared } : {}), ...(printing.length ? { bytesOutsidePhp: printing } : {}), binaries: [] };
let failed = undeclared.length > 0;
for (const binary of args.php) {
  const probe = await php(binary, ['-n', '-r', 'echo PHP_VERSION;']);
  if (probe.failed) {
    report.binaries.push({ binary, unusable: probe.why });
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
finish(report, failed ? 1 : 0, [{ versions: report.binaries.map((b) => b.version).filter(Boolean) }]);
