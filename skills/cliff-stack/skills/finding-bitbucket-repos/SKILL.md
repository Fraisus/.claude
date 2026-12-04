---
name: finding-bitbucket-repos
description: >-
  Finds Bitbucket Cloud repositories the user can read, in read-only mode: lists the accessible
  workspaces, searches repositories by name, and finds every repository carrying a given branch
  (a migration branch for instance), with its SSH clone URL. Use when a project, site or client
  repository is not cloned locally and its Bitbucket name is unknown, when asked « trouve le dépôt
  de X sur Bitbucket », « quels dépôts ont la branche Y », « liste les dépôts Bitbucket », « clone
  le site X », or before cloning repositories named in a report. NOT for writing anything on
  Bitbucket (pull requests, comments, permissions, pipelines): the token is read-only.
---

# Finding Bitbucket repositories

Module `bin/bitbucket-api.mjs` (Node 18+, no dependency). Run it, do not reimplement its calls.

```bash
API=$(find "$USERPROFILE/.claude/skills" -path '*/finding-bitbucket-repos/bin/bitbucket-api.mjs' -print -quit 2>/dev/null)
[ -n "$API" ] || { echo "ERREUR: bitbucket-api.mjs introuvable sous ~/.claude/skills"; exit 1; }
node "$API" workspaces                                # workspace slugs the token can read
node "$API" repos --name riviera                      # name contains the text, all workspaces
node "$API" branch migration8 Branch-PHP8 --name espace2   # repositories carrying one of these exact branches
```

Output is JSON: `full_name`, `workspace`, `slug`, `updated_on`, `mainbranch`, `ssh` (and for `branch`: `branch`, `commit`, `commit_date`, plus `scanned` and `count`). `--workspace s` restricts to one workspace. Any HTTP error exits non-zero with the URL and the API message.

## Token

API token from an Atlassian account (scopes `read:repository:bitbucket` and `read:workspace:bitbucket`), stored once per machine in the Windows Credential Manager under the target `BITBUCKET_TOKEN` by the plugin's shared helper `scripts/credential-store.ps1`. If the module reports the secret unreadable, ask the user for the token and store it with the command the error message prints (`CREDENTIAL_IN='<token>' ... -Action store -Target BITBUCKET_TOKEN`), then rerun `workspaces`. The token never goes in git, argv or a file.

## Pitfalls

- The token is sent as `Bearer` and needs no email (checked 2026-12-04: 200 with the token, 401 without or with a wrong one). If a 401 appears with a valid-looking token, it has expired or lacks a scope.
- A repository slug rarely equals the site's short name (`kb-at-website`, `site_riviera`, `espace2_site_resi`): a miss on `--name` proves nothing. Search by a fragment, then by branch.
- `branch` without `--name` sends one request per repository of every workspace (several hundred on a large workspace, about a minute): narrow with `--name` when a fragment is known. Run one full scan at a time: alone it passed with no 429 (381 requests, 31 s, 2026-12-04), three in parallel drew several HTTP 429 that the module's short retries do not absorb. After a 429 exit, rerun once a few minutes later rather than looping.
- Clone with the `ssh` URL returned (host `ssh.bitbucket.org`): the user's SSH key already authenticates; check with `ssh -T git@bitbucket.org` when a clone is refused.
- Pagination follows the `next` link as returned; never build page URLs.
