#!/usr/bin/env node
// Says which steps of the plan have left their proof in the work folder, and which are missing, failed or out of date.
// The work folder holds manifest.json (with "floor" and "target"), the reports the other scripts wrote there with
// --proof, and plan.md, created here with every step open when it does not exist. One line per step:
//   - [x] <id> : <file>[, <file> ...]          a report written with --proof, or any file for a step without script
//   - [x] <id> : <text>                        a step without script: what was done and its result, or the decision
//   - [x] <id> : <file> | <reason>             the report failed, was read, and is accepted for this reason
//   - [-] <id> : <reason>                      left out on purpose
// A proof made before the last change of the first-party code is out of date where the step has to hold after the fixes.
// --until <n>: steps 1 to n only, for a request that stops at the diagnosis.
// Exit 1 as long as a step is missing, failed, out of date, or left out without a reason; 2 when nothing can be checked.
// Usage: node check-steps.mjs <work-folder> [--until <step>]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadManifest, parseArgs, perimeterState } from './lib.mjs';

// by: script whose report is the proof, none for a step only a person can state. clean: exit 0 is due, elsewhere a report
// that found something did its work. ends: made under the floor and the target. after: due after the last change.
// needs: an option without which the script never fails.
const steps = [
  { step: 1, id: 'base' },
  { step: 1, id: 'scope', by: ['fingerprint snapshot'], clean: true },
  { step: 2, id: 'masks', by: ['error-masks'] },
  { step: 2, id: 'start', by: ['run-cli', 'replay'] },
  { step: 3, id: 'blockers', by: ['config-diff'], clean: true },
  { step: 4, id: 'decision' },
  { step: 5, id: 'syntax', by: ['lint-matrix'], ends: true },
  { step: 5, id: 'symbols', by: ['symbol-check'], ends: true },
  { step: 5, id: 'static' },
  { step: 5, id: 'guide', by: ['guide check'], clean: true },
  { step: 5, id: 'entries' },
  { step: 5, id: 'tasks' },
  { step: 5, id: 'messages', by: ['log-diagnostics'], ends: true },
  { step: 5, id: 'coverage', by: ['coverage-report'], clean: true },
  { step: 6, id: 'fixes' },
  { step: 6, id: 'unmasked', by: ['error-masks'], clean: true, after: true },
  { step: 7, id: 'syntax-after', by: ['lint-matrix'], clean: true, ends: true, after: true },
  { step: 7, id: 'messages-after', by: ['log-diagnostics'], needs: '--baseline', clean: true, ends: true, after: true },
  { step: 7, id: 'same-result', by: ['compare-runs'], clean: true, ends: true, after: true },
  { step: 7, id: 'tests' },
  { step: 7, id: 'outside', by: ['fingerprint verify'], clean: true, after: true },
  { step: 7, id: 'deploy' },
];

const stop = (message) => { console.error(message); process.exit(2); };
const args = parseArgs(process.argv.slice(2));
const [work] = args._;
const until = Number(args.until ?? 7);
if (!work || !(until >= 1 && until <= 7)) stop('usage: check-steps.mjs <work-folder> [--until <step from 1 to 7>]');
if (!existsSync(join(work, 'manifest.json'))) stop(`${work}: no manifest.json, the manifest is written there first`);
const manifest = loadManifest(join(work, 'manifest.json'));
// A version written as a number loses its zero: 8.0 is read 8.
if (![manifest.floor, manifest.target].every((v) => /^\d+\.\d+/.test(v) && typeof v === 'string')) stop('manifest: "floor" and "target" are needed, written as texts ("8.0"), to tell whether both ends were run');

