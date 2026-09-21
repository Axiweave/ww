# Data Model: Minimal Worktree Prototype

## Repository

Fields: canonical primary worktree root, invoking worktree root, canonical Git common directory,
primary repository directory name, current commit, registered worktrees.

Git supplies these values. Do not derive the primary root by removing `.git` from a path.
Reject a bare invocation and an unborn HEAD for creation. Resolve linked worktrees through Git's
registration list. Use canonical paths for identity, original paths for display.

## Registered Worktree

Fields: absolute registered path, canonical identity, HEAD commit, optional full local branch ref,
primary/current flags, locked reason, and prunable state.

Read NUL-delimited `git worktree list --porcelain -z`. A detached worktree has no branch.
A branch label is not a unique worktree identity. Reject ambiguous branch selection.
Never store a second worktree registry.

## Effective Configuration

Fields: destination template, boolean `cow`, exclusion patterns, and provenance for scalar settings.

Sources: defaults, global `ww.toml`, and invoking-worktree `ww.toml`, in that order.
Project scalars override global scalars. Concatenate global and project exclusion arrays.
A missing file is valid. Malformed TOML, invalid supported values, and unsupported patterns fail
before mutation. Preserve unrelated keys during the narrow global setter.

## Creation Request

Fields: target local branch name, optional starting ref, captured start commit, branch-existed flag,
source root, reserved destination, effective configuration.

Resolve the starting ref to a commit before mutation. Validate branch names with Git.
An existing target branch cannot take `--from` and cannot already be checked out.
For a new branch, no `--from` means invoking HEAD, including detached HEAD.
Reject existing destinations, including dangling symlinks and sanitization collisions.

## Copy Entry

Fields: repository-relative path, kind (regular file, directory, symbolic link), source path,
destination path, mode, and link target text where applicable.

The copy set comprises source untracked and ignored entries, not source tracked modifications.
Filter exclusions before opening file contents. Never follow symbolic links.
Prune Git metadata, submodule contents, nested Git repositories/worktrees, and destination recursion.
Preserve all target tracked paths and gitlinks. Reject extras that would overwrite tracked paths or
traverse a target symbolic link. Report skipped nested paths once per skipped root.

Submodule paths come from Git index gitlinks, not guesses based solely on `.gitmodules` text.
Use both source and target gitlink paths to prevent source extras from populating target submodules.
An excluded directory stops traversal. A directory with its own `.git` entry is a nested repository.
Bare nested repositories must also be recognized conservatively from Git metadata, without invoking
repository discovery upward into the enclosing repository.

## Creation State Transitions

`validated → destination reserved → worktree registered → extras copied → complete`

Capture ownership of the reserved empty directory and any newly created branch. Keep rollback state
in memory. Copy into an exclusively owned destination with no-overwrite leaf operations.
On failure, stop copying and attempt cleanup in reverse order. Preserve any pre-existing branch.
Delete a new branch only with an expected-old-commit check. Never delete it if another process moved it.

Cleanup must not indiscriminately remove files added or modified by another actor. Compare owned
entries before deletion. If ownership or content is uncertain, retain the destination and report a
manual recovery command. A forced process kill can leave artifacts, so a later run refuses the
existing path and explains recovery instead of assuming ownership. No persistent transaction engine.

## Removal State Transitions

`selected → safety checked → explicit loss authorization if needed → registration removed`

Always reject primary, current, locked, missing, or ambiguous targets, even with `--force`.
Without force, reject tracked changes and any untracked or ignored file. Recheck immediately before
removal. Force authorizes loss only inside the selected secondary worktree, never its branch.
Check submodule and nested-repository contents rather than relying on superproject status alone.
Do not automatically pass extra force to bypass locked-worktree protections.

## Persistence

Only Git state, copied filesystem entries, and `ww.toml` persist. No database, daemon, registry, cache,
or plugin state is introduced. Atomic global configuration writes preserve unrelated bytes and
existing permissions. Refuse concurrent changes rather than overwrite them.
