# ww list

[Overview](../README.md) · [Path lookup](path.md) · [Removal](remove.md)

Show worktrees registered with Git, including worktrees created without `ww`.

## Syntax

```sh
ww list
```

Run the command inside a supported non-bare worktree. It accepts no arguments or options.
The command does not change files, branches, or registrations.

## Output

Standard output contains a header and one row per registered worktree.
The rows show:

| Field | Meaning |
| --- | --- |
| `*` | Worktree that contains the current directory |
| Branch name | Local branch checked out in that worktree |
| `(detached)` | Worktree with a detached HEAD instead of a local branch |
| `[locked]` | Git marks the worktree as locked |
| `[prunable]` | Git marks the registration as prunable |
| Path | Registered worktree path |

The display is for people, not a stable machine-readable format.
Use [`ww path <branch>`](path.md) when a shell command needs one path.

A listed registration does not guarantee that its directory still exists.
`ww list` does not prune stale registrations, unlock worktrees, or repair Git state.

## Example

```sh
ww list
```

An illustrative result:

```text
CURRENT  BRANCH / STATE  PATH
*        main            /Users/example/projects/demo
         feature/auth    /Users/example/wt/demo/feature-auth
         (detached)      /Users/example/wt/demo/review
```

Diagnostics use standard error. Repository discovery failures exit with status `1`.
