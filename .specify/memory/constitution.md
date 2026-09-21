# ww Constitution

## Core Principles

### I. Personal Workflow First

`ww` MUST be a Git worktree tool shaped around the maintainer's own workflow and preferences.
Feature proposals MUST identify a concrete need in that workflow.
Compatibility with another tool's complete feature set MUST NOT be a goal by itself.
The maintainer decides which behaviors belong in `ww`.

This project exists to provide one tool that fits those preferences, not another general-purpose
platform or a feature-for-feature clone.

### II. One Coherent TypeScript Tool

The tool and its command name MUST be `ww`.
Application logic MUST be written in TypeScript.
Selected capabilities MUST form one consistent command surface with shared terminology and safety
rules, rather than expose unrelated reference-tool interfaces.
Git MUST remain the authority for branches and registered worktrees.
`ww` MUST use Git for Git operations instead of implementing its own version-control engine.

### III. Selective Adoption from References

Worktrunk, Lane, and Oh My Pi are reference projects, not specifications for `ww`.
Feature and architecture proposals MUST state which behavior they adopt and why it fits the
maintainer's needs.
Source-based claims MUST identify the reference path and revision studied.
A live local reference, including a symlink, MUST NOT be described as a pinned snapshot.

Copy-on-write is an intended capability to study and adopt where it benefits worktree creation.
Exact commands, runtime choices, and reference feature subsets MUST be defined in feature
specifications, not inferred from another project's implementation.

### IV. Safe Worktree and Copy-on-Write Operations

Operations MUST preserve user changes unless the user explicitly authorizes their loss.
Before removal or replacement, `ww` MUST check the state that the operation can destroy.
Failures MUST remain visible and MUST NOT be reported as successful completion.

Copy-on-write MUST preserve independent file contents after either worktree writes a copied file.
Hard links MUST NOT substitute for copy-on-write when writes can change the source worktree.
Each copy-on-write feature specification MUST define supported filesystem behavior, unsupported
filesystem behavior, and recovery from partial creation.
These rules protect data regardless of which reference supplies the implementation pattern.

### V. Minimum Proven Complexity

Implementation MUST use existing project code, standard APIs, or native capabilities before adding
custom infrastructure.
New abstractions and dependencies MUST solve a current, specified need.
Caches, plugin systems, configuration layers, and concurrency MUST NOT be added for hypothetical
future use.
Performance claims MUST include measurements from the relevant operation.
Correctness and data safety take precedence over a smaller diff or faster execution.

## Product and Technology Boundaries

- The product is a personal Git worktree tool named `ww`, implemented in TypeScript.
- Worktrunk supplies candidate workflow features. Lane and Oh My Pi supply candidate patterns,
  including copy-on-write behavior to investigate.
- A reference study informs a decision but does not authorize implementation or feature parity.
- The TypeScript runtime, packaging, supported platforms, and initial command set remain feature
  planning decisions. This constitution does not select them.
- Reference clones and local studies remain in ignored `refs/` and `ref-docs/` directories.
  Their contents MUST NOT enter repository history by accident.

## Development Workflow

1. Define a concrete workflow and acceptance criteria with `/speckit.specify`.
2. Record implementation choices and relevant reference evidence with `/speckit.plan`.
3. Generate implementation work in the feature's `tasks.md` with `/speckit.tasks`.
4. Implement the accepted tasks with `/speckit.implement`.
5. Verify the changed behavior before reporting completion.

Specifications, plans, and tasks MUST use the local Spec Kit tracker described in
`docs/agents/issue-tracker.md`.
Domain terminology MUST obey `docs/agents/domain.md`.
Verification MUST exercise the actual changed command or operation.
Worktree mutation and copy-on-write checks MUST use disposable repositories and verify that source
files and user changes remain intact.
Regression tests MUST defend observable behavior or a plausible safety failure, not implementation
structure alone.

## Governance

This constitution governs project specifications, plans, and implementation decisions.
Each plan and review MUST check compliance with its principles.
A conflict MUST be resolved through a documented amendment approved by the maintainer before the
conflicting behavior is adopted.

Amendments MUST explain the changed rule, its rationale, and any migration required.
Use semantic versioning: MAJOR for incompatible principle changes, MINOR for new principles or
materially expanded guidance, and PATCH for clarifications without changed obligations.
Record the amendment date with each change. Preserve the original ratification date.

**Version**: 1.0.0 | **Ratified**: 2026-09-21 | **Last Amended**: 2026-09-21
