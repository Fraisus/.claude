#!/usr/bin/env node
// Runs the same command-line steps under each PHP binary given, one pass folder per version, for compare-runs.mjs.
// A step is a file or a piece of code: { "id", "file" | "code", "args"?, "stdin"?, "cwd"?, "env"?, "expect"? }.
// expect: { "outcome": <exit code>, "contains": "<text>" }. Without it the step ran but proves nothing reached.
// Each binary runs with the configuration file of the server for that version; "none" has to be said explicitly.
// Usage: node run-cli.mjs <steps.json> <out-dir> --php <binary> --ini <php.ini|none> [--php ... --ini ...] [--define key=value ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execPhp, iniDefine, parseArgs, readSteps, sameFile, writeStep } from './lib.mjs';

const args = parseArgs(process.argv.slice(2), ['php', 'ini', 'define']);
const [stepsFile, outDir] = args._;
if (!stepsFile || !outDir || !args.php || args.php.length !== args.ini?.length) {
  console.error('usage: run-cli.mjs <steps.json> <out-dir> --php <binary> --ini <php.ini|none> [--php ... --ini ...] [--define key=value ...]');
  process.exit(2);
}
const steps = readSteps(stepsFile);
const defines = (args.define ?? []).flatMap((d) => ['-d', iniDefine(d)]);

const report = { steps: steps.length, passes: [] };
const dirs = new Set();
let failed = false;
for (const [n, binary] of args.php.entries()) {
  const ini = args.ini[n];
  const config = ini === 'none' ? ['-n'] : ['-c', ini];
  const probe = await execPhp(binary, [...config, '-d', 'log_errors=0', '-r', 'echo PHP_VERSION, "|", php_ini_loaded_file(), "|", str_replace(array("\r", "\n"), "", (string) php_ini_scanned_files());']);
  const [version, loaded, scanned = ''] = probe.stdout.trim().split('\n').pop().split('|');
  if (probe.failed || !version || (ini !== 'none' && !sameFile(loaded, ini))) {
    report.passes.push({ binary, unusable: probe.failed ? (probe.stderr || probe.stdout).trim().split(/\r?\n/)[0] : `configuration not loaded: asked ${ini}, loaded ${loaded || 'none'}` });
    failed = true;
    continue;
  }
  // Two passes of one version (two configuration files, two builds) each keep their own folder.
  let name = version;
  for (let again = 2; dirs.has(name); again++) name = `${version}-${again}`;
  dirs.add(name);
  const pass = { version, binary: binary.replace(/\\/g, '/'), ini: ini === 'none' ? null : ini.replace(/\\/g, '/'), dir: `${outDir.replace(/\\/g, '/')}/${name}`, missed: [], unproven: [], failed: [] };
  // Files PHP read on top of the one asked for: the pass ran with them too.
  if (scanned) pass.alsoLoaded = scanned.split(',').map((f) => f.trim().replace(/\\/g, '/')).filter(Boolean);
  mkdirSync(pass.dir, { recursive: true });
  writeFileSync(join(pass.dir, 'pass.json'), JSON.stringify({ version }));
  for (const step of steps) {
    // Code runs from a file: PHP skips auto_prepend_file for -r, which would leave the step out of a coverage pass.
    let target = [step.file];
    if (step.code !== undefined) {
      const file = join(pass.dir, '.code', `${step.id}.php`);
      mkdirSync(join(pass.dir, '.code'), { recursive: true });
      writeFileSync(file, `<?php\n${step.code}\n`);
      target = [file];
    }
    const run = await execPhp(binary, [...config, '-d', 'error_reporting=-1', '-d', 'display_errors=stderr', '-d', 'log_errors=0', ...defines, ...target, ...(step.args ?? [])], {
      cwd: step.cwd, env: step.env ? { ...process.env, ...step.env } : undefined, input: step.stdin, timeout: step.timeout, encoding: 'buffer',
    });
    const meta = writeStep(pass.dir, step.id, { value: run.code, bad: run.code !== 0 }, step.expect, { 'stdout.txt': run.stdout, 'stderr.txt': run.stderr });
    if (meta.expect === 'missed') pass.missed.push(step.id);
    else if (meta.expect === 'none') pass.unproven.push(step.id);
    if (meta.failed) pass.failed.push(step.id);
  }
  failed ||= pass.missed.length > 0 || pass.failed.length > 0;
  report.passes.push(pass);
}
console.log(JSON.stringify(report, null, 1));
process.exit(failed ? 1 : 0);
