# Rule
> Status: `trial` | Folder: `rules/` | Out of scope: counting, time, telling two items of one Data apart, two journeys at once

One sentence a team holds the model to, with what the checker needs to judge it. The keys of its kind name parts and Data only, never a flow or a scenario; only `debt` names what breaks it. Each kind has a file of its own, `types/rule-<kind>.md`.

| `kind` | It watches | Judged on | `debt` names |
| :--- | :--- | :--- | :--- |
| `shape` | records and single connections | the static model | a part or a connection it chooses |
| `way` | paths over connections | the static model | a connection on the way |
| `place` | a thing arriving at a place | the walk of `02-run.md`, the flows and the connections | a flow, or a connection |
| `state` | a fact getting another tag | the walk and the flows | a flow |
| `end` | a journey reaching a named ending | the walk | a scenario |

- **Every rule reports one state:** `broken`, `not-judged`, `nothing` (it looked at nothing) or `holds`, and how many things it looked at. One that is `not-judged` for anything but an error of its own file says what it waits for (`05-reach.md`).
- **A break is reported under the rule's own id,** `rules/<id>`, with its `name`.

## Shape
- **Path:** `rules/<id>.yaml`
- **`id`:** `^rule-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars)

```yaml
kind: enum          # required: shape | way | place | state | end
name: string        # required: the rule as one sentence, single line, 1..200 chars
description: string # optional: why it is a rule, 1..2000 chars
debt: id | list     # optional: existing records that break the rule and stand for now, of the kind the table names
                    # the other keys, and the demand, are those of its kind
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `rule-id` | error | **WHERE** a file is in `rules/`, its `id` **MUST** match `^rule-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). | Rename to `rule-<name>.yaml`. |
| `rule-shape` | error | **IF** `name` is missing, or `kind` is not one of the five, or the rule holds a key that is not of its kind, or not exactly the demand its kind asks for, or `debt` names a record that cannot break a rule of its kind, **REJECT**; the rule is `not-judged`. | Name it, set its kind, keep only its keys and one demand. |
| `rule-ref` | error | **IF** a rule names an id that is no record, in `debt` or in a key of its kind, **REJECT**; the rule is `not-judged`. | Mend the id, or remove it. |
| `rule-not-judged` | info | **IF** a rule whose own file has no error waits for a record that has an error, or for a scenario that needs one, as `05-reach.md` says, **REPORT** the rule as `not-judged` with what it waits for, and nothing else of it. **WHERE** a rule needs a journey, **IF** a scenario has an error that cuts its walk (`run-absent`, `run-no-outcome`, `run-no-exit`, `run-too-large`) and no break was found, **REPORT** it as `not-judged`; a break that was found is reported all the same. | Mend the files named first; where a walk is cut, the model. |
| `rules/<id>` | error | **IF** what the rule looks at breaks it and is not in `debt`, **REJECT** under the rule's own id, with its `name`, naming each record, way or flow. | Mend the model, or list the record in `debt` for now. |
| `rule-looks-at-nothing` | warn | **IF** a rule that is not broken looked at nothing, **WARN**; its state is `nothing`. | Mend what it chooses, or drop the rule. |
| `rule-debt-paid` | warn | **IF** an id in `debt` breaks the rule no more, **WARN**. | Take it out of `debt`. |

## Golden Cases
Given the model of the Golden Cases of `02-run.md`, and `rule-burn` (`kind: state`, `change: {data-voucher: status}`, `to: burned`, `must: {data-voucher: {status: locked}}`).

| Input | Expected |
| :--- | :--- |
| `rule-burn` | `holds` (looked at 1) |
| `kind: route`; a key `through`; `must` beside `never`; neither; `never: false`; no `name` | `not-judged`, `ERROR: rule-shape` |
| `debt: flow-no-such` | `not-judged`, `ERROR: rule-ref` |
| The `lock` step removed | `broken`: `flow-burn`, reported as `rules/rule-burn` |
| The same, with `debt: flow-burn` | `holds`, 1 in debt |
| `debt: flow-burn`, where nothing breaks | `holds`, `WARN: rule-debt-paid` |
| `flow-pay` `at` a store, so that `scenario-pay`, which needs it, is not walked; or a scenario where no outcome is possible | `not-judged` (`rule-not-judged`): it waits for `scenario-pay`, 0 of 1 walked whole |
| A rule of place with `never`, in a model whose scenario has such an error | judged all the same: it needs no journey |
| `rule-burn` broken in one scenario, beside another scenario that raises `run-absent` | `broken`: `flow-burn` (a break that was found is never hidden) |
| `rule-burn`, in a model where an ending fails its `require` or its `unchanged` | judged all the same: the walk is whole, and both verdicts are reported |
| `rule-burn` beside a rule with `kind: route`, a rule with a dead id, or a rule that is `broken` | `holds` (looked at 1): each rule is judged by itself |
| `rule-burn` with `debt: scenario-pay`, or `debt: app-engine` | `not-judged`, `ERROR: rule-shape` (a rule of state takes a flow in `debt`) |
