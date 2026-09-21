# Tasks: Minimal Worktree Prototype

**Input**: Design documents in `specs/001-worktree-prototype/`.
**Prerequisites**: `spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/cli.md`, and `quickstart.md`.
**Tests**: Use the planned focused Bun regression checks for data-loss risks and explicit CLI smoke scenarios. No blanket test-first requirement or per-helper test suite.
**Organization**: Story phases follow specification priority: US1 P1, US2 P1, US3 P2.

## Format and Path Conventions

Each task has a checkbox, sequential ID, optional `[P]`, story label where applicable, and exact paths.
Paths are repository-relative. Production files use `src/`; checks use `test/`, not `tests/`.
`[P]` means concurrent execution within the stated prerequisite wave, not before prerequisites finish.
All tasks start unchecked. Record claimants below tasks before work, using the local tracker rules.

## Phase 1: Setup

**Purpose**: Establish one Bun TypeScript package, without importing the reference monorepo.

- [X] T001 Initialize `package.json` and `bun.lock` for one private ESM package named `ww`, Bun >=1.4.0, a `ww` entry at `src/cli.ts`, `toml-eslint-parser@1.0.3`, and exact development dependencies for TypeScript, Bun types, Oxlint, and Oxfmt; do not copy reference package versions indiscriminately.
- [X] T002 [P] Configure strict checks in `tsconfig.json` and Bun behavior in `bunfig.toml`: Bun types, no emission, override and fallthrough checks, exact installs, text lockfile, the specified three-day release-age policy, and discovery exclusions for `refs/`, `ref-docs/`, dependencies, and generated output; omit browser/assets/workspace settings.
- [X] T003 [P] Adapt `.oxlintrc.json` and `.oxfmtrc.json` from the inspected Oh My Pi rules: preserve applicable severities and underscore unused-variable exemptions, review disabled rules, omit React-specific rules, retain tabs/width 3/print width 120/double quotes/semicolons/trailing commas, and exclude reference trees.
- [X] T004 Wire `check`, type-check, lint, format-check, format, and test scripts in `package.json` after T002–T003; use `bun test ./test`, and add only actual dependency/build outputs to `.gitignore` while preserving `refs/` and `ref-docs/`.

**Checkpoint**: Package installation and tool versions resolve. Do not claim the application works before a real command exists.

## Phase 2: Foundational

**Purpose**: Shared Git and CLI behavior required by every story.

- [X] T005 Implement direct argv subprocess execution and repository discovery in `src/git.ts`; capture stdout/stderr/status, isolate ambient Git directory/index overrides, and parse NUL-delimited worktree and index records. Enforce: “Use canonical paths for identity, original paths for display” and “A detached worktree has no branch.” Resolve primary/invoking roots, common directory, HEAD, registrations, lock and prunable state without a second registry.
- [X] T006 Implement typed command parsing, help/version, diagnostic routing, and exit codes in `src/cli.ts` with `node:util.parseArgs`; follow `contracts/cli.md`, reject missing/duplicate/unexpected arguments, accept `--`, and reserve path output for its eventual handler. Do not ship placeholder successful command handlers.

**Checkpoint**: Repository inspection can be exercised against disposable normal and linked worktrees. Bare creation and unborn HEAD have explicit refusal paths.

## Phase 3: User Story 1 — Create a Ready-to-Use Worktree (P1)

**Goal**: Create from current HEAD, a chosen ref, or an existing branch, with safe independent extras.

**Independent test**: Supply a validated configuration directly to the lifecycle interface and create in a disposable repository. Verify branch tip, tracked checkout, all eligible extras, copy independence, and rollback. Complete CLI acceptance after US2 provides configuration and the persisted opt-out command.

### Implementation

