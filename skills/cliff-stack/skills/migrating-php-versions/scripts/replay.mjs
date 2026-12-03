#!/usr/bin/env node
// Replays a recorded journey against a test server and writes one pass folder for compare-runs.mjs.
// A step: { "id", "method"?, "path", "headers"?, "body"?, "capture"?, "expect"? }.
// capture: { "<name>": "<regular expression with one group>" } read in this step's response; later steps use {{name}}
// in path, headers and body. A submission guarded by a value the server issues only reaches its processing that way.
// expect: { "outcome": <status>, "contains": "<text proving the processing ran>" }. Without it the step is unproven.
// Requests only go to the origin of <base-url>. Cookies are kept from one step to the next.
// Usage: node replay.mjs <journey.json> <base-url> <pass-dir>
import { parseArgs, readSteps, writeStep } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const [journeyFile, baseUrl, passDir] = args._;
if (!journeyFile || !baseUrl || !passDir) {
  console.error('usage: replay.mjs <journey.json> <base-url> <pass-dir>');
  process.exit(2);
}
const steps = readSteps(journeyFile);
const base = new URL(baseUrl);
const captured = {};
const cookies = new Map();
const missing = new Set();
const fill = (text) => text.replace(/\{\{([\w.-]+)\}\}/g, (all, name) => {
  if (name in captured) return captured[name];
  missing.add(name);
  return all;
});

const report = { steps: steps.length, base: base.origin, dir: passDir.replace(/\\/g, '/'), missed: [], unproven: [], failed: [] };
for (const step of steps) {
  missing.clear();
  const url = new URL(fill(step.path), base);
  if (url.origin !== base.origin) throw new Error(`step "${step.id}": ${url.origin} is not the test server ${base.origin}`);
  const headers = Object.fromEntries(Object.entries(step.headers ?? {}).map(([k, v]) => [k, fill(v)]));
  if (cookies.size) headers.cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  const body = step.body === undefined ? undefined : fill(step.body);
  let outcome;
  let produced = Buffer.alloc(0);
  const detail = {};
  if (missing.size) {
    outcome = 'not sent';
    detail.captureMissing = [...missing];
  } else {
    try {
      const res = await fetch(url, { method: step.method ?? (body === undefined ? 'GET' : 'POST'), headers, body, redirect: 'manual', signal: AbortSignal.timeout(step.timeout ?? 30000) });
      for (const cookie of res.headers.getSetCookie()) {
        const [pair] = cookie.split(';');
        const at = pair.indexOf('=');
        if (at > 0) cookies.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
      }
      produced = Buffer.from(await res.arrayBuffer());
      const text = produced.toString('utf8');
      outcome = res.status;
      if (res.headers.get('location')) detail.location = res.headers.get('location');
      for (const [name, pattern] of Object.entries(step.capture ?? {})) {
        const m = text.match(new RegExp(pattern));
        if (m?.[1] !== undefined) captured[name] = m[1];
        else (detail.captureMissed ??= []).push(name);
      }
    } catch (error) {
      outcome = 'no response';
      detail.error = String(error.cause?.message ?? error.message);
    }
  }
  const bad = typeof outcome !== 'number' || outcome >= 400 || Boolean(detail.captureMissed);
  const meta = writeStep(passDir, step.id, { value: outcome, bad, detail }, step.expect, { 'body.txt': produced });
  if (meta.expect === 'missed' || typeof outcome !== 'number' || detail.captureMissed) report.missed.push(step.id);
  else if (meta.expect === 'none') report.unproven.push(step.id);
  if (meta.failed) report.failed.push(step.id);
}
console.log(JSON.stringify(report, null, 1));
process.exit(report.missed.length || report.failed.length ? 1 : 0);
