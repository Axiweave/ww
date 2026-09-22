# Implementation Plan: Shell Completion

**Branch**: `main` (no feature branch created) | **Date**: 2026-09-21 | **Spec**: [spec.md](spec.md)

**Input**: `specs/002-shell-completion/spec.md`

The setup script reports feature identifier `002-shell-completion` in its `BRANCH` field.
The actual Git branch remains `main`. Planning does not create or switch a branch.

## Summary

Add `ww completions bash|zsh|fish` and one private, read-only candidate query.
Keep command and Git selection in TypeScript, with native shell adapters for token context and literal insertion.
Reuse Git discovery and registration parsing. Do not parse the human-readable output of `ww list`.

Provide session activation and user-controlled persistence without profile edits or a directory-changing wrapper.
This plan covers design only. Application changes and acceptance checks belong to implementation.

## Technical Context

**Language/Version**: Existing strict TypeScript, ES modules, Bun 1.4.0 minimum, and Node-compatible standard APIs.

**Primary Dependencies**: Existing package dependencies only. Add no CLI framework, completion library, or shell utility dependency.
The installed TOML parser remains unrelated to completion execution.

**Storage**: Git's existing refs and worktree registrations. No completion database, cache, or configuration keys.

**Testing**: Existing Bun test runner and disposable Git repositories. Native shell candidate queries and real terminal insertion checks.
Use one focused `test/completion.test.ts` file for observable completion behavior and safety regressions.

**Target Platform**: macOS. Git 2.50.1 and Bun 1.4.0 were inspected locally.
Select Bash 5.3+, Zsh 5.9+, and Fish 4.1+. System Bash 3.2 is outside the selected baseline.
Fish is not installed on the current PATH. Its runtime acceptance remains required during implementation.
Adapter-specific evidence is recorded in [research.md](research.md).

**Project Type**: Single-package CLI, retaining the existing `package.json` executable entry.

**Performance Goals**: No fixed latency target. Avoid Git discovery for static slots and avoid dirtiness scans during completion.
Use one ref enumeration when a slot requires refs. Do not introduce caches or concurrency without measurements.

**Constraints**: No candidate evaluation, network operations, lazy object fetches, mutation, prompts, automatic profile edits, or dependency installation.
Static completion must work outside Git and with malformed creation configuration.

**Scale/Scope**: Three shells and the current public CLI plus `completions`. No additional workflow commands, aliases, or platform expansion.

## Constitution Check

| Gate | Before research | After design |
| --- | --- | --- |
| Personal workflow first | Pass: repeated command and branch lookup is the identified need | Pass: no reference feature-parity goal |
| One coherent TypeScript tool | Pass: retain Bun and existing command vocabulary | Pass: one TypeScript selector with three native adapters |
| Selective reference adoption | Pass: pinned Lane and Worktrunk evidence exists | Pass: adopt contextual suggestions; reject auto-navigation and extra workflows |
| Safe worktree operations | Pass: completion must not mutate repository state | Pass: existing execution-time guards remain authoritative |
| Minimum proven complexity | Pass: native shell facilities and existing Git helpers suffice | Pass: one new module, no new dependency, cache, or daemon |

No constitutional exceptions are required.
The design does not alter copy-on-write behavior or weaken worktree removal checks.

## Project Structure

### Documentation (this feature)

```text
specs/002-shell-completion/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/cli.md
└── checklists/requirements.md
```

`tasks.md` is the next workflow artifact. `/speckit.plan` does not create it.

### Source Code (repository root)

Planned implementation changes, not files generated during planning:

```text
src/
├── cli.ts                 # Public generation and private query dispatch
└── completion.ts          # Candidate selection and bundled shell definitions

test/
└── completion.test.ts     # Observable CLI, Git, and native-shell checks

README.md                  # Activation, persistence, removal, and scope
```

Reuse `src/git.ts` for `discover`, `gitResult`, and the existing repository types.
Keep `src/config.ts`, `src/copy.ts`, and the worktree mutation paths unchanged.

**Structure Decision**: One completion module owns the behavior shared by three real adapters.
Do not create a command framework, provider hierarchy, shell-script package, or second worktree registry.
Move the existing command option allow-list into shared completion-module data and consume it from the CLI.
Add `completions` there. Keep specialized config validation in the existing CLI flow.

## Design

### Dispatch and errors

Recognize the exact private query command before the strict execution parser.
The private query never enters normal command dispatch, reads TOML, or creates an interactive terminal.
Malformed requests return an empty candidate set quietly.
Unavailable dynamic inputs remove only corresponding dynamic candidates. Applicable static candidates remain available without stderr.

