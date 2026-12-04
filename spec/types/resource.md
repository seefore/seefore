# Resource
> Status: `trial` | Folder: `resources/` | Out of scope: `owner`, `sensitivity`, `sharding`, `ttl`, `lock_scope`, profiles

A named table, topic, stream, queue, keyspace, lock, blob group, or search index inside a Store. Expose one only where ownership, access policy, or queue/barrier/lock state matters.

- **Kind tie-breaker:** Classify by the **storage interface the actor uses**, not the domain role (e.g. a SQL table queried by status/time as a work queue is `table`, with its queue role noted in `description` or the connection; dedicated lease/mutex keys are `lock`; `index` is for named search indexes inside a `search` store, never SQL indexes).
- **Parent containment:** Connecting to a `resource-*` implies a connection to its parent `store-*` in store-level views (draw the precise edge once). Connecting only to a parent `store-*` leaves affected resources **unspecified** (never implies access to all or none).

## Shape
- **Path:** `resources/<id>.yaml`
- **`id`:** `^resource-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars)

```yaml
name: string          # required: single line, 1..100 chars
in: id                # required: existing store-* record
kind: enum            # required: table | topic | stream | queue | keyspace | lock | blob | index
description: string   # optional: 1..2000 chars
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `resource-id` | error | **WHERE** a file is in `resources/`, its `id` **MUST** match `^resource-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). | Rename to `resource-<name>.yaml`. |
| `resource-name` | error | **IF** `name` is missing on a Resource, **REJECT**. | Add `name: <string>`. |
| `resource-in` | error | **IF** `in` is missing or does not reference an existing `store-*` record, **REJECT**. | Set `in` to an existing `store-*` id. |
| `resource-kind` | error | **IF** `kind` is missing or not in `table \| topic \| stream \| queue \| keyspace \| lock \| blob \| index`, **REJECT**. | Use one of the allowed resource kinds. |
| `resource-index` | error | **WHERE** `kind` is `index`, its parent `in` **MUST** be a Store with `kind: search`. | Place search indexes in a `search` store, or leave SQL indexes inside the `database` store. |

## Golden Cases
| Input | Expected |
| :--- | :--- |
| `resources/resource-process-tracker.yaml` (`name: Process Tracker`, `in: store-pg`, `kind: table`, `description: Polled by scheduler as a work queue.`) | `PASS` |
| `resources/resource-api-lock.yaml` (`name: API Payment Lock`, `in: store-redis`, `kind: lock`) | `PASS` |
| `resources/resource-products-index.yaml` (`name: Products Index`, `in: store-search`, `kind: index`) | `PASS` |
| `resources/resource-sql-idx.yaml` (`name: Orders Created Index`, `in: store-pg`, `kind: index`) | `ERROR: resource-index` |
| `resources/payment-attempt.yaml` (`name: Payment Attempt`, `in: store-pg`, `kind: table`) | `ERROR: resource-id` |
| `resources/resource-orders.yaml` (`name: Orders`, `in: system-shop`, `kind: table`) | `ERROR: resource-in` |
| `resources/resource-events.yaml` (`name: Events`, `in: store-kafka`, `kind: broker`) | `ERROR: resource-kind` |
