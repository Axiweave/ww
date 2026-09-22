# Feature Specification: Shell Completion

**Feature Branch**: None created; specification directory is independent of branch naming.

**Created**: 2026-09-21

Status: ready-for-agent

**Input**: User description: "like worktrunk / lane to provide a shell completion"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Enable Completion in My Shell (Priority: P1)

As the maintainer, I enable completion for `ww` in my shell without changing how existing commands run.
I can try it in the current session before making it persistent.

**Why this priority**: Completion provides no benefit until users can enable it safely and predictably.

**Independent Test**: In a fresh session of each supported shell, follow the documented setup and request completion for `ww`.
Verify that setup works outside a repository and leaves startup files unchanged unless the user edits them.

**Acceptance Scenarios**:

1. **Given** `ww` is available on `PATH`, **When** I run `ww completions bash`, **Then** standard output contains Bash completion definitions only.
2. **Given** Zsh or Fish, **When** I request `ww completions zsh` or `ww completions fish`, **Then** I receive definitions for that shell.
3. **Given** a directory outside Git, **When** I generate and load completion, **Then** setup succeeds without repository discovery errors or configuration prompts.
4. **Given** documented session setup, **When** I type `ww ` and request completion, **Then** I see supported top-level commands.
5. **Given** an unsupported shell name, missing shell name, or extra argument, **When** I request completion definitions, **Then** the command exits with status 2.
   Standard output is empty, and standard error explains the valid syntax.
6. **Given** existing completion registration, **When** I load the definitions again, **Then** `ww` completion still works without duplicate suggestions.
   Other commands and their completion behavior remain unchanged.
7. **Given** a new terminal session, **When** I follow the documented persistent setup, **Then** completion works without repeating manual session setup.
   `ww` itself does not edit startup files.

---

### User Story 2 - Discover Commands and Valid Arguments (Priority: P1)

As the maintainer, I use completion to discover commands, flags, and fixed choices without memorizing their spelling.
Suggestions depend on the command position and the text I already entered.

**Why this priority**: Command discovery is the smallest useful completion capability and works without Git state.

**Independent Test**: Request completion at every command, option, and fixed-value position in the completion coverage table.
Verify the same candidate meaning in Bash, Zsh, and Fish.

**Acceptance Scenarios**:

1. **Given** `ww cr`, **When** I request completion, **Then** `create` is available as a matching command.
2. **Given** `ww config `, **When** I request completion, **Then** `init` and `set` are available.
3. **Given** `ww create topic --`, **When** I request completion, **Then** `--from` is available as a creation option.
   Options belonging only to other subcommands are absent.
4. **Given** `ww config init --global `, **When** I request option completion, **Then** neither a second `--global` nor conflicting `--project` is suggested.
5. **Given** `ww config set --global `, **When** I request completion, **Then** `cow` is available.
   At the following value position, `true` and `false` are available.
6. **Given** `ww completions `, **When** I request completion, **Then** `bash`, `zsh`, and `fish` are available.
7. **Given** a required option value, **When** I request completion, **Then** candidates belong to that value position rather than another command position.
8. **Given** the `--` end-of-options marker, **When** I request completion after it, **Then** option flags are not suggested.
   Applicable positional values remain available.
9. **Given** a command line with no valid matching candidate, **When** I request completion, **Then** no unrelated command or filename suggestion is introduced by `ww`.

---

### User Story 3 - Complete Current Git Branches and Worktrees (Priority: P2)

As the maintainer, I complete branch names from my current repository instead of copying names from a separate listing.
Suggestions reflect the operation I want and the latest local Git state.

**Why this priority**: Repository-aware names remove repeated lookup work while preserving the existing command safety rules.

**Independent Test**: Use a disposable repository with available branches, checked-out branches, tags, remote-tracking refs, and protected worktrees.
Request candidates from the primary worktree, a linked worktree, and their subdirectories.
Change repository state through Git and verify that the next completion request reflects that change.

**Acceptance Scenarios**:

1. **Given** an existing local branch not checked out elsewhere, **When** I complete the target of `ww create`, **Then** that branch is available.
   Checked-out local branches are absent. Completion does not prevent me from typing a new branch name.
2. **Given** `ww create topic --from `, **When** I request completion, **Then** locally available branches, remote-tracking refs, and commit-resolving tags are available.
   `HEAD` is available when it resolves to a commit. No network fetch occurs.
3. **Given** `--from` is already supplied, **When** I complete the creation target, **Then** existing branch names are not suggested as new targets.
4. **Given** registered named worktrees, **When** I complete `ww path `, **Then** unambiguous local branch selectors are available.
   Ordinary branches without a registered worktree and detached worktrees are absent.
5. **Given** primary, current, locked, missing, prunable, and ambiguously selected worktrees, **When** I complete `ww remove `, **Then** those protected selectors are absent.
   An unambiguous secondary worktree remains eligible even when local contents would require `--force` at execution time.
