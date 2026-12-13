# Store
> Status: `trial` | Folder: `stores/` | Out of scope: `owner`, `sensitivity`, durability/evictability, profiles

Addressable data or messaging persistence inside a System or private to one App (C4 Container).

- **`search` vs. `database`:** Use `search` when callers address a dedicated document query/ranking endpoint (e.g. OpenSearch); SQL databases with full-text search or metadata tables (e.g. Syncthing's File Index) stay `database`.
- **`kv` (no `cache` kind):** Use `kv` for key-value and in-memory stores (e.g. Redis, Memcached); state miss-reload or flush behavior in `description` or on child `resources/` so rebuildable caches are not conflated with un-flushed write buffers.

## Shape
- **Path:** `stores/<id>.yaml`
- **`id`:** `^store-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars)

```yaml
name: string          # required: single line, 1..100 chars
in: id                # required: existing system-*, app-* or group-*
kind: enum            # required: database | kv | broker | files | search
technology: id | list # optional: existing tech-* record(s)
description: string   # optional: 1..2000 chars
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `store-id` | error | **WHERE** a file is in `stores/`, its `id` **MUST** match `^store-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). | Rename to `store-<name>.yaml`. |
| `store-name` | error | **IF** `name` is missing on a Store, **REJECT**. | Add `name: <string>`. |
| `store-in` | error | **IF** `in` is missing or does not reference an existing system, app or group, **REJECT**. | Name a system, an app or a group of either. |
| `store-kind` | error | **IF** `kind` is missing or not in `database \| kv \| broker \| files \| search`, **REJECT**. | Use one of the allowed store kinds. |

## Golden Cases
| Input | Expected |
| :--- | :--- |
| Store in a group under a system or an app | `PASS` |
| Store in `group-absent` | `ERROR: store-in` |
| `stores/store-orders.yaml` (`name: Orders DB`, `in: system-shop`, `kind: database`) | `PASS` |
| `stores/store-file-index.yaml` (`name: File Index`, `in: app-syncthing`, `kind: database`) | `PASS` |
| `stores/store-catalog-cache.yaml` (`name: Catalog Cache`, `in: system-shop`, `kind: kv`, `description: Reloads from PostgreSQL on miss.`) | `PASS` |
| `stores/store-search.yaml` (`name: Product Search`, `in: system-shop`, `kind: search`) | `PASS` |
| `stores/orders.yaml` (`name: Orders DB`, `in: system-shop`, `kind: database`) | `ERROR: store-id` |
| `stores/store-db.yaml` (`name: DB`, `in: store-other`, `kind: database`) | `ERROR: store-in` |
| `stores/store-redis.yaml` (`name: Cache`, `in: system-shop`, `kind: cache`) | `ERROR: store-kind` |
| `stores/store-search.yaml` (`name: Search`, `in: system-shop`, `kind: index`) | `ERROR: store-kind` |
