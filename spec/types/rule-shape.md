# Rule of shape
> Status: `trial` | Folder: `rules/` | Out of scope: ways (`rule-way.md`), states of Data (`rule-place.md`), owners

A rule about records and single connections: nothing a selector chooses may be there, or each record it chooses also matches a second selector. It looks at people, systems, apps, components, stores, resources and connections, and at no other record.

- **A selector chooses the same records wherever it stands.** `within: group-kernel` follows membership. `kind: groups` and `id: group-kernel` are invalid, even inside `not`.
- **`any` and `none` ask whether the record has the key.** `data: none` chooses a connection that lists no `data`, and such a connection accepts any Data.
- **`connection` asks for the end its selector leaves open.** `{connection: {from: …}}` chooses what such a connection ends at, `{connection: {to: …}}` what it starts at, and a selector with both or neither either end.
- **`data: <id>` asks what a connection can carry.** One that lists no `data` can carry it, so it matches. To ask for a listing, add `not: {data: none}`.

## Shape
```yaml
kind: shape
never: selector     # the demand: nothing it chooses may be in the model
each: selector      # or: each record it chooses …
must: selector      # … also matches this one

# a selector: every key given must hold; a list means any of its items;
# a key the kind of a record does not have does not match it; `any`: the record has the key, `none`: it has not;
# each of the two words stands alone, never in a list
id: id | list           # this record, or one of these
kind: enum | list       # a folder (apps, stores, people) or a record's own kind (service, table, desktop)
within: id              # this thing and its descendants, or all descendants of a group
not: selector           # what the selector given here does not choose
external: true | false  # an outside system, or a thing in one
technology: id | list   # with one of these; or `any`, `none`
access: enum | list     # a connection with this access; or `any`, `none`
from: selector          # a connection whose `from` it chooses
to: selector            # a connection whose `to` it chooses
via: selector           # a connection with such a hop; or `any`, `none`
data: id | list         # a connection that can carry this Data: it lists it, or lists none; or `any`, `none`
connection: selector    # a thing at the open end of a connection it chooses; or `any`, `none`
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `rule-shape` | error | **IF** a rule of shape holds neither `never` nor `each` with `must`, or holds `never` beside them, or a selector holds a key that is not listed above, or a value of another form than its line gives (`not`, `from` and `to` hold a selector alone; `any` and `none` stand in no list), or a `kind` or an `access` that no record can have, or a `data` that names a record that is no Data, or a `technology` one that is no technology, or an `id` that names a record it does not look at, or a `within` that names neither a thing nor a group, **REJECT**. | Write one form, with known keys and values, naming what it looks at. |
| `rules/<id>` | error | **WHERE** the rule holds `never`, **IF** it chooses a record; **WHERE** it holds `each`, **IF** a record it chooses does not match `must`, **REJECT**, naming each such record, and the lines of `must` it does not match. | Mend the record, or list it in `debt`. |
| `rule-looks-at-nothing` | warn | **WHERE** the rule holds `never`, **IF** a `from`, `to`, `via` or `connection` in it, outside a `not`, chooses no record, **WARN**; its state is `nothing`. | Mend the selector, or drop the rule: as written it cannot break. |

A rule with `never` looks at the whole model, unless a part of it chooses nothing; a ban on what is not there yet, as `never: {kind: mobile}`, holds. A rule with `each` looks at the records `each` chooses.

## Golden Cases
Given the model of the Golden Cases of `02-run.md`.

| Input | Expected |
| :--- | :--- |
| `each: {kind: components, within: group-entries}` requires an authentication connection. Add a component without one, then connect it. | `broken` at that component, then `holds`. A grouped store has no such duty. |
| `{id: group-kernel}` or `{kind: groups}` in a selector | `not-judged`, `ERROR: rule-shape` |
| `each: {to: {id: resource-vouchers}, access: [write, read-write]}`, `must: {from: {id: app-engine}}` | `holds` (looked at 1) |
| The same, with a connection from the gateway that writes the voucher table | `broken`: that connection, which does not match `from` of `must` |
| `never: {from: {kind: people}, to: {within: store-db}}`; then with a connection from the shopper to the voucher table | `holds`; `broken`: that connection |
| `each: {kind: queue}`, `must: {within: system-shop}` | `nothing`, `WARN: rule-looks-at-nothing` |
| `never: {to: {external: true}, data: data-voucher}`; then with the connection to the payment service listing no `data` | `holds`; `broken`: that connection |
| `each: {kind: systems, not: {id: system-shop}}`, `must: {external: true}` | `holds` (looked at 1) |
| `each: {to: {external: true}}`, `must: {data: data-card}`, where the connection to the payment service lists no `data`; then with `not: {data: none}` in `must` | `holds`; `broken`: that connection |
| `each: {kind: connections}`, `must: {data: any}`; then where one connection lists no `data` | `holds` (looked at 4); `broken`: that connection |
| `each: {kind: apps}`, `must: {connection: {from: {kind: apps}}}`; then `each: {kind: resources}` with the same `must` | `broken`: `app-gateway` (the gateway starts its connection to the engine, and no app's connection ends at it); `holds` |
| `each: {kind: apps}`, `must: {connection: any}`; `never: {kind: stores, connection: none}` | `holds` (looked at 2); `broken`: `store-db` (the connection ends at its table, not at it) |
| `never: {kind: [people, systems, resources], technology: none}`; then with `any` | `holds`; `holds` (they have no such key, so neither word chooses one) |
| `never: {id: flow-pay}`; `never: {within: data-card}`; `each: {within: connection-gateway-engine}`, `must: {kind: apps}` | `not-judged`, `ERROR: rule-shape` (it looks at no flow and no Data, and nothing is within a connection) |
| `never: {from: {kind: mobile}, to: {within: store-db}}`, in a model with no mobile app; then `never: {kind: mobile}` | `nothing`, `WARN: rule-looks-at-nothing`; `holds` |
| `never: {colour: red}`, or `each` without `must` | `not-judged`, `ERROR: rule-shape` |
| `never: {via: potato}`, `{not: none}`, `{from: any}` or `{kind: 123}`; a rule of ways with `from: {not: {access: write}}` | `not-judged`, `ERROR: rule-shape` (`via` takes a selector, `any` or `none`; `not`, `from` and `to` a selector; a pick's `not` a pick) |
| `never: {}`, `{kind: []}` or `{kind: [apps, apps]}` | `not-judged`, `ERROR: list-unique` |
| `never: {from: {kind: peopl}}`, `each: {access: writ}`, or `never: {kind: flows}` | `not-judged`, `ERROR: rule-shape` (no record can have that value) |
| `never: {access: [read, any]}`, `{data: [data-card, none]}`, `{data: app-engine}` or `{technology: data-card}` | `not-judged`, `ERROR: rule-shape` (`any` and `none` stand alone; `data` names Data, and `technology` a technology) |
| `never: {within: system-shopp}` | `not-judged`, `ERROR: rule-ref` |
