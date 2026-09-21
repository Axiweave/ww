# Research: Minimal Worktree Prototype

## Scope and Evidence

This is design research, not a performance certification or implemented feature.
Local runtime: Bun 1.4.0. Local Git: 2.50.1 (Apple Git-155).

Two delegated research jobs were canceled after they did not return results. No findings from those
jobs support this document. Decisions use direct source reads and the local experiments below.

Reference revisions:

- Lane: `4235dd7289892b43f3ffb947558b94577aa7162b`.
- Worktrunk: `a73730c9aff8f766ef9327e9b5928fb8d87473e4`.
- Oh My Pi: live symlink `refs/oh-my-pi`, observed HEAD
  `e2e0c3aa778a5a9213e5a74ca9c767abdacfb5ce`. Working files can differ from HEAD.

## 1. Runtime and Module Shape

**Decision:** One TypeScript package running under Bun 1.4.0 or later. Five concrete modules for CLI,
worktree lifecycle, Git, copying, and configuration. Use standard argv parsing and subprocess APIs.

**Rationale:** The user selected Bun. Separate modules hide real filesystem and Git complexity without
introducing a provider framework. Lane's thin executable and direct dispatch are sufficient precedents.

**Evidence:** `refs/lane/crates/lane/src/main.rs:1-8`,
`refs/lane/crates/lane/src/cli.rs:30-94`, and `refs/lane/crates/lane/src/git.rs:1-23` at the revision above.

**Alternatives considered:** Worktrunk's full startup pipeline, a multi-package workspace, a daemon,
and a plugin model. Reject all because the prototype has one local command surface and no second consumer.

## 2. Strict Copy-on-Write

**Decision:** Use the Bun implementation of `node:fs` copy operations with
`COPYFILE_FICLONE_FORCE | COPYFILE_EXCL` for regular-file extras. Never use the best-effort
`COPYFILE_FICLONE` flag for the default path. Regular-copy mode uses exclusive ordinary copying.
Enumerate links separately and recreate their target text without traversal.

**Rationale:** Strict cloning must report failure rather than silently allocate a full copy.
No-overwrite behavior prevents an extra from replacing another file. Git checks out tracked content;
only eligible extras use this path.

**Local experiment:** A disposable Bun 1.4.0 probe completed a copy using strict-clone flags, changed
the copy without changing the source, and rejected a second copy to the existing destination.
`COPYFILE_FICLONE_FORCE` had value 4. This proves local call compatibility and observable isolation,
not physical cloning, unsupported-filesystem behavior, or allocation efficiency.

Primary compatibility guidance: https://bun.sh/docs/runtime/nodejs-compat lists `node:fs` as
implemented. This general statement does not replace the strict failure acceptance test.

**Validation limit:** A non-clone-capable destination was not exercised during planning. Implementation
acceptance must run that case and confirm a nonzero result without byte-copy fallback. Do not ship
strict mode if the runtime violates FORCE semantics. This is a required compatibility test, not an
alternative user behavior or a license to fall back silently.

**Alternatives considered:** Hard links violate isolation. Best-effort clone violates explicit failure.
Direct native bindings add a second implementation burden before the supported runtime is shown
insufficient. Whole-directory copies make nested repository pruning and target-path conflict checking
harder than a no-follow traversal.

## 3. Destination Reservation and Git State

**Decision:** Resolve refs to commits, reserve an empty destination exclusively, and let Git register
and populate that owned directory. Record created state for guarded rollback.

**Local experiment:** Git 2.50.1 successfully created a new branch and worktree inside an existing,
exclusively reserved empty directory in a disposable repository. The expected tracked file appeared.

**Rationale:** An owned empty directory closes accidental reuse of an unrelated destination. Git remains
the authority for branches and worktree registration. It does not eliminate arbitrary external
filesystem races; uncertain rollback must preserve state and report it.

**Alternatives considered:** A custom worktree registry duplicates Git. Unconditional recursive
rollback can erase concurrent changes. A persistent transaction engine is outside this prototype.

## 4. TOML Parsing and Comment-Preserving Updates

**Decision:** Parse settings with `Bun.TOML.parse`. Use `toml-eslint-parser@1.0.3` only for the global
setter's source ranges. Locate the top-level scalar `cow` key, including quoted spelling, and replace
only its value range. If absent, prepend a top-level assignment before any table header. Reparse and
validate the resulting effective values before writing.

**Evidence:** Primary package metadata:
https://registry.npmjs.org/toml-eslint-parser/latest . The inspected version was 1.0.3, with ESM exports
and `eslint-visitor-keys` as its runtime dependency.

**Local experiment:** A disposable install ran under Bun 1.4.0. `parseForESLint` exposed value ranges
for a quoted top-level `"cow"` key. Replacing that range preserved comments, the key spelling, and an
unrelated `[copy]` table byte-for-byte. `Bun.TOML.parse` confirmed the new boolean value. The disposable
installation was removed after the probe. The default package mirror failed to resolve that version;
the public npm registry succeeded. This did not alter repository package configuration.

