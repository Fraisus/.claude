#!/usr/bin/env node
// Read-only Bitbucket Cloud client: workspaces, repositories, repositories carrying a branch.
// The API token is read from the Credential Manager (target BITBUCKET_TOKEN) and sent as Bearer.
// Every HTTP error exits != 0; 429/5xx are retried; pagination follows the opaque `next` link only.
//
// Usage: node bitbucket-api.mjs <cmd> [options]
//   workspaces                                   -> slugs of the workspaces the token can read
//   repos  [--workspace s] [--name text]         -> repositories (name contains text), SSH clone URL
//   branch <name> [<name>...] [--workspace s] [--name text]
//                                                -> repositories carrying one of the exact branch names

import { readSecret } from '../../../scripts/credential-store.mjs';

const BASE = 'https://api.bitbucket.org/2.0';
const CONCURRENCY = 4;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let auth;
const headers = () => (auth ??= { Authorization: 'Bearer ' + readSecret('BITBUCKET_TOKEN'), Accept: 'application/json' });

async function get(url) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, { headers: headers() });
    if ((r.status === 429 || r.status >= 500) && attempt < 3) {
      const ra = Number(r.headers.get('retry-after'));
      await sleep(Number.isFinite(ra) && ra > 0 ? ra * 1000 : 2000 * (attempt + 1));
      continue;
    }
    if (!r.ok) {
      let msg = '';
      try { msg = (await r.json()).error?.message || ''; } catch { /* non-JSON body */ }
      const hint = r.status === 401 || r.status === 403 ? ' (jeton expiré, révoqué ou sans le scope read:repository / read:workspace)' : '';
      throw new Error(`HTTP ${r.status} ${url}${hint} ${msg}`.trim());
    }
    return r.json();
  }
}

async function all(url) {
  const out = [];
  for (let next = url; next; ) {
    const page = await get(next);
    out.push(...(page.values || []));
    next = page.next;
  }
  return out;
}

const query = (params) => new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined)).toString();
const quote = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';

async function workspaces() {
  const rows = await all(`${BASE}/user/workspaces?${query({ pagelen: 100, fields: 'next,values.workspace.slug' })}`);
  return rows.map((r) => r.workspace.slug);
}

async function repos({ workspace, name }) {
  const spaces = workspace ? [workspace] : await workspaces();
  const out = [];
  for (const ws of spaces) {
    const rows = await all(`${BASE}/repositories/${encodeURIComponent(ws)}?${query({
      pagelen: 100,
      sort: '-updated_on',
      q: name ? `name ~ ${quote(name)}` : undefined,
      fields: 'next,values.full_name,values.slug,values.updated_on,values.mainbranch.name,values.links.clone',
    })}`);
    for (const r of rows) {
      out.push({
        full_name: r.full_name,
        workspace: ws,
        slug: r.slug,
        updated_on: r.updated_on,
        mainbranch: r.mainbranch?.name ?? null,
        ssh: (r.links?.clone || []).find((c) => c.name === 'ssh')?.href ?? null,
      });
    }
  }
  return out;
}

async function branch(names, opts) {
  const list = await repos(opts);
  const q = names.map((n) => `name = ${quote(n)}`).join(' OR ');
  const hits = [];
  let i = 0;
  const worker = async () => {
    while (i < list.length) {
      const repo = list[i++];
      const rows = await all(`${BASE}/repositories/${encodeURIComponent(repo.workspace)}/${encodeURIComponent(repo.slug)}/refs/branches?${query({
        q,
        pagelen: 100,
        fields: 'next,values.name,values.target.hash,values.target.date',
      })}`);
      for (const b of rows) hits.push({ ...repo, branch: b.name, commit: b.target.hash.slice(0, 12), commit_date: b.target.date });
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, list.length) }, worker));
  hits.sort((a, b) => a.full_name.localeCompare(b.full_name) || a.branch.localeCompare(b.branch));
  return { scanned: list.length, count: hits.length, hits };
}

function parse(argv) {
  const opts = {};
  const rest = [];
  for (let k = 0; k < argv.length; k++) {
    if (argv[k] === '--workspace' || argv[k] === '--name') {
      if (!argv[k + 1]) throw new Error(`${argv[k]} attend une valeur`);
      opts[argv[k].slice(2)] = argv[++k];
    } else rest.push(argv[k]);
  }
  return { opts, rest };
}

async function main(cmd, args) {
  const { opts, rest } = parse(args);
  const commands = {
    workspaces: () => workspaces(),
    repos: () => repos(opts),
    branch: () => {
      if (!rest.length) throw new Error('branch attend au moins un nom de branche');
      return branch(rest, opts);
    },
  };
  if (!commands[cmd]) {
    console.error('Usage: node bitbucket-api.mjs workspaces | repos [--workspace s] [--name t] | branch <nom>... [--workspace s] [--name t]');
    process.exit(2);
  }
  console.log(JSON.stringify(await commands[cmd](), null, 2));
}

main(process.argv[2], process.argv.slice(3)).catch((e) => { console.error(e.message); process.exit(1); });
