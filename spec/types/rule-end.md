# Rule of end
> Status: `trial` | Folder: `rules/` | Out of scope: the built-in `review`, an ending named by its id

A rule about how a journey may end: "no journey ends unless S holds", once for every scenario. It says what each scenario would otherwise repeat in the `require` of its endings.

- **It binds every ending a scenario declares,** and not `review`: a journey that ends there is unfinished. An ending of a scenario entered is no end: the journey comes back from it to the step that entered it.
- **A rule cannot name an ending.** Endings belong to scenarios, and a rule names parts and Data only.
- **`debt` names a scenario.** Its journeys that break the rule stand in debt, and the rule holds for now.
- **`after` is memory.** With it, the rule binds only journeys in which its state map has held at some time, the start included.

## Shape
```yaml
kind: end
after: map          # optional: only journeys in which this state map has held
must: map | list    # required, the demand: the state map that must hold at the ending; a list means any of
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `rule-shape` | error | **IF** a rule of end holds no `must`, or holds `never`, or its `debt` names a `hidden` scenario, in which no journey ends, **REJECT**. | Say what must hold; "never X" is `must` with the tags that are allowed. Name in `debt` the scenario whose journey ends there. |
| `rules/<id>` | error | **IF** a journey the rule binds reaches a declared ending while `must` does not hold, **REJECT**, naming the scenario and the ending. | Add the step that is missing, or route that outcome elsewhere. |
| `rule-looks-at-nothing` | warn | **IF** no journey the rule binds reaches a declared ending, **WARN**. | Mend `after`, or write the scenario. |

`state-ref` of `types/data.md` holds for `after` and `must`. The rule looks at the endings the walk reached.

## Golden Cases
Given the model of the Golden Cases of `02-run.md`.

| Input | Expected |
| :--- | :--- |
| `must: {data-voucher: {status: [unset, burned, released]}}` | `holds` (looked at 5) |
| The same, with `declined` routed to `stopped`, past `restore` | `broken`: `scenario-pay` at `stopped` |
| The same, with `debt: scenario-pay`; then with `debt: flow-pay` | `holds`, 1 in debt; `not-judged`, `ERROR: rule-shape` |
| `debt: scenario-pay`, where nothing breaks | `holds`, `WARN: rule-debt-paid` |
| `after: {data-payment: {status: approved}}`, `must: {data-voucher: {status: burned}}` | `holds` (looked at 1) |
| The same, with `burn` removed and `ok` of `pay` routed to `paid` | `broken`: `scenario-pay` at `paid`; the scenario also raises `run-ending`, since `paid` requires the voucher `burned` |
| `after` a state no journey reaches | `nothing`, `WARN: rule-looks-at-nothing` |
| The first rule, where one journey ends at `review` | `holds` (looked at 4): that journey is not judged |
| `never: true` | `not-judged`, `ERROR: rule-shape` |
| A model with no scenario | `nothing`, `WARN: rule-looks-at-nothing` |
| `debt: scenario-roll-back`, a `hidden` scenario of `03-enter.md` | `not-judged`, `ERROR: rule-shape` |
| `must` a hold that is not held; `roll-back` ends at `stuck` with the hold still held, and `refund` routes `stuck` to `next` and frees the hold after | `holds`: no rule of end is judged at `stuck` |
| The same, where `refund` routes `stuck` to its ending `refund-stuck` | `broken` once: `scenario-refund` at `refund-stuck` |
