# ww path

[Overview](../README.md) · [List](list.md) · [Create](create.md)

Print the registered worktree path for one local branch.

## Syntax

```sh
ww path <branch>
```

Run the command inside a supported non-bare worktree.
Use the exact local branch name, such as `feature/auth`, rather than its sanitized directory name.

## Examples

Print the worktree path:

```sh
ww path feature/auth
```

Change the current shell directory only if lookup succeeds:

```sh
destination="$(ww path feature/auth)" && cd "$destination"
```

Quote the result because paths can contain spaces.
`ww path` itself does not change your shell directory.

## Selection and Output

Success prints exactly one absolute path followed by a newline on standard output.
Diagnostics use standard error.
The path comes from Git registration, not the current destination template or a `ww` registry.
Changing `worktree-path` does not change lookup for an existing worktree.

The branch must match exactly one registered worktree.
A branch without a worktree fails lookup, even if the branch exists.
Ambiguous registrations also fail instead of selecting the first match.

Detached worktrees have no branch selector. Use [`ww list`](list.md) to inspect them.
Lookup does not repair or verify directory existence; a stale registered path can still be printed.
The guarded navigation example still lets `cd` report a missing directory.

Missing or ambiguous selectors exit with status `1`. Missing arguments and unsupported options exit with status `2`.
