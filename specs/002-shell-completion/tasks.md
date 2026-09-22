# Tasks: Shell Completion

**Input**: Design documents in `specs/002-shell-completion/`.
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), and [contracts/cli.md](contracts/cli.md).
**Validation**: Exercise the specification's independent tests and acceptance scenarios through the real CLI and native shells.
No blanket test-first phase is required. Retain focused regressions only for plausible parsing, insertion, eligibility, or non-mutation failures.
**Organization**: Setup, shared prerequisites, US1 (P1), US2 (P1), US3 (P2), and final cross-cutting validation.

## Format and paths

Every implementation item uses `- [ ] Tnnn [P?] [USn?] Description with file path`.
`[P]` identifies a task that can overlap another ready task in different files.
Indented constraints and dependencies form part of the task description.
Use existing `src/`, `test/`, and `README.md`. Do not add a framework, dependency, cache, or separate registry.

These tasks are not completed by task generation. Do not commit, push, or edit real shell profiles without user authorization.

## Phase 1: Setup

**Purpose**: Establish the existing runtime and native-shell prerequisites without reinitializing the project.

- [X] T001 Record explicit executable paths and versions in `specs/002-shell-completion/quickstart.md` before implementation acceptance.
  Require Bun 1.4.0+, the inspected Git 2.50.1 baseline, Bash 5.3+, Zsh 5.9+, and Fish 4.1+.
  Use `/opt/homebrew/bin/bash`, not stock `/bin/bash` 3.2, on the inspected workstation.
  Record missing Fish as an acceptance blocker. Do not install shells automatically or substitute an older binary.
  Missing shell runtime evidence does not prevent source implementation, but it prevents marking native-shell validation complete.

## Phase 2: Foundational Prerequisites

**Purpose**: Provide one safe internal query interface and a usable root-command candidate set for every shell adapter.

- [X] T002 Implement shared command metadata and normalized candidate requests in `src/completion.ts`.
  Move the existing command option allow-list here without changing execution semantics. Include the public `completions` command.
  Return actual root command names, not placeholders. Keep all state transient and reuse existing repository types when needed later.
  Preserve these data-model constraints verbatim:
  - “Literal arguments, excluding the executable name”
  - “Zero-based index of the current word”
  - “The cursor index must identify an existing word, including an explicit empty word.”
  - “A malformed request produces no candidates and performs no command dispatch.”
  - “Output contains one candidate per line, without labels, color, headers, or shell source.”
  - “Candidate sets contain no duplicate strings.”
  - “No worktree filesystem path enters this transport.”
  Empty sets produce no output bytes. Nonempty sets end with a newline.
  Do not discover Git or load TOML for static root requests.

- [X] T003 Integrate `ww __complete <cursor-index> -- <words...>` before strict execution parsing in `src/cli.ts`.
  Depends on T002. Consume the shared allow-list rather than keeping a second copy.
  Require a nonnegative integer index, the literal separator, and an indexed word.
  Malformed requests return status 0 with empty stdout and stderr.
  Failed lookups omit only corresponding dynamic candidates. Preserve applicable static candidates, status 0, and empty stderr.
  Successful requests print only raw candidate lines. Never route query words into public command execution.
  Preserve ordinary command diagnostics. Keep the helper absent from help and public candidates.

**Checkpoint**: The actual CLI can return root candidates outside Git and reject malformed helper requests quietly.
All user stories depend on T002–T003. No empty module or no-op query counts as a completed foundation.

## Phase 3: User Story 1 — Enable Completion in My Shell (P1)

**Goal**: Generate and load safe completion definitions in all three supported shells.
**Independent test**: In fresh isolated shell sessions outside Git, load definitions and complete `ww `.
Verify generation streams/statuses, repeated activation, persistence/removal, and unchanged unrelated completion.

- [X] T004 [US1] Implement the Bash 5.3+ definition and adapter in `src/completion.ts`.
  Depends on T003. Use the private argv query, not embedded dynamic names or parsed `ww list` output.
  Reconstruct adjacent `COMP_WORDS` fragments against `COMP_LINE`, with a non-expanding quote-aware scan.
  Preserve empty words, Unicode cursor indexing, later arguments, and literal `=` or `@` within branch names.
  Distinguish `--from=value` from whitespace-separated tokens. Leave global `COMP_WORDBREAKS` and Readline settings unchanged.
  Filter candidates by literal prefix. Use `noquote`, `%q` for unquoted insertion, and context-specific single/double-quote encoding.
  Remove only retained insertion prefixes and matching suffix overlap before encoding.
  Do not use raw `fullquote`, `compgen -W`, candidate evaluation, or filename fallback.
  Clear stale replies and suppress a missing `ww` diagnostic.