6. **Given** a newly created, renamed, or removed branch or worktree, **When** I request completion again, **Then** suggestions reflect current local Git state.
7. **Given** a linked worktree or a subdirectory within one, **When** I request repository-aware completion, **Then** suggestions use that repository and invoking worktree context.
8. **Given** branch names containing slashes, Unicode, quotes, or shell metacharacters allowed by Git, **When** I accept a suggestion, **Then** it becomes one literal argument.
   No part of the branch name executes as shell code.
9. **Given** no repository, an unborn repository, unavailable Git, or an unreadable registration, **When** I request repository-aware completion, **Then** unavailable candidates are omitted quietly.
   Static command and option completion remains usable.

### Edge Cases

- Completion follows the shell's native cursor context, including empty words and partial names.
  Fish can complete the current token as a whole and omit later arguments from that context.
- Incomplete quoting or malformed partial input must not execute commands or corrupt the current command line.
- Repeated options and conflicting scope flags in the shell-provided context are not advertised as valid choices.
  Unsupported option spellings are never advertised.
- A local branch and tag can share a short name. Ref suggestions must offer an unambiguous spelling when necessary.
- Remote-tracking refs are local information only. Completion does not fetch, authenticate, or contact a remote service.
- Repository paths can contain spaces. Suggestions remain valid without treating path text as commands.
- Existing configuration can be absent or malformed. Completion must not launch `config init` or fail because of unrelated creation settings.
- Completion of a new branch name can legitimately produce no candidates. Users can continue typing any valid new name.
- Worktrees can change between suggestion and execution. Existing commands retain all validation and safety checks.
- An executable can disappear after completion has been loaded. A completion request then produces no disruptive error or prompt.
- Detached worktrees have no branch selector and are not assigned invented names.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `ww` MUST provide completion for Bash, Zsh, and Fish.
- **FR-002**: `ww completions <shell>` MUST emit completion definitions for the explicitly selected supported shell, even outside a repository.
- **FR-003**: Successful generation MUST place only completion definitions on standard output and exit with status 0.
  Invalid invocation MUST exit with status 2, leave standard output empty, and report usage on standard error.
- **FR-004**: Documentation MUST explain session activation, persistent activation, and removal for each supported shell.
  It MUST state prerequisites and any shell initialization ordering requirements.
- **FR-005**: Generation and activation MUST NOT automatically edit shell startup files, install dependencies, or replace the `ww` command with an auto-navigation wrapper.
- **FR-006**: Completion MUST cover the public command surface in the table below, including the new `completions` command.
- **FR-007**: Suggestions MUST respect the current command, native cursor context, argument position, option-value context, and `--` marker.
  Prefix completion MUST work in a standard shell setup. Native shell matching behavior can offer additional matches.
- **FR-008**: Completion MUST NOT suggest duplicate options or conflicting initialization scopes already present in the context supplied by the shell.
  It MUST NOT suggest flags belonging only to other commands.
  Standalone `--help` and `--version` MUST NOT be advertised as subcommand options.
- **FR-009**: Creation target completion MUST suggest eligible existing local branches only when the shell-provided context does not contain `--from`.
  It MUST NOT invent new branch names or constrain manually entered new names.
- **FR-010**: `--from` completion MUST offer locally available commit-resolving branches, remote-tracking refs, tags, and `HEAD` where valid.
  Ambiguous short names MUST have an unambiguous selectable spelling. Arbitrary commit expressions remain manually usable.
- **FR-011**: Path completion MUST suggest unambiguous named worktree selectors from Git registration, including externally created worktrees.
  Removal completion MUST further omit primary, current, locked, missing, and prunable worktrees.
- **FR-012**: Repository-aware suggestions MUST reflect changes by the next completion request and use the invoking repository context.
- **FR-013**: Completion MUST preserve candidate names as literal single arguments across supported shells, including shell-special characters allowed in Git names.
- **FR-014**: Completion requests MUST NOT create or remove worktrees, change refs or the index, copy files, write configuration, change directories, or prompt for input.
  They MUST NOT execute project-configured commands or perform network operations.
- **FR-015**: Unavailable repository information MUST yield no corresponding dynamic candidates without terminal error noise.
  Static completion MUST remain available when repository discovery or unrelated configuration fails.
- **FR-016**: Repeated activation MUST NOT duplicate suggestions or alter completion behavior for unrelated commands.
- **FR-017**: Accepting a suggestion MUST only complete the command line. Command execution and all existing safety checks remain separate.
- **FR-018**: Help and user documentation MUST describe the supported shells and the limits of command and Git-aware completion.
  They MUST distinguish completion activation from shell auto-navigation and configuration initialization.

### Completion Coverage

| Position | Candidate meaning |
| --- | --- |
| `ww <cursor>` | `create`, `list`, `path`, `remove`, `config`, `completions` |
| `ww --<cursor>` | Standalone `--help` and `--version` |
| `ww create <cursor>` | Eligible existing local branch targets when `--from` is absent; new names remain free-form |
| Creation option position | `--from`, unless already supplied |
| Value of `--from` | Local commit-resolving refs and `HEAD`, independent of option ordering |
| `ww list` | No additional arguments or options |
| `ww path <cursor>` | Unambiguous named worktree selectors |
| `ww remove <cursor>` | Unambiguous removable worktree selectors, subject to execution-time checks |
| Removal option position | `--force`, unless already supplied |
| `ww config <cursor>` | `init`, `set` |
| Configuration initialization option position | `--global` or `--project`, excluding duplicates and conflicts |
| Configuration setter option position | `--global`, unless already supplied |
| Configuration setter key position | `cow` |
| Configuration setter value position | `true`, `false` |
| `ww completions <cursor>` | `bash`, `zsh`, `fish` |

