# Feature Specification: Minimal Worktree Prototype

**Feature Branch**: None created; specification directory is independent of branch naming.

**Created**: 2026-09-21

Status: ready-for-agent

**Input**: Build a minimal personal worktree tool with configurable destinations under `~/wt`, copy-on-write creation, basic lifecycle operations, and default copying of all extra files including `node_modules`. Store exclusions in global or project-local `ww.toml`, not Git exclusion settings. Use committed tracked files plus extras. On copy-on-write failure, show a command that persistently disables it globally.

## Clarifications

### Session 2026-09-21

- Q: How should `ww` handle symbolic links that point outside the copied worktree? → A: Preserve links as-is without following them. Targets can remain shared. Isolation applies to copied regular files, not access through symbolic links.
- Q: Should `ww` allow repositories with submodules but leave their contents uninitialized, while skipping nested repositories and worktrees? → A: Yes. Allow creation, leave destination submodules uninitialized, and skip nested repositories and worktrees with a clear message.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Create a Ready-to-Use Worktree (Priority: P1)

As the maintainer, I create a worktree without reinstalling dependencies or modifying my source worktree.
I can create a new branch from my current commit, choose another starting branch, or use an existing local branch.

**Why this priority**: Creation with local dependencies is the prototype's primary benefit.

**Independent Test**: Create from a disposable repository with committed files, tracked edits, an ignored dependency directory, and an untracked file.

**Acceptance Scenarios**:

1. **Given** a repository named `demo` on a current commit, **When** I run `ww create feature/auth`, **Then** a new branch starts at that commit and its worktree appears at `~/wt/demo/feature-auth`.
2. **Given** a different starting branch `release`, **When** I run `ww create fix --from release`, **Then** the new branch and tracked files match `release`, not my current branch.
3. **Given** an existing local branch `review` not checked out elsewhere, **When** I run `ww create review`, **Then** the worktree checks out that branch without resetting its history.
4. **Given** tracked edits, untracked `scratch.txt`, and ignored `node_modules`, **When** creation succeeds, **Then** tracked files match the selected commit, both extras are copied, and source edits remain unchanged.
5. **Given** copied regular files, **When** I change or delete either copy, **Then** the corresponding file in the other worktree remains unchanged. Symbolic-link targets are outside this guarantee.
6. **Given** copy-on-write is unavailable or fails, **When** creation runs, **Then** it fails without silently making regular copies and shows `ww config set --global cow false`.
7. **Given** I explicitly run that configuration command, **When** I retry creation, **Then** it copies the same eligible extras with independent regular copies and reports that copy-on-write is disabled.

---

### User Story 2 - Configure Locations and Copy Exclusions (Priority: P1)

As the maintainer, I keep worktrees in my preferred location and omit unwanted files without changing Git ignore rules.

**Why this priority**: Personal layout and copying preferences define this tool's scope.

**Independent Test**: Combine global and project configuration in a disposable home and repository, then inspect the created destination and copied files.

**Acceptance Scenarios**:

1. **Given** `worktree-path = "~/wt/{{ repo }}/{{ branch | sanitize }}"`, **When** I create a worktree, **Then** the path expands my home, repository name, and filesystem-safe branch name.
2. **Given** a global path and a project-local path, **When** both exist, **Then** the project-local path wins.
3. **Given** global exclusion `.container-home/` and project exclusion `build/`, **When** I create a worktree, **Then** neither directory is copied and `node_modules` is copied unless explicitly excluded.
4. **Given** malformed configuration or an unsupported path variable, **When** I create a worktree, **Then** it fails before creating a destination or branch and names the configuration problem.
5. **Given** existing comments and unrelated settings in global `ww.toml`, **When** I disable copy-on-write globally, **Then** only the requested setting changes and the file remains valid.
6. **Given** a project explicitly enables copy-on-write, **When** a failure suggests the global disable command, **Then** the message also identifies the overriding project setting.

---

### User Story 3 - Find and Remove Worktrees Safely (Priority: P2)

As the maintainer, I list registered worktrees, retrieve a destination for navigation, and remove a worktree without deleting its branch or losing local files accidentally.

**Why this priority**: These operations complete a small usable lifecycle without merge automation or shell integration.

