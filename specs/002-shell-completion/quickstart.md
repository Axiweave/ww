# Quickstart: Shell Completion

Shell completion is implemented. This guide provides activation steps, acceptance scenarios, and recorded end-to-end results.
Historical planning probes remain in `research.md`. The implementation checks below record validation of the installed `ww` command.

## Prerequisites

Use macOS, Bun 1.4.0 or newer, and the Git 2.50.1 baseline inspected for this repository.
Require Bash 5.3+, Zsh 5.9+, and Fish 4.1+ for the full acceptance run.
Stock macOS `/bin/bash` 3.2 is unsupported. Fish 4.9.3 passed runtime validation at `/opt/homebrew/bin/fish`.
Use explicit executable paths after checking their versions against [research.md](research.md).

On the inspected workstation, check `/opt/homebrew/bin/bash --version` and `/bin/zsh --version`.
Check `fish --version` and record its resolved executable path before Fish validation.
If a binary is absent or too old, record the missing prerequisite instead of silently substituting another shell.
Do not silently skip a missing shell when declaring the feature complete.

1. Run `bun install` from the repository root.
2. Run `bun link` to expose the checkout as `ww`.
3. Run `ww --version` to confirm command discovery.

Use disposable repositories and isolated shell homes for automated checks.
Do not test removal against the user's working repositories.

## Session activation

Run the applicable block in a fresh shell of that type.
These commands load trusted generated definitions, not candidate strings.

### Bash

Start `/opt/homebrew/bin/bash --noprofile --norc` before running this block.
If Bash is installed elsewhere, use the explicit path of a verified Bash 5.3+ executable.
Do not start an unqualified `bash` or use `/bin/bash` for these checks.

```bash
source <(ww completions bash)
```

### Zsh

If completion is already initialized, use only the final line.
The `-D` option avoids creation of a completion dump file during an isolated check.

```zsh
autoload -Uz compinit
compinit -D -i
source <(ww completions zsh)
```

### Fish

```fish
ww completions fish | source
```

1. Type `ww ` and push Tab.
2. Type `ww config ` and push Tab.
3. Type `ww config set --global cow ` and push Tab.
4. Type `ww completions ` and push Tab.
5. Load the same definitions again.

Expected candidates are the command names, `init`/`set`, `true`/`false`, and the three supported shell names.
Repeated activation must not duplicate suggestions.
An unrelated command's completion registration and behavior must remain unchanged.

## Persistent activation and removal

| Shell | User-controlled persistent setup | Disable in the current session |
| --- | --- | --- |
| Bash | Add the session activation line to the startup file actually loaded, such as `.bashrc` or macOS login `.bash_profile` | `complete -r ww` |
| Zsh | Add the session activation line to `.zshrc` after existing `compinit` initialization | `compdef -d ww` |
| Fish | Save generated definitions as `completions/ww.fish` under the user's Fish configuration directory | `complete -e -c ww` |

Review existing file contents before saving or replacing a persistent definition.
`ww completions` does not write these files.
Remove the persistent line or generated file before opening a fresh session to verify removal.
Shell restarts also remove inactive helper functions left in the old session.

## Disposable Git fixture

Run this setup in Bash or Zsh. Keep all created files under the reported temporary directory.

```sh
lab=$(mktemp -d)
git init -b main "$lab/repo"
git -C "$lab/repo" config user.name 'WW Completion Check'
git -C "$lab/repo" config user.email 'ww@example.invalid'
git -C "$lab/repo" -c commit.gpgsign=false commit --allow-empty -m fixture
git -C "$lab/repo" branch available
git -C "$lab/repo" branch shared
git -C "$lab/repo" tag shared
git -C "$lab/repo" branch 'feature/$literal'
git -C "$lab/repo" branch 'feature/eq=value'
git -C "$lab/repo" worktree add -b review "$lab/review"
git -C "$lab/repo" worktree add -b locked "$lab/locked"
git -C "$lab/repo" worktree lock "$lab/locked"
printf '%s\n' "$lab"
```

Open each supported shell inside the fixture's `repo` directory and load its definitions.

| Input before Tab | Expected result |
| --- | --- |
| `ww create ` | `available`, `shared`, and eligible special-character branch names; no checked-out `main`, `review`, or `locked` |
| `ww create new --from ` | Local commit refs, including unambiguous `heads/shared` and `tags/shared`, plus valid `HEAD` |
| `ww create new --from=av` | Completion preserves the inline option and produces `--from=available` |
| `ww path ` | Unique named registrations, including `main`, `review`, and `locked` |
| `ww remove ` | `review`, but not primary/current `main` or locked `locked` |
| `ww config init --global --` | No duplicate `--global` or conflicting `--project` |
| `ww list ` | No extra flags or filename fallback |

Change to the linked `review` worktree and repeat the removal check.
Its own selector must now disappear from removal suggestions.
Create or rename another branch through Git and request completion again.
The next request must show the new state without restarting the shell.

## Safety and failure checks

Must validate:

