# Feature Specification: Symbolic-Link Extras

**Feature Branch**: None created. The specification directory is independent of branch naming.

**Created**: 2026-11-04

Status: ready-for-agent

**Input**: User description: "for copy untracked files / cow; some times I want symlink instead for example .omp/AGENTS.md to share override AGENTS.md; add a support that I can specify this"

## Clarifications

### Session 2026-11-04

- Q: Which worktree should the new links point to? → A: Always the primary worktree.
- Q: Should `ww remove` skip `--force` when the only untracked entries are `copy.symlink` links? → A: No. Links count as untracked entries, and removal still requires `--force`.
- Q: How should the documentation cover `copy.symlink`? → A: `docs/config.md` has the full description. `docs/create.md`, `--help-agent`, and the README give a short summary that points to it.
- Q: Can a matched directory that contains nested repositories, such as reference clones in `refs/`, become a link? → A: Yes. The link shares the primary clones. Only tracked paths prevent a directory link.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Share One Untracked File Across Worktrees (Priority: P1)

As the maintainer, I keep a local override file, such as `.omp/AGENTS.md`, in the primary worktree. Git does not track it.
I want each new worktree to refer to that file instead of an independent copy.
An edit in any worktree then applies to all worktrees that share the file.

**Why this priority**: This is the concrete need. Today every new worktree gets an independent copy, so edits drift apart.

**Independent Test**: In a disposable repository, set `copy.symlink = [".omp/AGENTS.md"]` and create a worktree.
Edit the file through the new worktree and read it through the primary worktree.

**Acceptance Scenarios**:

1. **Given** a primary worktree with an untracked `.omp/AGENTS.md` and `copy.symlink = [".omp/AGENTS.md"]`, **When** I create a worktree, **Then** the new worktree contains `.omp/AGENTS.md` as a symbolic link to the file in the primary worktree.
2. **Given** that new worktree, **When** I change `.omp/AGENTS.md` through it, **Then** the primary worktree shows the same change.
3. **Given** a linked file and other unmatched extras, **When** I create a worktree, **Then** unmatched extras keep the existing copy behavior from the invoking worktree, and the effective copy mode applies to them only.
4. **Given** the creation succeeds, **When** I read standard error, **Then** it lists each path that `ww` linked.
5. **Given** `copy.symlink = [".omp/AGENTS.md"]` and a primary worktree without that file, **When** I create a worktree, **Then** creation succeeds, and the new worktree has no `.omp/AGENTS.md` entry and no empty `.omp` directory made for it.
6. **Given** I run `ww create` from a linked worktree, **When** a `copy.symlink` pattern matches, **Then** the new link still refers to the entry in the primary worktree.

---

### User Story 2 - Share a Whole Untracked Directory (Priority: P2)

As the maintainer, I want to share a complete untracked directory, such as a local notes or agent-state directory, with one pattern.

**Why this priority**: One directory link replaces many per-file patterns. It also makes files that are added later visible in all worktrees.

**Independent Test**: Add `notes/` to `copy.symlink`, create a worktree, and then add a file to `notes/` in the primary worktree.
The file must appear in the new worktree.

**Acceptance Scenarios**:

1. **Given** an untracked directory in the primary worktree that a `copy.symlink` pattern matches, **When** I create a worktree, **Then** the new worktree contains one symbolic link to that directory, and `ww` does not traverse into it.
2. **Given** a matched directory that contains tracked paths, **When** I create a worktree, **Then** `ww` does not link the directory, and standard error reports the directory and the reason.
   `ww` traverses the directory as before. Tracked checkout content stays intact.
3. **Given** a matched directory that contains nested repositories, for example reference clones, **When** I create a worktree, **Then** the new worktree contains one link to that directory, and all worktrees share the primary clones.

---

### User Story 3 - Combine Global and Project Patterns (Priority: P3)

As the maintainer, I set common symlink patterns globally and add repository-specific patterns in a project configuration.

**Why this priority**: The override file is usually the same across repositories, but some repositories need more linked paths.

**Independent Test**: Put one pattern in the global `copy.symlink` and a different pattern in the project `copy.symlink`.
Create a worktree and verify that both paths are links.

**Acceptance Scenarios**:

