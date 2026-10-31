---
name: ww
description: Use the ww CLI to create, list, locate, or remove local Git worktrees with copied untracked and ignored extras. Use when the user asks for ww, an isolated worktree with dependencies, or ww configuration changes.
---

# Worktrees with ww

## Read the installed contract

Before the first ww operation in a task, run:

```sh
ww --help-agent
```

Read the complete output before proceeding. It defines the installed version's commands, output, safety checks, and recovery rules.
Do not substitute remembered flags or another worktree tool's behavior.
If ww is unavailable or rejects --help-agent, report the missing prerequisite before changing state.
Do not install or upgrade ww without authorization.

## Execute the requested operation

1. Run `ww list` from the repository to inspect registered worktrees.
2. Choose only the command and target needed for the user's request.
3. Execute the command with quoted arguments and separate stdout from stderr.
4. Check its exit status before using its output or continuing.
5. Report the resulting path, retained branch, or exact failure and any preserved leftovers.

For creation, use the successful stdout path as the working directory for subsequent work.
The command does not change the shell directory or transfer tracked source edits.

## Check extras that other worktrees have

ww copies extras only from the invoking worktree.
Other worktrees can hold local files that the new worktree does not get, for example `.env.llm` or `.omp/`.
After a successful creation, list untracked and ignored entries in sibling worktrees that are missing from the new worktree:

```sh
new="/destination/from/stdout"
git -C "$new" worktree list --porcelain | sed -n 's/^worktree //p' | while IFS= read -r wt; do
  [ "$wt" = "$new" ] && continue
  git -C "$wt" status --short --ignored 2>/dev/null | sed -n -e 's/^?? //p' -e 's/^!! //p' |
    while IFS= read -r p; do [ -e "$new/${p%/}" ] || printf '%s\t%s\n' "$wt" "$p"; done
done
```

1. Ignore build output and caches, for example `target/`, `dist/`, and `.cache/`.
2. Report the remaining entries to the user with their source worktree, mainly env files, secrets, and agent or editor configuration.
3. Do not copy them without the user's approval. When approved, use `cp -a` from the named source.

## Protect local work

Before removal, inspect the exact target as instructed by `ww --help-agent`.
Pass branch names as literal arguments, not interpolated shell source.
Use an argument array or a safely populated, quoted shell variable.

CAUTION: Forced removal can delete ignored files and uncommitted changes.
Obtain explicit authorization for the exact target and data loss before adding `--force`.
Never convert a refused operation into a forced retry automatically.

Before a persistent configuration change, obtain authorization for its scope and value.
On failure, obey the installed guide's recovery rules. Preserve uncertain leftovers instead of deleting them automatically.
