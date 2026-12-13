# Rule of ways
> Status: `trial` | Folder: `rules/` | Out of scope: Data and states (`rule-place.md`)

A rule about where the connections can lead: from the things one end picks to the things the other picks, connection after connection, joined at their ends. It reads no flow.

- **pick:** an id, a list of ids, or a selector of `rule-shape.md` with only `id`, `kind`, `within`, `not` and `external`. A group id alone or in a list picks its members and their descendants. `within: group-kernel` does the same. A group never joins two paths.
- **A way is one connection at least.** A thing does not reach itself without one.
- **A pick includes each selected thing and everything inside it.** A way that ends at a table ends at its store, and one that passes a component passes its app.
- **`not` excludes what its selector matches.** `not: {id: system-shop}` excludes only the system. `not: {within: system-shop}` excludes the system and everything inside it.
- **Where a way goes on** is said in `01-base.md`, Inside. So a connection drawn from an app continues a way that reached one of its components, but not one that reached the component beside it; and reading a store does not make the app or the system that holds it act.
- **A hop is passed, and is no junction.** A way reaches each hop in `via` of a connection it takes, and goes on only from that connection's far end. Two connections that share a hop do not join there, and no way starts at a hop.
- **A way stops at a person and at an outside system.** It may start at one and may end at one, and it does not go on from one: we cannot see what a person or another party's system does next. Where a request does cause a callback, a scenario says so.
- **`through`** is met by a way that passes a picked thing: as an end, between, or as a hop in `via`.
- **`debt`** names connections. A way that goes by one of them is let be, and the connection stands in debt.