1. **Given** `copy.symlink` patterns in both the global and project files, **When** I create a worktree, **Then** `ww` applies the combined patterns, global first and project second.
2. **Given** a starter configuration from `ww config init`, **When** I read it, **Then** it contains `symlink = []` in the `[copy]` table with a comment that explains the setting.

---

### Edge Cases

- **Exclusion and symlink pattern both match**: The exclusion wins. `ww` neither copies nor links the entry.
- **Linked file does not exist in the primary worktree**: `ww` skips the path. It does not link it, and it does not copy a same-named entry from the invoking worktree. It does not create an empty file, a dangling link, or an empty parent directory for that path. Creation does not fail. A pattern that matches nothing prints no report, because global patterns apply to every repository.
- **Matched primary entry is a symbolic link**: The new link holds the absolute path that the primary link names, resolved against the directory of that link. A relative link such as `../shared/AGENTS.md` therefore stays correct in the new worktree. The new worktree never gets a chain of links.
- **Matched primary entry is a dangling symbolic link**: `ww` skips the entry and reports it on standard error. The new worktree gets no ghost link.
- **Pattern matches a tracked path**: The pattern has no effect. Tracked checkout content comes from the selected commit only.
- **Protected entries**: Git metadata and submodule contents stay protected. A symlink pattern cannot link them. A matched directory that contains nested repositories becomes one link, so every worktree shares the primary clones. A Git command that runs inside such a link, for example `git clean -fdx` or `git reset --hard`, changes the primary clone. When `ww` traverses a directory, it still skips nested repositories, as for copies. When creation runs from a linked worktree, `ww` reports nested repositories of the primary worktree only inside traversed matched directories, because other primary entries are never copied.
- **Destination conflict for a file**: A matched file or symbolic link whose destination path conflicts with a tracked path fails creation, as for copied extras.
- **Destination conflict for a directory**: A matched directory that has tracked paths in the new checkout is not linked. `ww` traverses it and reports it, as FR-007 and FR-018 define.
- **Primary and invoking worktrees on different commits**: The decision to link or traverse a matched directory depends only on the primary worktree and the new checkout. Both worktrees therefore get the same decision, and creation never links over a directory that it already copied.
- **Invalid pattern syntax**: The same validation as exclusion patterns applies. Invalid patterns fail creation before `ww` changes the filesystem.
- **Creation failure after links exist**: Rollback removes the links that `ww` created. Rollback never deletes or changes the link targets in the primary worktree.
- **Link creation fails**: For example, the destination filesystem refuses symbolic links, or an entry already exists at the path. Creation fails with the path and the error, and the existing rollback for creation failures runs. `ww` does not fall back to a copy.
- **Removal of a worktree that contains links**: Removal deletes the links only. The linked files in the primary worktree stay intact. Links count as untracked extras, so removal requires `--force`, as for copied extras.
- **Primary worktree removal**: `ww remove` refuses to remove the primary worktree, so no `ww` command breaks the links. A move or deletion of the primary worktree outside `ww` breaks them. `ww` does not repair them.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Users MUST be able to list symlink patterns in the `copy.symlink` array of the global and project configuration files.
- **FR-002**: `copy.symlink` patterns MUST use the same syntax, matching rules, and validation as `copy.exclude` patterns.
- **FR-003**: The effective `copy.symlink` list MUST combine the global list first and the project list second. An empty project list MUST NOT clear global entries.
- **FR-004**: During creation, `ww` MUST match `copy.symlink` patterns against untracked and ignored entries of the primary worktree, and MUST create a symbolic link in the new worktree for each match. This applies when `ww create` runs from the primary worktree or from a linked worktree.
- **FR-005**: For a matched regular file or directory, the link MUST hold the absolute path of that entry in the primary worktree.
- **FR-006**: For a matched symbolic link, the new link MUST hold the fully resolved absolute path of its target, with relative text and every link in the chain resolved. `ww` MUST NOT copy relative link text verbatim.
- **FR-007**: When a pattern matches a directory, `ww` MUST link the directory as one entry and MUST NOT traverse it. This applies also when the directory contains nested repositories. Exception: if the primary worktree index or the new checkout index has tracked paths below it, `ww` MUST NOT link it and MUST traverse it as before. This decision MUST depend only on the primary worktree and the new checkout, so it is the same when `ww create` runs from a linked worktree.
- **FR-008**: An exclusion match MUST take precedence over a `copy.symlink` match.
- **FR-009**: `copy.symlink` patterns MUST NOT affect tracked checkout content, Git metadata, or submodule contents. A traversed directory MUST keep skipping nested repositories.
- **FR-010**: Linked entries MUST NOT depend on the copy mode. Strict copy-on-write MUST NOT fail because of a linked entry.
- **FR-011**: Creation MUST refuse to overwrite an existing destination entry and MUST refuse to write through a destination symbolic link, as for copied extras.
- **FR-012**: A creation failure MUST remove only the links that `ww` created, and MUST NOT change any link target.
- **FR-013**: Successful creation MUST report each linked path on standard error. Standard output MUST still contain only the destination path.
- **FR-014**: `ww config init` MUST include `symlink = []` in the `[copy]` table with an explanatory comment.
- **FR-015**: `docs/config.md` MUST fully describe `copy.symlink`: the primary-worktree target, precedence with exclusions, skip behavior, link failure, and removal behavior. `docs/create.md`, `ww --help-agent`, and the README configuration example MUST give a short summary of `copy.symlink` and point to `docs/config.md`.
- **FR-016**: When a pattern matches no existing entry in the primary worktree, `ww` MUST skip it without a report. `ww` MUST NOT link or copy that path from any worktree. `ww` MUST NOT create an empty file, a dangling link, or an empty parent directory for it, and creation MUST NOT fail.
- **FR-017**: When a matched symbolic link in the primary worktree does not resolve to an existing entry, `ww` MUST skip it and report its path on standard error. Creation MUST NOT fail.
- **FR-018**: When `ww` traverses a matched directory instead of linking it (FR-007), `ww` MUST report the directory path and the reason on standard error, once per directory.
- **FR-019**: Entries of the invoking worktree that a `copy.symlink` pattern matches MUST NOT be copied. Exception: when FR-007 traverses a matched directory, unmatched descendants in the invoking worktree keep the existing copy behavior.
- **FR-020**: `ww remove` MUST treat linked extras as untracked entries. Removal of a worktree that contains them MUST require `--force`, and MUST delete the links without changing their targets.
- **FR-021**: When `ww` cannot create a link, creation MUST fail with the path and the error and MUST roll back as FR-012 defines. `ww` MUST NOT copy the entry instead.

