# CLI and Configuration Contract

## Commands

```text
ww create <branch> [--from <ref>]
ww list
ww path <branch>
ww remove <branch> [--force]
ww config init [--global | --project]
ww config set --global cow <true|false>
ww --help
ww --version
```

Unknown commands, duplicate scalar options, missing values, and unexpected arguments are usage errors.
Accept `--` before a positional argument. Validate branch/ref inputs and pass arguments directly to
Git, never through a shell command string. Resolve refs to commit IDs before destructive operations.

- `create`: use an existing local branch or create a new local branch at the selected commit.
  Print the absolute destination on success. Report skipped paths, omitted tracked edits, and copy
  mode on standard error. Do not change the caller's directory.
- `list`: print a header and registered paths with branch/detached state and a current marker.
  This is human output, not a promised machine-readable table schema.
- `path`: print exactly one absolute path followed by a newline. Diagnostics go to standard error.
- `remove`: accept an unambiguous local branch name. Retain the branch. Reject primary, current,
  locked, and ambiguous worktrees even with force. Detached worktree removal by path is outside scope.
- `config init`: accept one explicit scope or prompt interactively when neither flag is supplied. Create a commented starter with active built-in defaults.
  Default to global when the global configuration path is absent, otherwise project. Enter accepts the displayed default.
  Explicit flags skip the prompt. Both flags, extra arguments, or missing scope without a terminal are usage errors.
  Invalid answers repeat the prompt. Cancellation must not create configuration files.
  Global initialization works outside Git. Project initialization uses the invoking worktree root, including linked worktrees.
  Publish the complete file without replacing any existing file, directory, or symbolic link. There is no force option.
  Report the created path on standard error and leave standard output empty. Existing destinations fail with status 1.
- `config set`: change only global top-level `cow`, preserving comments and unrelated settings.
  This command works outside a repository. It does not alter project overrides.
- Exit codes: 0 success, 2 invalid CLI usage, 1 operational/configuration/safety failure.

## Configuration Locations

Global: `$XDG_CONFIG_HOME/ww/ww.toml` when set to an absolute path, otherwise
`~/.config/ww/ww.toml`. Reject a nonempty relative XDG path with a diagnostic.
Project: `ww.toml` in the invoking worktree root, not in its nearest arbitrary parent directory.

```toml
worktree-path = "~/wt/{{ repo }}/{{ branch | sanitize }}"
cow = true

[copy]
exclude = [".container-home/", "build/", "**/.cache/"]
```

No files are required. Defaults are the shown destination, `cow = true`, and no user exclusions.
Project scalar values replace global values. Exclusion arrays combine global first, project second.
Only `worktree-path`, `cow`, and `copy.exclude` affect behavior. Unknown settings are retained but
reported as unrecognized so misspelled preferences are visible. Never execute config values.

## Destination Templates

Support only literal text plus `{{ repo }}`, `{{ repo_path }}`, `{{ branch }}`, and
`{{ branch | sanitize }}`, allowing whitespace around tokens. Do not embed a general template engine.
`repo_path` is the primary worktree root and `repo` is its final directory name.
`branch` is the validated target branch name. Sanitization replaces slash and backslash with hyphen.
Expand a leading `~/` using the user's home. Resolve relative paths against the primary root.
Reject unresolved expressions, invalid components, existing paths, and source/destination aliasing.
Canonicalize existing parent paths before checking containment and collisions.
The destination must be outside every registered worktree and must not contain one.
Relative sibling layouts such as `../worktrees/{{ branch }}` are valid after canonical containment checks.

## Exclusion Grammar

Patterns are root-relative paths with `/` separators. `*` matches within one component and `**`
matches zero or more components. A trailing `/` excludes a matching directory and its subtree.
Examples: `build/` affects root build only; `**/build/` also affects nested build directories.
Matching is case-sensitive. A matching directory prunes all descendants.
Reject absolute paths, `..` components, negation, and unsupported glob operators rather than
silently interpreting a richer syntax. Exclusions affect extras only, never checkout content.
Mandatory safety exclusions cannot be disabled by an empty configuration array.

## Copy and Failure Contract

Checkout supplies selected-commit tracked files and submodule references. The invoking worktree
supplies eligible untracked/ignored extras. Leave destination submodules uninitialized.
Skip nested repositories and worktrees only within extras. Report their paths.
Preserve symbolic-link target text, including external links. Do not traverse them.
Isolation applies to copied regular files, not symbolic-link targets.

With `cow = true`, clone eligible regular files or fail. Never silently perform byte copies.
With `cow = false`, use ordinary independent copies. Preserve executable modes in both cases.
No-overwrite behavior applies in both modes.

A clone failure must include the failing path, original error, and this command:

```sh
ww config set --global cow false
```

Explain that regular copies consume additional space and that the user must retry creation.
If project `cow = true` overrides the global value, name its file and explain that it must change too.
Do not claim disabling COW fixes permissions or disk exhaustion. Preserve the underlying diagnosis.
If rollback is incomplete, name the remaining destination and branch state. Never suggest an
unconditional recursive deletion when ownership or concurrent edits are uncertain.