**Independent Test**: List two registered worktrees, resolve one path, and attempt removal before and after clearing its local files.

**Acceptance Scenarios**:

1. **Given** registered worktrees, **When** I run `ww list`, **Then** I see their paths, branches or detached state, and which is current, including worktrees created outside `ww`.
2. **Given** an unambiguous branch selector, **When** I run `ww path review`, **Then** standard output contains only its absolute worktree path.
3. **Given** a clean secondary worktree without untracked or ignored files, **When** I run `ww remove review`, **Then** its directory and registration disappear, while its branch remains.
4. **Given** tracked changes, untracked files, or ignored files such as copied dependencies, **When** I remove without `--force`, **Then** removal refuses and reports what would be lost.
5. **Given** that refusal, **When** I explicitly run `ww remove review --force`, **Then** the selected secondary worktree is removed and other worktrees remain unchanged.
6. **Given** the primary worktree, current worktree, a locked worktree, or an ambiguous selector, **When** I request removal, **Then** it refuses even with `--force`.

### Edge Cases

- An existing destination, including a dangling symlink, is never overwritten or reused.
- Branch names that sanitize to the same path, or repositories with the same directory name, cause a collision error rather than overwrite.
- A source extra that conflicts with a target tracked file or directory causes creation to fail without replacing target content.
- Git metadata and the destination subtree are never copied as extras. Nested repositories and nested worktrees encountered among untracked or ignored extras are skipped with their paths reported. Selected-commit tracked paths and submodule references remain intact. Destination submodules remain uninitialized, and their source contents are not copied.
- Symbolic links are copied as links with their original target text, without following targets. External targets can remain shared. Access through links has no isolation guarantee. Unsupported special files cause an explicit failure unless excluded.
- Source writes during copying are outside snapshot guarantees. Detected source changes or read failures cause an explicit failure, not a success claim.
- Cross-filesystem destinations can lack copy-on-write. The same explicit-disable workflow applies.
- Invalid refs, invalid branch names, branches already checked out, and `--from` with an existing branch fail without resetting branches.
- Missing configuration files use defaults. Invalid existing configuration is not silently ignored.
- Permission errors or interrupted copying must not erase pre-existing files. Cleanup failures identify the remaining path and recovery action.
- Detached source HEAD can supply a commit for a new named branch. An unborn repository with no commit cannot create a worktree in this prototype.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `ww` MUST provide `create`, `list`, `path`, and `remove` operations with the behaviors in the acceptance scenarios.
- **FR-002**: `ww create <branch>` MUST create a new branch at the invoking worktree's current commit or use an existing local branch without changing its tip.
- **FR-003**: `--from <ref>` MUST select the start commit for a new branch. It MUST be rejected for an existing branch.
- **FR-004**: Tracked destination files MUST match the selected commit. Source staged changes, unstaged changes, and tracked deletions MUST remain only in the source. Creation MUST report when tracked changes were not carried.
- **FR-005**: Creation MUST copy all eligible source untracked and ignored files by default, including dotfiles and `node_modules`. The invoking worktree is the source, even when another starting branch is selected.
- **FR-006**: Copy exclusions MUST affect extras only, not tracked files supplied by the selected commit. Git ignore status MUST NOT by itself prevent an extra from being copied.
- **FR-007**: Copy-on-write MUST be enabled by default for eligible regular-file extras. Unsupported or failed cloning MUST fail creation without an automatic regular-copy fallback.
- **FR-008**: Failure diagnostics MUST show `ww config set --global cow false`, explain its disk-space implications, and identify any project override. This command MUST persist `cow = false` globally without replacing unrelated configuration. With effective `cow = false`, eligible extras MUST use independent regular copies.
- **FR-009**: Both copy modes MUST preserve regular-file contents, executable permissions, and symbolic-link target text. Writes or deletion of copied regular files MUST NOT change the other worktree's corresponding content. Symbolic links MUST NOT be followed during copying. Their targets can remain shared and are outside the isolation guarantee.
- **FR-010**: The default path MUST be `~/wt/{{ repo }}/{{ branch | sanitize }}`. Configuration MUST support `repo`, `repo_path`, `branch`, and the `sanitize` filter. Home expansion and repository-root-relative paths MUST work. Unsupported expressions MUST fail clearly.
- **FR-011**: Sanitization MUST replace `/` and `\` with `-`. Unsafe resulting components and destination collisions MUST be rejected. The repository name and root MUST remain stable when invoked from a linked worktree.
- **FR-012**: Global configuration MUST use `$XDG_CONFIG_HOME/ww/ww.toml`, or `~/.config/ww/ww.toml` when unset. Project configuration MUST use `ww.toml` at the invoking worktree root.
- **FR-013**: Supported settings MUST be `worktree-path`, `cow`, and `[copy].exclude`. Project scalar settings MUST override global settings, which override defaults. Global and project exclusion lists MUST combine.
- **FR-014**: Exclusions MUST use repository-relative glob patterns: `*` within a component, `**` across components, and trailing `/` for a directory subtree. Matching MUST be root-relative. Negation and absolute paths are outside scope and MUST produce validation errors.
- **FR-015**: `ww` MUST NOT read or write Git exclusion configuration as its copy-policy source. Existing Git rules remain unchanged. Git may still use them for normal status classification.
- **FR-016**: Creation MUST protect Git metadata, prevent recursive worktree copying, reject destination conflicts, and never overwrite target tracked content with extras.
- **FR-017**: Failed creation MUST remove only artifacts it created. A newly created branch may be removed only if it still points to the expected start commit. Existing branches and concurrent user changes MUST remain intact. Incomplete cleanup MUST be reported.
- **FR-018**: Listing and path lookup MUST use registered Git worktrees, not a second `ww` registry. Missing or ambiguous selectors MUST fail explicitly.
- **FR-019**: Removal MUST retain the branch and refuse local tracked changes, untracked files, and ignored files unless `--force` explicitly authorizes their deletion. It MUST always reject primary, current, locked, or ambiguously selected worktrees.
- **FR-020**: Operations MUST provide clear success or failure status. Diagnostics MUST use standard error, and `ww path` MUST reserve standard output for its path.
- **FR-021**: Creation MUST allow repositories containing submodules. It MUST preserve selected-commit tracked paths and submodule references without initializing submodules or copying source submodule contents. It MUST skip nested repositories and nested worktrees only when encountered among untracked or ignored extras and report skipped paths. A nested repository has its own Git metadata directory or Git-directory pointer; linked worktrees are included in this rule. Symbolic links remain subject to FR-009 and MUST NOT be traversed to discover repositories.

### Key Entities *(include if feature involves data)*

- **Repository**: Shared Git history and registrations, with a stable root and name for destination layout.
- **Worktree**: A registered directory with a branch or detached commit, current-state indicator, and removal protections.
- **Creation request**: Target branch, optional starting ref, source worktree, and resolved destination.
- **Effective configuration**: Resolved path, copy mode, combined exclusions, and the source of overriding settings.
- **Copy set**: Untracked and ignored source entries after explicit exclusions and mandatory safety exclusions.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The maintainer can create from the current commit, a different starting branch, and an existing branch with one creation command each.
- **SC-002**: In a fixture containing `node_modules`, dotfiles, ignored files, and untracked files, 100% of eligible extras arrive with matching content and all excluded extras remain absent.
- **SC-003**: Editing and deleting copied regular files in both directions produces zero changes to the other worktree's corresponding files. Copied symbolic links retain their target text, including external targets, without copying target contents.
- **SC-004**: All location and precedence acceptance scenarios produce the expected path and effective copy policy without changing Git ignore settings.
- **SC-005**: Unsupported copy-on-write produces a failure and an actionable global-disable command. After explicit disable, the same eligible files arrive through regular copying.
- **SC-006**: Every refusal and injected creation failure leaves source files and existing branch tips unchanged. Any artifacts that cannot be cleaned up are named explicitly.
- **SC-007**: A disposable create, list, path lookup, and safe remove cycle completes without manually registering worktrees or reinstalling copied dependencies.
- **SC-008**: In a fixture with an initialized source submodule, a nested repository, a nested worktree, and ordinary extras, creation succeeds. Destination submodules remain uninitialized, nested repository and worktree contents are absent, skipped paths are reported, and eligible ordinary extras are copied.

## Assumptions

- This prototype targets the maintainer's macOS environment and local repositories with at least one commit. Other operating systems and bare-repository entry points are outside initial scope.
- Git is installed. Copy-on-write depends on the actual source and destination filesystem capabilities, not only the operating system.
- The source is quiescent during creation. This prototype does not provide a concurrent filesystem snapshot.
- “Copy all” means committed tracked files plus untracked and ignored extras, not source tracked edits. This follows the user's explicit selection.
- Unlike Lane's default ignored-file copying, `ww` also copies non-ignored untracked files. Lane's default tracked-file behavior was checked at `refs/lane/crates/lane/src/worktree.rs:312-405`, revision `4235dd7289892b43f3ffb947558b94577aa7162b`.
- The requested destination reproduces the preference in `/Users/yufu/dotfiles/worktrunk/.config/worktrunk/config.toml:34`. `ww` does not import that tool's configuration automatically.
- Copied dependencies can be stale when starting from another branch. `ww` copies them as requested but does not validate or reinstall them.
- Shell auto-navigation, hooks, merges, rebases, branch deletion, remote fetching, interactive pickers, JSON output, and background services are outside scope.
- `ww.toml` contains declarative settings only. The prototype does not execute project configuration commands.

### Explicit Tooling Constraints for Planning

These are user-requested development constraints, not inferred product behavior. They are the only
technology-specific exception to this specification's outcome-focused scope.

- Use TypeScript with Bun as the runtime, package manager, and test runner.
- Adopt Oh My Pi's Oxlint and Oxfmt tooling. Carry over applicable general lint rules and severity
  settings, including `prefer-const` and underscore-prefixed unused-variable exemptions.
- Do not copy React-only rules or repository-specific ignore paths. Review disabled lint rules
  individually rather than disabling checks without a matching need in `ww`.
- Carry over formatting preferences: tabs, tab width 3, width 120, double quotes, semicolons,
  trailing commas, and parentheses omitted for single arrow parameters where allowed.
- Carry over strict TypeScript checking, override and switch-fallthrough checks, no-emission checks,
  and Bun types. Exclude browser and asset-specific settings unless `ww` needs them.
- Carry over exact dependency versions, a text lockfile, and the three-day dependency release-age
  policy. Do not import unrelated dependency exceptions, custom loaders, or workspace configuration.
- Provide simple lint, format-check, type-check, and test commands for one package. Do not copy the
  monorepo, Rust, Bazel, release, or custom test orchestration.
- Ensure lint, formatting, type checking, and test discovery exclude `refs/`, `ref-docs/`, installed
  dependencies, and generated output. In particular, discovery must not traverse `refs/oh-my-pi`.

Reference evidence: the live `refs/oh-my-pi` symlink reported HEAD
`e2e0c3aa778a5a9213e5a74ca9c767abdacfb5ce` during inspection. It is not a pinned clone, and its
working files can differ from that commit. Inspected paths: `.oxlintrc.json:1-58`,
`.oxfmtrc.json:1-27`, `tsconfig.base.json:1-20`, `bunfig.toml:1-39`, and
`package.json:75-110`, all beneath `refs/oh-my-pi/`.

## Accepted Follow-up: Configuration Initialization

The maintainer requested a reusable starter-configuration command after the original prototype implementation.

- `ww config init --global` creates a commented starter at the standard global configuration path, without requiring Git.
- `ww config init --project` creates a commented starter at the invoking worktree root, including linked worktrees and subdirectory invocations.
- Without a scope flag, prompt for global or project in an interactive terminal. Default to global if its configuration path is absent, otherwise project.
- Explicit scope flags skip the prompt. Both flags or missing scope without a terminal are usage errors. Cancellation must not create files.
- No force overwrite, editor launch, or generic setter is introduced.
- Both starters contain the built-in destination, `cow = true`, and an empty exclusion list. Project scalar defaults override global scalars.
- Initialization must never replace existing files, directories, or symbolic links, including dangling links and competing creations.
- Success reports the path on standard error. Existing destinations fail with status 1; invalid command-line syntax fails with status 2.
