# CLI Contract: Shell Completion

This contract extends the existing `ww` CLI. It does not change worktree or configuration command semantics.
The commands below are planned interfaces, not implemented behavior at the planning checkpoint.

## Public generation

```text
ww completions bash
ww completions zsh
ww completions fish
```

The shell argument is required, explicit, and case-sensitive.
No generation flags or extra positional arguments are supported.
As with existing commands, `--help` and `--version` remain standalone top-level requests.

| Result | Standard output | Standard error | Exit status |
| --- | --- | --- | --- |
| Supported shell | Complete shell definitions, ending with a newline | Empty | 0 |
| Missing/unsupported shell, extra argument, invalid option | Empty | Usage diagnostic with supported shells | 2 |

Generation works outside Git and with missing or malformed creation configuration.
It does not infer the current shell, load a shell profile, write a file, or install prerequisites.
Shell definitions contain trusted bundled code only, never repository-derived source text.

## Private candidate query

```text
ww __complete <cursor-index> -- <words...>
```

This interface is private to the generated adapters and ships with them.
It is absent from public command suggestions and help.
Dispatch recognizes it before normal argument parsing and never calls a public mutation command.

`words` excludes the executable name.
The zero-based index identifies a current word that is always present, including an empty string.
The current word contains the literal completion text supplied by the native shell.
Bash and Zsh provide the actual cursor prefix.
Zsh derives that prefix from `LBUFFER` and rebases command-local `PREFIX`/`SUFFIX` without changing global completion options.
Fish supplies its current token through the token's end.
Pass subsequent words only when the native callback exposes them.
Duplicate-option and conflict checks cover only the supplied context.
Each shell owns token replacement and suffix handling. No common cross-shell suffix-preservation promise applies.

The maintainer explicitly approved this Fish limit during planning on 2026-09-21.
Do not add key bindings or reconstruct unavailable buffer state.

Examples use Bash/Zsh quoting to show the exact argv boundaries:

```sh
ww __complete 0 -- ''
ww __complete 1 -- create ''
ww __complete 3 -- create topic --from ''
ww __complete 2 -- create topic '--from=ma'
ww __complete 2 -- config set ''
ww __complete 3 -- config set cow '' --global
```

Expected candidate meaning, respectively:

- Root command names.
- Eligible local creation targets.
- Locally available commit refs.
- Whole-token source candidates such as `--from=main`.
- The `cow` key.
- The boolean values `true` and `false`, with the later `--global` recognized.

### Input validation

Require a nonnegative integer index, the literal protocol separator, and an indexed word.
Reject malformed transport quietly before any Git query.
Do not shell-expand, evaluate, or execute supplied words.
Unknown complete syntax yields no speculative candidates.

The execution parser remains the authority for executing a completed command.
The completion parser tolerates only incomplete input needed to identify the current slot.
It must not dispatch normal commands to discover their arguments.

### Output

Return raw, unique, line-delimited candidate strings with a trailing newline when nonempty.
Return no bytes for an empty set. Do not emit a blank candidate, header, description, color, JSON, or executable source.
Candidate values represent literal replacement tokens, not commands to evaluate.

The shell applies native matching and safe insertion.
For `--from=<prefix>`, candidate tokens retain `--from=`.
An adapter may remove the prefix already retained by its insertion mechanism.
It must not remove literal equals signs from a branch name.

Candidate queries exit with status 0 and empty standard error, including unavailable Git data and malformed requests.
Shell adapters also suppress the missing-executable diagnostic if `ww` disappears after activation.
This quiet behavior does not apply to the public generation command or normal worktree operations.

## Context rules

The completion coverage table in [spec.md](../spec.md#completion-coverage) defines the supported surface.

- Command meaning is selected before any repository lookup.
- A pending `--from` value takes precedence over ordinary option suggestions.
- Options can appear in the order supported by the existing parser.
- A scalar or boolean option present in the supplied context is not suggested again.
- `--global` and `--project` conflict only in their applicable initialization context.
- `--` ends option recognition, including recognition of later `--from` text as an option.
- A free-form creation target remains manually usable even when the candidate set is empty.
- Completion of `list` introduces no extra arguments or filename fallback.

## Activation and removal

Generated definitions register only `ww` and use a namespaced completion helper.
They do not define a directory-changing `ww` function or alter unrelated completion registrations.
Loading definitions twice produces the same registration and candidate behavior.

Zsh definitions require an initialized native completion system.
They do not invoke `compinit` automatically or create completion dump files.
Bash definitions require no external `bash-completion` package.
Fish definitions use native completion and suppress unrelated filename suggestions.

The README must cover session activation, user-controlled persistence, initialization ordering, and removal for all three shells.
Users edit their own startup files or save generated definitions. The generator never does this for them.

## Repository safety

Only candidate slots needing repository names discover Git state.
Reuse Git's worktree registration data, including linked worktrees and externally created registrations.
Read local refs with lazy fetching and optional locks disabled.
Never fetch, authenticate, update an index, inspect file dirtiness, write configuration, or call a worktree mutation operation.

Missing or unreadable information produces no corresponding dynamic candidates.
A completion request does not reserve a branch, verify future removal safety, or change execution-time validation.
See [data-model.md](../data-model.md) for selector eligibility and [quickstart.md](../quickstart.md) for validation.