### Key Entities

- **Extra**: An untracked or ignored entry in the invoking worktree that creation brings into the new worktree. This is the existing concept.
- **Symlink pattern**: A `copy.symlink` entry that selects paths to link to the primary worktree instead of copy.
- **Linked extra**: A symbolic link in the new worktree that refers to an entry in the primary worktree by absolute path.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After one configuration line, `copy.symlink = [".omp/AGENTS.md"]`, every new worktree shares `.omp/AGENTS.md` with the primary worktree. No manual step after creation is necessary.
- **SC-002**: An edit to a linked file through any worktree is visible in the primary worktree immediately, in 100% of test cases.
- **SC-003**: For every linked entry, the new worktree contains zero independent copies.
- **SC-004**: Unmatched extras give the same result as before the feature, including copy mode and exclusion behavior.
- **SC-005**: In tests that force creation failure, and in tests that remove a worktree that contains links with `--force`, the primary-worktree files that the links refer to stay byte-identical.
- **SC-006**: In tests with missing primary entries, dangling primary links, and relative primary links, the new worktree contains zero dangling links.
- **SC-007**: In tests that run `ww create` from a linked worktree and then remove that linked worktree with `--force`, links in the newly created worktree still resolve.

## Assumptions

- Configuration is the correct control surface, because linked paths are stable per user or repository. A per-command flag is out of scope.
- The link target is always the primary worktree. `ww remove` cannot remove it, so links never break after a `ww` removal. The trade-off: a file that exists only in a linked worktree is not shared.
- Copied extras still come from the invoking worktree. Only `copy.symlink` matches use the primary worktree.
- Absolute link targets are acceptable, because worktrees for one repository live on the same machine.
- Supported platforms already support symbolic links for files and directories. The current product targets macOS.
