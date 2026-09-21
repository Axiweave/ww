# Quickstart Validation

This guide exercises the implemented Bun CLI against disposable repositories.
Run `bun src/cli.ts --help` to inspect the command contract without changing a repository.

## Prerequisites

Use macOS with Git and Bun 1.4.0 or later. Use a clone-capable local filesystem for the success path.
Use a separate disposable filesystem without clone support for the strict-failure scenario.
Run from the `ww` repository root. Do not use a real project as a destructive test fixture.

## Install and Check

```sh
bun install --frozen-lockfile
bun run check
bun test ./test
```

Expected: lint, format checking, type checking, and behavior tests pass. Reference trees are not scanned.
See [CLI contract](contracts/cli.md) for output and configuration rules.

## Prepare a Disposable Repository

```sh
WW_ROOT="$PWD"
LAB="$(mktemp -d)"
mkdir -p "$LAB/home" "$LAB/config/ww" "$LAB/demo"
export HOME="$LAB/home"
export XDG_CONFIG_HOME="$LAB/config"
export GIT_CONFIG_NOSYSTEM=1
export GIT_CONFIG_GLOBAL=/dev/null
ww() { bun "$WW_ROOT/src/cli.ts" "$@"; }
git -C "$LAB/demo" init -b main
git -C "$LAB/demo" config user.name 'WW Validation'
git -C "$LAB/demo" config user.email 'ww-validation@example.invalid'
printf 'original\n' > "$LAB/demo/tracked.txt"
printf 'node_modules/\n' > "$LAB/demo/.gitignore"
git -C "$LAB/demo" add .
git -C "$LAB/demo" commit -m 'fixture'
git -C "$LAB/demo" branch release
mkdir -p "$LAB/demo/node_modules/example"
printf 'dependency\n' > "$LAB/demo/node_modules/example/index.js"
printf 'scratch\n' > "$LAB/demo/scratch.txt"
printf 'source edit\n' > "$LAB/demo/tracked.txt"
cd "$LAB/demo"
```

Keep the printed `$LAB` path for inspection. Restore the original environment by closing this test
shell. All fixtures and config remain under that temporary directory.

## Create and Inspect

```sh
ww create feature/auth
DEST="$(ww path feature/auth)"
printf '%s\n' "$DEST"
git -C "$DEST" branch --show-current
cat "$DEST/tracked.txt"
cat "$DEST/node_modules/example/index.js"
cat "$DEST/scratch.txt"
ww list
```

Expected destination: `$HOME/wt/demo/feature-auth`. Branch is `feature/auth`. Tracked content is
`original`; source remains `source edit`. Dependency and scratch contents are present.
Creation reports the omitted tracked edit. Listing shows source and destination.

## Validate Independence and Branch Selection

```sh
printf 'destination edit\n' > "$DEST/node_modules/example/index.js"
cat "$LAB/demo/node_modules/example/index.js"
ww create fix --from release
ww create release
```

Expected: the source dependency still contains `dependency`. Both new worktrees use the `release`
commit. `fix` is a new branch; `release` retains its existing tip.
Repeat creation of `feature/auth`: expect failure without changing any existing files.

## Validate Configuration

Create global `ww.toml` with the contract example and a project `ww.toml` with a different path and
an additional exclusion. Create a fresh branch. Verify project scalar precedence, union of exclusions,
and unchanged Git ignore settings. Use malformed TOML and an unsupported template token in separate
runs. Neither failure may create a branch or destination.

Run `ww config set --global cow false` with comments and unrelated values in global configuration.
Verify that only top-level `cow` changes. Retry creation and verify the same eligible content and
independent writes under regular-copy mode. Restore `cow = true` for strict-clone checks.

## Validate Clone Failure and Rollback

Set the destination to the disposable non-clone-capable filesystem. Create a new branch with a
regular-file extra. Expect a nonzero exit, the original clone error, and the global-disable command.
Expect no fallback copy. Verify source contents and existing branch tips remain unchanged.
If cleanup succeeds, no destination registration or newly created branch remains.
If cleanup cannot prove ownership, it must report leftovers rather than erase uncertain files.

