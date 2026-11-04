# Configuration and ww config

[Overview](../README.md) · [Create](create.md)

Configure creation destinations, copy mode, and extra-file exclusions through TOML files.
`config init` creates a commented starter file. The `config set` command changes only the global top-level `cow` boolean.

## Create a Starter Configuration

Run without a scope flag to choose interactively:

```sh
ww config init
```

The prompt offers global and project. Its default is global when the global configuration path is absent, otherwise project.
Push Enter to accept the default, or type `global` or `project` to choose explicitly. `g` and `p` also work.
Invalid answers repeat the prompt. Ctrl+C or end-of-input cancels without creating a file.
An existing symbolic link counts as an existing global path, even if its target is missing.

The prompt requires terminal input and diagnostic output. Scripts or redirected sessions must supply `--global` or `--project`.
Explicit flags skip the prompt and retain the same no-overwrite safeguards.

Create a global starter file from any directory:

```sh
ww config init --global
```

Create a project starter file from inside its worktree:

```sh
ww config init --project
```

Supplying both scope flags or extra arguments produces a usage error with status `2`. Omitting scope in a non-interactive session also exits `2`.
Project initialization finds the invoking worktree root, even from a subdirectory or linked worktree.
It fails outside a supported non-bare repository. An initial commit is not required to initialize configuration.

The starter contains comments and active defaults: the standard destination template, `cow = true`, `exclude = []`, and `symlink = []`.
Project scalar defaults therefore override global scalar values. Remove or edit those lines if you want to inherit the global values.

Initialization creates missing parent directories and publishes a complete file without overwriting an existing destination.
An existing file, directory, or symbolic link causes refusal with status `1`, including a dangling link.
There is no force option and no editor opens automatically. Existing configuration remains unchanged.

Success prints the created file path on standard error and exits with status `0`. Standard output is empty.
After initialization, edit the file at the reported location.

## Change the Global Copy Mode

```sh
ww config set --global cow <true|false>
```

Disable strict copy-on-write for future creation commands:

```sh
ww config set --global cow false
```

Restore strict copy-on-write globally:

```sh
ww config set --global cow true
```

The setter works outside a Git repository. It does not modify project settings or existing worktrees.
A project `cow` value can still override the global value.
There is no `config get`, `config list`, project setter, or generic key setter.
Edit destination templates and exclusions in the appropriate TOML file.

## File Locations

| Scope | Location |
| --- | --- |
| Global with a nonempty `XDG_CONFIG_HOME` | `$XDG_CONFIG_HOME/ww/ww.toml` |
| Global when `XDG_CONFIG_HOME` is unset or empty | `~/.config/ww/ww.toml` |
| Project | `ww.toml` at the invoking worktree root |

A nonempty `XDG_CONFIG_HOME` must be an absolute path.
Missing configuration files are valid. Malformed TOML, non-regular files, and dangling configuration links cause errors.
Creation reports unknown settings as warnings rather than executing or applying them.

The project file comes from the worktree where you invoke `ww`, not from an arbitrary parent directory or the selected target branch.
`list`, `path`, and `remove` use Git registrations and do not load creation settings.

## Settings and Defaults

```toml
worktree-path = "~/wt/{{ repo }}/{{ branch | sanitize }}"
cow = true

[copy]
exclude = []
symlink = []
```

| Setting | Type | Behavior |
| --- | --- | --- |
| `worktree-path` | Nonempty string | Destination template for new worktrees |
| `cow` | Boolean | `true` requires cloning; `false` selects independent regular copies |
| `copy.exclude` | Array of strings | Patterns that omit extras from copying |
| `copy.symlink` | Array of strings | Patterns that link extras to the primary worktree instead of copying them |

Place top-level settings before `[copy]`. A `cow` assignment inside a table is not the top-level copy-mode setting.

## Precedence

Defaults apply first, followed by global values, then project values.
Project `worktree-path` and `cow` values replace the corresponding global values.
Exclusion arrays concatenate global first, project second. An empty project array does not clear global exclusions or mandatory safety exclusions.

For example, a global file can contain:

```toml
cow = false

[copy]
exclude = [".container-home/"]
```

A project file can contain:

```toml
worktree-path = "../worktrees/{{ repo }}/{{ branch | sanitize }}"

[copy]
exclude = ["build/", "**/.cache/"]
```

This combination uses regular copies and the project destination.
It omits `.container-home/`, root `build/`, and matching `.cache/` directories.
It still copies `node_modules` unless another exclusion matches it.

If the project instead sets top-level `cow = true`, global disable does not change that project's effective copy mode.
A creation failure identifies the overriding project file.

## Destination Templates

Only these expressions are supported:

