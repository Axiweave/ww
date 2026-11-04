---

description: "Task list for Symbolic-Link Extras"
---

# Tasks: Symbolic-Link Extras

**Input**: Design documents from `specs/003-symlink-extras/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/config-and-output.md, quickstart.md

**Tests**: Included. Success criteria SC-002 to SC-007 name test cases, and the constitution requires regression tests for worktree mutation. Each story phase has one behavior test. Write it first, and make sure it fails before the implementation.

**Organization**: Tasks are grouped by user story. All source changes live in `src/config.ts`, `src/copy.ts`, `src/worktree.ts`, and `src/cli.ts`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: The user story for the task (US1, US2, US3)

---

## Phase 1: Setup

No setup is necessary. The project, its dependencies, and its tools already exist.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Configuration field and visitor signature that every story uses.

- [X] T001 Add `symlink: string[]` to `EffectiveConfig` with default `[]` in `loadConfig`, in src/config.ts. Parse `copy.symlink` in the same code path as `copy.exclude`: "Each entry passes `validatePattern`. Global entries come first. An empty project array does not clear global entries." A wrong type fails with `copy.symlink must be an array of strings in <file>`. The `symlink` key no longer prints the `unrecognized setting copy.*` warning.
- [X] T002 Change the `validatePattern` error in src/config.ts from `Unsupported copy exclusion: <pattern>` to `Unsupported copy pattern: <pattern>`.
- [X] T003 Add `symlink: []` to the `EffectiveConfig` literal in the `beforeEach` of test/copy.test.ts (line 36), so the type check passes.
- [X] T004 Change the signature to `copyExtras(source, primary, dest, config, ledger)` in src/copy.ts. Move the index-derived sets into a per-root walk: `tracked`, `trackedDirs`, `gitlinks`, and the nested-repository check. Keep `targets`, `targetDirs`, `readyDirs`, `skipped`, and `ensureDirectory` shared between walks. Update the call in src/worktree.ts line 106 to `copyExtras(repo.source, repo.root, dest, config, ledger)`. The behavior does not change yet.

**Checkpoint**: `bun test ./test` and `bun run typecheck` pass with no behavior change.

---

## Phase 3: User Story 1 - Share One Untracked File Across Worktrees (Priority: P1) 🎯 MVP

**Goal**: A `copy.symlink` match on a primary-worktree file becomes an absolute link in the new worktree. Missing and dangling entries create nothing.

**Independent Test**: Use `copy.symlink = [".omp/AGENTS.md"]`, then create a worktree. The new entry is a link to `<primary>/.omp/AGENTS.md`, and an edit through the link shows in the primary worktree.

### Tests for User Story 1

- [X] T005 [US1] Add one test in test/copy.test.ts. It fails before T006 to T009. Use `config.symlink = [".omp/AGENTS.md", "rel", "dangling", "gone"]`. Fixtures: untracked `.omp/AGENTS.md`, a relative link `rel -> .omp/AGENTS.md`, `dangling -> missing`, and an unmatched untracked file. Assert:
  - `readlinkSync` of the new `.omp/AGENTS.md` equals `join(realpathSync(repo), ".omp/AGENTS.md")` (absolute and canonical, because macOS temporary paths resolve through `/private`).
  - An append through the link shows in the primary file (SC-002).
  - `readlinkSync` of `rel` equals the absolute primary path (FR-006).
  - `dangling` and `gone` do not exist (FR-016, FR-017, SC-006).
  - The unmatched file is a regular file, not a link (SC-004).
  - Stderr contains `Linked: .omp/AGENTS.md` and `Skipped dangling link: dangling`, and no line for `gone`.
- [X] T006 [US1] Add a second test in test/copy.test.ts. From a linked worktree that has its own regular `.omp/AGENTS.md`, create a new worktree. Assert that the new entry links to the primary file, not to the copy in the linked worktree (FR-004, FR-019). Remove the first linked worktree with `--force`, and assert that the link still resolves (SC-007). Also give the primary worktree an unmatched nested repository `other/.git`, and assert that stderr has no `Skipped nested Git path: other` line (research.md R3a). In a second case, the primary worktree has no `.omp/AGENTS.md`. Assert that the new worktree has no `.omp` entry at all (FR-016).
- [X] T007 [US1] Add a third test in test/copy.test.ts. Cover these cases:
  - **Rollback:** Force a creation failure after a link exists, with a FIFO extra that sorts after the link. Assert that the destination is gone and that the primary target is byte-identical (FR-012, SC-005).
  - **Link failure (FR-021):** Add a `post-checkout` hook that writes `.omp/AGENTS.md` into the new worktree, as the test "creation failure preserves unowned hook files and its recoverable branch" does. Assert that creation throws `Cannot link .omp/AGENTS.md`, that the hook file is still a regular file with its content, and that the primary target is byte-identical.
  - **Removal (FR-020, SC-005):** Create again without the FIFO and the hook. Run `removeWorktree` without `--force`, and assert that it refuses and names the link. Run it with `--force`, and assert that the primary target is byte-identical.

### Implementation for User Story 1

- [X] T008 [US1] Add `linkable(rel)` and the `copy.symlink` decision in src/copy.ts, as research.md R3 and data-model.md rows 3 to 5 define. `linkable` reads only the primary worktree and the new checkout. In this story it returns:
  - **missing** when `lstat(join(primary, rel))` fails with `ENOENT`.
  - **link** for a primary entry that is not a directory.
  - **traverse**, without a report, for a primary directory. T012 replaces this.

  In the visitor, right after the `excluded(...)` check, call `linkable(rel, isDir)`. It matches `config.symlink` with the primary entry type, or with `isDir` when the primary entry is missing (research.md R3):
  - Invoking-only walk (`root !== primary`): traverse only for **traverse** when the invoking entry is a directory. Otherwise return without copying (FR-016, FR-019).
  - Walk over the primary root, result **link**: compute the link text, `join(primary, rel)` for a regular file or `realpathSync(from)` for a symbolic link. On `ENOENT` or `ELOOP`, print `Skipped dangling link: <rel>` and return. Keep the existing `targets.has(rel) || targetDirs.has(rel)` conflict throw. Run `ensureDirectory(dirname(to))`, then `symlinkSync(text, to)`. Convert any `symlinkSync` error to `Cannot link <rel>: <error>`, with no copy fallback (FR-021). Record `ledger.set(to, fingerprint(to))`, print `Linked: <rel>`, and run the existing `before !== fingerprint(from)` source-change check.
- [X] T009 [US1] Add the primary-only walk in `copyExtras` in src/copy.ts. When `source !== primary`, walk `readdirSync(primary).sort()` after the source walk, inside the existing `copy extras` timer. In this walk:
  - Unmatched non-directories are ignored (no copy), and unmatched directories are traversed.
  - Nested repositories are skipped without descending. `Skipped nested Git path` is printed only inside a matched directory that the walk traverses (research.md R3a).

  Add the comment `// ponytail: walks the whole untracked primary tree; prune by pattern prefix if WW_TRACE shows it slow`.

