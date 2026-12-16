# Rule of place
> Status: `trial` | Folder: `rules/` | Out of scope: a thing carried inside another or as a copy, a state that changes after arrival

A rule about where a thing may be, and in what state: "X is at P only in state S", or "X is never at P".

| `at` is | X arrives when a flow | Judged |
| :--- | :--- | :--- |
| a group, an app, a component or a system | `send`s X on a connection that ends in it | when the step is entered |
| the same | `read`s X, and the flow's own part is in it | after an `ok` |
| a store or a resource | `create`s or `update`s X on a connection that ends in it | after an `ok`: the state as stored |
| the same, with `by` | `read`s or `delete`s X there | at an `ok`, before its `set`: the state as it was stored |
| a connection | acts on it with X, except an immediate reply | when the step is entered |
| connection or caller | inline reply with X | after the chosen `ok` or `ok-*` and its `set` |
| connection or recorded sending host | explicit reply with X | at entry, even on a truncated stream |

- **A thing is at a place when it is the place or is in it** (`01-base.md`, Inside). A flow at a component in several apps is in the component and the group and app of the active placement; one that no step names may act in any of them. A flow at someone outside is looked at as any other: what it sends arrives where its connection ends.
- **`outside` is the opposite of `at`:** every place of that kind that is not named, nor inside one. A store added later is outside from the start.
- **`must` is an allow-list.** `unset`, and a tag added later, are not allowed until listed.
- **A rule with `never` needs no journey.** Each flow alone breaks it. With no `by`, so does a connection that accepts X, or lists no `data` and so accepts any, and can bring it into the place: one that ends at a part there or starts at one (X can come back that way), or one that can write into a store there. A declared reply counts under `by: reply` alone when filtering by verb. With `by`, only flows are judged: a connection does not say which verb is used on it.

- **A group is a part.** It may share a list with apps and systems. With `never` and no `by`, check both connection ends even for a read from a grouped store. To check a write as stored, name the store or resource.

On a complete walk, `unseenTargets` lists explicit `at` targets with no matching operation for `must`. This is coverage information and leaves the verdict unchanged.

## Shape
```yaml
kind: place
data: id | list     # optional: the data-* the rule is about; left out, anything that arrives
at: id | list       # the place: app-*, system-*, group-*, component-*, store-*, resource-* or connection-*; never a person-*, as nothing is sent to one
outside: id | list  # or: every place that is none of these, nor inside one; all of one kind of place
by: enum | list     # optional: only these verbs: send | create | read | update | delete | reply
must: map | list    # the demand: the state map that must hold on arrival; a list means any of
never: true         # or: X may not be there at all
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `rule-shape` | error | **IF** a rule of place holds neither `at` nor `outside`, or both, or places of two kinds, or a person, or a `by` that is no verb, or `must` beside `never`, or neither, **REJECT**. | Name one side, of one kind, and one demand. |
| `rules/<id>` | error | **IF** an arrival the rule binds is in a state `must` does not allow, or is forbidden by `never`, **REJECT**, naming the flow, or the connection that accepts X. | Put the missing step before it, mend the flow, or narrow what the connection accepts. |

`state-ref` of `types/data.md` holds for `must`. A rule with `must` looks at the arrivals the walk judged; with `never` it is never `nothing`.

## Golden Cases
Given the model of the Golden Cases of `02-run.md`.

| Input | Expected |
| :--- | :--- |
| `at: group-storage` and `by: update`, the only update writes to a grouped store | `nothing` with `must`, `holds` with `never`. Target the store to check the write. |
| `at: [group-storage, app-core]` with a read connection to the grouped store, `never: true` and no `by` | `broken` at the connection. `at: [group-storage, store-db]` gives `ERROR: rule-shape`. |
| `data: data-card`, `at: system-payment`, `must: {data-payment: {status: unset}}` | `holds` (looked at 1) |
| The same with the `pay` step twice; the same with `at: connection-engine-payment` | `broken`: `flow-pay` |
| `data: data-voucher`, `at: system-payment`, `must` the voucher `locked` | `nothing`, `WARN: rule-looks-at-nothing` |
| `data: data-voucher`, `outside: resource-vouchers`, `never: true` | `holds` |
| The same, with a connection from the engine to another table that accepts the voucher; and a flow that `create`s on it | `broken`: the connection; and the flow, though no scenario uses it |
| The same, where that connection lists no `data` | `broken`: that connection (it accepts any Data) |
| `data: data-card`, `at: system-payment`, `never: true`; with `data: data-voucher` | `broken`: `flow-pay` and the connection; `holds` |
| `data: data-payment`, `at: app-gateway`, `never: true`, where the connection from the gateway to the engine accepts the payment | `broken`: that connection (the payment can come back) |
| `data: data-voucher`, `at: resource-vouchers`, `by: delete`, `never: true`; then a flow that `delete`s there | `holds`; `broken`: that flow |
| The same with no `by`; then where the engine's connection to the table has `access: read` and its flows only read | `broken`: the three flows that write there, and `connection-engine-vouchers`; `holds` |
| `data: data-card`, `outside: system-shop`, `must` the card `active`; then without `verify` | `holds`; `broken`: `flow-pay` |
| `data: data-voucher`, `at: resource-vouchers`, `by: delete`, `must` the voucher `locked`, with a flow after `lock` that `delete`s it there and sets it `released`; then `must` the voucher `released` | `holds` (looked at 1: the state as it was stored); `broken`: that flow |
| One flow at the engine that `read`s the card from a table of the database and `update`s the voucher, in one transaction: `data: data-card`, `by: update`, `never: true`, `at` the connection of that read or `at: app-engine`; then `by: read` | `holds` (each act is judged by its own verb); `broken`: that flow |
| `data: data-payment`, `at: connection-payment-engine`, `by: send`, `never: true`, with a flow of the payment service that sends the payment on that connection to the engine, in no scenario; then with no `by`; then `at: app-engine`, `by: send` | `broken`: that flow (a flow of someone outside is looked at); and the connection; that flow |
| `at` beside `outside`; `by: post`; `outside: [store-db, app-engine]`; `at: person-shopper` | `not-judged`, `ERROR: rule-shape` |
| `at: app-no-such`; `must` with a tag the Data does not have | `not-judged`, `ERROR: rule-ref`; `ERROR: state-ref` |
