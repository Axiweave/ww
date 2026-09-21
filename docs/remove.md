# ww remove

[Overview](../README.md) · [List](list.md) · [Path lookup](path.md)

Remove a secondary worktree and its Git registration without deleting its branch.

## Syntax

```sh
ww remove <branch> [--force]
```

Run the command from another worktree in the same repository.
The branch must identify exactly one registered worktree.
Detached worktree removal by path is not supported.

## Clean Removal

For a clean secondary worktree with no local extras:

```sh
ww remove review
```

Without `--force`, removal refuses:

- Tracked changes, including staged and unstaged changes.
- Untracked or ignored files, including copied dependencies.
- Initialized submodule contents or nested repository contents.
- Special filesystem entries that Git status can omit.

A worktree created with copied `node_modules` usually needs local cleanup or explicit force authorization before removal.
`ww` checks state again immediately before calling Git removal.

## Forced Removal

Inspect the target before authorizing loss:

```sh
destination="$(ww path review)" && git -C "$destination" status --short --ignored
```

CAUTION: Use `--force` only to authorize deletion of local contents in the selected worktree, including ignored files and uncommitted changes.

```sh
ww remove review --force
```

The command has no interactive confirmation prompt. The explicit flag supplies authorization.
Git can still refuse removal; `ww` reports that error instead of adding further force flags.

## Protections That Force Cannot Bypass

Removal always refuses:

| Target | Reason |
| --- | --- |
| Primary worktree | Protected repository root |
| Current worktree | Contains the invoking directory |
| Locked worktree | Git lock remains in effect |
| Missing or prunable worktree | Requires inspection of registration state |
| Missing or ambiguous branch selector | Does not identify one removable target |

Move to another worktree before removing the current one.
Inspect a lock's purpose before managing it through Git; `ww` does not unlock worktrees automatically.

## Output and Branch Preservation

Successful removal writes a confirmation to standard error and exits with status `0`.
Standard output is empty.
The branch remains available for later use:

```sh
git show-ref --verify refs/heads/review
```

Refusals and Git failures use standard error and exit with status `1`.
Invalid command syntax exits with status `2`.