- [X] T005 [US1] Implement the Zsh 5.9+ definition and adapter in `src/completion.ts`.
  Depends on T004 because both edit the same module.
  Normalize native words with `(Q)` without evaluation. Rebase command-local `PREFIX`/`SUFFIX` from `(z)`/`(Q)` processing of `LBUFFER`.
  Verify the recovered prefix belongs to the current word before using it. Retain later words and remap the cursor index.
  Pass raw candidates through quoting-enabled `compadd`, preserving middle-token suffixes even with `COMPLETE_IN_WORD` unset.
  Register only `ww` through the existing completion system. Never invoke `compinit`, write a dump, or change global options/key bindings.
  Return quietly if `ww` is unavailable.

- [X] T006 [US1] Implement the Fish 4.1+ definition and adapter in `src/completion.ts`.
  Depends on T005 because both edit the same module.
  Use non-expanding native tokenization, literal argv, raw candidate lines, and native insertion escaping.
  Preserve an explicit empty current word. Do not use `commandline --tokens-expanded` or evaluate typed text.
  Apply the approved limit: “Fish's native callback omits later arguments and uses the end of the current token as its cursor.”
  Keep filename suppression unconditional, including when `ww` is unavailable.
  Replace only `ww` registration on repeated activation. Do not install key bindings or invent hidden later arguments.

- [X] T007 [US1] Add public generation, strict usage validation, and help in `src/cli.ts` and `src/completion.ts`.
  Depends on T006. Apply the shell constraint: “Explicit selection: `bash`, `zsh`, or `fish`”.
  Valid `ww completions <shell>` emits only the selected bundled definitions with a trailing newline and status 0.
  Missing/unsupported shell names, extra arguments, and invalid options produce empty stdout, usage on stderr, and status 2.
  Return before repository discovery or configuration loading. Do not infer a shell or write profiles.
  Definitions and runtime query ship together. Dynamic names are queried at completion time, never frozen during generation.

- [X] T008 [P] [US1] Document shell prerequisites, session activation, persistence, and removal in `README.md`.
  Depends on T003 and the fixed contract, not on the other US1 edits.
  State Bash 5.3+, Zsh 5.9+, and Fish 4.1+, with explicit executable selection and version checks.
  Exclude `/bin/bash` 3.2. Do not claim Fish runtime validation before it occurs.
  Require Zsh activation after existing `compinit`; show `compinit -D -i` only as user-run isolated setup.
  Explain user-controlled Fish autoload files, existing-file preservation, and removal without deleting shared shell initialization.
  Distinguish completion from configuration initialization and directory-changing wrappers.

- [X] T009 [US1] Exercise US1 generation and native activation scenarios in `specs/002-shell-completion/quickstart.md`.
  Depends on T007–T008. Record exact executable paths, versions, commands, and observed results.
  Run syntax checks on actual generated output with the selected Bash, Zsh, and Fish binaries.
  Load those definitions and push Tab in fresh sessions. Verify actual registration, not just a helper function's direct output.
  Check root candidates, invalid-generation exit/stream behavior, repeat loading, missing `ww`, persistence/removal, and unrelated command stability.
  Keep profiles and configuration changes inside disposable homes. A missing Fish executable leaves this task incomplete.

**Checkpoint / MVP**: All three shells can generate, load, and use root-command completion without mutation or profile installation.
US2's full static matrix and US3's Git-aware names are not part of this MVP checkpoint.

## Phase 4: User Story 2 — Discover Commands and Valid Arguments (P1)

**Goal**: Complete every public command, valid option, and fixed choice at the correct position.
**Independent test**: Exercise every static row in the specification's coverage table through each native adapter, without a repository.

- [X] T010 [US2] Implement command-context transitions and option-state handling in `src/completion.ts`.
  Depends on US1 implementation through T007. Preserve these data-model constraints verbatim:
  - “Words before the cursor determine the positional slot and pending option value.”
  - “Complete options elsewhere in the request suppress duplicates and conflicting options.”
  - “The edited word does not count as an already supplied option.”
  - “`--from value` and `--from=value` represent the same creation option before `--`.”
  - “After `--`, dash-prefixed words are positionals rather than options.”
  - “Unexpected words or invalid option combinations produce no speculative filename fallback.”
  - “An incomplete `--from` value remains a ref slot even when its prefix starts with a dash.”
  Later-option checks cover native-visible context only. Do not expand the approved Fish scope.