| Expression | Value |
| --- | --- |
| `{{ repo }}` | Primary worktree directory name |
| `{{ repo_path }}` | Primary worktree root |
| `{{ branch }}` | Validated target branch name |
| `{{ branch | sanitize }}` | Branch name with slash and backslash replaced by hyphen |

Whitespace around expressions is allowed. Other variables and filters cause failure.
A leading `~/` expands to the user's home. Relative destinations resolve against the primary worktree root, not the invoking subdirectory.
Templates are not shell commands. `$HOME`, command substitution, and general template expressions are not evaluated.

For a sibling layout:

```toml
worktree-path = "../worktrees/{{ repo }}/{{ branch | sanitize }}"
```

Destinations must be outside all registered worktrees and cannot contain one.
For example, `nested/{{ branch }}` resolves inside the primary worktree and is refused.
`ww` resolves existing parent symlinks before containment checks and never reuses an existing destination.

## Exclusion Patterns

Patterns match extras relative to the invoking worktree root. Matching is case-sensitive and uses `/` separators.
Tracked checkout content is not affected.

| Pattern | Effect |
| --- | --- |
| `scratch.txt` | Exclude the root extra named `scratch.txt` |
| `*.log` | Match root names with a `.log` suffix |
| `build/` | Exclude the root `build` directory and its subtree |
| `**/build/` | Exclude matching `build` directories at any depth |
| `node_modules/` | Omit the root dependency directory |
| `**/.cache/` | Exclude matching cache directories at any depth |

`*` matches within one path component. `**` matches zero or more components.
A trailing `/` applies to directories. A matching directory prevents traversal of its descendants.
Patterns do not use Git's full ignore syntax.
Absolute paths, `..` components, backslashes, negation, and unsupported operators such as `?`, character classes, and braces are rejected.

Git metadata, nested repositories among extras, and submodule contents remain protected regardless of user exclusions.
`ww` does not modify Git ignore files to set copy policy.

## Symbolic-Link Extras

`copy.symlink` uses the same pattern syntax as `copy.exclude`. Global and project lists combine, global first.
Use it for files that all worktrees must share, for example `.omp/AGENTS.md`.

```toml
[copy]
symlink = [".omp/AGENTS.md", "notes/"]
```

- Each link points to the entry with the same path in the primary worktree, even when you run `ww create` from a linked worktree.
- The link text is an absolute, fully resolved path. A matched symbolic link in the primary worktree is linked to its final target.
- Matching entries of the invoking worktree are not copied.
- `copy.exclude` wins over `copy.symlink`.
- When the primary worktree has no entry for a matched path, `ww` skips it silently. It creates no file, link, or parent directory.
- When a matched primary link is dangling, `ww` skips it and reports `Skipped dangling link: <path>`.
- A matched directory becomes one link, also when it contains nested repositories such as reference clones. Exception: the directory has tracked paths in the primary or new checkout. Then `ww` traverses it as for copies, skips nested repositories inside it, and reports `Not linked, contains tracked paths: <path>`.
- A linked directory with nested repositories shares the primary clones. A Git command inside the link, for example `git clean -fdx` or `git reset --hard`, changes the primary clone.
- Each created link is reported as `Linked: <path>` on standard error. Standard output still contains only the destination path.
- Links do not depend on `cow`. Strict copy-on-write does not fail because of a link.
- If `ww` cannot create a link, creation fails with `Cannot link <path>: <error>` and rolls back. `ww` does not copy the entry instead.
- `ww remove` counts links as untracked entries, so removal requires `--force`. Removal deletes the links and leaves the primary entries intact.

A move or deletion of the primary worktree outside `ww` breaks the links. `ww` does not repair them.

## Setter Persistence and Recovery

The setter preserves comments, unrelated settings, quoted key spelling, and existing file permissions.
It edits the top-level boolean in place within the text, or inserts it before tables when absent.
It preserves an existing configuration symlink and updates the regular-file target.

Writes use a sibling temporary file and an atomic replacement, with an exclusive lock for cooperating setters.
Detected concurrent changes cause refusal. External editors must remain quiescent during the operation.
Invalid existing TOML is not replaced.

A successful setter reports the global file path on standard error. Standard output is empty.
Invalid command-line syntax exits with status `2`. File, TOML parsing, or locking failures exit with status `1`.

A forced process kill can leave a `.lock` file and a `.ww-*.tmp` sibling file beside the target.
If a later setter reports a busy lock, inspect the reported target and confirm that no setter remains active.

CAUTION: Preserve the configuration and confirm the writer has stopped before removing a stale lock or temporary file.

After resolving a stale lock or detected file change, retry the setter.
Changing `cow` does not retry failed creation automatically or fix permissions and disk-space errors.
