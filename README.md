# ww

`ww` is a personal Git worktree CLI for macOS, written in TypeScript and run with Bun.
It creates a worktree from committed files, then copies eligible untracked and ignored extras, including `node_modules`.
Git remains the authority for branches and worktree registrations.

Strict copy-on-write is enabled by default. If cloning fails, creation fails instead of silently making regular copies.
You can explicitly enable regular copies through global or project configuration.

## Requirements

- macOS and Git.
- Bun 1.4.0 or later.
- A non-bare repository with a commit for worktree creation.
- A clone-capable source/destination filesystem for strict copy-on-write, or an explicit regular-copy setting.

## Run from Source

The package is private. Run it from this checkout rather than installing a published package.

1. Install dependencies from the `ww` checkout:

   ```sh
   bun install --frozen-lockfile
   ```

2. Define a command for the current shell session:

   ```sh
   WW_ROOT="$PWD"
   ww() { bun "$WW_ROOT/src/cli.ts" "$@"; }
   ```

3. Enter the repository you want to work on:

   ```sh
   cd /path/to/your/repository
   ```

4. Create a worktree:

   ```sh
   ww create feature/auth
   ```

For a repository named `demo`, the default destination is `~/wt/demo/feature-auth`.
The command prints the absolute destination after successful creation. It does not change your shell directory.

You can also invoke the CLI directly from any repository:

```sh
bun /absolute/path/to/ww/src/cli.ts list
```

## Commands

| Command | Purpose | Details |
| --- | --- | --- |
| `ww create <branch> [--from <ref>]` | Create a worktree and copy extras | [Create](docs/create.md) |
| `ww list` | Show Git-registered worktrees | [List](docs/list.md) |
| `ww path <branch>` | Print one worktree path | [Path](docs/path.md) |
| `ww remove <branch> [--force]` | Remove a secondary worktree but retain its branch | [Remove](docs/remove.md) |
| `ww config set --global cow <true\|false>` | Persist the global copy mode | [Configuration](docs/config.md) |
| `ww --help` | Show command syntax | This page |
| `ww --version` | Show the package version | This page |

Help and version are standalone options. Subcommand-specific `--help` is not supported.
Unknown commands, duplicate options, and unexpected arguments fail. `--` ends option parsing but does not bypass branch validation.

For navigation without a shell integration:

```sh
destination="$(ww path feature/auth)" && cd "$destination"
```

## Configuration

Creation reads global configuration, then `ww.toml` in the invoking worktree root.
The global file is `$XDG_CONFIG_HOME/ww/ww.toml`, or `~/.config/ww/ww.toml` when `XDG_CONFIG_HOME` is unset or empty.
Neither file is required.

These settings reproduce the defaults:

```toml
worktree-path = "~/wt/{{ repo }}/{{ branch | sanitize }}"
cow = true

[copy]
exclude = []
```

Project scalar settings override global settings. Global and project exclusion arrays combine.
See [Configuration](docs/config.md) for templates, exclusion patterns, precedence, and persistent copy-mode changes.

## Safety and Scope

- Tracked files come from the selected commit. Staged and unstaged tracked edits stay in the source worktree.
- Extras include ignored files, dotfiles, and local dependency trees unless you exclude them. Dependencies are not reinstalled or validated.
- Copied regular files remain independent. Symbolic links retain their target text, so their targets can remain shared.
- Nested repositories and nested worktrees among extras are skipped. Destination submodules remain uninitialized.
- Existing destinations and paths that overlap registered worktrees are refused, including symlink aliases.
- Removal protects primary, current, locked, missing, and ambiguous targets. Local contents require explicit force authorization.

Keep the source unchanged during creation. Detected changes fail, but `ww` does not provide a concurrent filesystem snapshot.
Failed creation removes only artifacts it can identify as owned and unchanged. Uncertain leftovers require inspection.
See [Create recovery](docs/create.md#failures-and-recovery) before retrying an incomplete operation.

This prototype does not provide automatic navigation, merge/rebase workflows, remote fetching, branch deletion, or a background service.

## Output and Exit Status

Diagnostics use standard error. `create` and `path` print paths on standard output; `list` prints a human-readable table.
The configuration setter and removal command report success on standard error.

| Status | Meaning |
| --- | --- |
| `0` | Success |
| `1` | Operational, configuration, or safety failure |
| `2` | Invalid command-line usage |

## Development

Run these commands from the `ww` checkout:

```sh
bun run check
bun test ./test
```

`check` runs lint, formatting checks, and TypeScript checks. `bun run format` formats the source and tests.
Tooling scopes exclude the reference repositories.

See the [validation guide](specs/001-worktree-prototype/quickstart.md) for disposable acceptance scenarios and recorded filesystem checks.