- [X] T011 [US2] Implement the complete static candidate matrix in `src/completion.ts`.
  Depends on T010. Include root commands, standalone help/version, `config init/set`, scope flags, `cow`, booleans, and shell choices.
  Offer `--from` and `--force` only in their applicable command contexts.
  Suppress duplicate options, conflicting initialization scopes, unrelated flags, and additional `list` arguments.
  Represent `--from` value slots explicitly for US3. Keep inline replacement tokens prefixed with `--from=`.
  Static requests must not discover Git or read unrelated TOML.

- [X] T012 [P] [US2] Add command-discovery examples and option-context limits to `README.md`.
  Depends on T009. Can run alongside T010–T011 because the accepted static matrix is already fixed.
  Include `--`, scope conflicts, fixed values, and the native Fish context limit.
  Do not document reference-only commands, custom executable aliases, or subcommand help flags.

- [X] T013 [US2] Exercise US2's static coverage matrix in `specs/002-shell-completion/quickstart.md`.
  Depends on T011–T012. Verify all applicable candidates and exclusions in Bash, Zsh, and Fish.
  Include empty words, option ordering, scalar-value precedence, inline values, duplicate/conflicting flags, and `--`.
  Repeat outside Git and with malformed `ww.toml`. Verify no prompt, filename fallback, or configuration access error.
  Record native-visible later-option checks separately from the approved Fish limitation.

**Checkpoint**: Full static completion works independently of repository data.
US2 adds command interpretation without requiring US3's Git queries.

## Phase 5: User Story 3 — Complete Current Git Branches and Worktrees (P2)

**Goal**: Complete operation-specific, current local Git names without mutation or network access.
**Independent test**: Use disposable refs and registrations from primary/linked worktrees and subdirectories, then change state between requests.

- [X] T014 [US3] Add eligible creation-target candidates to `src/completion.ts`, reusing `src/git.ts` discovery and Git execution.
  Depends on T013. Apply: “Branch is not checked out in any registration; `--from` is absent”.
  Interpret absence within native-visible option context. New branch names remain free-form.
  Preserve: “Creation target names strip only `refs/heads/`. A tag with the same name does not change the branch selector.”
  Never reuse `%(refname:short)` source-ref spelling for a creation target.

- [X] T015 [US3] Add locally available commit-ref candidates for `--from` in `src/completion.ts`.
  Depends on T014 because both edit the same module. Apply: “Ref resolves to a locally available commit”.
  Enumerate heads, remote-tracking refs, and tags through the existing argv-based Git helper.
  Force `--no-lazy-fetch --no-optional-locks -c core.warnAmbiguousRefs=true`, independent of repository configuration.
  Use the plan's NUL-field format and retain direct or peeled commit objects, including nested annotated tags.
  Apply: “Offer `HEAD` only when it resolves to a locally available commit.”
  Omit non-commit or unavailable objects. Preserve strict source spellings such as `heads/shared` and `tags/shared`.

- [X] T016 [US3] Add unique path/removal selectors and quiet dynamic failure handling in `src/completion.ts`.
  Depends on T015. Reuse registered worktrees from `src/git.ts`; do not parse human-readable `ww list`.
  Path constraint: “Exactly one registration has the branch selector”.
  Removal constraint: “Unique named selector; not primary, current, locked, prunable, or missing”.
  Apply: “Detached worktrees have no named selector.”
  Emit literal `Worktree.branch` values such as `shared`, never disambiguated `heads/shared` source-ref names.
  Do not run status or scan dirtiness. Preserve existing execution-time guards and dirty worktree eligibility.
  Refresh each request, preserve invoking-worktree context, and omit unavailable dynamic candidates without stderr or loss of static completion.

- [X] T017 [P] [US3] Document dynamic selectors and completion safety limits in `README.md`.
  Depends on T013. Can run alongside T014–T016 against the fixed Git selector contract.
  Explain literal branch selectors versus unambiguous `--from` refs, current-state freshness, and quiet unavailable data.
  State that completion never fetches and does not guarantee execution success after Git state changes.

