#!/usr/bin/env node
// The official migration guide of each version crossed, saved whole, and the proof that each of its sections was
// searched for in the perimeter.
// fetch: reads the list of guides from the manual, keeps the versions after --from up to --to, saves every page of
//   each guide as text, one file per page, and writes guide.json: versions, pages, sections.
//   Exit 1 when a page could not be read, when --to has no guide, when the guides listed leave a hole in the range or
//   when no section was read: the guide is then not read, and the report says so.
// check: each section of guide.json must be answered in the notes, { "<section id>": { "occurrences": <n> } } once
//   its pattern was searched in the perimeter (0 included), or { "notSearchable": "<why>" }.
//   Exit 1 while a section is unanswered.
// --base: the address of the manual, or a folder holding a downloaded copy of it.
// Usage: node guide.mjs fetch --from <version> --to <version> --out <folder> [--base <url|folder>]
//        node guide.mjs check <guide.json> <notes.json>
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from './lib.mjs';

const manual = 'https://www.php.net/manual/en';
const stop = (message) => { console.error(message); process.exit(2); };
const [mode, ...rest] = process.argv.slice(2);
const args = parseArgs(rest);

// "8.5" and the "85" of a page name, compared as numbers: a minor may take two digits.
const asNumbers = (version) => String(version).split('.').slice(0, 2).map(Number);
const after = (a, b) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);

async function page(base, name) {
  if (/^https?:/i.test(base)) {
    const answer = await fetch(`${base}/${name}.php`, { redirect: 'follow' });
    if (!answer.ok) throw new Error(`${name}: HTTP ${answer.status}`);
    return answer.text();
  }
  const file = ['php', 'html'].map((extension) => join(base, `${name}.${extension}`)).find(existsSync);
  if (!file) throw new Error(`${name}: not in ${base}`);
  return readFileSync(file, 'utf8');
}

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const text = (html) => html
  .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
  .replace(/<\/(p|div|li|h\d|pre|tr|dt|dd)>|<br\s*\/?>/gi, '\n')
  .replace(/<[^>]+>/g, '')
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
  .replace(/&(\w+);/g, (whole, name) => entities[name] ?? whole)
  .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