- [X] T007 [P] [US1] Implement the strict regular-file copy primitive in `src/copy.ts` with `COPYFILE_FICLONE_FORCE | COPYFILE_EXCL`, exclusive ordinary copying when `cow=false`, executable modes, and no-follow symbolic-link recreation. Enforce: “The copy set comprises source untracked and ignored entries, not source tracked modifications” and “Never follow symbolic links.” Prove unsupported clone failure does not silently fall back before shipping this path.
- [X] T008 [P] [US1] Implement creation request validation and exclusive empty destination reservation in `src/worktree.ts`: capture a commit before mutation, validate target branches through Git, reject checked-out branches and destination collisions, and enforce “An existing target branch cannot take `--from` and cannot already be checked out” plus “Reject existing destinations, including dangling symlinks and sanitization collisions.” Accept a resolved configuration value so this task does not depend on unfinished configuration code.
- [X] T009 [US1] Implement extra discovery and no-follow traversal in `src/copy.ts` after T007: combine untracked and ignored source entries, apply the contract glob subset, prune metadata/destination recursion, detect nested repositories and worktrees among extras, and report skipped roots. Enforce: “Use both source and target gitlink paths to prevent source extras from populating target submodules” and “Preserve all target tracked paths and gitlinks.” Reject special files unless excluded and prevent traversal through destination links.
- [X] T010 [US1] Complete Git checkout and copy orchestration in `src/worktree.ts` after T008–T009: use selected-commit tracked content, disable automatic submodule recursion, copy from the invoking worktree, warn about omitted tracked edits, and reject extra-versus-target collisions. Enforce “For a new branch, no `--from` means invoking HEAD, including detached HEAD.”
- [X] T011 [US1] Implement guarded rollback in `src/worktree.ts` after T010: record created directory/file identities and new-branch state, clean only owned unchanged entries, retain uncertain concurrent changes, and delete a newly created branch only with an expected-old-commit check. Enforce “Existing branches and concurrent user changes MUST remain intact” from FR-017. Report leftover paths, branch state, and safe recovery guidance after interrupted or failed creation.
- [X] T012 [US1] Add focused copy and rollback regression checks in `test/copy.test.ts` after T009–T011: independent regular-file writes/deletion, preserved link text, target tracked/link collisions, nested repository/submodule exclusions, partial-copy failure, and concurrent-change preservation. Use disposable repositories and test the production interfaces rather than mock echoes.
- [X] T013 [US1] Wire `create` in `src/cli.ts` after T011 and T018–T019: load effective configuration, print destination only after complete success, report copy mode and skipped paths on stderr, and show `ww config set --global cow false` plus any project override on clone failure. Verify all seven US1 acceptance scenarios from `specs/001-worktree-prototype/quickstart.md`, including explicit-disable retry.

**Checkpoint**: US1 core is independently testable. Complete US1 delivery requires US2 because its accepted failure-recovery workflow persists global configuration.

## Phase 4: User Story 2 — Configure Locations and Copy Exclusions (P1)

**Goal**: Apply the preferred `~/wt` layout, combine exclusions, and change only global copy mode safely.

**Independent test**: Use disposable home/config/repository directories to load configuration, resolve destinations, match exclusions, and perform the global setter without any worktree mutation. End-to-end copy-policy checks integrate with US1.

### Implementation

- [X] T014 [US2] Implement loading, schema validation, scalar provenance, and merging in `src/config.ts`; parse values with `Bun.TOML.parse`, support the two documented `ww.toml` locations, and enforce “A missing file is valid,” “Project scalars override global scalars,” and “Concatenate global and project exclusion arrays.” Reject relative nonempty XDG paths and invalid supported values; preserve unknown keys and report them as unrecognized.
- [X] T015 [US2] Implement destination expansion and exclusion validation in `src/config.ts` after T014: support only the documented tokens and root-relative glob subset, expand home, resolve relative destinations against the primary root, sanitize separators, and reject unsupported expressions, negation, absolute exclusions, and `..` components. Match the exact grammar in `specs/001-worktree-prototype/contracts/cli.md`; do not add a general template language.
- [X] T016 [US2] Implement the narrow top-level boolean edit in `src/config.ts` after T015 with `toml-eslint-parser` source ranges; support quoted `cow` keys, insert absent `cow` before tables, and reparse the result. Preserve every unrelated byte, comments, and key spelling. Do not replace strings/table-local keys that merely contain the word `cow`.
- [X] T017 [US2] Implement safe global persistence in `src/config.ts` after T016: resolve existing config symlinks without replacing them, reject dangling/non-regular targets, preserve mode, use a sibling temporary file and flush/atomic replacement, serialize cooperating setters, and refuse detected concurrent changes. Preserve invalid existing TOML. Never overwrite a concurrently created file when initializing absent config.
- [X] T018 [US2] Wire `ww config set --global cow <true|false>` in `src/cli.ts` after T017; allow it outside repositories, report the global file changed, never change project overrides, and ensure load errors occur before worktree mutation.
- [X] T019 [US2] Add focused configuration regression checks in `test/config.test.ts` after T018: global/project precedence, combined exclusions, home and linked-worktree path resolution, invalid templates/patterns, quoted keys and comment preservation, table/string decoys, symlink preservation, interrupted writes, and competing setter refusal. Exercise effective regular-copy opt-out, not only the stored boolean.