**Checkpoint**: T005 to T007 pass. US1 works on its own. Until T012, a pattern that matches a directory does not link it. `ww` traverses it as before and prints no report, so FR-007 and FR-018 are not met yet. Do not release the US1 increment alone with directory patterns in use. Complete US2 first.

---

## Phase 4: User Story 2 - Share a Whole Untracked Directory (Priority: P2)

**Goal**: A matched directory becomes one link unless it contains tracked paths or a nested repository.

**Independent Test**: Use `copy.symlink = ["notes/"]`, then create a worktree. `notes` is one link, and a file that is added later in the primary worktree shows through it.

### Tests for User Story 2

- [X] T010 [US2] Add one test in test/copy.test.ts. It fails before T011 and T012. Cases:
  - Untracked `notes/` is a single link, and a file added to the primary worktree after creation shows in the new worktree.
  - `docs/` with a committed `docs/tracked` and an untracked `docs/a` is not linked. `docs/a` is a copy, and stderr has `Not linked, contains tracked paths: docs` exactly once.
  - `vendor/` that contains a nested repository (`vendor/lib/.git`) is not linked. Stderr has `Not linked, contains a nested repository: vendor` and `Skipped nested Git path: vendor/lib`.
  - **Different commits (FR-007, analysis I1):** Commit `notes/x` on a branch `with-notes` only. The primary worktree stays on `main` with an untracked `notes/`.
    - Case A: A linked worktree on `with-notes` has an untracked `notes/y`. From it, create a new branch with `from = "main"`. Assert that creation succeeds, `notes` is a link to the primary `notes`, and `notes/y` is not copied. A per-root decision would copy `notes/` first and then fail the link with `EEXIST`.
    - Case B: A linked worktree on a branch `plain` at the `main` commit has an untracked `notes/y`. From it, create a new branch with `from = "with-notes"`. Assert that `notes` is a directory, `notes/y` is copied, and `Not linked, contains tracked paths: notes` appears exactly once.
  - `copy.exclude = ["notes/"]` together with `copy.symlink = ["notes/"]` gives no `notes` entry at all (FR-008).