The public generator uses normal usage validation and exits with status 2 for invalid syntax.
Valid generation prints only bundled definitions and returns before repository discovery.
Add the public command to help, but never advertise the private query as a workflow command.

### Context and shell adapters

Use the small request interface in [contracts/cli.md](contracts/cli.md).
Normalize literal words and cursor context without executing expansions or reparsing text with `eval`.
Retain option state, `--`, empty words, inline `--from=` values, and later arguments exposed by the native callback.
Fish exposes only context through the current token's end. Duplicate suppression covers that context, not hidden later arguments.
The maintainer explicitly approved native Fish behavior during planning. FR-007/008/009 record this scope.

Keep candidate meaning in TypeScript. Keep shell matching, quote handling, and insertion in the native adapters.
Return whole-token candidates. An adapter removes only an insertion prefix already retained by its shell.
Do not change global shell tokenization, install bindings, or register filename fallback.

Bash uses explicit quote-context encoding with `noquote`. Raw candidates with `fullquote` failed the planning safety probe.
Its adapter reconstructs word-break fragments without evaluation and removes retained insertion prefixes and suffix overlap before encoding.
Zsh uses native `(z)`/`(Q)` normalization of `LBUFFER` to rebase command-local `PREFIX`/`SUFFIX` before `compadd`.
Real ZLE probes preserved a middle-token suffix and a later argument, both unquoted and inside double quotes.

Activation replaces only `ww` completion registration and is repeatable.
Use Zsh's existing completion initialization rather than calling `compinit` inside generated definitions.
Persistent activation remains an explicit user action documented in the README.

### Git-aware selection

Use `discover()` only for dynamic slots. It already identifies the invoking linked worktree and parses NUL-delimited registrations.
Creation targets use local branch names and exclude every checked-out branch.
If `--from` is supplied anywhere in the parsed option context, do not offer existing branches as creation targets.

For source refs, call the existing argv-based Git helper with:

```text
--no-lazy-fetch --no-optional-locks -c core.warnAmbiguousRefs=true
for-each-ref
--format=%(refname)%00%(refname:short)%00%(objecttype)%00%(*objecttype)
refs/heads/ refs/remotes/ refs/tags/
```

Keep refs whose object type or peeled object type is `commit`.
Git's strict short names resolve branch/tag collisions without a custom abbreviation algorithm.
Use the full branch suffix for creation targets, not the shortened source-ref spelling.
Check `HEAD^{commit}` with the same offline flags before adding `HEAD` as a source candidate.

Path candidates require exactly one matching named registration.
Removal candidates additionally exclude primary, current, locked, prunable, and missing worktrees.
Do not run `git status`, traverse contents, or call `removeWorktree` to classify a candidate.
Existing execution-time checks still reject unsafe operations after completion.

The inspected discovery commands read metadata only. Object-inspecting queries explicitly disable lazy fetches and optional locks.
A failed dynamic query yields no corresponding candidates. It does not disable unrelated static suggestions.

## Verification Strategy

Use [quickstart.md](quickstart.md) for executable acceptance steps.
The implementation must exercise actual shell insertion, not just compare generated script text.

| Coverage | Proof |
| --- | --- |
| FR-001–FR-005, FR-016, FR-018 | Generation status/output checks, all three shell sessions, repeat activation, persistence/removal |
| FR-006–FR-008 | Current command matrix, option values, duplicate/conflicting flags, cursor movement, and `--` |
| FR-009–FR-012 | Disposable refs/registrations, linked worktree context, tags, ambiguity, and next-request freshness |
| FR-013, FR-017 | Native insertion into argv recorder, special characters, no unintended execution |
| FR-014–FR-015 | State snapshots, unavailable Git/ww, malformed configuration, and partial-clone offline checks |

Keep regression tests for incorrect candidate eligibility, quoting, parsing transitions, and accidental dispatch or mutation.
Do not pin help wording, generated script text, function names, or import structure.
Run the existing checks and suite once after implementation, alongside the targeted shell checks.
A missing shell prevents a complete three-shell acceptance claim.

## Planning Evidence and Handoff

The Lane citation now includes the Fish auto-navigation wrapper at `cli.rs:1610-1625`.
Git probes confirmed strict ambiguous-name handling, nested tag peeling, non-commit tag distinction, and safe line delimiters.
Shell research and limits are recorded in [research.md](research.md).
No application code was changed or claimed to work during planning.

Next workflow: `/speckit.tasks` for this feature.
