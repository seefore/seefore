# Connection
> Status: `trial` | Folder: `connections/` | Out of scope: `mode`, `initiator`, `ack_milestone`, `lock_scope`, profiles, evidence

One thing acting on another along one route (C4 Relationship); what it is used for is said by the flows on it. `from` is always the **actor** (never a passive `resource-*`); `from` and `to` may name the same record when copies communicate (e.g. P2P). A connection to a `resource-*` rolls up to its parent `store-*` in store-level views; a connection to a `store-*` leaves affected resources unspecified.

## Shape
- **Path:** `connections/<id>.yaml`
- **`id`:** `^connection-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars)
- **`from`:** existing `person-*`, `system-*`, `app-*`, `store-*`, or `component-*`
- **`to`:** existing `person-*`, `system-*`, `app-*`, `store-*`, `component-*`, or `resource-*`
- **`via`:** existing `system-*`, `app-*`, or `component-*` hops, ordered nearest to `from` first (never `person-*`, `store-*`, or `resource-*`)

```yaml
from: id              # required: actor
to: id                # required: target
via: id | list        # optional: ordered pass-through hop(s), nearest to `from` first
name: string          # optional: verb-first arrow label, single line, 1..100 chars
access: enum          # optional: read | write | read-write (only when `to` is store-* or resource-*)
technology: id | list # optional: existing tech-* record(s) (protocol/format carried)
data: id | list       # optional: existing data-* record(s) the connection accepts, either way. Omit for any. In format 3, [] allows none
description: string   # optional: 1..2000 chars
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `connection-id` | error | **WHERE** a file is in `connections/`, its `id` **MUST** match `^connection-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). | Rename to `connection-<name>.yaml`. |
| `connection-ends` | error | **IF** `from` or `to` is missing, unknown, or outside its allowed end kinds (see Shape), **REJECT**. | Set `from` to an active actor and `to` to a valid target id. |
| `connection-via` | error | **WHERE** `via` is present, **IF** any hop is unknown, repeated, or not `system-*`, `app-*`, or `component-*`, **REJECT**. | Use unique existing `system-*`, `app-*`, or `component-*` ids (never stores/resources). |
| `connection-via-end` | warn | **IF** any hop in `via` equals `from` or `to`, **WARN**. | Remove the endpoint from `via`. |
| `connection-access` | error | **IF** `access` is present and not in `read \| write \| read-write`, or `to` is neither `store-*` nor `resource-*`, **REJECT**. | Use `read`, `write`, or `read-write` only when `to` is a Store or Resource. |
| `connection-data` | error | **WHERE** `data` is present, **IF** an item is not an existing `data-*` record, **REJECT**. | List existing Data, or leave `data` out. |
| `connection-dup` | warn | **IF** two connections match on `from`, `to`, `name`, `access`, ordered `via`, `technology` set, and `data` set (scalar `id` ≡ `[id]`, absence differs from `[]`), **WARN**. | Remove duplicate or distinguish by route, name, access, technology, or data. |

## Golden Cases
| Input | Expected |
| :--- | :--- |
| `connection-direct` (`app-node → app-node`, `name: Sync`) + `connection-relayed` (`app-node → app-node`, `via: app-relay`, `name: Sync`) | `PASS` (distinct routes) |
| `via: [system-cdn, app-lb]` vs. `via: [app-lb, system-cdn]` (same ends & name) | `PASS` (route order differs) |
| `via: app-relay`, `technology: [tech-tls, tech-bep]` vs. `via: [app-relay]`, `technology: [tech-bep, tech-tls]` | `WARN: connection-dup` |
| `app-gateway → app-engine` with `data: data-card`, beside the same with `data: data-voucher`, or with no `data` | `PASS` (they accept different Data) |
| `app-gateway → app-engine` with `data: data-card`, beside the same with `data: [data-card]` | `WARN: connection-dup` |
| `connection-ch-consumes` (`store-clickhouse → resource-topic-attempts`, `access: read`) | `PASS` |
| `connection-passive-actor` (`from: resource-topic-attempts`, `to: resource-ch-attempts`) | `ERROR: connection-ends` |
| `connection-tech-target` (`from: app-api`, `to: tech-http`, where `tech-http` exists) | `ERROR: connection-ends` |
| `connection-via-store` (`from: app-api`, `to: app-worker`, `via: store-kafka`) | `ERROR: connection-via` |
| `connection-via-self` (`from: app-shop`, `to: app-api`, `via: app-api`) | `WARN: connection-via-end` |
| `connection-bad-access` (`from: app-api`, `to: app-worker`, `access: write`) | `ERROR: connection-access` |
| `connection-engine-vouchers` (`app-engine → resource-vouchers`, `access: read-write`, `data: data-voucher`) | `PASS` |
| `data: [data-voucher, flow-lock-voucher]` or `data: data-no-such` | `ERROR: connection-data` |