## Shape
```yaml
kind: way
from: pick          # optional: where a way starts; left out, any thing (one end at least)
to: pick            # optional: where a way ends; left out, any thing
through: pick       # the demand: each such way passes one of these
never: true         # or: there is no such way
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `rule-shape` | error | **IF** a rule of ways holds neither `from` nor `to`, or `through` beside `never`, or neither, or `never` is not `true`, or a pick holds a key that is not for picks, or a `kind` that no thing can have, as `connections`, or names anything except a person, system, app, component, store or resource (also a group in a bare pick, list or `within`, never in selector `id`, even under `not`), **REJECT**. | Name an end and one demand. Use `within` to select by group. |
| `rules/<id>` | error | **WHERE** the rule holds `never`, **IF** a way joins a start and an end it picks; **WHERE** it holds `through`, **IF** such a way passes none of the picked things, **REJECT** at the rule, once for each start: naming the start, its nearest end, the connections of the shortest such way, and how many more ends ways from it break the rule at. | Take the connection away, lead it through, or list it in `debt`. |
| `rule-looks-at-nothing` | warn | **IF** `from` or `to` picks no thing, or every start or every end it picks is itself in `through`, or the rule holds `through` and no way joins what `from` and `to` pick, **WARN**. | Mend the picks, or drop the rule: as written it cannot break. |

A rule with `never` whose picks choose something is never `nothing`: no way is what it asks for.

## Golden Cases
Given the model of the Golden Cases of `02-run.md`.

| Input | Expected |
| :--- | :--- |
| `through: group-kernel` on a path through a member, then a direct bypass | `holds`, then `broken` on the bypass. `through: {id: group-kernel}` gives `ERROR: rule-shape`. |
| `from: {kind: people}`, `to: app-engine`, `through: app-gateway` | `holds` (looked at 1 pair) |
| The same, with a connection from the shopper straight to the engine | `broken`: `person-shopper -> app-engine` |
| The same, with that connection in `debt` | `holds`, 1 in debt |
| The same connection, not in `debt`, where `debt` names a connection from staff to an archive | `broken`: `person-shopper -> app-engine`; `WARN: rule-debt-paid` (no way that breaks it goes by the archive's) |
| With that connection only, in `debt`: `from: person-shopper`, `to: app-engine`, `through: app-gateway` | `holds` (looked at 1 pair), 1 in debt: the way is let be, and the rule looks at it |
| The same connection with `via: app-gateway` | `holds` |
| `from: person-shopper`, `to: system-payment`, `never: true` | `broken`: `person-shopper -> system-payment` |
| `from: app-engine`, `to: person-shopper`, `never: true` | `holds` |
| `from: app-engine`, `to: person-shopper`, `through: app-gateway` | `nothing`, `WARN: rule-looks-at-nothing` |
| `from: {kind: people}`, `to: {kind: systems, not: {within: system-shop}}`, `through: app-engine` | `holds` (looked at 1 pair) |
| `from: {kind: people}`, `to: store-db`, `never: true` | `broken`: `person-shopper -> resource-vouchers` (the table is in the store) |
| Only `person-shopper -> app-web -> app-api -> store-db`, with both apps and the store in `system-shop` and `component-orders` in the API. For `to: store-db`, `never: true`, try `from: {id: system-shop}`, `from: {not: {id: system-shop}}` and `from: {not: {within: system-shop}}`. | All `broken`. The first starts at the system, both apps and the component. The second replaces the system with the shopper. The third starts only at the shopper. |
| Add `app-worker` in Shop with a connection to `store-db`. Repeat both exclusions. | `broken` from five starts with `not: {id: system-shop}`, including the worker. Still only the shopper with `not: {within: system-shop}`. |
| `from: person-shopper`, `to: {within: system-shop}`, `never: true` | `broken`: three ways, told once at the rule: to `app-gateway`, by `connection-shopper-gateway`, and 2 more ends |
| `from: app-engine`, `to: app-engine`, `never: true`; then with a connection from the engine to itself | `holds`; `broken`: `app-engine -> app-engine` |
| With these connections only: the shopper to a component of the gateway, and the gateway to the store; `from: {kind: people}`, `to: store-db`, `never: true` | `broken`: `person-shopper -> store-db` |
| The same, drawn the other way: the shopper to the gateway, and a component of it to the table | `broken`: `person-shopper -> resource-vouchers` |
| The shopper to one component of the gateway, and the component beside it to the store | `holds` (no way goes sideways) |
| With one connection only, the shopper to the gateway or to a component of it: `from: {kind: people}`, `to: {within: system-shop, not: {within: app-gateway}}`, `never: true`; then the shopper to the engine | `holds` (`within: app-gateway` matches the gateway and its component). Then `broken` for `person-shopper -> app-engine`. |
| The shopper to the gateway, and the gateway to the payment service; `to: system-payment`, `through: {within: system-shop, not: {within: app-gateway}}` | `broken`: `person-shopper -> system-payment` (the way passes only what `not` leaves out) |
| With these connections only: the shopper reads `store-db`, and `system-shop` calls the payment service; `from: {kind: people}`, `to: system-payment`, `never: true` | `holds` (a store is passive) |
| The same, where the shopper calls the gateway and reads no store | `broken`: `person-shopper -> system-payment` (the gateway is in the shop, and may be the one that calls) |
| The shopper to a component of the gateway, and that component to the engine; `to: app-engine`, `through: app-gateway` | `holds` (it passes the gateway) |
| Two connections with `via` the same proxy, the shopper to the engine and staff to an archive; `from: person-shopper`, `to` the archive, `never: true`; then `to` the proxy | `holds` (the routes do not join at the hop); `broken` (the hop is reached) |
| The same, where the shopper's connection ends at the proxy, and the proxy has a connection of its own to the archive | `broken`: `person-shopper -> app-archive` |
| `from: {kind: mobile}`, `to: store-db`, `never: true`, in a model with no mobile app; `from: app-gateway`, `to: app-engine`, `through: app-gateway` | `nothing`, `WARN: rule-looks-at-nothing` (it cannot break) |
| The payment service has a connection to a billing app: `from: app-engine`, `to` billing, `never: true`; then `from: system-payment` | `holds` (a way does not go on from an outside system); `broken` (it may start there) |
| The engine has a connection to the shopper: `from: app-engine`, `to: app-gateway`, `never: true` | `holds` (a way does not go on from a person) |
| `through` with neither `from` nor `to`; `through` beside `never`; `from: {access: write}`; `from: {kind: peopl}`; `from: {kind: connections}` | `not-judged`, `ERROR: rule-shape` |
| `to: app-no-such` | `not-judged`, `ERROR: rule-ref` |
| `to: connection-gateway-engine`; `through: flow-pass`; `from: {within: data-card}` | `not-judged`, `ERROR: rule-shape` (a pick names things alone) |
