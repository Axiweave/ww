# Implementation Plan: Symbolic-Link Extras

**Branch**: `003-symlink-extras` | **Date**: 2026-11-04 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/003-symlink-extras/spec.md`

## Summary

Add a `copy.symlink` pattern list. During `ww create`, untracked or ignored entries of the primary worktree that match a pattern become absolute symbolic links in the new worktree. Matching entries of the invoking worktree are not copied. Missing primary entries are skipped and dangling links are not created.

The existing extras visitor in `src/copy.ts` gets a link decision and a `primary` root, so it keeps its safety checks and rollback ledger. When the invoking worktree is not the primary worktree, a second walk over the primary worktree creates the links. Removal and rollback need no change ([research.md](research.md) R7).

## Technical Context

**Language/Version**: TypeScript on Bun >= 1.4.0

**Primary Dependencies**: `toml-eslint-parser` 1.0.3, which already exists. No new dependency.

**Storage**: Files only. TOML configuration and the worktree filesystem.

**Testing**: `bun test ./test` with disposable Git repositories. `bun run check` runs lint, format, and type checks.

**Target Platform**: macOS (APFS). Symbolic links for files and directories.

**Project Type**: Single-binary CLI

**Performance Goals**: No new target. The walk for creation from the primary worktree stays one walk. This plan makes no performance claim.

**Constraints**: Stdout stays the destination path only. All reports go to stderr. No partial state remains after a failure.

**Scale/Scope**: Four source files and four documentation files.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Evidence |
| --- | --- | --- |
| I. Personal Workflow First | Pass | Concrete need: share `.omp/AGENTS.md` across worktrees. |
| II. One Coherent TypeScript Tool | Pass | TypeScript in the existing modules. Git still owns branches and registrations. The setting lives in the existing `[copy]` table. |
| III. Selective Adoption from References | Pass | No reference behavior is adopted. |
| IV. Safe Worktree and CoW Operations | Pass | Links are an explicit opt-in to shared content, not a substitute for copy-on-write. Unmatched extras keep strict cloning. No hard links. Unsupported filesystem behavior: a failed link creation fails visibly with no copy fallback (FR-021, R3b). Rollback and removal delete links only (R7, verified by experiment). Recovery from partial creation uses the existing ledger. The link decision reads only the primary worktree and the new checkout, so no walk can drop or overwrite extras (R3). |
| V. Minimum Proven Complexity | Pass | Reuses `validatePattern`, `excluded`, the visitor, `ensureDirectory`, and `cleanOwned`. No new module, cache, or dependency. The second walk is a marked ceiling (R1). |

Post-design re-check: Pass. The design adds no abstraction beyond one parameter and one decision branch.

## Project Structure

### Documentation (this feature)

```text
specs/003-symlink-extras/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── config-and-output.md
└── tasks.md             # /speckit.tasks output
```

### Source Code (repository root)

```text
src/
├── config.ts      # EffectiveConfig.symlink, copy.symlink parsing, starter text, pattern error text
├── copy.ts        # link decision, directory exception, primary-only walk, stderr reports
├── worktree.ts    # pass repo.root to copyExtras; time the link walk
└── cli.ts         # --help-agent creation text

test/
├── config.test.ts # copy.symlink merge and validation
└── copy.test.ts   # link, skip, exception, linked-worktree, rollback, removal scenarios

docs/config.md, docs/create.md, README.md   # FR-015
```

**Structure Decision**: Single project. Change only the existing modules listed above.

## Change Outline

1. `src/config.ts`:
   - Add `symlink: string[]` (default `[]`).
   - Parse `copy.symlink` in the same loop as `copy.exclude`, and stop the warning for the `symlink` key.
   - Change the `validatePattern` message to `Unsupported copy pattern`.
   - Add the starter lines from the contract.
2. `src/copy.ts`:
   - Change the signature to `copyExtras(source, primary, dest, config, ledger)`.
   - Build index-derived sets per walked root. Also build `primaryDirs` from the primary index once, for `linkable`.
   - After the `excluded` check, call `linkable(rel)` for `copy.symlink` matches, and act as [data-model.md](data-model.md) defines. `linkable` reads only the primary worktree and the new checkout (R3).
   - Directories with tracked paths are traversed. Directories with nested repositories are linked (spec clarification). The existing per-directory nested-repository check in the visitor stays for traversal.
   - Create links with `symlinkSync`, and turn any error into `Cannot link <rel>: <error>` (R3b). Then record the ledger entry.
   - Run the primary-only walk when `source !== primary`. It reports nested repositories only inside matched directories (R3a).
3. `src/worktree.ts`: Call `copyExtras(repo.source, repo.root, dest, config, ledger)`.
4. `src/cli.ts`: Add the `--help-agent` text from the contract.
5. Update the docs and add the tests from [quickstart.md](quickstart.md).

## Complexity Tracking

No violations.