### Implementation for User Story 2

- [X] T011 [US2] Add `nestedRepo(dir): boolean` in src/copy.ts. It reuses the test at lines 110-117 (`.git`, or `HEAD`+`objects`+`refs`) and recurses into child directories through `lstat` only, so it never follows links. The existing per-directory check in the visitor stays as it is.
- [X] T012 [US2] Complete `linkable(rel)` in src/copy.ts for primary directories (research.md R3, conditions 3 to 5):
  - `primaryDirs.has(rel) || targetDirs.has(rel)`: **traverse, tracked paths**. `primaryDirs` is built once from the primary index.
  - Else `nestedRepo(join(primary, rel))`: **traverse, nested repository**.
  - Else **link**. The primary walk creates it as in T008, with text `join(primary, rel)`, and does not descend.

  Only the walk over the primary root prints `Not linked, contains tracked paths: <rel>` or `Not linked, contains a nested repository: <rel>`, so each directory is reported once (FR-018).

**Checkpoint**: T010 passes, and the US1 tests still pass.

---

## Phase 5: User Story 3 - Combine Global and Project Patterns (Priority: P3)

**Goal**: Global and project `copy.symlink` lists merge, and the starter file documents the key.

**Independent Test**: Put a global `copy.symlink = ["a"]` and a project `copy.symlink = ["b"]`. `loadConfig` returns `["a", "b"]`, and `ww config init` output contains `symlink = []`.

### Tests for User Story 3

- [X] T013 [P] [US3] Extend the test "project scalars override global values and exclusion arrays combine" in test/config.test.ts, or add one next to it. Assert:
  - `symlink` equals global entries then project entries.
  - An empty project array keeps global entries.
  - `copy.symlink = "x"` fails with `copy.symlink must be an array of strings`.
  - `copy.symlink = ["../x"]` fails with `Unsupported copy pattern`.
  - No `unrecognized setting copy.symlink` warning appears.

### Implementation for User Story 3

- [X] T014 [US3] In the `initConfig` starter text in src/config.ts, add these lines after `exclude = []`:
  `# Matching extras become symbolic links to the primary worktree instead of copies.`
  `# Missing primary entries are skipped. Exclusions win. Examples: [".omp/AGENTS.md", "notes/"]`
  `symlink = []`
  Update any test/worktree.test.ts assertion that compares the full starter text.

