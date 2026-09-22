# Research: Shell Completion

**Date**: 2026-09-21
**Scope**: Resolve implementation choices for [spec.md](spec.md), without implementing application code.

Facts below come from current repository source, first-party documentation, or explicitly identified planning probes.
Proposed compatibility floors are design choices, not claims of completed end-to-end validation.

## Runtime and module placement

**Decision**: Retain Bun, TypeScript, and existing dependencies. Add one completion module and no completion library.

**Rationale**: `package.json:7-29` already defines the Bun executable and test tools.
`src/cli.ts:55-157` separates argument validation, configuration commands, and repository operations.
Generation can return before discovery. A private query can dispatch before strict execution parsing.

`src/git.ts:17-75` already owns argv-based Git execution, environment sanitization, and NUL-delimited worktree discovery.
`src/worktree.ts:10-16,151-195` defines selector ambiguity and protected removal targets.
Completion can reuse those data meanings without invoking mutation functions or content scans.

**Alternatives considered**: A CLI framework would replace more code than this feature requires.
Parsing `ww list` would couple completion to presentation and lose registration detail.
Three separate Git selectors would duplicate safety policy.

## Shell baselines

| Shell | Selected implementation baseline | Local observation |
| --- | --- | --- |
| Bash | 5.3 or newer | Homebrew Bash reports `5.3.15(1)-release` |
| Zsh | 5.9 or newer | `/bin/zsh --version` reports `zsh 5.9` |
| Fish | 4.1 or newer | `which bash zsh fish` found no Fish executable on the current PATH |

System `/bin/bash` reports `3.2.57(1)-release`. It is not included in this feature's selected Bash baseline.
The README must identify the Homebrew Bash requirement rather than imply support for every macOS Bash installation.
Fish compatibility still requires actual runtime validation after installation. No Fish runtime probe passed during planning.

**Decision**: Select conservative shell baselines instead of adding compatibility branches for untested older versions.
Bash 5.3 improves empty completion words before later arguments. Fish 4.1 provides the inspected raw-token facilities.

