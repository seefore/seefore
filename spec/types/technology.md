# Technology
> Status: `trial` | Folder: `technologies/` | Out of scope: version pins, deprecation lifecycle

A named language, runtime, framework, product, protocol, or format. Parts name what they are built with (`app`, `store`, `component`); `connection` names the protocol or format carried.

## Shape
- **Path:** `technologies/<id>.yaml`
- **`id`:** `^tech-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars)

```yaml
name: string          # required: single line, 1..100 chars
description: string   # optional: 1..2000 chars
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `tech-id` | error | **WHERE** a file is in `technologies/`, its `id` **MUST** match `^tech-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). | Rename to `tech-<name>.yaml`. |
| `tech-name` | error | **IF** `name` is missing on a Technology, **REJECT**. | Add `name: <string>`. |
| `tech-ref` | error | **WHERE** `technology` is present on an `app`, `store`, `component`, or `connection`, every value **MUST** reference an existing `tech-*` record (no duplicates). | Reference existing `tech-*` id(s) or create `technologies/tech-<name>.yaml`. |

## Golden Cases
| Input | Expected |
| :--- | :--- |
| `technologies/tech-rust.yaml` (`name: Rust`) | `PASS` |
| `apps/app-router.yaml` (`technology: [tech-rust, tech-actix]`) | `PASS` |
| `stores/store-pg.yaml` (`technology: tech-postgresql`) | `PASS` |
| `technologies/rust.yaml` (`name: Rust`) | `ERROR: tech-id` |
| `apps/app-router.yaml` (`technology: app-other`) | `ERROR: tech-ref` |
| `connections/connection-api-psp.yaml` (`technology: tech-missing`) | `ERROR: tech-ref` |
