# Domain Docs

Engineering skills use this repository's domain documentation during codebase exploration.

## Read before exploration

- Read root `CONTEXT.md` when it exists.
- Read relevant records in `docs/adr/` when they exist.
- Proceed silently when these files do not exist.

Create glossary or ADR files only when real terms or decisions need documentation.

## Layout

This repository uses a single-context layout:

```text
/
├── CONTEXT.md
├── docs/adr/
└── src/
```

Keep the glossary separate from Spec Kit specifications and `.specify/memory/constitution.md`.

## Vocabulary

Use terms as defined in `CONTEXT.md`. Do not replace defined terms with synonyms.

If a needed concept is absent, reconsider the new term or record the gap for `/domain-modeling`.

## ADR conflicts

Report output that conflicts with an existing ADR. Do not silently override the decision.