- [X] T018 [US3] Exercise US3's repository acceptance fixture in `specs/002-shell-completion/quickstart.md`.
  Depends on T016–T017. Cover primary/linked/subdirectory invocation, external registrations, rename/create/remove freshness, and unborn repositories.
  Include locked, missing, prunable, detached, ambiguous, current, primary, and dirty worktrees.
  Set repository `core.warnAmbiguousRefs=false` in the disposable ambiguity fixture.
  Require `shared` for creation/path/removal as applicable, but unambiguous spellings for the colliding branch/tag in `--from`.
  Include remote-tracking refs, lightweight/annotated/nested tags, non-commit tags, and valid/invalid `HEAD`.
  Verify unavailable Git and partial-clone missing objects produce quiet omissions without fetches, prompts, or lost static candidates.

**Checkpoint**: Dynamic completion obeys each operation's selectors and reflects the next Git state change.
No completion path bypasses the normal command's execution-time safety checks.

## Phase 6: Polish and Cross-Cutting Validation

**Purpose**: Prove the complete feature without adding unrelated abstractions or speculative performance work.

- [X] T019 Verify literal insertion and non-mutation in `test/completion.test.ts` and `specs/002-shell-completion/quickstart.md`.
  Depends on T018. Retain only focused regressions for the specification's observable safety and parser contracts.
  Use the existing Bun runner and disposable repositories/homes. Do not add a test framework or snapshot generated source text.
  Exercise actual accepted argv for dollar signs, backticks, semicolons, quotes, Unicode, slashes, `@`, and `=`.
  Include `--from=topic=ma`, whitespace-separated equivalents, empty words, malformed quoting, and shell-looking candidate/input text.
  Prove Bash's quote-context encoding and retained-suffix handling, rather than trusting raw `fullquote`.
  In Zsh, push Tab at `feature/av|able --force` with `COMPLETE_IN_WORD` unset, both unquoted and double-quoted.
  Require exactly `feature/available` plus unchanged `--force`; the vertical bar denotes the cursor, not literal input.
  Use native Fish checks within its approved context limit, including a real terminal for insertion.
  Compare refs, index bytes, registrations, user contents, configuration, and startup files before and after candidate requests.
  Adapter processing and accepted candidates must execute zero unintended commands. Explicitly typed substitutions retain native shell behavior under the approved Zsh amendment.

- [X] T020 Run final project and installed-command acceptance from `package.json`, recording results in `specs/002-shell-completion/quickstart.md`.
  Depends on T019. Run `bun run check` and `bun test ./test` once after implementation settles.
  Exercise the installed `ww` entry point, not only imported helpers, in all supported shell binaries.
  Verify generation, query streams/statuses, native interaction, and documentation steps with explicit versions and paths.
  Report missing prerequisites instead of declaring three-shell acceptance from skipped checks.

- [X] T021 Reconcile the completion documentation in `README.md` and `specs/002-shell-completion/quickstart.md` with final acceptance evidence.
  Depends on T020. Preserve the recorded Fish amendment and strict Bash/Zsh cursor/suffix behavior.
  Distinguish planning probe results from implemented behavior. Keep failed or unavailable checks visible until resolved.
  Leave unrelated files, global shell settings, profiles, and existing worktree workflows unchanged.

## Dependencies and Execution Order

### Phase dependencies

```text
T001 -> T002 -> T003
                 |
                 +-> T004 -> T005 -> T006 -> T007 --+
                 +-> T008 --------------------------+-> T009  [US1]
                                                        |
                                                        +-> T010 -> T011 --+
                                                        +-> T012 ----------+-> T013  [US2]
                                                                               |
                                                                               +-> T014 -> T015 -> T016 --+
                                                                               +-> T017 ------------------+-> T018  [US3]
                                                                                                              |
                                                                                                              T019 -> T020 -> T021
```

Validation at each checkpoint must pass before the next story's final acceptance.
The narrower implementation prerequisite for T010 is T007, but normal execution completes T009 before starting US2.
Do not overlap story phases on the same source or documentation files.

### Story dependencies

| Story | Prerequisite | Independent value and check |
| --- | --- | --- |
| US1 | Working private query and root candidates | Fresh-session activation and root discovery, without Git |
| US2 | US1's runtime adapters | Full static matrix, without dynamic Git data |
| US3 | US2's command/slot interpretation | Operation-specific Git names and state freshness |

