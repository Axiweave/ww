# Data Model: Shell Completion

This feature adds no stored records, configuration keys, or application database.
The following entities describe transient values, not required classes or separate modules.

## Completion definition

| Field | Meaning |
| --- | --- |
| Shell | Explicit selection: `bash`, `zsh`, or `fish` |
| Definition | Trusted, bundled shell code that registers completion for `ww` |
| Registration | Shell-native association with `ww`, not a replacement `ww` function |

Generation depends only on the shell selection. It does not discover a repository or load creation configuration.
Definitions and the internal candidate query ship together. The internal query has no separate compatibility promise.

## Completion context

| Field | Meaning |
| --- | --- |
| Words | Literal arguments, excluding the executable name |
| Cursor index | Zero-based index of the current word |
| Current word | Actual cursor prefix in Bash/Zsh, native current token in Fish; empty at a new argument |
| Later words | Complete subsequent arguments, when available from the shell |
| Directory | Process working directory, inherited from the invoking shell |

The native adapter owns token extraction, quoting, matching, and insertion.
The TypeScript module owns command meaning and candidate selection.
No layer evaluates input words as shell code.

Fish's native callback omits later arguments and uses the end of the current token as its cursor.
The maintainer explicitly approved this limit. Duplicate suppression covers visible context, not hidden arguments.
The adapter does not install custom key bindings or promise identical middle-token behavior across shells.

Validation rules:

- The cursor index must identify an existing word, including an explicit empty word.
- A malformed request produces no candidates and performs no command dispatch.
- Words before the cursor determine the positional slot and pending option value.
- Complete options elsewhere in the request suppress duplicates and conflicting options.
- The edited word does not count as an already supplied option.
- `--from value` and `--from=value` represent the same creation option before `--`.
- After `--`, dash-prefixed words are positionals rather than options.
- Unexpected words or invalid option combinations produce no speculative filename fallback.
- An incomplete `--from` value remains a ref slot even when its prefix starts with a dash.

### Context transitions

| Current context | Input | Next context |
| --- | --- | --- |
| Root | Recognized command | That command's positional or option slot |
| Create | `--from` | Pending ref value |
| Pending ref value | One value | Creation target or remaining option slot |
| Config | `init` | Scope option slot |
| Config | `set` | Setter key slot, with `--global` required by execution |
| Setter key | `cow` | Boolean value slot |
| Any option-aware context | `--` | Positional-only context |
| Any context | Unsupported complete syntax | No candidates |

Typing a new branch remains valid even when no existing branch matches.
Completion neither validates a future command execution nor reserves a target.

## Completion candidate

A candidate is a string representing one literal replacement token.
Command names, flags, fixed values, branch names, and refs use the same output representation.
For an inline option value, the replacement token retains `--from=`.
Shell adapters may remove an already retained insertion prefix without changing the candidate's literal meaning.

Output contains one candidate per line, without labels, color, headers, or shell source.
Git ref names cannot contain line feed or tab characters. Static candidates contain neither character.
No worktree filesystem path enters this transport.

Candidate sets contain no duplicate strings.
Native shell matching filters the set. The backend does not require fuzzy matching or rank results by recency.

## Repository selector

Reuse `Repository` and `Worktree` from `src/git.ts` without a second registry.
Each completion request obtains a fresh snapshot only when the current slot needs Git information.

| Slot | Source | Eligibility |
| --- | --- | --- |
| Create target | Local branch refs | Branch is not checked out in any registration; `--from` is absent |
| Create source | Local branches, remote-tracking refs, and tags | Ref resolves to a locally available commit |
| Path target | Worktree registrations | Exactly one registration has the branch selector |
| Remove target | Worktree registrations | Unique named selector; not primary, current, locked, prunable, or missing |

Creation target names strip only `refs/heads/`. A tag with the same name does not change the branch selector.
Source refs use Git's strict unambiguous short spelling, such as `heads/shared` and `tags/shared`.
Offer `HEAD` only when it resolves to a locally available commit.
Detached worktrees have no named selector.

Removal completion does not inspect file dirtiness or run Git status.
The existing removal operation retains its content checks and explicit `--force` requirement.
A changed registration between completion and execution never bypasses those checks.

## Failure behavior

Static selection does not read TOML or discover Git state.
A missing repository, unavailable Git executable, or failed ref query removes only the corresponding dynamic candidates.
A missing `ww` executable makes the shell adapter return quietly.
Public completion generation retains normal usage diagnostics. Only interactive candidate requests use quiet failure.
