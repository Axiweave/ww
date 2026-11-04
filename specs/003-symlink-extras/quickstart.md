# Quickstart Validation: Symbolic-Link Extras

Use only a disposable repository. Behavior details are in [contracts/config-and-output.md](contracts/config-and-output.md) and [data-model.md](data-model.md).

## Setup

```sh
lab=$(cd "$(mktemp -d)" && pwd -P); export XDG_CONFIG_HOME=$lab/xdg   # canonical: links hold resolved paths
git init -q -b main $lab/p && cd $lab/p
git commit -q --allow-empty -m init
cat > ww.toml <<EOF
worktree-path = "$lab/wt/{{ branch }}"

[copy]
symlink = [".omp/AGENTS.md", "notes/", "rel", "dangling", "gone"]
EOF
mkdir -p .omp notes && echo shared > .omp/AGENTS.md && echo n > notes/a
ln -s .omp/AGENTS.md rel     # relative link in the primary worktree
ln -s missing dangling       # dangling link in the primary worktree
```

## Scenarios

1. **File and directory links (US1, US2)**: Run `bun <repo>/src/cli.ts create a`.
   - Expected: `wt/a/.omp/AGENTS.md` and `wt/a/notes` are links to absolute paths in `$lab/p`.
   - Expected: stderr shows `Linked:` for both paths. Stdout is only the destination path.
2. **Shared edits (SC-002)**: Run `echo edit >> wt/a/.omp/AGENTS.md`. Expected: `$lab/p/.omp/AGENTS.md` ends with `edit`.
3. **Missing, dangling, and relative entries (FR-006, FR-016, FR-017, SC-006)**: Check `wt/a` from scenario 1.
   - Expected: `gone` does not exist, and stderr has no line for it.
   - Expected: `dangling` does not exist, and stderr shows `Skipped dangling link: dangling`.
   - Expected: `readlink wt/a/rel` prints `$lab/p/.omp/AGENTS.md` as an absolute path.
4. **Removal (FR-020, SC-005)**: Create branch `b`, then run `remove b` without `--force`. Expected: refusal that names a link.
   - Run `remove b --force`. Expected: the primary files stay byte-identical (`cmp` against a saved copy).
5. **Creation from a linked worktree (SC-007)**: Run `create c` from `wt/a`, then `remove a --force` from `$lab/p`. Expected: `wt/c/.omp/AGENTS.md` still resolves to `$lab/p/.omp/AGENTS.md`.
6. **Directory with tracked content (FR-007, FR-018)**: Commit `notes/tracked`, then create branch `d`.
   - Expected: `wt/d/notes` is a real directory, and `wt/d/notes/a` is a copy.
   - Expected: stderr shows `Not linked, contains tracked paths: notes`.
7. **Rollback (FR-012)**: Force a later copy failure, for example an unsupported FIFO extra. Expected: creation fails, `wt/<branch>` is gone, and primary targets do not change.
8. **Different commits (FR-007)**: Start from a fresh setup, because scenario 6 commits `notes/` on `main`. Run `git worktree add $lab/L -b with-notes`, then `cp $lab/p/ww.toml $lab/L/`, because `git worktree add` does not copy untracked files. Commit `notes/x` in `$lab/L`, and add an untracked `$lab/L/notes/y`. From `$lab/L`, run `create e --from main`.
   - Expected: creation succeeds, `wt/e/notes` links to `$lab/p/notes`, and `notes/y` is not in `wt/e`.
9. **Link failure (FR-021)**: Add a `post-checkout` hook that writes `.omp/AGENTS.md`, then create branch `f`.
   - Expected: exit status 1 with `Cannot link .omp/AGENTS.md`. `$lab/p/.omp/AGENTS.md` does not change, and no copy replaces the link.

## Automated checks

- `bun test ./test`: add one integration test per scenario group in `test/copy.test.ts` and one config merge test in `test/config.test.ts`.
- `bun run check`: lint, format, and type checks.