Shared transient entities belong in T002, not a separate model layer.
Native definition/normalization work belongs to US1; static slot interpretation belongs to US2; repository selectors belong to US3.
The few source files require serial mutation. User-story independence means independent acceptance value, not unrestricted simultaneous edits.

### Parallel opportunities

Only T008, T012, and T017 carry `[P]`. Each edits `README.md` alongside a ready source-editing chain in another file.
They do not run in parallel with each other, because they share the same file and belong to different dependency waves.
One integration owner controls `src/completion.ts` and `src/cli.ts` throughout each wave.
Do not run builds, formatters, linters, or project tests during concurrent edits. Validate after the wave joins.

### Parallel example: US1

After T003, one owner completes T004–T007 in `src/completion.ts` and `src/cli.ts`.
A second owner completes T008 in `README.md` against the fixed generation contract.
Join both before T009. Do not delegate the three shell adapters as concurrent same-file edits.

### Parallel example: US2

After T009, one owner completes T010–T011 in `src/completion.ts`.
A second owner completes T012 in `README.md` from the specification's fixed static matrix.
Join both before T013.

### Parallel example: US3

After T013, one owner completes T014–T016 in `src/completion.ts`.
A second owner completes T017 in `README.md` from the fixed selector contract.
Join both before T018.

## Coverage Map

| Requirements | Implementation and proof |
| --- | --- |
| FR-001–FR-005 | T001, T004–T009 |
| FR-006–FR-008 | T002–T006, T010–T013, T019 |
| FR-009 | T010, T014, T018 |
| FR-010 | T015, T018 |
| FR-011 | T016, T018 |
| FR-012 | T014–T016, T018 |
| FR-013 | T004–T006, T019 |
| FR-014–FR-015 | T002–T003, T014–T016, T018–T020 |
| FR-016 | T004–T006, T009 |
| FR-017 | T003–T006, T019 |
| FR-018 | T007–T008, T012, T017, T021 |
| SC-001 / SC-007 | T009, T020 |
| SC-002 | T013, T018, T020 |
| SC-003 | T018 |
| SC-004 / SC-005 | T019 |
| SC-006 | T013, T018 |

## Implementation Strategy

### MVP first

1. Complete setup and the working internal query.
2. Complete all US1 adapters and public generation.
3. Validate US1 in fresh sessions of all three supported shells.
4. Demonstrate root-command completion without repository access.

This is a checkpoint, not permission to stop a requested full implementation after US1.
Missing Fish blocks the three-shell MVP acceptance claim, even if Bash and Zsh already work.

### Incremental delivery

1. Add US2's complete static command matrix.
2. Validate static behavior independently of Git.
3. Add US3's current Git selectors.
4. Validate dynamic behavior in disposable repositories.
5. Complete cross-cutting safety checks and final acceptance.

The task list contains 21 tasks: setup 1, foundation 2, US1 6, US2 4, US3 5, and final validation 3.

## Phase 7: Convergence

The current-state assessment found two partial command-context gaps after T001–T021 were completed.
Keep the approved native Fish and Zsh behavior unchanged. These tasks do not authorize widget wrappers or new dependencies.

- [X] T022 Resolve commands after leading options in `src/completion.ts` per FR-007, T010, and plan: context and shell adapters (partial).
  Finding F1 — HIGH. The parser currently assumes `words[0]` is the command, although execution accepts options before it.
  Preserve cursor mapping, option-value consumption, duplicate suppression, and the `--` boundary when locating the command.
  Require `ww __complete 4 -- --global config set cow ''` to offer `true` and `false` without Git discovery.
  Add a focused regression in `test/completion.test.ts` and verify native completion for this ordering in all three shells.
  Record results in `specs/002-shell-completion/quickstart.md` without broadening the public command surface.

- [X] T023 Preserve an existing scalar value when completing its option name in `src/completion.ts` per FR-007, T010, and T013 (partial).
  Finding F2 — HIGH. Skipping the edited option currently classifies its later value as an extra positional argument.
  Require `ww __complete 2 -- create topic --fr main` to offer `--from`, as it does without the later value.
  Keep the edited option eligible without treating another complete `--from` as absent. Preserve malformed-context exclusions and option termination.
  Add a focused regression in `test/completion.test.ts` and verify Bash/Zsh Tab at `ww create topic --fr| main` preserves `main`.
  Keep Fish checks within its approved native-visible context and record results in `specs/002-shell-completion/quickstart.md`.