**Checkpoint**: All story tests pass.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T015 [P] Add `copy.symlink` to the settings table in docs/config.md. Add a "Symbolic-link extras" section: primary-worktree target, absolute link text, exclusion precedence, missing and dangling skips, directory exceptions, the stderr report lines, the `Cannot link` failure with no copy fallback, and `--force` on removal.
- [X] T016 [P] Add a row to the extras table in docs/create.md: a matched extra becomes a link to the primary worktree, and strict copy-on-write does not apply to links. Point to the docs/config.md "Symbolic-link extras" section (FR-015 summary).
- [X] T017 [P] Add `symlink = []` to the configuration example in README.md, with one summary sentence and a link to the docs/config.md "Symbolic-link extras" section (FR-015 summary).
- [X] T018 [P] Add this summary to the creation section of `--help-agent` in src/cli.ts: "Extras that match copy.symlink become links to the primary worktree. They are not copied. Missing primary entries are skipped. See docs/config.md." (FR-015 summary).
- [X] T019 Run the `check` and `test` scripts from package.json (`bun run check`, `bun test ./test`).
- [X] T020 Run specs/003-symlink-extras/quickstart.md scenarios 1 to 9 against `bun src/cli.ts` in a temporary directory, and record the results.

## Phase 7: Link Directories with Nested Repositories

**Purpose**: Spec clarification 4. A matched directory with nested repositories, such as `refs/` with reference clones, becomes one link. This replaces the nested-repository parts of T010, T011, and T012.

- [X] T021 In test/copy.test.ts, change the `vendor/` case of the directory test: `vendor` with `vendor/lib/.git` is one link, and stderr has `Linked: vendor`. Add `docs/clone/.git` inside the tracked `docs/`, and assert `Skipped nested Git path: docs/clone`. Remove both worktrees with `--force`, and assert that `vendor/lib/.git` stays in the primary worktree.
- [X] T022 In src/copy.ts, remove `nestedRepo` and the **traverse, nested repository** result from `linkable`. Remove the `Not linked, contains a nested repository` line. Keep the visitor check that skips nested repositories during traversal.
- [X] T023 Update docs/config.md: directories with nested repositories link, and Git commands inside such a link change the primary clone.

---

## Dependencies & Execution Order

```mermaid
flowchart LR
  T001 --> T004
  T002 --> T004
  T003 --> T004
  T004 --> US1[US1: T005-T009]
  US1 --> US2[US2: T010-T012]
  T001 --> US3[US3: T013-T014]
  US1 --> Polish[T015-T020]
  US2 --> Polish
  US3 --> Polish
```

- **Foundational (T001 to T004)**: Blocks all stories. T001, T002, and T003 touch different files or functions, but T001 and T002 share src/config.ts. Do them in sequence.
- **US1**: Depends on T004.
- **US2**: Depends on US1, because T012 extends the decision branch that T008 adds in the same function.
- **US3**: Depends only on T001 and T002. It can run in parallel with US1 and US2, because it touches only src/config.ts starter text and test/config.test.ts.
- **Within each story**: Test first and make sure it fails, then implement. Story tasks in test/copy.test.ts and src/copy.ts are sequential, because they share files.

## Parallel Opportunities

- US3 (T013, T014) in parallel with US1 and US2.
- T015, T016, T017, and T018 in parallel, because they touch different files.

## Parallel Example: After Phase 2

```bash
Task: "US1 T005-T009 in test/copy.test.ts and src/copy.ts"
Task: "US3 T013 in test/config.test.ts, then T014 in src/config.ts"
```

## Implementation Strategy

### MVP (User Story 1 only)

1. Complete T001 to T004.
2. Complete T005 to T009.
3. Stop and run T005 to T007. `.omp/AGENTS.md` sharing then works end to end.

### Incremental Delivery

1. Add US2 for directory links.
2. Add US3 for the merge test and the starter text.
3. Do the Polish phase: docs, help text, and the quickstart run.