- Exact argument insertion for dollar signs, semicolons, backticks, quotes, Unicode, slashes, and equals signs in valid branch names.
- An empty current word, inline values, `--`, and incomplete quoting in every shell.
- Actual cursor-prefix handling in Bash/Zsh, suffix preservation, and duplicate suppression for later arguments exposed by their callbacks.
- Fish's native whole-token completion and duplicate suppression within the context its callback provides.
- No evaluation of input or candidate text by the adapters. Explicitly typed substitutions retain native shell behavior, including Zsh's default Tab expansion.
- No changes to Git refs, index bytes, registrations, worktree contents, configuration, or startup files during candidate requests.
- Static suggestions outside Git, with malformed `ww.toml`, and with an unavailable Git executable.
- Quiet behavior when `ww` disappears after activation.
- Unborn repositories, detached worktrees, missing registrations, duplicate branch registrations, and prunable worktrees.
- Annotated and lightweight commit tags, nested tags, non-commit tags, and ambiguous short ref names.
- Missing objects in a partial clone without any lazy fetch or credential prompt.
- Dirty secondary worktrees remain candidates, while command execution still enforces the existing removal guards.

The maintainer approved native Fish limits during planning.
Fish does not need to detect a later `--global` hidden after the token being completed.
Record that case as an expected native limit, not as a passing full-buffer duplicate-suppression check.
Do not install a custom completion key binding to bypass this limit.

Use argv recording rather than executing completed mutation commands when checking literal insertion.
Use a recording executable in an isolated test PATH when testing whether a shell expands candidate text.
Never use `eval` on the recorded command line.

## Public and internal command checks

After implementation, these are representative noninteractive checks:

```sh
ww completions bash
ww completions zsh
ww completions fish
ww completions unsupported
ww __complete 0 -- ''
ww __complete 2 -- config set ''
```

The unsupported shell request must exit with status 2, with diagnostics only on standard error.
The internal request must emit raw candidate lines only.
Its transport is specified in [contracts/cli.md](contracts/cli.md), not exposed as a public command.

## Acceptance commands

Run from the repository root after implementation:

```sh
bun test ./test/completion.test.ts
bun run check
bun test ./test
```

Use actual Bash and Zsh terminal completion for insertion checks, not only direct calls to helper functions.
Use Fish's `complete -C` for candidate inspection and a real terminal for accepted argument checks.
Record shell versions and all skipped or unavailable checks.
A missing shell blocks the three-shell acceptance claim, not unrelated static planning work.

## Implementation prerequisite record

The maintainer authorized `brew install fish` through the interactive implementation prompt.
Homebrew installed Fish 4.9.3. This installs the test prerequisite, not completion definitions or profile changes.

| Executable | Observed version |
| --- | --- |
| `/opt/homebrew/bin/bash` | 5.3.15 |
| `/bin/zsh` | 5.9 |
| `/opt/homebrew/bin/fish` | 4.9.3 |

All three selected shell executables are now available. Feature acceptance still requires the implementation checks below to pass.

### US1 implementation checks

- Installed command: `/Users/yufu/.bun/bin/ww`, linked to this checkout.
- `ww completions bash`, `ww completions zsh`, and `ww completions fish` succeeded outside Git with empty stderr and newline-terminated definitions.
- `/opt/homebrew/bin/bash -n`, `/bin/zsh -n`, and `/opt/homebrew/bin/fish -n` accepted the generated files.
- Fresh PTY sessions used Bash `--noprofile --norc -i`, Zsh `-d -f -i`, and Fish `--no-config --interactive` with a disposable home.
- After activation, actual Tab changed `ww cr` to `ww create` in all three shells.
- Repeated sourcing preserved an unrelated completion: Bash's `untouched`, Zsh's `_files`, and Fish's `untouched`.
- Fresh shells loaded disposable `.bashrc`, `.zshrc`, or Fish's `completions/ww.fish`. Current-session removal commands removed the registrations/functions.
- With `ww` absent from `PATH`, native Bash/Zsh Tab and Fish `complete -C` produced no candidates or missing-command diagnostics.
- `bun test ./test/completion.test.ts` passed two CLI-boundary tests, including invalid generation with status 2 and empty stdout.

The non-PTY Bash persistence check emitted Bash's expected job-control warnings. The separate PTY activation checks did not.
These results establish root activation only. Full static, dynamic, and literal-insertion acceptance remains below.

### US2 implementation checks

All 26 static cases passed through actual Tab and accepted argv in Bash, Zsh, and Fish: 78 native terminal cases.
The same 78 cases passed with an invalid `ww.toml` in the invoking directory.

Coverage included all root commands, standalone help/version, creation/removal options, configuration actions/scopes/key/booleans, and all three shell names.
Exclusions covered extra `list` arguments, duplicate `--force`, conflicting initialization scopes, options after `--`, and a dash-prefixed pending `--from` value.

Additional native checks passed:

- An empty word after `ww config set --global ` completed to `cow` in every shell.
- Bash and Zsh completed an empty word before a later `--global` to `cow` and retained the later option.
- At `ww config init --g| --project`, Bash and Zsh left `--g` unchanged because the later scope conflicted.
- At that same cursor position, Fish completed `--global`, as expected under its approved native-context limit.

