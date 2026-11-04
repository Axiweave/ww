# Research: Symbolic-Link Extras

No reference project supplies this behavior. All decisions come from the current `ww` code and the spec clarifications.

## R1. Where linking runs

- **Decision**: Extend `copyExtras` in `src/copy.ts` with a `primary` parameter. One recursive visitor handles copy and link decisions for one root.
  - When the invoking worktree is the primary worktree (`repo.source === repo.root`), one walk copies unmatched extras and links matched extras.
  - Otherwise, the walk over the invoking worktree copies unmatched extras and skips matched extras (FR-019). A second walk over the primary worktree only creates links.
- **Rationale**: The visitor already owns the path-safety checks, the `.git` and gitlink protections, nested-repository detection, destination conflict checks, `ensureDirectory`, and the rollback ledger. A second module would duplicate all of them.
- **Alternatives considered**:
  - A separate `linkExtras` function. Rejected: it duplicates the safety checks listed above.
  - `git ls-files --others --ignored` to list primary candidates. Rejected: the current code deliberately inspects the tree because Git omits FIFOs and sockets (`src/copy.ts:75`). One discovery method keeps the behavior consistent.
- **Known ceiling**: The primary-only walk reads the whole untracked primary tree, including `node_modules`, even when patterns are literal paths. It runs only when `ww create` starts from a linked worktree. Mark it with a `ponytail:` comment. Add prefix pruning if `WW_TRACE` shows that the walk is slow. This plan makes no performance claim.

## R2. Link text

- **Decision**:
  - Regular file or directory: `join(repo.root, rel)`. `repo.root` is already canonical (`src/git.ts:83`). The visitor uses `lstat` and never descends through a symbolic-link directory, so no ancestor below the root is a link.
  - Symbolic link: `realpathSync(join(repo.root, rel))`. This resolves relative text and the full chain (FR-006). `ENOENT` or `ELOOP` means the link is dangling: skip it and report it (FR-017).
- **Rationale**: Absolute targets survive any destination layout. `realpath` resolves the target and checks that it exists in one call.
- **Alternatives considered**: Resolve one level with `resolve(dirname(from), readlinkSync(from))`. Rejected: it can keep a chain of links and needs a separate existence check.

## R3. Directory exception

- **Decision**: One function, `linkable(rel)`, decides for a path. It reads only the primary worktree and the new checkout. Patterns match with the type of the primary entry, so `notes/` still matches when the invoking worktree has a link at `notes`, for example a worktree that `ww` created with links. When the primary entry is missing, the invoking entry type decides the match. Without this, the invoking walk copies the link and the primary walk fails with `EEXIST`.
  1. `lstat(join(primary, rel))` fails with `ENOENT`: result **missing**. Skip, with no report (FR-016).
  2. The primary entry is not a directory: result **link** (a file or symbolic link, see R2).
  3. `primaryDirs.has(rel)` (primary index) or `targetDirs.has(rel)` (new checkout index): result **traverse, tracked paths**.
  4. Removed. An earlier draft returned **traverse, nested repository** for a subtree with a nested repository. That protection exists for copies, because a copy would duplicate `.git` data. A link copies nothing, so the maintainer chose to allow it (spec clarification). Reference clones in `refs/` are the use case.
  5. Otherwise: result **link** (a directory).

  Both walks call `linkable` for every `copy.symlink` match:
  - **Invoking walk** (copy role): When the result is **traverse** and the invoking entry is a directory, traverse it and copy unmatched descendants as before (FR-019 exception). Otherwise return without copying.
  - **Primary walk** (link role): For **link**, create the link. For **traverse**, print the report line (FR-018) and descend. For **missing**, do nothing.
  - When the invoking worktree is the primary worktree, one walk does both roles.
- **Rationale**: The result depends only on the primary worktree and the new checkout, so both walks agree even when the invoking worktree has another commit checked out. Cases that are now impossible:
  - The invoking walk copies a directory that the primary walk then links. This failed with `EEXIST`.
  - The invoking walk skips a directory that the primary walk only traverses. This dropped its untracked files with no message.

  Condition 3 with `targetDirs` prevents a link from replacing tracked checkout content in the new worktree. A linked directory with nested repositories shares the primary clones: a Git command inside the link changes the primary clone. Only the primary walk prints the report, so each directory is reported once.