**Checkpoint**: Config loading and the global setter work independently. Finish US1 CLI integration T013, then run the US2 creation scenarios with both global and project settings.

## Phase 5: User Story 3 — Find and Remove Worktrees Safely (P2)

**Goal**: List Git registrations, obtain one navigation path, and remove a secondary worktree without deleting its branch.

**Independent test**: Create fixtures with Git directly, including detached, locked, current, clean, dirty, untracked, and ignored-content cases. This story does not require `ww create` to prepare fixtures.

### Implementation

- [X] T020 [US3] Implement registered-worktree listing and branch selection in `src/worktree.ts` using T005; include externally created worktrees, current markers, paths and detached state. Enforce “A branch label is not a unique worktree identity” and reject missing/ambiguous selectors rather than picking the first match.
- [X] T021 [US3] Implement removal guards and deletion in `src/worktree.ts` after T020: “Always reject primary, current, locked, missing, or ambiguous targets, even with `--force`.” Inspect tracked, untracked, ignored, submodule, and nested-repository contents, recheck before removal, and retain the branch. Never synthesize extra force to bypass locks.
- [X] T022 [US3] Wire `list`, `path`, and `remove` in `src/cli.ts` after T021 and other CLI edits; ensure `path` emits exactly one absolute path plus newline, human listing includes detached/current state, and nonzero refusals explain the reason on stderr.
- [X] T023 [US3] Add lifecycle regression checks in `test/worktree.test.ts` after T022 for Git-created fixtures, ambiguous selectors, exact path output, clean removal, dirty/ignored refusal, explicit-force loss authorization, protected primary/current/locked targets, and branch preservation. Run all six US3 acceptance scenarios from `specs/001-worktree-prototype/spec.md`.

**Checkpoint**: A complete create/list/path/remove cycle works without a second registry or manual dependency reinstall.

## Phase 6: Polish and Cross-Cutting Verification

**Purpose**: Prove the completed prototype, not introduce new capabilities.

- [X] T024 Execute `specs/001-worktree-prototype/quickstart.md` against the implemented CLI, including SC-008 fixture/assertions, real unsupported-filesystem COW failure, explicit regular-copy retry, config preservation, and removal protection. Record exact commands, environment, outcomes, and any unresolved failure in that guide; do not mark strict COW complete from flags alone.
- [X] T025 Run the actual scripts in `package.json` for lint, formatting checks, type checks, and `bun test ./test`; confirm `bunfig.toml`, `tsconfig.json`, `.oxlintrc.json`, and `.oxfmtrc.json` never scan `refs/oh-my-pi` or other reference content. Fix source/config causes rather than suppressing failures.
- [X] T026 Record representative clone versus regular-copy timings and allocation evidence in `specs/001-worktree-prototype/quickstart.md`, with device/filesystem/file count/bytes. Update command examples there if required by verified behavior; remove disposable probe artifacts and do not claim an unmeasured speedup.

## Dependencies and Execution Order

### Dependency Graph

```text
T001 -> (T002 || T003) -> T004 -> T005 -> T006
Foundation -> (US1 core T007-T012 || US2 T014-T019)
US1 core + US2 -> T013 -> US1+US2 acceptance
US1 worktree edits T008-T011 -> US3 T020-T021 -> T022-T023
All stories -> T024 -> T025 -> T026
```

- T007 and T008 are independent after foundation: separate files and already-defined configuration inputs.
- T009 follows T007. T010 joins T008 and T009. T011 follows T010. T012 checks their observable safety behavior.
- US2 tasks are sequential because they share `src/config.ts` or consume its results.
- T013 deliberately waits for T018–T019 despite its lower task ID. Do not treat task numbering as permission to bypass dependencies.
- T020–T021 start only after T011. Main owns all `src/worktree.ts` edits in these waves.
- `src/cli.ts` has one integration owner. Serialize T006, T018, T013, and T022 in that order.
- Tests in different files can run independently once their production behavior exists. Run project-wide validation once after integration.