Implementation regression checks must inject a failure after at least one extra was copied and
exercise both complete rollback and preserved concurrent changes. These checks do not need a large
permanent fixture or a second runtime implementation.

## Validate Links and Nested Git State

Run this in the same disposable shell as the earlier setup. It creates a separate source repository
so the earlier removal scenario remains unchanged.

```sh
set -e
SC8="$LAB/nested-case"
MODULE="$LAB/module-origin"
git init -b main "$MODULE"
git -C "$MODULE" config user.name 'WW Validation'
git -C "$MODULE" config user.email 'ww-validation@example.invalid'
printf 'module content\n' > "$MODULE/module.txt"
git -C "$MODULE" add .
git -C "$MODULE" -c commit.gpgsign=false commit -m 'module fixture'
git init -b main "$SC8"
git -C "$SC8" config user.name 'WW Validation'
git -C "$SC8" config user.email 'ww-validation@example.invalid'
printf 'tracked\n' > "$SC8/tracked.txt"
printf 'nested-repo/\n.nested-worktrees/\n' > "$SC8/.gitignore"
git -C "$SC8" -c protocol.file.allow=always submodule add "$MODULE" modules/example
git -C "$SC8" add .
git -C "$SC8" -c commit.gpgsign=false commit -m 'source with submodule'
git clone "$MODULE" "$SC8/nested-repo"
git -C "$SC8" worktree add -b nested-fixture "$SC8/.nested-worktrees/other"
printf 'ordinary extra\n' > "$SC8/extra.txt"
printf 'external content\n' > "$LAB/external.txt"
ln -s "$LAB/external.txt" "$SC8/external-link"
cd "$SC8"
ww create nested-check 2> "$LAB/nested-check.stderr"
NESTED_DEST="$(ww path nested-check)"
test -n "$NESTED_DEST"
test -f "$NESTED_DEST/extra.txt"
cmp "$SC8/extra.txt" "$NESTED_DEST/extra.txt"
cmp "$SC8/tracked.txt" "$NESTED_DEST/tracked.txt"
test -L "$NESTED_DEST/external-link"
test "$(readlink "$NESTED_DEST/external-link")" = "$LAB/external.txt"
test ! -e "$NESTED_DEST/nested-repo"
test ! -e "$NESTED_DEST/.nested-worktrees/other"
test ! -e "$NESTED_DEST/modules/example/module.txt"
test ! -e "$NESTED_DEST/modules/example/.git"
test "$(git -C "$SC8" ls-files --stage modules/example)" = "$(git -C "$NESTED_DEST" ls-files --stage modules/example)"
case "$(git -C "$NESTED_DEST" submodule status modules/example)" in
  -*) ;;
  *) printf 'FAIL: destination submodule is initialized\n' >&2; exit 1 ;;
esac
case "$(cat "$LAB/nested-check.stderr")" in
  *nested-repo*) ;;
  *) printf 'FAIL: nested repository skip was not reported\n' >&2; exit 1 ;;
esac
case "$(cat "$LAB/nested-check.stderr")" in
  *.nested-worktrees/other*) ;;
  *) printf 'FAIL: nested worktree skip was not reported\n' >&2; exit 1 ;;
esac
cd "$LAB/demo"
```

Run with shell error-stop enabled (`set -e`) so an unsuccessful assertion stops the scenario.
Expected: SC-008 passes with selected-commit tracked content and gitlinks intact, ordinary extras
copied, external links preserved, and both skipped nested paths reported.

## Validate Removal

```sh
ww remove feature/auth
ww remove feature/auth --force
git show-ref --verify refs/heads/feature/auth
ww list
```

Expected: the first command refuses because extras exist. The second removes only the disposable
secondary worktree. Its branch still exists. Primary/current and locked worktrees must remain
protected even with force. A clean worktree without extras must remove without force.

## Performance Evidence

Record elapsed creation time and filesystem allocation for a representative dependency tree in
strict-clone and explicit regular-copy modes. Record device, filesystem, file count, and total bytes.
Do not promise a speed multiplier from the small API feasibility probe. Both modes must produce the
same eligible contents. No absolute latency target is required by this prototype specification.