- **Alternatives considered**:
  - Fail creation on a directory with tracked content. Rejected: the spec requires traversal and a report.
  - Decide per walked root with its own index. Rejected: the two walks can disagree when commits differ (analysis finding I1).

## R3a. Nested-repository reports in the primary walk

- **Decision**: The primary-only walk (`source !== primary`) prints `Skipped nested Git path` only for paths inside a matched directory that it traverses. Outside matched directories, it skips nested repositories silently and does not descend into them.
- **Rationale**: The primary-only walk copies nothing, so other nested repositories in the primary worktree are not omitted extras. When the invoking worktree is the primary worktree, the single walk keeps the existing report for every nested repository.

## R3b. Link creation failure

- **Decision**: Wrap `symlinkSync` so that any error becomes `Cannot link <rel>: <error>`. Creation then fails with exit status 1, and the existing rollback runs (FR-021). There is no fallback to a copy.
- **Rationale**: This matches the strict copy-on-write rule, `Cannot clone <rel>: <error>` with no fallback (`src/copy.ts:131`). Failures stay visible (constitution IV).
- **Test route**: A `post-checkout` hook creates `.omp/AGENTS.md` in the new worktree, so `symlinkSync` fails with `EEXIST`. The existing test "creation failure preserves unowned hook files and its recoverable branch" uses the same hook pattern. Expect `Cannot link .omp/AGENTS.md`. The hook file stays, because rollback never deletes unowned files, and the primary target stays byte-identical.

## R4. Configuration

- **Decision**: Add `symlink: string[]` to `EffectiveConfig`. Parse `copy.symlink` with the same code path as `copy.exclude`: validate the type, call `validatePattern`, and concatenate global then project. Change the `validatePattern` error from `Unsupported copy exclusion` to `Unsupported copy pattern`, because the function now validates both keys. Add `symlink = []` and a comment to the `initConfig` starter.
- **Rationale**: FR-002 and FR-003 require the same syntax and merge rules as `copy.exclude`. Reuse keeps one validator and one matcher (`excluded`).
- **Alternatives considered**: A separate top-level key. Rejected: copy policy lives in `[copy]`.

## R5. Precedence inside the visitor

- **Decision**: Use the existing order of checks:
  1. unsafe path
  2. `.git`
  3. gitlink
  4. destination-root alias
  5. tracked path
  6. `copy.exclude`
  7. `copy.symlink`
  8. directory traversal, or copy

  The `copy.symlink` check goes after the exclusion check (FR-008), so excluded entries never reach the link decision.
- **Rationale**: All protections run before the link decision without new code (FR-009).

## R6. Reports

- **Decision**: Write to stderr, one line per path:
  - `Linked: <rel>`
  - `Skipped dangling link: <rel>`
  - `Not linked, contains tracked paths: <rel>`

  A pattern that matches nothing prints nothing (FR-016).
- **Rationale**: This matches the existing `Skipped nested Git path: <rel>` style. Stdout stays the destination path only.

## R7. Rollback and removal

- **Decision**: No code change.
- **Evidence**:
  - `fingerprint` uses `lstat`, and `cleanOwned` calls `unlinkSync` for every non-directory (`src/copy.ts:18-50`). So rollback removes the link itself and never touches its target (FR-012).
  - `removeWorktree` counts entries with `Dirent.isDirectory()`, which is false for a symbolic link. So a link is an untracked entry that requires `--force`, and the check never walks into the target (FR-020).
  - Experiment with Git 2.52.0: `git worktree remove --force` on a worktree with a link to a file and a link to a directory in the primary worktree deleted both links. Both targets stayed intact.

## R8. Copy mode

- **Decision**: Linked entries skip `copyFileSync`, so `COPYFILE_FICLONE_FORCE` never runs for them (FR-010). The `Copy mode:` line stays as it is.
