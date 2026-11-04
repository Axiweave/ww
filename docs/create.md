# ww create

[Overview](../README.md) · [Configuration](config.md)

Create a Git worktree, check out the selected commit, and copy eligible extras from the invoking worktree.

## Syntax

```sh
ww create <branch> [--from <ref>]
```

Run this command inside a non-bare worktree with at least one commit.
The examples assume the `ww` shell function from the [source setup](../README.md#run-from-source).

| Argument | Behavior |
| --- | --- |
| `<branch>` | A new local branch name, or an existing local branch not checked out elsewhere |
| `--from <ref>` | Starting commit for a new branch; Git must resolve the ref to a commit |

Without `--from`, a new branch starts at the invoking worktree's current commit, including a detached HEAD.
An existing branch keeps its current tip. `--from` is not allowed with an existing branch.

## Examples

Create a new branch from the current commit:

```sh
ww create feature/auth
```

Create a new branch from a different ref:

```sh
ww create fix --from release
```

Use an existing local branch that is not checked out elsewhere:

```sh
ww create review
```

The command does not fetch remote refs. A `--from` ref must already resolve locally.

## Destination

The default template is `~/wt/{{ repo }}/{{ branch | sanitize }}`.
For repository `demo` and branch `feature/auth`, the destination is `~/wt/demo/feature-auth`.
The primary worktree supplies the repository name, even when you invoke `ww` from a linked worktree.

Use `worktree-path` in [configuration](config.md#destination-templates) to change the layout.
A destination must be outside every registered worktree and cannot contain one.
Existing paths, dangling symlinks, Git metadata paths, and canonical path aliases are refused.

Sanitization replaces branch separators with hyphens. If two names resolve to the same destination, the second creation fails without overwriting it.

## What Gets Copied

| Content | Result |
| --- | --- |
| Tracked files | Git checks out the selected commit |
| Tracked staged edits, unstaged edits, and deletions | Stay in the source; creation reports omitted tracked changes |
| Untracked and ignored extras | Copied unless excluded, including dotfiles and `node_modules` |
| Extras that match `copy.symlink` | Linked to the same path in the primary worktree, not copied; strict copy-on-write does not apply. See [Symbolic-link extras](config.md#symbolic-link-extras) |
| Executable regular files | Contents and executable permissions preserved |
| Symbolic links | Link target text preserved without traversal |
| Nested repositories and worktrees among extras | Skipped with their paths reported |
| Submodules | Selected-commit references retained; source contents not copied; destination remains uninitialized |
| FIFOs, sockets, and other unsupported special files | Creation fails unless the path is excluded |

Extras always come from the invoking worktree, even with `--from`. Exception: `copy.symlink` extras always link to the primary worktree.
Exclusions affect extras only, not tracked checkout content. Git ignore rules do not act as copy exclusions.
Copied dependencies can be stale for the selected branch; `ww` does not validate them.

CAUTION: Treat external symbolic-link targets as shared data. Editing a target through either link can change the same file.

## Copy Modes

With `cow = true`, regular-file extras require strict copy-on-write cloning.
Cloned regular files remain independent when either copy changes or is deleted.
A clone error fails creation rather than triggering a regular-copy fallback.

With effective `cow = false`, extras use independent regular copies. This mode can use additional disk space.
Both modes refuse to overwrite destination files or copy through a destination symbolic link.

## Output

Success prints one absolute destination path on standard output.
Copy mode, skipped paths, and omitted tracked-edit messages use standard error.
The command does not change your shell directory.

## Failures and Recovery

Invalid configuration, refs, branch names, checked-out branches, and destination conflicts cause refusal before worktree creation.
An extra that conflicts with target tracked content also fails creation.
Keep the source unchanged during copying; detected source changes cause failure.

For a clone failure:

1. Inspect the original filesystem error.
2. If regular copies are appropriate, disable global cloning:

   ```sh
   ww config set --global cow false
   ```

3. If the diagnostic names a project override, change its top-level `cow` setting to `false`.
4. If rollback left artifacts, inspect the reported destination and branch before recovery.
5. After resolving the failure, retry the original creation command.

Disabling cloning does not fix permissions or disk exhaustion.
The global change persists for later creation commands; [project settings](config.md#precedence) can override it.

Rollback removes only artifacts recorded as owned and unchanged.
It preserves existing branches and refuses to delete a newly created branch if its commit changed.
Uncertain destination contents remain in place, with a recovery diagnostic.

Inspect an incomplete creation with:

```sh
git worktree list
git -C /reported/destination status --short --ignored
```

CAUTION: Preserve uncertain files before manual removal. Do not use recursive deletion as a default recovery action.

A forced process kill can leave artifacts without completing rollback. A later creation refuses the existing destination.
