# Contract: `copy.symlink` Configuration and Creation Output

## Configuration

```toml
[copy]
exclude = []
symlink = [".omp/AGENTS.md", "notes/"]
```

| Key | Type | Merge | Validation |
| --- | --- | --- | --- |
| `copy.symlink` | Array of strings | Global first, project second | Same as `copy.exclude`. A non-array or a non-string entry fails with `copy.symlink must be an array of strings in <file>`. |

An unsupported pattern in either key fails with `Unsupported copy pattern: <pattern>`. Unknown `copy.*` keys still print a warning. `symlink` is no longer unknown.

### Starter file (`ww config init`)

The `[copy]` table gains the following lines after `exclude = []`:

```toml
# Matching extras become symbolic links to the primary worktree instead of copies.
# Missing primary entries are skipped. Exclusions win. Examples: [".omp/AGENTS.md", "notes/"]
symlink = []
```

## `ww create` output

Stdout does not change: one line with the destination path.

Stderr gains these lines, one per path, in walk order:

| Line | When |
| --- | --- |
| `Linked: <rel>` | A link was created |
| `Skipped dangling link: <rel>` | The matched primary entry is a symbolic link that does not resolve |
| `Not linked, contains tracked paths: <rel>` | Matched directory with tracked paths in the primary or new checkout index. Printed once per directory. |
| `Not linked, contains a nested repository: <rel>` | Matched directory that contains a nested repository in the primary worktree. Printed once per directory. |
| `Skipped nested Git path: <rel>` | Existing line. When creation runs from a linked worktree, the primary walk prints it only inside a matched directory that it traverses. |

A pattern that matches no entry prints nothing.

A failed link creation exits with status 1 and the error `Cannot link <rel>: <error>`. The existing rollback runs, and no copy replaces the link. Other exit codes do not change.

## `ww remove`

No change. Links are untracked entries. Unforced removal lists them and refuses. Forced removal deletes the links, not their targets.

## `ww --help-agent`

The creation section gains this summary: "Extras that match copy.symlink become links to the primary worktree. They are not copied. Missing primary entries are skipped. See docs/config.md." The full description lives in `docs/config.md` (FR-015).