## Implementation Validation Results

Environment: macOS arm64, Apple M5 Pro, Bun 1.4.0, Git 2.50.1, APFS Data volume `/dev/disk3s5`.
All fixtures used temporary home/config directories. No real project worktree or user configuration changed.


Final verification passed: `bun install --frozen-lockfile`, `bun run check`, and `bun test ./test`.
The regression suite reports 23 passing tests and 139 assertions across the three scoped test files.
Lint and formatting checks report no warnings or errors. No implementation hooks are configured.

| Scenario | Commands or check | Observed result |
| --- | --- | --- |
| Default creation | `ww create feature/auth`, `ww path feature/auth`, `ww list` | Default home layout, committed tracked content, dependencies and extras copied |
| Source isolation | Change source and destination regular files independently | Other copy unchanged; tracked source edit retained |
| Branch selection | `ww create fix --from release`, `ww create release` | Both use the distinct release commit; existing branch retains its tip |
| Configuration | Global/project paths and combined exclusions; malformed TOML and unsupported tokens | Project scalars win; both exclusions apply; invalid input creates no branch |
| Strict failure | `ww create no-clone` with destination on a disposable HFS+ volume | Exit 1, original `EXDEV`, no regular-copy fallback, destination and new branch removed |
| Explicit retry | `ww config set --global cow false`, then `ww create no-clone` | Exit 0 on the same HFS+ volume; regular copies remain independent |
| Project override | Project `cow = true` with global `cow = false` on HFS+ | Failure identifies the project file and global-disable command |
| Nested Git state | Exact SC-008 shell block above | All assertions pass; both nested paths reported; gitlinks preserved; submodules uninitialized |
| Removal | Unforced removal followed by explicit `--force` in disposable fixtures | Extras prevent unforced removal; force retains the branch; protected worktrees refuse |
| Containment | Nested relative destination, symlink alias, and enclosing path | Refused before branch or directory creation; sibling-relative destination succeeds |
| Partial rollback | FIFO after a regular extra; independently changed destination | Owned unchanged files removed; unowned hook file and recoverable branch retained |
| Setter interruption | Kill a child setter at the atomic rename boundary | Original TOML unchanged; leftover lock refuses an unsafe retry |

The strict-failure fixture used these commands, with `LAB` from the disposable setup:

```sh
hdiutil create -size 32m -fs HFS+ -volname WW-disposable "$LAB/nonclone.dmg"
mkdir "$LAB/nonclone"
hdiutil attach -nobrowse -mountpoint "$LAB/nonclone" "$LAB/nonclone.dmg"
```

Set `worktree-path` to the absolute mounted directory plus `/{{ branch }}` before the failure/retry commands.
After the scenarios, detach the disposable volume with `hdiutil detach "$LAB/nonclone"`.
The implementation session detached its image and removed its disposable fixtures.

### Bounded Timing and Allocation Sample

The sample used 128 random 256 KiB dependency files, totaling 33,554,432 bytes on APFS `/dev/disk3s5`.
Each mode created three fresh branches with the actual CLI. File-by-file comparison passed in every destination.

| Mode | Creation times (ms) | Median (ms) | Sum of reported allocated bytes per destination |
| --- | --- | --- | --- |
| Strict clone | 159.56, 133.70, 129.50 | 133.70 | 33,554,432 |
| Regular copy | 134.79, 132.91, 133.34 | 133.34 | 33,554,432 |

Allocation is `sum(stat.st_blocks * 512)` for the dependency files. APFS reports shared extents per file.
These counts do not measure unique physical allocation or prove a space-saving ratio.
This small sample establishes no speed advantage. No performance threshold gates acceptance.

### Recovery Boundaries

Creation assumes a quiescent source. Detected changes fail rather than claim a consistent snapshot.
A forced kill can leave a destination, a branch, or a configuration lock and sibling temporary file.
Inspect those artifacts and confirm no writer remains before manual recovery. Do not delete an uncertain worktree recursively.
Configuration replacement is atomic for cooperating setters. External editors must remain quiescent during a setter operation.