**Write policy:** Resolve an existing configuration symlink to its target and preserve the link.
Reject dangling links and non-regular targets. Write a sibling temporary file with preserved mode,
flush it, check that the original content has not changed, then rename atomically. Use an exclusive
short-lived setter lock for cooperating `ww` writers. Refuse a busy lock. External editors are not
bound by that lock; document the normal quiescent-config assumption and fail on detected changes.
Create an absent config without overwriting a concurrently created file. Never replace invalid TOML.

**Alternatives considered:** Whole-file serialization loses comments. A regex replacement can mistake
text in strings or tables for the top-level setting. A custom TOML lexer duplicates an established
parser for a safety-sensitive edit. A separate override file contradicts the agreed `ww.toml` policy.

## 5. Copy Selection and Nested Git State

**Decision:** Copy invoking-worktree untracked and ignored extras, after configuration and mandatory
safety exclusions. Preserve selected-commit tracked paths and gitlinks. Leave submodules uninitialized.
Skip nested Git repositories/worktrees only among extras, with reported paths. Do not traverse links.

**Evidence:** Lane filters `.lane/trees` and directories with `.git` files in
`refs/lane/crates/lane/src/cow.rs:77-93`. Worktrunk filters entries containing registered nested
worktrees in `refs/worktrunk/src/commands/step/shared.rs:160-189`. Its copy entry point consumes ignored
entries in `refs/worktrunk/src/commands/step/copy_ignored.rs:40-46,151-156`.
These findings do not establish complete submodule support in either reference.

**Rationale:** The user explicitly approved the `ww` policy. It avoids copying dependent Git metadata
without refusing an otherwise usable source repository. Source and target gitlinks both matter when
creating from a different commit.

**Alternatives considered:** Rejecting every repository with submodules is unnecessarily restrictive.
Initializing submodules and reproducing nested repositories adds scope the user did not select.

## 6. Configuration and Exclusion Semantics

**Decision:** Defaults → global → project scalar precedence; concatenate exclusion arrays. Use a
small validated glob subset and a small destination token grammar, not a general template evaluator.
Unknown keys remain preserved and produce a warning; invalid supported settings fail.

**Rationale:** The maintainer wants a global central worktree layout and project-specific adjustments.
Reference preferences include `~/wt/{{ repo }}/{{ branch | sanitize }}` and `.container-home/` exclusion.

**Evidence:** `/Users/yufu/dotfiles/worktrunk/.config/worktrunk/config.toml:34,119-122` is the user's
configuration, not a pinned upstream behavior claim.

**Alternatives considered:** Git exclusion settings conflict with the user request. A full template
language and a multilayer organizational configuration system add policy without current need.

## 7. Tooling Carryover

**Decision:** Adopt Oxlint, Oxfmt, strict TypeScript checks, Bun tests, exact dependency installation,
and a text lockfile. Carry over the specification's three-day release-age policy, but not unrelated
package exemptions or workspace settings. Exclude live reference directories from every discovery path.

**Evidence:** Live Oh My Pi files: `refs/oh-my-pi/.oxlintrc.json:1-58`,
`refs/oh-my-pi/.oxfmtrc.json:1-27`, `refs/oh-my-pi/tsconfig.base.json:1-20`,
`refs/oh-my-pi/bunfig.toml:1-39`, and `refs/oh-my-pi/package.json:75-110`.

**Rationale:** These satisfy the user's requested Bun and lint-rule reuse. Review disabled rules
individually. Keep standard scripts instead of importing monorepo test orchestration.

**Alternatives considered:** React lint rules, asset declarations, native build orchestration,
Bazel, broad repository formatting, and dependency exceptions unrelated to `ww` are rejected.

## Research Resolution

No product clarification is outstanding. Runtime choices, TOML editing, registration, copy semantics,
and module ownership have concrete decisions. Unsupported-filesystem execution and full failure
injection remain implementation acceptance checks, not claims already verified by this study.

## Implementation Evidence

The actual CLI failed strict copying with `EXDEV` on a disposable HFS+ destination.
Rollback removed its destination and newly created branch. Explicit global disable allowed an independent regular-copy retry.
The complete SC-008 fixture passed. See [quickstart.md](quickstart.md) for commands and measured outcomes.

Implementation discovery uses a no-follow filesystem walk minus Git index paths.
Git's untracked listing omits FIFOs, so relying on that listing alone silently misses unsupported special files.
A regression now proves that a FIFO triggers failure after a copied regular extra and exercises rollback.
Removal also inspects filesystem entries so Git-omitted special files require explicit force.

Destination checks reject canonical containment in either direction, including symlink aliases.
Relative sibling layouts such as `../worktrees/{{ branch }}` remain supported.