### Key Entities

- **Completion definition**: Shell-specific output that enables suggestions for the installed `ww` command.
- **Completion context**: Current command words, cursor position, selected options, shell, and invoking directory.
- **Completion candidate**: A selectable command, option, fixed value, branch, or ref with literal argument meaning.
- **Repository selector**: A branch or ref that is meaningful for the requested operation under current Git state.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can enable completion in one fresh session of each of the three supported shells using only documented steps.
- **SC-002**: Every row in the completion coverage table passes its applicable acceptance checks in all three shells.
  No reference-only command or unsupported option appears as a `ww` feature.
- **SC-003**: In the disposable Git fixture, all expected eligible selectors are available and all specified ineligible selectors are absent.
  Each tested Git state change is visible on the next completion request.
- **SC-004**: Accepting every tested special-character candidate preserves the exact intended single argument and executes zero unintended commands.
- **SC-005**: Completion checks produce zero changes to files, refs, the index, worktree registrations, shell startup files, and user configuration.
- **SC-006**: Static completion remains usable outside Git and with malformed creation configuration.
  Missing dynamic information produces no interactive prompt or disruptive terminal error.
- **SC-007**: Persistent activation works in a fresh shell session. Repeated activation adds no duplicate suggestions and leaves unrelated command completion unchanged.

## Assumptions

- Bash, Zsh, and Fish are the initial supported shells. This follows the reference coverage while including the maintainer's current Zsh workflow.
- The target remains the maintainer's macOS environment. Supported shell versions and packaging details belong in planning, not this specification.
- `ww` is already installed and available on `PATH`, including the existing local Bun link installation.
- Users choose which completion definitions to load. This feature does not infer a shell, edit profiles automatically, or provide an installer command.
- Native shell completion behavior is preferred. Cross-shell visual presentation need not be identical, but candidate meaning must match for equivalent context.
- The maintainer approved native Fish limits during planning on 2026-09-21.
  Fish need not inspect arguments after the current token or override native token completion with custom key bindings.
- Completion assists typing. It does not guarantee success after repository state changes or detect conflicts hidden from the shell-provided context.
- Bash, Zsh, Fish, and Git are user-installed prerequisites. This feature does not install or upgrade them.
- PowerShell, Nushell, custom executable aliases, arbitrary commit-expression generation, remote fetching, and fuzzy-picker interfaces are outside scope.
- Lane-style directory-changing wrappers and broader Worktrunk shell integration are outside scope. Completion alone does not navigate the shell.
- No fixed latency target or benchmark system is requested. Completion must remain noninteractive and must not require network access.

### Reference Basis and Selective Adoption

Reference behavior informs this feature, not compatibility with either project's full command surface.
These are design references, not new runtime dependencies.

- **Lane**, revision `4235dd7289892b43f3ffb947558b94577aa7162b`: `refs/lane/crates/lane/src/cli.rs:1561-1652` shows Bash/Zsh/Fish completion and the Fish auto-navigation wrapper.
  Adopt shell coverage and contextual names. Do not adopt its combined auto-navigation wrapper or its lane-state vocabulary.
- **Worktrunk**, revision `a73730c9aff8f766ef9327e9b5928fb8d87473e4`: `refs/worktrunk/src/completion.rs:254-289,384-445` distinguishes branch and worktree candidates and returns no candidates when repository discovery fails.
  Adopt command-specific candidate meaning and quiet absence of repository information. Do not adopt reference-only commands, aliases, or remote workflows.

The cited source ranges support these bounded design choices. They do not establish that `ww` completion is implemented or validated yet.

## Comments

### 2026-09-21 — Native Fish context amendment

The planning session asked this interactive question:

> Fish’s native completion callback cannot inspect arguments after the current token. Should the specification accept that native limit?

The selected option was **Use native Fish behavior**.
The interactive tool returned: `User selected: Use native Fish behavior`.
The option retained all three shells and limited Fish's duplicate checks to its supplied context, without custom key bindings.

This decision amends FR-007/008/009 and the related cursor edge case.
It does not waive literal insertion safety, non-mutation, Git freshness, or runtime validation in all supported shells.

### Approved native Zsh behavior

The maintainer selected “keep it; make it simple” after reviewing native behavior versus widget interception.
The no-execution guarantee covers generated-candidate transport, insertion, and adapter processing.
Explicitly typed substitutions retain native shell behavior, including expansion by Zsh's default Tab widget before adapter dispatch.
Do not add a widget wrapper or change key bindings. Candidate literalness under FR-013 and SC-004 remains required.
