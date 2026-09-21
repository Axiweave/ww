# Implementation Plan: Minimal Worktree Prototype

**Branch**: `main` (no feature branch created) | **Date**: 2026-09-21 | **Spec**: [spec.md](spec.md)

**Input**: `specs/001-worktree-prototype/spec.md`

The setup script reports feature identifier `001-worktree-prototype` in its `BRANCH` field.
That identifier locates planning artifacts and does not prove a Git branch was created.

## Summary

Build one Bun TypeScript CLI for local Git worktree creation, listing, path lookup, and safe removal.
Git checks out the selected commit. A filesystem copy module adds eligible extras from the invoking
worktree, with strict copy-on-write by default and explicit regular-copy opt-out.
Global and project `ww.toml` control destination paths, copy mode, and exclusions.
Preserve links without traversal. Skip nested repositories only among extras and leave submodules
uninitialized. No shell wrapper, merge workflow, daemon, or second worktree registry.

## Technical Context

**Language/Version**: TypeScript with strict checks; Bun 1.4.0 minimum baseline, ES modules.

**Primary Dependencies**: Bun and Node-compatible standard APIs for processes, files, argument parsing,
and TOML value parsing. `toml-eslint-parser@1.0.3` supplies source ranges for comment-preserving
global configuration edits, as verified in [research.md](research.md).
Development tools: TypeScript, Bun types, Oxlint, and Oxfmt, pinned by the lockfile.

**Storage**: Git refs/registrations, worktree files, global/project TOML. No application database.

**Testing**: Bun's test runner, disposable Git repositories, actual CLI subprocesses, and native clone
capability probes. Small focused regression checks for rollback and data-loss risks.

**Target Platform**: macOS with clone-capable filesystem for default COW. Explicit regular-copy mode
supports destinations without COW. Git 2.50.1 is the inspected local baseline.

**Project Type**: Single-package CLI.

**Performance Goals**: Avoid full byte copying in strict mode. Record representative creation time and
allocation without inventing a fixed latency SLA. Stream traversal rather than buffer file contents.

**Constraints**: No silent clone fallback, no source tracked-edit transfer, no overwrite, no automatic
submodule initialization, no traversal of symbolic links. Preserve unrelated TOML content.

**Scale/Scope**: One maintainer, local repositories, dependency trees such as `node_modules`. Four
worktree commands plus a narrow global boolean setter. No background or distributed coordination.

## Constitution Check

| Gate | Before research | After design |
| --- | --- | --- |
| Personal workflow and bounded scope | Pass: current feature names the maintainer's needs | Pass: no reference feature parity or additional workflow |
| TypeScript and one coherent tool | Pass: user selected Bun | Pass: one package and consistent CLI contract |
| Selective evidence-based adoption | Pass: reference paths and revisions available | Pass: decisions and rejects recorded in research |
| Safe worktree and COW behavior | Pass: spec defines opt-out, isolation, and rollback | Pass: exclusive destination, guarded removal, explicit failure handling |
| Minimum proven complexity | Pass: no caches or plugins required | Pass: standard APIs plus only necessary TOML editing support |

No constitutional exceptions. Symlink targets remain shared by explicit user choice, rather than
being presented as independently cloned regular files. Reference directories remain ignored.

## Project Structure

### Documentation (this feature)

```text
specs/001-worktree-prototype/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/cli.md
└── checklists/requirements.md
```

`tasks.md` belongs to `/speckit.tasks` and is not created during planning.

### Source Code (repository root)

Planned files, not generated in this phase:

```text
src/
├── cli.ts
├── worktree.ts
├── git.ts
├── copy.ts
└── config.ts
test/
├── worktree.test.ts
├── copy.test.ts
└── config.test.ts
package.json
bun.lock
bunfig.toml
tsconfig.json
.oxlintrc.json
.oxfmtrc.json
```

**Structure Decision**: Five concrete modules, no framework or injectable provider hierarchy.
`cli.ts` owns parsing, rendering, and exit status. `worktree.ts` owns lifecycle and rollback.
`git.ts` owns argv-based subprocess execution and NUL-delimited output parsing.
`copy.ts` owns eligibility, exclusions, no-follow traversal, strict clone, and no-overwrite regular copy.
`config.ts` owns load/merge/validation, template expansion, provenance, and the global setter.
Keep helpers inside their owning module until another real caller requires them.

## Operational Design

### Git operations

Use direct argument arrays with explicit working directories and captured status/stderr.
Never interpolate user input into shell commands. Use `git check-ref-format --branch` and
`rev-parse --verify --end-of-options <ref>^{commit}` for validation and commit capture.
Use NUL-delimited worktree, index, and path output for filenames with whitespace or newlines.
Do not inherit ambient `GIT_DIR`, `GIT_WORK_TREE`, or index overrides into commands that explicitly
address a different worktree. Scope environment changes to child processes.

Walk the source filesystem without following links and subtract source index paths. This includes
untracked and ignored files plus special files that Git's untracked listing omits. Track target paths/gitlinks independently.
Do not let an untracked source file replace a target branch's tracked file or pass through its link.
Disable recursive submodule checkout for worktree creation. Preserve all selected-commit gitlinks.

### Mutation and recovery

Validate config, refs, source/destination relations, and available branch state before mutation.
Reserve the destination exclusively, then register a worktree in that empty owned directory.
Use Git's locking for branch/registration changes rather than a custom lock service.
Keep an in-memory ownership ledger for rollback. Remove only entries whose identity/content still
matches what this operation created. Leave uncertain state and explicit recovery instructions.
Delete a newly created branch with an expected-old-value operation, never an unconditional reset.
A crash or forced kill can leave recoverable artifacts; no durability claim exceeds that behavior.

Removal checks tracked state plus untracked/ignored contents. Recheck immediately before invoking
Git removal. Never use force to bypass primary/current/locked protections. A user force request
applies only to the selected worktree contents and never deletes its branch.

### Tooling

Use Bun for development, package installation, tests, and CLI execution. Start with the Bun script
entry point rather than a native binary distribution pipeline. Use `node:util.parseArgs` for the small
command grammar. Configure strict TypeScript, Oxlint, and Oxfmt from the inspected Oh My Pi settings,
without React rules, asset declarations, or unrelated monorepo exclusions.
Honor the specification's exact-install and release-age settings without copying unrelated package
exceptions. Test discovery must explicitly exclude both reference directories and the live symlink.
Use `bun test ./test` as the baseline command to avoid broad repository traversal.

## Delivery and Validation

The runnable validation guide is [quickstart.md](quickstart.md). The CLI/configuration interface is
[contracts/cli.md](contracts/cli.md). Entity and lifecycle rules are in [data-model.md](data-model.md).

Implementation order: basic Git creation and listing; safe copying and rollback; configuration and
setter; path lookup and guarded removal; focused acceptance scenarios and tooling checks.
This order is design guidance, not a generated task list.

Required evidence includes real filesystem clone behavior, explicit unsupported-filesystem failure,
regular-copy retry, independent writes, nested Git exclusions, tracked-path collision protection,
TOML preservation, and removal refusals. Do not substitute mocks for the end-to-end happy path.

## Complexity Tracking

No constitutional violations. Rejected: workspaces, plugin providers, persistent cache, custom Git
registry, whole-file TOML reserialization, shell execution of templates, and automatic clone fallback.
