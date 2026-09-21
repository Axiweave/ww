# Issue tracker: Spec Kit

Specifications and implementation tasks for this repository use Spec Kit.

## Sources of truth

- Feature files: `specs/<feature>/spec.md`, `plan.md`, and `tasks.md`.
- Infrastructure and templates: `.specify/`.
- Resolve active paths with `.specify/scripts/bash/check-prerequisites.sh --paths-only --json`.
- Respect Spec Kit numbering and `SPECIFY_FEATURE_DIRECTORY`.

## Workflow

- Use `/speckit.specify` for specifications.
- Use `/speckit.plan` for plans.
- Use `/speckit.tasks` for implementation tasks.
- Use `/speckit.implement` for implementation.
- Publish local tickets by updating `tasks.md`.
- Preserve task IDs, checkboxes, phases, and dependencies.
- Never create `.sdd/` or separate ticket files.

## Triage and discussion

- Record feature triage as `Status: <role>` near the top of `spec.md`.
- Record task triage as an indented `Status: <role>` below its task.
- Append feature discussion under `## Comments` in `spec.md`.
- Append task discussion below its corresponding task.
- Checkboxes record completion, not triage.

## Wayfinder

- Use the feature-local `map.md`.
- Store child work as tasks in `tasks.md`.
- Record type, blockers, claimant, and answer below each task.
- Claim the first eligible unchecked task before work starts.
- On resolution, complete the task and append its decision to `map.md`.

GitHub issues and pull requests are external references. Local publication does not create external content.
