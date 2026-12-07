#!/usr/bin/env node
// Runs the same command-line steps under each PHP binary given, one pass folder per version, for compare-runs.mjs.
// A step is a file or a piece of code: { "id", "file" | "code", "args"?, "stdin"?, "cwd"?, "env"?, "expect"? }.
// expect: { "outcome": <exit code>, "contains": "<text>" }. Without it the step ran but proves nothing reached.
// "errorTextExpected": true on a step whose own output holds the words of a PHP fatal error: they fail any other step.
// Each binary runs with the configuration file of the server for that version; "none" has to be said explicitly.
// Usage: node run-cli.mjs <steps.json> <out-dir> --php <binary> --ini <php.ini|none> [--php ... --ini ...] [--define key=value ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execPhp, finish, iniDefine, parseArgs, perimeterOfPass, probePhp, readSteps, uniqueName, writeStep } from './lib.mjs';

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
const perimeter = perimeterOfPass();
let failed = false;
for (const [n, binary] of args.php.entries()) {
  const ini = args.ini[n];
  const { config, version, alsoLoaded, unusable } = await probePhp(binary, ini);
  if (unusable) {
    report.passes.push({ binary, unusable });
    failed = true;
    continue;
  }
  const pass = { version, binary: binary.replace(/\\/g, '/'), ini: ini === 'none' ? null : ini.replace(/\\/g, '/'), dir: `${outDir.replace(/\\/g, '/')}/${uniqueName(dirs, version)}`, missed: [], unproven: [], failed: [] };
  // Files PHP read on top of the one asked for: the pass ran with them too.
  if (alsoLoaded.length) pass.alsoLoaded = alsoLoaded;
  mkdirSync(pass.dir, { recursive: true });
  writeFileSync(join(pass.dir, 'pass.json'), JSON.stringify({ version, ...perimeter }));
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
    // No exit code: the step did not end by itself (time limit, output too large), and says how.
    const detail = run.code === null ? { reason: run.reason } : undefined;
    const meta = writeStep(pass.dir, step.id, { value: run.code, bad: run.code !== 0, detail, errorTextExpected: step.errorTextExpected === true }, step.expect, { 'stdout.txt': run.stdout, 'stderr.txt': run.stderr });
    if (meta.expect === 'missed') pass.missed.push(step.id);
    else if (meta.expect === 'none') pass.unproven.push(step.id);
    if (meta.failed) pass.failed.push(step.id);
  }
  failed ||= pass.missed.length > 0 || pass.failed.length > 0;
  report.passes.push(pass);
}
finish(report, failed ? 1 : 0, report.passes.some((p) => p.version) ? [{ versions: report.passes.map((p) => p.version).filter(Boolean) }] : []);