const planFile = join(work, 'plan.md');
if (!existsSync(planFile)) writeFileSync(planFile, steps.map((s) => `- [ ] ${s.id} (${s.step}${s.by ? `, ${s.by.join(' or ')}` : ''}) : \n`).join(''));
// What another program saved may start with a byte order mark.
const text = (file) => readFileSync(file, 'utf8').replace(/^﻿/, '');
const lines = new Map();
const report = { until, done: [], accepted: [], skipped: [], missing: [], failed: [], outOfDate: [], unreadLines: [] };
for (const line of text(planFile).split(/\r?\n/)) {
  const m = /^\s*- \[([ x-])\] ([\w-]+)[^:]*:(.*)$/i.exec(line);
  // Written twice, a step is open as long as one of its lines is.
  if (m && steps.some((s) => s.id === m[2])) { if (!lines.has(m[2]) || m[1] === ' ') lines.set(m[2], { mark: m[1].toLowerCase(), said: m[3].trim() }); }
  else if (/^\s*- \[/.test(line)) report.unreadLines.push(line.trim());
}

const now = perimeterState(manifest);
const isVersion = (found, asked) => found === asked || found.startsWith(`${asked}.`);

/** Why a report does not prove its step: { failed } or { outOfDate }, else the versions it holds for. */
function judge(step, name) {
  const file = join(work, name);
  if (!existsSync(file)) return { failed: 'no such file in the work folder' };
  let proof;
  try { ({ proof } = JSON.parse(text(file))); } catch { return { failed: 'not a JSON report' }; }
  if (!proof) return { failed: 'written without --proof: nothing says how it ended nor on which code' };
  if (!step.by.includes(proof.command)) return { failed: `report of ${proof.command}, ${step.by.join(' or ')} is due` };
  if (!proof.inputs.length) return { failed: 'nothing ran' };
  if (step.needs && !proof.options.includes(step.needs)) return { failed: `made without ${step.needs}` };
  if (step.after && proof.perimeter !== now.print) return { outOfDate: 'the first-party code changed since' };
  // Of two passes compared, the reference may be older than the fixes: an end counts when its own pass is not.
  const inputs = proof.inputs.filter((i) => !step.after || !i.perimeterChangedSince);
  if (!inputs.length || (step.after && proof.inputs.at(-1).perimeterChangedSince)) return { outOfDate: 'made now from a run older than the last change of the first-party code' };
  return { exit: proof.exit, versions: inputs.flatMap((i) => i.versions) };
}

for (const step of steps.filter((s) => s.step <= until)) {
  const line = lines.get(step.id);
  const name = { id: step.id, step: step.step };
  if (!line || line.mark === ' ') { report.missing.push(name); continue; }
  if (line.mark === '-') {
    if (line.said) report.skipped.push({ ...name, reason: line.said });
    else report.failed.push({ ...name, why: 'left out without a reason' });
    continue;
  }
  if (!line.said) { report.failed.push({ ...name, why: 'ticked without a proof' }); continue; }
  if (!step.by) {
    const absent = line.said.split(',').map((f) => f.trim()).filter((f) => /^\S+\.(?:json|md|txt|log)$/i.test(f) && !existsSync(join(work, f)));
    if (absent.length) report.failed.push({ ...name, proof: absent, why: 'no such file in the work folder' });
    else report.done.push({ ...name, said: line.said });
    continue;
  }
  const [named, ...reasons] = line.said.split('|');
  const reason = reasons.join('|').trim();
  const files = named.split(',').map((f) => f.trim()).filter(Boolean);
  const judged = files.map((file) => ({ file, ...judge(step, file) }));
  const broken = judged.filter((j) => j.failed || j.outOfDate);
  for (const { file, failed, outOfDate } of broken) (failed ? report.failed : report.outOfDate).push({ ...name, proof: file, why: failed ?? outOfDate });
  if (broken.length) continue;
  const why = [];
  for (const { file, exit } of judged) if (exit === 2 || (step.clean && exit)) why.push(`${file} ended with code ${exit}`);
  const versions = judged.flatMap((j) => j.versions);
  const ends = step.ends ? [...new Set([manifest.floor, manifest.target])].filter((end) => !versions.some((v) => isVersion(v, end))) : [];
  if (ends.length) why.push(`nothing in it was made under ${ends.join(' and ')}${step.after ? ' since the last change' : ''}`);
  if (!why.length) report.done.push({ ...name, proof: files });
  else (reason ? report.accepted : report.failed).push({ ...name, proof: files, why: why.join('; '), ...(reason ? { reason } : {}) });
}
report.notProven = [
  'that a run went far enough: a proof made on a few pages with well-formed data reads as one made on everything',
  'what a line of text says, and that the reason given for a step left out or a failure accepted is a good one',
  'that the code run on a copy was the code of the perimeter, nor that a first-party file PHP does not interpret (data, template of another language) is unchanged',
  'for runs recorded by coverage-prepend.php, that no file was removed since: only their date is known',
];
console.log(JSON.stringify(report, null, 1));
process.exit(report.missing.length || report.failed.length || report.outOfDate.length ? 1 : 0);
