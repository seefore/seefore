# 04 — What a Model Is Held To
> Status: `trial` | Out of scope: whether a name or a sentence is true of its records, a fact set at more than one part or with no store behind it, a build that fails on any of this

A model can read with no error and no warning and still be held to little: the check is silent about what it was never asked. Three things that ask nothing are told for information, each at its record, and the check counts how much of the model is held to something.

- **An ending asks** with `require` or `unchanged`. One with neither claims an outcome in its sentence, and any journey may end there.
- **A flow does something** when it has a verb, when a result of it sets or tests a fact or does not go on, or when a step routes a result of it to an ending, `retry` or `review`. So a step with no verb that only ends the journey does something: it routes.
- **A connection is in use** when a flow's verb or a trigger's `over` names it. With no `data` it accepts any Data: no flow and no trigger is refused for what it names on it (`flow-data`, `trigger-form`), a selector's `data` chooses it whatever it names, and a rule of place with `never` takes it as letting the thing in.
- **A fact is asked** where a `when` of a step or of an outcome, a `require` or a rule names it, or `unchanged` names its Data. `init` sets a fact and asks nothing. A fact that flows set and nothing asks changes no journey and no verdict. A fact is a group its Data has: one it has not is `state-ref`.
- **What another rule tells to go takes no part:** an ending that no route names (`ending-unused`), a flow that no scenario names (`flow-unused`) and a hidden scenario that nothing enters (`hidden-unused`) are in no journey. They are not told and not counted, and what they require, set, use, name and route counts for nothing.
- **A record whose own form has a fault** is neither told of nor counted; what names, routes, uses and asks is read from every file.

## Shape
What `seefore check --json` holds under `held`, where every file reads.

```yaml
held:
  endings:     {held: integer, of: integer}             # of the endings a route names, those that ask
  flows:       {held: integer, of: integer}             # of the flows of ours a scenario names, those that do something
  connections: {held: integer, of: integer}             # of the connections in use, those that list `data`
  facts:       {held: integer, of: integer, not: list}  # of the facts a flow sets, those asked; `not` names the others, each `<data id>.<group>`, sorted
```

The check prints one last line of it, of the counts that fall short alone: `Endings that ask something: 1 of 2. Facts that something asks: 2 of 3; nothing asks …`, with the first three of those facts by name. A model in which every count is whole gets no such line.

## Rules (EARS)
Each count falls short by the lines told of it, so a person finds what a count names. A fact is no record and gets no line: the last line names it.

| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `ending-asks-nothing` | info | **WHERE** every file reads, **IF** an ending that a route names has neither `require` nor `unchanged`, **REPORT** it. | Say in `require` what must hold there, or in `unchanged` what must be as it was at the start. Where its sentence says "either of two", `require` is a list, any of whose maps may hold. |
| `flow-does-nothing` | info | **WHERE** every file reads, **IF** a flow of ours that a scenario names has no verb, no result of it sets or tests a fact, each result of it goes on, and no step routes one elsewhere than `next`, **REPORT** it: no journey differs for it. | Give it its verb, or the fact it sets. Where it is an answer, take the step out: an answer is the outcome of the call. |
| `connection-accepts-any` | info | **WHERE** every file reads, **IF** a connection in use lists no `data`, **REPORT** it. | List in `data` what it carries. |

## Golden Cases
Given the model of `02-run.md`: `scenario-pay` with the endings `paid`, which requires the voucher `burned`, and `stopped`, which asks nothing; six flows, each with a verb or a result that sets a fact; four connections, each in use and each with its `data`; and the facts `data-card.status`, which `verify` sets and nothing asks, `data-voucher.status` and `data-payment.status`.

| Input | Expected |
| :--- | :--- |
| The model as it is | `INFO: ending-asks-nothing` (`stopped`); endings 1 of 2, flows 6 of 6, connections 4 of 4, facts 2 of 3, not `data-card.status` |
| Its last line | ``Endings that ask something: 1 of 2. Facts that something asks: 2 of 3; nothing asks `data-card.status`.`` |
| `stopped` with `require: {data-voucher: {status: [unset, released]}}`, or with `unchanged: data-payment` | Nothing is told of it; endings 2 of 2 |
| A third ending `refunded` with neither, that no route names; the same with `require` the card `active` | `WARN: ending-unused` alone; endings 1 of 2 still; facts 2 of 3 still, since no journey ends there |
| A hidden scenario that nothing enters, with an ending that asks nothing | `WARN: hidden-unused` alone; endings 1 of 2 still |
| A step `flow-note` after `pass`, a flow at the engine with no verb and no `outcomes`; the same with results `ok-a` and `ok-b`; the step under a `when`, or with `on: {ok: next}` | `INFO: flow-does-nothing`, each; flows 6 of 7 |
| The same step with `on: {ok: stopped}`; or its flow with a result `failed`, with a `set`, or with a `when` on its result | Nothing is told of it; flows 7 of 7 |
| `flow-note` with no step that names it; the same, where it sets a fact and sends on a connection with no `data` | `WARN: flow-unused` alone; flows 6 of 6, and the connections and the facts as they were |
| `connection-gateway-engine` with no `data`; `connection-shopper-gateway`, which only the trigger names, with none | `INFO: connection-accepts-any`, each; connections 3 of 4 |
| A fifth connection with no `data`, that no flow and no trigger names | Nothing is told of it; connections 4 of 4 |
| `pass` with a key it has not, on `connection-gateway-engine` with no `data` | `INFO: connection-accepts-any` all the same: it is in use; flows 5 of 5 |
| `pass` under `when: {data-card: {status: active}}`; `paid` that requires the card `active` too; `stopped` with `require` a list, one map of which names the card; `stopped` with `unchanged: data-card`; a rule of state with `change: {data-card: status}` | facts 3 of 3, each |
| `init: {data-card: {status: active}}` | facts 2 of 3 still: `init` sets, and asks nothing |
| A rule of state with a key it has not, and `change: {data-card: status}` | facts 3 of 3: it is read as it asks |
| `verify` sets `data-card: {level: active}`, a group the card has not | `ERROR: state-ref`; `not` holds no `data-card.level` |
| Four facts more that a flow sets and nothing asks | The last line names three of the five, "and 2 more"; `not` holds the five |
| The model with every ending asking, and the card's status asked | No line of this file, and no last line |
| One file of the model that does not read | None of the three is told, and `held` is left out |
| An open change that gives `scenario-pay` an ending `late` that asks nothing, and routes `expired` to it | Told at the change, as every problem a change brings: "With this change, `scenarios/scenario-pay`: The ending `late` asks nothing: …" |
