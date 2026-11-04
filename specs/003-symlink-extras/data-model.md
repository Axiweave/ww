# Data Model: Symbolic-Link Extras

## EffectiveConfig (changed)

| Field | Type | Source | Rule |
| --- | --- | --- | --- |
| `symlink` | `string[]` | `copy.symlink` in the global file, then in the project file | Each entry passes `validatePattern`. Global entries come first. An empty project array does not clear global entries. Default `[]`. |

The other fields do not change.

## Entry decision (per visited path)

The visitor walks one root, which is the invoking worktree or the primary worktree. For each path, the first matching row decides:

| # | Condition | Invoking walk (copy role) | Primary walk (link role) |
| --- | --- | --- | --- |
| 1 | Unsafe path, `.git`, gitlink, destination alias, tracked path | Existing behavior | Existing behavior |
| 2 | Matches `copy.exclude` | Omit | Omit |
| 3 | Matches `copy.symlink`, `linkable` is **traverse** (R3) | Traverse if a directory, else omit. No report. | Report once, traverse |
| 4 | Matches `copy.symlink`, `linkable` is **link** | Omit (FR-019) | Link, or skip and report if dangling. Link errors fail creation (R3b). |
| 5 | Matches `copy.symlink`, `linkable` is **missing** | Omit (FR-016) | Nothing |
| 6 | Directory | Traverse | Traverse. Nested repositories are reported only inside a row-3 directory (R3a). |
| 7 | Other entry | Copy | Ignore |

`linkable(rel)` reads only the primary worktree and the new checkout, so both walks get the same result. When the invoking worktree is the primary worktree, one walk does both roles: row 4 links, row 7 copies, and row 6 reports every nested repository as before.

## Linked extra

| Attribute | Value |
| --- | --- |
| Path | `join(dest, rel)` |
| Link text | `join(repo.root, rel)` for a file or directory. `realpathSync(join(repo.root, rel))` for a symbolic link. |
| Ledger | `fingerprint(path)` after creation, so rollback can unlink it |
| Parents | Created by `ensureDirectory` only when a link is created |

## State transitions

```mermaid
stateDiagram-v2
  [*] --> Matched: pattern matches primary entry
  Matched --> Linked: target exists, no conflict
  Matched --> SkippedDangling: symbolic link does not resolve
  Matched --> Traversed: directory exception
  Linked --> RolledBack: later creation failure
  Linked --> Removed: ww remove --force
  SkippedDangling --> [*]
  Traversed --> [*]
  RolledBack --> [*]
  Removed --> [*]
```

In the RolledBack and Removed states, the link is gone and its target does not change.