// A section runs from its opening to the next one; one that only holds its title and other sections is not listed.
// One the manual gives no identifier, or the identifier of another page, is named by its place in the page.
function sections(html, prefix) {
  const openings = [...html.matchAll(/<div\b[^>]*\bclass="sect\d"[^>]*>/g)]
    .map((m) => ({ at: m.index, id: /\bid="([^"]+)"/.exec(m[0])?.[1] }))
    .map((o, n) => ({ ...o, id: o.id?.startsWith(prefix) ? o.id : `${prefix}#${n + 1}` }));
  // What the site adds under a page (how to contribute, the notes of readers) is not the guide.
  const limit = Math.min(...['class="contribute"', 'id="usernotes"'].map((mark) => html.indexOf(mark)).filter((at) => at >= 0).map((at) => html.lastIndexOf('<', at)), html.length);
  return openings.filter((opening) => opening.at < limit).map((opening, n, kept) => {
    const body = html.slice(opening.at, kept[n + 1]?.at ?? limit);
    const title = text(/<h\d[^>]*class="title"[^>]*>([\s\S]*?)<\/h\d>/.exec(body)?.[1] ?? '');
    const own = text(body);
    return { id: opening.id, title, text: own, chars: Math.max(0, own.length - title.length) };
  }).filter((section) => section.chars > 0);
}

if (mode === 'fetch') {
  if (!args.from || !args.to || !args.out) stop('usage: guide.mjs fetch --from <version> --to <version> --out <folder> [--base <url|folder>]');
  const base = (args.base ?? manual).replace(/[\\/]+$/, '');
  for (const version of [args.from, args.to]) if (!/^\d+\.\d+(\.\d+)?$/.test(String(version))) stop(`"${version}" is not a version: write it as 8.5`);
  const [from, to] = [asNumbers(args.from), asNumbers(args.to)];
  if (!after(to, from)) stop(`--to ${args.to} is not after --from ${args.from}: no version is crossed`);
  const report = { from: args.from, to: args.to, base, fetchedAt: new Date().toISOString(), versions: [], failed: [] };
  let listed = [];
  try {
    listed = [...new Set([...(await page(base, 'appendices')).matchAll(/href="migration(\d)(\d+)\.(?:php|html)"/g)].map((m) => `${m[1]}.${m[2]}`))];
  } catch (error) { report.failed.push(error.message); }
  const crossed = listed.filter((v) => after(asNumbers(v), from) && !after(asNumbers(v), to)).sort((a, b) => (after(asNumbers(a), asNumbers(b)) ? 1 : -1));
  if (listed.length && !listed.some((v) => !after(asNumbers(v), to) && !after(to, asNumbers(v)))) report.failed.push(`the manual lists no guide for ${args.to} (guides: ${listed.join(', ')})`);
  // Minors follow one another and a new major starts at 0: anything else is a guide the manual does not list.
  crossed.reduce((previous, version) => {
    const [a, b] = [asNumbers(previous), asNumbers(version)];
    if (a[0] === b[0] ? b[1] !== a[1] + 1 : b[1] !== 0) report.failed.push(`the manual lists no guide between ${previous} and ${version}: the versions in between are not read`);
    return version;
  }, args.from);
  for (const version of crossed) {
    const stem = `migration${version.replace('.', '')}`;
    const entry = { version, pages: [] };
    report.versions.push(entry);
    let names = [];
    try {
      names = [...new Set([...(await page(base, stem)).matchAll(new RegExp(`href="${stem}\\.([a-z0-9-]+)\\.(?:php|html)"`, 'g'))].map((m) => m[1]))];
      if (!names.length) throw new Error(`${stem}: no page listed`);
    } catch (error) { report.failed.push(error.message); continue; }
    for (const name of names) {
      try {
        const found = sections(await page(base, `${stem}.${name}`), `${stem}.${name}`);
        if (!found.length) throw new Error(`${stem}.${name}: no section read`);
        const file = `${version}/${name}.txt`;
        mkdirSync(join(args.out, version), { recursive: true });
        writeFileSync(join(args.out, file), found.map((s) => `## ${s.id}\n${s.text}\n`).join('\n'));
        entry.pages.push({ page: name, file, sections: found.map(({ id, title, chars }) => ({ id, title, chars })) });
      } catch (error) { report.failed.push(error.message); }
    }
  }
  report.sectionsToAnswer = report.versions.flatMap((v) => v.pages.flatMap((p) => p.sections)).length;
  mkdirSync(args.out, { recursive: true });
  writeFileSync(join(args.out, 'guide.json'), JSON.stringify(report, null, 1));
  console.log(JSON.stringify({ ...report, versions: report.versions.map((v) => ({ version: v.version, pages: v.pages.map((p) => ({ page: p.page, file: p.file, sections: p.sections.length })) })) }, null, 1));
  process.exit(report.failed.length || !report.sectionsToAnswer ? 1 : 0);
}

if (mode === 'check') {
  if (args._.length !== 2) stop('usage: guide.mjs check <guide.json> <notes.json>');
  const guide = JSON.parse(readFileSync(args._[0], 'utf8'));
  const notes = JSON.parse(readFileSync(args._[1], 'utf8')) ?? {};
  const due = guide.versions.flatMap((v) => v.pages.flatMap((p) => p.sections.map((s) => ({ version: v.version, page: p.page, ...s }))));
  const answer = (id) => {
    const note = notes[id];
    if (note && Number.isInteger(note.occurrences) && note.occurrences >= 0) return 'searched';
    if (note && typeof note.notSearchable === 'string' && note.notSearchable.trim()) return 'notSearchable';
    return null;
  };
  const known = new Set(due.map((s) => s.id));
  const report = {
    from: guide.from, to: guide.to, versions: guide.versions.map((v) => v.version), guideNotRead: guide.failed,
    sections: due.length,
    withOccurrences: due.filter((s) => answer(s.id) === 'searched' && notes[s.id].occurrences > 0).map((s) => ({ id: s.id, title: s.title, occurrences: notes[s.id].occurrences })),
    searchedWithoutOccurrence: due.filter((s) => answer(s.id) === 'searched' && notes[s.id].occurrences === 0).length,
    notSearchable: due.filter((s) => answer(s.id) === 'notSearchable').map((s) => ({ id: s.id, title: s.title, why: notes[s.id].notSearchable })),
    unanswered: due.filter((s) => !answer(s.id)).map(({ id, title, version, page: name }) => ({ id, title, version, page: name })),
    notesOfNoSection: Object.keys(notes).filter((id) => !known.has(id)),
  };
  console.log(JSON.stringify(report, null, 1));
  process.exit(report.unanswered.length || report.guideNotRead.length || !due.length ? 1 : 0);
}

stop('usage: guide.mjs fetch|check ...');
