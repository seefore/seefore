# Rule of state
> Status: `trial` | Folder: `rules/` | Out of scope: a full table of allowed moves, counting

A rule about how a thing's state may change: "F changes only while S holds", or "F never changes", to these tags, at that place, after that.

- **A change** is an outcome, of any flow, that gives the fact a tag it does not have. The first set, from `unset`, is a change. Reassigning the current tag makes no change.
- **`must` is judged just before the change**, so one step cannot grant a state and use it.
- **`at` and `outside` say where the change happens:** at the flow's part, a person or an outside system among them where they act in a flow of their own, on the connection of its verb, or by a `create`, `update` or `delete` on a store. With `outside` and `never` the rule says the only place where the fact may change. A write changes a fact in a store only where it carries that fact's Data, and only with a result that is `ok`: a flow that sets a fact and writes only other Data changes it in no store, and neither does a result that is not `ok`, which stored nothing (`flow.md`); what that sets changes at the part and on the connection. A thing is at a place when it is the place or is in it (`01-base.md`, Inside); a list may mix kinds of place.
- **`after` is memory.** It is met once its state map has held at some time in the journey, the start included.
- **A rule with `never` and no `after` needs no journey.** Inspect each assignment in each flow. Ignore it only if every alternative of its own outcome’s `when` requires exactly the assigned tag on that fact. Step guards and starting cases cannot exempt a flow.

- **A group names the acting side.** For a shared component follow only the placement of the app running this step, including its system group. To ask where a write changes stored Data, name the store or resource.

## Shape
```yaml
kind: state
change: map         # required: the fact, as {<data id>: <group>}
to: tag | list      # optional: only changes to these tags
at: id | list       # optional: only changes that happen here: person-*, app-*, system-*, group-*, component-*, store-*, resource-* or connection-*
outside: id | list  # optional: only changes that happen nowhere here; never beside `at`
after: map          # optional: only once this state map has held
must: map | list    # the demand: the state map that must hold just before; a list means any of
never: true         # or: such a change may not happen
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `rule-shape` | error | **IF** `change` is missing, or is not a map of one Data to one of its groups, or `to` holds a tag that group does not have, or the rule holds `at` beside `outside`, or names there a record that is no place and no person, or holds `must` beside `never`, or neither, **REJECT**. | Name the Data, its group, tags of that group, one side with places, and one demand. |
| `rules/<id>` | error | **IF** a change the rule binds happens while `must` does not hold, or is forbidden by `never`, **REJECT**, naming the flow. | Put the missing step before it, or mend the flow. |
| `rule-looks-at-nothing` | warn | **WHERE** the rule holds `never` and `after`, **IF** no journey meets `after`, **WARN**. | Mend `after`, or write the scenario. |

`state-ref` of `types/data.md` holds for `after` and `must`. A rule with `must` looks at the changes the walk judged; with `never` it is never `nothing`, unless it holds an `after` that no journey meets.

## Golden Cases
Given the model of the Golden Cases of `02-run.md`.

| Input | Expected |
| :--- | :--- |
| A shared component sets a fact in its gateway placement, `never: true` at its gateway group, then at its engine group | `broken` at that flow, then `holds` |
| `change: {data-voucher: status}`, `to: burned`, `must: {data-voucher: {status: locked}}` | `holds` (looked at 1) |
| The same, with the `lock` step removed | `broken`: `flow-burn` |
| `change: {data-voucher: status}`, `after: {data-voucher: {status: burned}}`, `never: true` | `holds` |
| The same, with `restore` put after the burn | `broken`: `flow-restore` |
| `change: {data-voucher: status}`, `after` the card `expired` and the payment `approved`, `never: true` | `nothing`, `WARN: rule-looks-at-nothing` (no journey meets `after`) |
| `change` of a fact that no flow sets, `after` the payment `approved`, `never: true` | `holds` (a journey meets `after`, though none can change the fact) |
| `change: {data-payment: status}`, `outside: app-engine`, `never: true` | `holds` |
| The same, with a flow at the gateway that sets the payment, in no scenario | `broken`: that flow |
| `change: {data-voucher: status}`, `to: locked`, `at: resource-vouchers`, `must: {data-voucher: {status: unset}}` | `holds` (looked at 1) |
| The same with `at: store-db`, or `at: system-shop` | `holds` (looked at 1: the table is in the store, the engine in the system) |
| `change: {data-voucher: status}`, `outside: [store-db, app-gateway]`, `never: true` | `holds` (a list may mix kinds) |
| `change: {data-voucher: status}`, `outside: resource-vouchers`, `never: true`; then where `duplicate` of `lock` sets the voucher `released`; then with `to: locked` | `holds`; `broken`: `flow-lock` (a result that is not `ok` stores nothing); `holds` |
| A flow at a component in the gateway and the engine sets the voucher, on a step with `in` the gateway: `at: app-engine`, `never: true`; then `at: app-gateway`; then `outside` that component | `holds`; `broken`: that flow; `holds` |
| One flow `update`s the account table and `create`s a notice in the outbox table, and sets both: `change` the notice, `at` the account table, `never: true`; then `outside` the account table | `holds`; `broken`: that flow (the notice changes in the outbox) |
| The same flow, where it names only the account as what passes; `change` the notice, `outside` the outbox table, `never: true` | `broken`: that flow (it sets the notice and writes it nowhere) |
| `change: {data-card: status}`, `to: expired`, `at: app-engine`, `must` the card `active` | `nothing`, `WARN: rule-looks-at-nothing` |
| `change: {data-payment: status}`, `outside: app-engine`, `never: true`, with a flow of the payment service that sets the payment and sends it to the engine, in no scenario; then `outside: [app-engine, system-payment]` | `broken`: that flow (a change from outside); `holds` |
| `change: {data-card: status}`, `at: person-shopper`, `never: true`; then with a flow of the shopper that sets the card | `holds`; `broken`: that flow |
| A first step where the shopper shows the card and it turns `active`: `to: active`, `at: person-shopper`, `must` the card `unset`; `outside: person-shopper`, `never: true`; `at: app-gateway`, the far part, where `verify` sets no card | `holds` (looked at 1); `broken`: `flow-verify`; `nothing`, `WARN: rule-looks-at-nothing` |
| `change: data-voucher`; `change: {data-voucher: use}`; `to: shredded`; `at` beside `outside`; `at: flow-pay`; `outside: data-card` | `not-judged`, `ERROR: rule-shape` |
| `never` to paid, set paid with paid required on the same outcome, then permit unpaid in one alternative | `holds`, then `broken` even with a step guard |
| `change: {data-basket: status}` | `not-judged`, `ERROR: rule-ref` |