The recorder functions existed only in disposable probe shells. Adapter queries still called the installed external `ww` executable.
No recorder or command wrapper ships in generated definitions.
The focused CLI regressions passed: three tests and 60 assertions.

### US3 implementation checks

The disposable Git fixture passed creation, source-ref, path, and removal selection checks through the installed `ww` command.
Checks covered primary and linked worktrees, a linked subdirectory, external registrations, dirty contents, and unborn repositories.
Locked, missing, prunable, detached, ambiguous, primary, and current registrations obeyed their operation-specific exclusions.
Branch creation, deletion, and rename appeared in the next request.

With `core.warnAmbiguousRefs=false`, creation kept literal `shared`. Source completion returned `heads/shared` and `tags/shared`.
Remote-tracking refs, lightweight tags, annotated tags, nested annotated tags, and valid `HEAD` appeared as source refs.
Blob tags, tree tags, and unborn `HEAD` did not appear.

A partial-clone fixture had a missing commit and a tripwire remote helper.
Ordinary Git object lookup activated that helper, proving the tripwire worked. Completion activated it zero times and omitted the unavailable ref.
The failed enumeration left independently valid `HEAD` available. Missing Git preserved static `--from`, `--force`, and boolean candidates without diagnostics.

### Literal insertion and non-mutation

Actual terminal Tab and accepted-argv checks passed in all three shells for these candidate names:

| Character class | Candidate |
| --- | --- |
| Dollar sign and substitution syntax | `feature/dollar$(_probe_hit)` |
| Backticks | ``feature/tick`_probe_hit` `` |
| Semicolon | `feature/semi;_probe_hit` |
| Single quote | `feature/quo'te$(_probe_hit)` |
| Double quote | `feature/double"quote$(_probe_hit)` |
| Unicode | `feature/中文` |
| Slash and at sign | `feature/path@host` |
| Equals sign | `topic=main` |
| Middle-token suffix | `feature/available` |

Each name passed unquoted, single-quoted, and double-quoted insertion: 81 accepted-argv cases. No candidate executed the sentinel function.
The final Bash source-span implementation additionally passed all 27 literal cases, eight dynamic cases, and two middle-token cases.
Bash and Zsh preserved `feature/av|able --force`, both unquoted and double-quoted, without changing global cursor options.
All shells accepted exactly `--from=topic=main` from `--from=topic=ma`, including option-before-target ordering.

Fifty installed-command queries and the 81 literal checks left fixture file hashes, modes, modification times, profiles, and configuration unchanged.
The fixture included Git refs, index bytes, registrations, tracked contents, and untracked contents.
Persisted regressions cover CLI boundaries, selector freshness, non-mutation, native quoted insertion, and native replacement boundaries.

Zsh's default Tab widget executed an explicitly typed substitution before adapter dispatch, including with `ww` completion removed.
The maintainer approved preserving that native behavior. This is not a generated-candidate failure, and no widget wrapper ships.
The Fish regression harness initially stalled on terminal capability negotiation. Answering its device-attribute query fixed the harness without changing completion behavior.

### Final acceptance

- `bun run check` passed lint, formatting, and TypeScript checks.
- `bun test ./test` passed all 36 tests with 303 assertions. No tests failed or skipped on this workstation.
- The installed `ww` command generated syntax-valid definitions for all three selected shell executables.
- Six invalid generator invocations returned status 2, empty stdout, and usage on stderr.
- Six malformed private queries returned status 0 with empty stdout and stderr.
- The final README and this record preserve the approved Fish context limit and native Zsh substitution behavior.
- Bash and Zsh retain the required middle-token suffix behavior. No widget wrapper, dependency, or global shell setting was added.
- `.specify/extensions.yml` is absent, so no post-implementation hooks apply.

The initial final check found a TypeScript narrowing error and a terminal-parser lint warning. Both were fixed before the successful run above.
Temporary acceptance homes, fixtures, and live probe shells were removed after validation. No real shell profile was modified.

### Phase 7 convergence acceptance

The parser now locates the command after leading options and their scalar values without shifting original cursor indices.
An edited `--from` option prefix reserves its existing value instead of classifying that value as an extra positional argument.

The exact installed-command probes passed:

```text
ww __complete 4 -- --global config set cow ''
true
false

ww __complete 2 -- create topic --fr main
--from
```

Backend regressions cover leading boolean/scalar options, an edited leading scalar option, duplicate `--from`, and the `--` boundary.
Native Bash, Zsh, and Fish terminal regressions accepted `ww --global config set cow t<Tab>` as `true`.
They also accepted `ww create topic --fr| main` as `--from` and retained `main` as a separate argument.
Fish still uses its native-visible context. No widget wrapper, key binding, or dependency was added.

After the source and test edits settled, `bun run check` passed and `bun test ./test` passed all 36 tests with 321 assertions.
The seven focused completion tests passed with 128 assertions. T022 and T023 are complete.

Before commit, the parser also gained coverage for the shorter non-bare `--f` prefix.
Backend and native Bash/Zsh/Fish regressions now preserve `main` when completing both `--f| main` and `--fr| main`.
The final `bun run check` passed. The full suite passed all 36 tests with 324 assertions after this change.