### Parallel Examples per Story

- **US1**: after foundation, run T007 (`src/copy.ts`) alongside T008 (`src/worktree.ts`). Do not run T010 before both copy and request validation exist.
- **US2**: run T014–T017 (`src/config.ts`) alongside US1 core T007–T012. They exchange the effective-configuration shape from `data-model.md`, not shared file edits.
- **US3**: after T021, a test author can implement T023 (`test/worktree.test.ts`) alongside T022 (`src/cli.ts`) using `contracts/cli.md`. Finish T023's CLI execution only after T022 lands. No `[P]` marker claims that its validation is dependency-free.

## Requirement Coverage

| Requirements | Tasks |
| --- | --- |
| FR-001, FR-018, FR-020 | T006, T013, T020, T022 |
| FR-002–FR-004 | T005, T008, T010, T013 |
| FR-005–FR-007, FR-009 | T007, T009, T010, T012 |
| FR-008 | T013, T016–T019, T024 |
| FR-010–FR-014 | T014–T015, T019 |
| FR-015–FR-017 | T009–T012, T014, T024 |
| FR-019 | T021–T023 |
| FR-021, SC-008 | T009–T010, T012, T024 |
| Bun and tooling constraints | T001–T004, T025 |
| SC-001–SC-007 | T012–T013, T019, T023–T026 |

## Implementation Strategy

**Suggested MVP**: US1 plus US2. Both are P1, and the accepted US1 recovery path depends on US2's persistent global opt-out. Do not label US1 alone complete while that command is missing.

1. Complete setup and the shared Git/CLI foundation.
2. Build US1 copy/lifecycle behavior and US2 configuration in separate files.
3. Integrate and validate the complete P1 workflow before adding US3 commands.
4. Add US3 with Git-created independent fixtures.
5. Execute the full quickstart and tooling checks before reporting the prototype complete.

## Notes

- No speculative models package, provider interface, plugin system, or permanent cache is needed.
- Keep fixtures disposable and deterministic. Test user-visible safety guarantees, not internal call counts.
- An unavailable non-COW test filesystem blocks strict-mode acceptance, not the rest of implementation.
- Follow the agreed CLI/config contracts instead of silently expanding options during implementation.
- Reference setup smoke checks already proved that Git accepts an existing empty reserved destination and can create the nested worktree parent during the SC-008 fixture.
- Implementation claimant: Main for all tasks. Both delegated workers failed authentication before editing files.
- T026 records a small measurement only. No performance threshold or benchmark framework gates acceptance.

## Follow-up: Configuration Initialization

The maintainer approved an explicit global/project initializer after the original prototype.
Claimant: Main. Existing lifecycle behavior and the narrow global setter remain unchanged.

- [X] T027 [US2] Implement `ww config init --global` and `ww config init --project` in `src/cli.ts` and `src/config.ts`; publish commented built-in defaults without overwriting existing files, directories, links, or competing creations.
- [X] T028 [US2] Verify scope selection, linked-worktree roots, usable defaults, and no-overwrite behavior in `test/config.test.ts` and `test/worktree.test.ts`; document initialization and PATH installation in `README.md`, `docs/config.md`, and `contracts/cli.md`.

Current validation, including the interactive follow-up: lint, formatting, type checks, and 29 tests pass with 193 assertions.
The installed `ww` command passed global/project smoke scenarios, repeated-init refusal, and a two-process initialization race in disposable directories.
No real global or project configuration file was created during verification.

## Follow-up: Interactive Initialization Scope

The maintainer requested a scope prompt when neither initializer flag is supplied. Claimant: Main.

- [X] T029 [US2] Add a terminal scope prompt in `src/cli.ts`; default to global when its configuration path is absent, otherwise project. Preserve explicit flags and reject both flags or missing scope without a terminal.
- [X] T030 [US2] Exercise terminal defaults, explicit choices, invalid-answer retry, Ctrl+C, and end-of-input in `test/worktree.test.ts`; update `README.md`, `docs/config.md`, and `specs/001-worktree-prototype/contracts/cli.md`.

Validation: lint, formatting, type checks, and 29 tests pass with 193 assertions, including false-valued scope flags in real terminals.
The installed executable also passed both Enter-default scenarios in supervised terminals. Real user configuration remained unchanged.
