# Upstream

This repository began as a snapshot of the [OpenShell console](https://github.com/ai-openshell/console), copyright its contributors, under the [Apache License 2.0](LICENSE).

| | |
|---|---|
| Source commit | `74e97a1c66ef8fb43b4e48c9ae3a521d70804833` |
| Source date | 2026-12-23 |
| Gateway line | `0.1.x`, tested upstream on `0.1.13` |

The original commit history stays in the original repository.

## Changed at import

- Added this file and a new `README.md`. The original README is `docs/upstream-readme.md`, with its links adjusted.
- Replaced `CONTRIBUTING.md`, and pointed `SECURITY.md` and `CODE_OF_CONDUCT.md` at this repository.
- Reduced CI to the frontend and backend checks.
- Removed the publish and follow-upstream workflows, their two workflow tests and `CODEOWNERS`. The release and upstream-tracking scripts and docs that remain describe the original project's process.
- Stopped ignoring `AGENTS.md`, which is tracked.

Later changes are in this repository's commit history.

## Taking a later upstream change

```sh
git remote add upstream https://github.com/ai-openshell/console.git
git fetch upstream
git diff 74e97a1c66ef8fb43b4e48c9ae3a521d70804833 upstream/main -- backend | git apply --3way
```

Then update the source commit above.
