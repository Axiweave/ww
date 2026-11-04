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

## Install on Your PATH

Run these commands from this checkout:

```sh
bun install --frozen-lockfile
bun link
```

`bun link` installs a `ww` executable link in Bun's global bin directory, normally `~/.bun/bin`.
Keep that directory on your `PATH` and keep this checkout available. Source updates apply to the linked command immediately.

If your shell cannot find `ww`, add Bun's bin directory to its startup configuration:

```sh
export PATH="$(bun pm bin -g):$PATH"
```

Verify the installed command from any directory:

```sh
ww --version
ww --help
```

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
| `ww config init` | Prompt for global or project configuration | [Configuration](docs/config.md#create-a-starter-configuration) |
| `ww config init --global` | Create a commented global configuration | [Configuration](docs/config.md#create-a-starter-configuration) |
| `ww config init --project` | Create a commented configuration at the invoking worktree root | [Configuration](docs/config.md#create-a-starter-configuration) |
| `ww config set --global cow <true\|false>` | Persist the global copy mode | [Configuration](docs/config.md) |
| `ww completions <bash\|zsh\|fish>` | Print completion definitions for one explicit shell | [Shell completion](#shell-completion) |
| `ww --help` | Show command syntax | This page |
| `ww --help-agent` | Show non-interactive usage, safety rules, and recovery guidance for AI agents | Run before agent-driven operations |
| `ww --version` | Show the package version | This page |

Help, agent help, and version are standalone options. Subcommand-specific `--help` is not supported.
Unknown commands, duplicate options, and unexpected arguments fail. `--` ends option parsing but does not bypass branch validation.
AI agents must run `ww --help-agent` and read its instructions before operating worktrees or changing configuration.

For navigation without a shell integration:

```sh
destination="$(ww path feature/auth)" && cd "$destination"
```

## Shell Completion

Install the `ww` executable on `PATH` before activation. Completion calls that executable, not the source-only `ww` function above.
Generation works outside Git. It prints definitions without installing them, editing profiles, or reading creation configuration.
Completion does not initialize `ww.toml`, replace `ww`, or change the shell directory.

### Bash 5.3 or newer

On macOS, use an installed modern Bash, such as `/opt/homebrew/bin/bash`. The system `/bin/bash` 3.2 is unsupported.

```bash
/opt/homebrew/bin/bash --version
```

In the selected Bash session, load completion:

```bash
source <(ww completions bash)
```

For persistence, add that line once to the selected Bash's `~/.bashrc`.
If a login shell does not already read `.bashrc`, add the appropriate source line to its existing login setup.
Preserve existing startup contents. Remove only the added activation line to stop future activation.

Remove completion from the current session:

```bash
complete -r ww
unset -f __ww_complete
```

### Zsh 5.9 or newer

```zsh
/bin/zsh --version
```

Load the definitions after your existing `compinit` setup:

```zsh
source <(ww completions zsh)
```

Zsh displays commands and options as descriptive rows. Suggestions still insert only the command, option, or literal Git name.
Your existing Zsh setup controls menu navigation. The definitions do not change key bindings or install a dropdown widget.
For persistent activation, ensure Bun's global bin directory is on `PATH` before the source line.

For an isolated session without an existing completion setup, run `autoload -Uz compinit; compinit -D -i` yourself first.
The generated definitions never run `compinit` or write a completion dump.
For persistence, add the source line once to `~/.zshrc`, after its existing completion initialization.
Remove only that source line to stop future activation. Keep shared initialization intact.

Remove completion from the current session:

```zsh
compdef -d ww
unfunction __ww_complete
```

### Fish 4.1 or newer

```fish
/opt/homebrew/bin/fish --version
ww completions fish | source
```

For persistence, save `ww completions fish` output as `$__fish_config_dir/completions/ww.fish`.
Create the `completions` directory if needed. If `ww.fish` already exists, preserve its contents and merge the definition manually.
Fish loads this file automatically when needed. Regenerate your saved definition after a `ww` update.
To stop persistence, remove only the definition you added, or remove the file if it contains only that definition.

Remove completion from the current session:

```fish
complete --command ww --erase
functions --erase __ww_complete
```

Start a fresh shell after persistent removal. Repeated activation replaces only `ww` completion and leaves unrelated commands unchanged.

### Command discovery

Push Tab after a partial word in these examples:

```text
ww conf<Tab>                         → config
ww config init --g<Tab>              → --global
ww config set --global c<Tab>        → cow
ww config set --global cow f<Tab>    → false
ww completions zs<Tab>              → zsh
```

Completion suppresses duplicate options and conflicting `config init` scopes. It does not advertise subcommand `--help` flags.
After `--`, dash-prefixed words are positionals, not options. A pending `--from` value remains a ref position, even with a dash prefix.
Static candidates remain available outside Git and with malformed `ww.toml` files.

Bash and Zsh consider later arguments and preserve a matching suffix when the cursor is inside a word.
Fish's native callback omits later arguments and uses the end of the current token as its cursor.
Fish therefore suppresses conflicts only in the context its callback exposes. Completion does not change that native behavior.

### Git-aware candidates

`ww create` suggests local branches that no registered worktree has checked out, unless the visible context contains `--from`.
New branch names remain free-form. Both `--from ref` and `--from=ref` complete locally available commit refs and valid `HEAD`.
Source refs include local branches, remote-tracking refs, and commit-resolving tags. Completion never fetches missing objects.

When a branch and tag share `shared`, source completion can offer `heads/shared` and `tags/shared`.
Creation and worktree selectors still use the literal branch name `shared`, not those source-ref spellings.

`ww path` includes unique named registrations, including externally created worktrees.
`ww remove` further excludes primary, current, locked, missing, and prunable worktrees. Detached and ambiguous registrations have no selectable name.
Completion does not inspect dirty contents. The normal removal command still enforces content safety and `--force`.

Each request reads current Git state from the invoking worktree. Unavailable information produces quiet omissions, not cached names or filename suggestions.
A failed ref enumeration can omit its source-ref candidates while an independently valid `HEAD` remains available.
Completion does not promise that a later command will succeed after repository state changes.
Accepting a candidate only edits the command line. Existing execution checks still apply when you run it.
Definitions register the installed command named `ww`. Custom executable aliases require their own shell setup.

Completion preserves suggested Git names as literal arguments. The adapters do not evaluate input or candidate text.
Explicitly typed command substitutions retain native shell behavior. Zsh's default Tab widget can execute them before the `ww` adapter runs.
No widget wrapper or key-binding change intercepts that behavior.

## Configuration

Creation reads global configuration, then `ww.toml` in the invoking worktree root.
The global file is `$XDG_CONFIG_HOME/ww/ww.toml`, or `~/.config/ww/ww.toml` when `XDG_CONFIG_HOME` is unset or empty.
Neither file is required.

Generate a starter file interactively:

```sh
ww config init
```

The prompt defaults to global when its configuration path is absent, otherwise project. Push Enter to accept the displayed default.
Use `--global` or `--project` to skip the prompt. Scripts and non-interactive sessions must supply a scope flag.

Initialization refuses existing files, including symbolic links. Edit an existing file instead.
The project starter contains active scalar defaults, which override global scalar settings until edited or removed.

These settings reproduce the defaults:

```toml
worktree-path = "~/wt/{{ repo }}/{{ branch | sanitize }}"
cow = true

[copy]
exclude = []
symlink = []
```

Project scalar settings override global settings. Global and project exclusion arrays combine.
`copy.symlink` extras become links to the primary worktree, for example a shared `.omp/AGENTS.md`. See [symbolic-link extras](docs/config.md#symbolic-link-extras).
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
Set `WW_TRACE=1` to print the duration of each Git command and `create` phase on standard error.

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

## Acknowledgments

Thanks to the authors and contributors of these projects, which informed `ww`:

- [Lane](https://github.com/lukeed/lane) — worktree creation, copy-on-write behavior, and a small CLI structure. Inspected revision: [`4235dd7`](https://github.com/lukeed/lane/tree/4235dd7289892b43f3ffb947558b94577aa7162b).
- [Worktrunk](https://github.com/max-sixty/worktrunk) — worktree workflows, destination templates, and safe handling of nested Git state. Inspected revision: [`a73730c`](https://github.com/max-sixty/worktrunk/tree/a73730c9aff8f766ef9327e9b5928fb8d87473e4).
- [Oh My Pi, Axiweave fork](https://github.com/Axiweave/oh-my-pi) — Bun, TypeScript, Oxlint, and Oxfmt tooling conventions. Upstream: [can1357/oh-my-pi](https://github.com/can1357/oh-my-pi). Observed HEAD: [`e2e0c3a`](https://github.com/Axiweave/oh-my-pi/tree/e2e0c3aa778a5a9213e5a74ca9c767abdacfb5ce), from a live local checkout whose working files can differ from that commit.

These projects are design and tooling references, not runtime dependencies or a promise of feature parity.
The [reference study and implementation research](specs/001-worktree-prototype/research.md) records the inspected revisions and adoption decisions.
Each reference project retains its own license and attribution requirements.

## License

`ww` is free software under the GNU General Public License, version 3 or, at your option, any later version (`GPL-3.0-or-later`).
See [LICENSE](LICENSE) for the full GPLv3 text. The software comes without warranty, as described in the license.
