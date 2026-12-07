---
name: bagwork-git-land
description: Lands Bagwork changes on GitHub Bleyle823/Bagwork using integrate branches, Conventional Commits, and develop to main merges. Use when the user asks to commit, push, land work, create integrate branches, or sync develop and main.
---

# Bagwork git landing

Canonical repo: [Bleyle823/Bagwork](https://github.com/Bleyle823/Bagwork). Root: `Bagwork-main`.

## Before any commit

1. Read [bagwork-project-state](../bagwork-project-state/SKILL.md) — never stage or commit secrets (`.env`, keys, seed phrases).
2. Read [commit-work](../../../../commit-work/SKILL.md) (sibling repo `commit-work/SKILL.md` on this machine) for staging review and message quality.

## Never stage

- `node_modules/` (any path)
- `apps/web/.data/`, `.next/`, `target/`, `.anchor/`
- `.env` (`.env.example` is OK)
- `.neon`, local caches

## Branch workflow

Feature work does **not** commit directly to `main`.

```text
develop  <--  integrate/<feature>  <--  1..N commits
main     <--  merge develop (--no-ff)
```

1. `git checkout develop`
2. `git pull origin develop`
3. `git checkout -b integrate/<short-kebab-name>`
4. Make one or more **scoped** commits (see below).
5. `git checkout develop` → `git merge --no-ff integrate/<name> -m "Merge integrate/<name> into develop"`
6. `git checkout main` → `git merge --no-ff develop -m "Merge branch develop into main"`
7. Unless the user asked for local-only: push all three:

```powershell
git push -u origin integrate/<name>
git push origin develop
git push origin main
```

**PowerShell:** chain commands with `;`, not `&&`. Quote paths that contain `(site)` or `(trade)`.

## Integrate branch naming

- `integrate/light-theme`, `integrate/markets-pglite-list`, `integrate/supabase-postgres`
- One product outcome per integrate branch; split into multiple commits when review boundaries are clear.

## Commits

- **Conventional Commits** (required): `type(scope): summary`
- Common types: `feat`, `fix`, `docs`, `chore`; scopes: `web`, `db`, `indexer`, `rfq`, `infra`
- Always run `git status`, `git diff` (or `--stat`), then per commit: `git add <paths>` → `git diff --cached` → commit
- Message body: what and why (1–2 sentences), not an implementation diary
- Hook failed → fix and **new** commit; do not amend unless user rule allows (your commit, unpushed)
- Do not `git config` changes; no `--no-verify` unless the user explicitly asks

## Push default

When the user says **commit** without saying “local only”, push `integrate/*`, `develop`, and `main` after merges.

## Quick checklist

- [ ] Working tree has only intended paths staged
- [ ] `git diff --cached` reviewed
- [ ] Integrate branch created from latest `develop`
- [ ] Merged to `develop` then `main` with `--no-ff`
- [ ] Pushed (if requested)
- [ ] `git status` clean