---
name: git-flow
description: Git flow branching for app-devper/alert-web — main (production, deploys on merge), develop (default, integration), feature/*, release/*, hotfix/*. Use when starting new work, opening a PR, cutting a release, hotfixing production, or deciding which base branch a change targets.
---

# git-flow — branching + release model for alert-web

The stage-by-stage flow lives in `dev-flow`; this skill owns the branch rules.

## Branch map

| Branch | Role | PR target | After merge |
|---|---|---|---|
| `main` | production — every merge deploys | — | back-merge into `develop` |
| `develop` | default branch, integration | — | — |
| `feature/<x>` | new work, fixes for next release | `develop` | delete branch |
| `release/<x.y.z>` | release cut from `develop` | `main` | tag, back-merge `main` → `develop`, delete branch |
| `hotfix/<x>` | urgent production fix from `main` | `main` | tag, back-merge `main` → `develop`, delete branch |

The `check` workflow (job `build`) runs on every PR and on pushes to
`main`/`develop`. PRs land via **squash**.

## What merging `main` does

Merging into `main` deploys to two places from the same commit:

- **Vercel** (production): project `alert-web` in team `app-devpers-projects`,
  GitHub integration with production branch `main`. `alert.devper.app` is a
  CNAME (Cloudflare DNS, DNS only) to Vercel, so this is the site users get.
- **Firebase** (copy): Cloud Build trigger `deploy-alert-web` (project
  `devperpos`, [cloudbuild.yaml](../../../cloudbuild.yaml)): build →
  `firebase deploy --only hosting:devper-alert`, served at
  https://devper-alert.web.app. No custom domain points at it.

Version: Bump `"version"` in `package.json` to `X.Y.Z` (`npm version X.Y.Z --no-git-tag-version`).

Tag: Tag by hand — nothing tags automatically.

## Recipes

### Feature

```bash
git checkout develop && git pull --ff-only
git checkout -b feature/<slug>
# work, commit
git push -u origin feature/<slug>
gh pr create --base develop --title "feat(scope): ..." --body "..."
```

### Release

```bash
git checkout develop && git pull --ff-only
git checkout -b release/<x.y.z>
# version bump if this repo has a version file (see above)
git push -u origin release/<x.y.z>
gh pr create --base main --title "release: v<x.y.z>" --body "..."
```

### Hotfix

```bash
git checkout main && git pull --ff-only
git checkout -b hotfix/<slug>
# failing test, fix, (version bump if any)
git push -u origin hotfix/<slug>
gh pr create --base main --title "fix(scope): ..." --body "..."
```

### Tag (after a release/hotfix lands on main)

```bash
git checkout main && git pull --ff-only
git tag -a v<x.y.z> -m "v<x.y.z>" HEAD
git push origin v<x.y.z>
```

### Back-merge (required after every merge into main)

The back-merge is the only direct push to `develop`, in every app-devper repo.
It needs an account with admin rights: `develop` requires the CI status check
and a pushed merge commit has none, so GitHub answers
`Bypassed rule violations for refs/heads/develop` — expected here. The `check`
workflow still runs on the push; confirm it is green:
`gh run list --branch develop -L 1`. Never squash a back-merge (it would drop
`main` from `develop`'s history), and don't open a PR for it.

```bash
git checkout develop && git pull --ff-only
git merge main            # usually fast-forward; resolve if develop moved
git push origin develop
```

## Guard rails

- Never push directly to `main` or `develop` — always via PR. The one
  exception is the back-merge `main` → `develop`, which is pushed directly
  (see Back-merge).
- Never open a feature PR against `main`; only `release/*` and `hotfix/*`
  target `main`.
- Landing PRs (merge + branch cleanup + sync) is the **pr** skill's job.