**Sources**: Installed Bash 5.3.15 manual and `CHANGES` under `/opt/homebrew/Cellar/bash/5.3.15/`;
[Fish 4.1 release notes](https://fishshell.com/docs/current/relnotes.html#fish-4-1-0-released-september-27-2025);
[Fish 4.1 read](https://fishshell.com/docs/4.1/cmds/read.html).

## Candidate transport

**Decision**: Use `ww __complete <cursor-index> -- <words...>` with literal argv and raw candidate lines.
Keep candidate meaning in TypeScript. Keep native token extraction, matching, and insertion in each shell adapter.

**Rationale**: Shell adapters can pass empty words as array elements without serializing a command string.
Git ref names cannot contain line feed or tab characters. Candidate descriptions and filesystem paths are unnecessary here.
The private query returns whole-token candidates, including `--from=` when completing an inline value.

**Alternatives considered**: JSON would require decoding support in every shell.
Shell-source output would create an unnecessary evaluation risk.
Human-readable tables would require fragile parsing.

**Observed probe**: Git rejected ref names containing line feed or tab.
The query protocol and malformed-request behavior are specified in [contracts/cli.md](contracts/cli.md).

## Bash adapter and literal insertion

**Decision**: Register one completion function without filename fallback.
Read candidate lines literally, filter prefixes explicitly, and encode replacements for the active quote context.
Use `-o noquote` with explicit encoding rather than relying on `-o fullquote`.

Bash's `COMP_WORDS` follows `COMP_WORDBREAKS`, not argv boundaries.
Reconstruct adjacent fragments against `COMP_LINE`, preserving real whitespace boundaries, before quote removal and cursor-index mapping.
This distinguishes `--from=main` from `--from = main` and preserves literal equals signs in branch names.
Do not alter global `COMP_WORDBREAKS` or require external bash-completion helpers.

A small non-expanding lexical scan belongs to the Bash adapter's normalization code.
It tracks quote state and source spans. It never executes substitutions or expands candidate text.
Preserve Unicode indexing under the native locale. Do not reinterpret the Bash cursor index as a byte offset.

For an unquoted replacement, use Bash `printf %q`.
Inside double quotes, escape backslash, dollar sign, backtick, and double quote for that context.
Inside single quotes, encode a literal single quote by closing, escaping, and reopening the quote.
Strip only the exact insertion prefix already retained by Readline.
Handle a retained matching token suffix before encoding, without changing global Readline options.
Malformed input can produce no candidates rather than alter the command line.

**Observed terminal probes on Bash 5.3.15**:

| Method | Input candidate | Recorded argument |
| --- | --- | --- |
| Raw candidate with `fullquote` | `feature/$(_probe_hit)` | `feature/INJECTION_HIT` — unsafe expansion |
| Unquoted `%q` with `noquote` | `feature/$(_probe_hit)` | Exact literal `feature/$(_probe_hit)` |
| Double-quote context encoding | `feature/$(_probe_hit)` | Exact literal `feature/$(_probe_hit)` |
| Single-quote context encoding | `feature/quo'te$(_probe_hit)` | Exact literal `feature/quo'te$(_probe_hit)` |

The sentinel function only printed text inside an isolated shell. It performed no filesystem or repository operation.
Git separately accepted `refs/heads/feature/$(_probe_hit)` as a valid ref name.
These probes establish the encoding choice, not the complete adapter or all cursor cases.

**Alternatives rejected**: `fullquote` failed the actual literal-insertion probe.
`filenames` also changes directory slash and trailing-space behavior.
`compgen -W` interprets a word list rather than treating every candidate as inert data.
Changing global word breaks or Readline settings could affect unrelated commands.

**Sources**: Installed Bash manual, lines 5885–5919, 9188–9199, 10325–10343, and 10510–10524;
[Bash 5.3 manual source](https://cgit.git.savannah.gnu.org/cgit/bash.git/plain/doc/bashref.texi?h=bash-5.3);
[Bash completion context source](https://cgit.git.savannah.gnu.org/cgit/bash.git/plain/pcomplete.c).

## Zsh adapter

**Decision**: Register with `compdef`, use native `words`/`CURRENT` and matching context, and pass raw candidates to `compadd`.
Use the non-evaluating `(Q)` quote-removal flag when normalizing words.
Do not use `(e)`, disable `compadd` quoting, or place candidate data in unquoted insertion-prefix arguments.

Zsh's `PREFIX`/`SUFFIX` reflect its native completion mode.
With `COMPLETE_IN_WORD` unset, the matching prefix can be the whole current word.
Recover the actual cursor prefix by applying native `(z)` tokenization and `(Q)` quote removal to `LBUFFER`.
Verify that this prefix belongs to the normalized current word before rebasing command-local `PREFIX` and `SUFFIX`.
This preserves cursor-aware completion without changing global options or key bindings.
Later words remain available in the native words array.

**Observed terminal probe on Zsh 5.9**: Raw `compadd` insertion preserved `feature/$(_probe_hit)` as one literal argument.
The sentinel did not execute after acceptance.
The probe initialized completion with `compinit -D -i`, without a completion dump or insecure-path prompt.
Generated definitions must not run `compinit` themselves.

**Observed middle-token probes**: The adapter rebased `feature/av|able --force` to prefix `feature/av` and suffix `able`.
Acceptance produced exactly `feature/available` and a separate unchanged `--force` argument.
The same probe passed inside a closed double-quoted token, with the cursor inside that token.
The callback still saw the later `--force`. Neither probe required `COMPLETE_IN_WORD` or a custom key binding.
The vertical bar above marks the cursor and was not part of the input.

**Alternatives rejected**: Bash-style pre-escaping can double-escape Zsh candidates.
A global `COMPLETE_IN_WORD` change would override user preferences.

**Sources**: [Zsh completion parameters and compadd](https://zsh.sourceforge.io/Doc/Release/Completion-Widgets.html);
[Zsh quote-removal flags](https://zsh.sourceforge.io/Doc/Release/Expansion.html);
[Zsh completion initialization](https://zsh.sourceforge.io/Doc/Release/Completion-System.html).

## Fish adapter and approved context limit

**Decision**: Use ordinary native Fish completion, without custom key bindings or full-buffer interception.
The maintainer explicitly selected **Use native Fish behavior** in the interactive planning question.
The exact question and selection are recorded in [the specification amendment](spec.md#comments).

**Rationale**: Fish supplies a transient command line through the current token's end.
An ordinary provider cannot inspect later arguments or recover the original middle-token cursor from that transient buffer.
FR-007/008/009 now limit those checks to native shell-provided context.
This is an approved scope amendment, not an implementation claim.

Register one namespaced provider with unconditional filename suppression.
Replace only `ww` completion registration when loading definitions again.
Normalize native-visible words without evaluation, preserving list elements and an explicit empty current word.
Use non-expanding tokenization, not `commandline --tokens-expanded`, which can expand variables and wildcards.
Return raw lines through the provider. Fish owns matching and insertion escaping.
For the generic provider, inline option candidates retain the complete `--from=` prefix.

Check command availability and suppress missing-executable diagnostics.
Do not make filename suppression conditional on availability, because that can restore unrelated filename suggestions.
Use native autoload storage for optional user-controlled persistence.

**Alternatives rejected**: A custom key-binding interception path adds behavior outside ordinary command completion.
Reconstructing missing text from a truncated callback is not possible through the chosen native interface.
Dropping Fish was unnecessary after the maintainer approved its native context limits.

**Evidence**: Source and documentation only. No local Fish terminal or `complete -C` result is claimed.
Main directly inspected Fish 4.9.3 `src/builtins/commandline.rs`, which selects the transient buffer and sets its cursor to that buffer's length.

**Sources**:

- [Fish reader completion input](https://github.com/fish-shell/fish-shell/blob/4.9.3/src/reader/reader.rs#L7004-L7010)
- [Fish provider transient context](https://github.com/fish-shell/fish-shell/blob/4.9.3/src/complete.rs#L2096-L2107)
- [Fish commandline transient buffer](https://github.com/fish-shell/fish-shell/blob/4.9.3/src/builtins/commandline.rs#L691-L727)
- [Fish read tokenization](https://fishshell.com/docs/4.1/cmds/read.html)
- [Fish completion interface](https://fishshell.com/docs/current/cmds/complete.html)
- [Fish completion autoload](https://fishshell.com/docs/current/completions.html#where-to-put-completions)

## Git eligibility and offline behavior

**Decision**: Reuse repository discovery and query refs only for dynamic slots.
Use `--no-lazy-fetch`, `--no-optional-locks`, and strict ambiguous-ref shortening for object-inspecting completion queries.

**Observed disposable-repository probe on Git 2.50.1**:

- A branch and tag named `shared` produce `heads/shared` and `tags/shared` under strict short-name formatting.
- An annotated tag pointing to another annotated tag produces peeled object type `commit`.
- A lightweight blob tag retains object type `blob` and can be omitted.
- Names containing dollar signs, equals signs, quotes, semicolons, slashes, and Unicode survive formatted enumeration.
- The installed Git accepts both offline flags in the proposed ref query.

Creation targets use literal local branch names, not source-ref short names.
Path selectors require unique named registrations.
Removal selectors omit the same protected registration states checked at `src/worktree.ts:151-155`.
Do not perform dirtiness scans. Existing removal execution still enforces content safety and `--force`.

**Alternatives rejected**: A completion cache could hide the next Git change.
Fetching would violate the offline requirement.
Calling mutation functions as eligibility probes would violate non-mutation.
A custom ref-abbreviation algorithm duplicates Git's existing behavior.

**Sources**: [Git ref formatting](https://git-scm.com/docs/git-for-each-ref);
[Git offline and optional-lock controls](https://git-scm.com/docs/git).
A missing-object partial-clone check remains required during implementation. The planning probe did not exercise a real partial clone.

## Reference adoption and rejects

The pinned Lane and Worktrunk citations in [spec.md](spec.md#reference-basis-and-selective-adoption) remain the design provenance.
Lane's citation now includes `cli.rs:1610-1625`, which directly contains the rejected Fish auto-navigation wrapper.
Adopt shell coverage, contextual names, and quiet unavailable repository information.
Reject auto-navigation, reference-only commands, lane-state vocabulary, remote workflows, and feature-parity goals.

## Planning validation status

Git query and Bash/Zsh encoding probes passed for the cases reported above.
The unsafe Bash `fullquote` approach was rejected after its probe failed.
All probe shells stopped, and the disposable Git fixture was removed.
No application implementation, shell profile, package dependency, or user repository state changed.

Fish runtime validation and the complete native insertion matrix remain implementation acceptance work.
There is no unresolved product-scope question after the recorded Fish amendment.
