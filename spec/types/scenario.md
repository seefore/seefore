# Scenario
> Status: `trial` | Folder: `scenarios/` | Out of scope: loops and jumps, steps side by side, two items of one Data, two scenarios at once

- **`trigger` starts.** It is the one thing in a scenario that we do not do: who or what comes, and with what. Only its sentence is required. What it brings is at the part of the first step. A start that may itself be lost is a first step at someone outside (`flow.md`), and the trigger is then its sentence alone.
- **`when` branches.** A step is skipped unless its state map holds, or one map of a list. Two steps with opposite conditions are a fork, and the step after them is where the paths meet.
- **`stage` labels** the steps up to the next heading or the end, including skipped steps. Steps before the first heading stand alone. Calls and their inner steps share the caller's stage. See `02-run.md` for the walk and `03-enter.md` for calls.
- **`on` ends.** It sends an outcome to an ending of `ends`; to `next`, which lets a result that is not `ok` go on; or to `retry`, a mark that the step may be tried again: its `when` is not tested a second time, and nothing counts the tries. Beside a `retry`, `exhausted` says where the step goes once they are used up; with none, `review`.
- **`review` is built in.** An outcome that is not `ok` and has no route ends there, and so does a journey that runs past the last step. A scenario is **complete** when it raises no error, no journey ends at `review`, and none is stuck.

## Shape
- `scenarios/<id>.yaml` uses `^scenario-[a-z0-9]+(?:-[a-z0-9]+)*$` for the id (≤ 80 chars).

```yaml
name: string          # required: single line, 1..100 chars
description: string   # optional: 1..2000 chars
feature: id           # required, but not with `hidden: true`: existing feature-* record, what this journey is for
trigger:              # optional, not with `hidden`: what starts it; or a list of such maps, any of which starts it
  name: string        # required: the start as one sentence, single line, 1..200 chars
  by: id              # optional: existing person-*, app-* or system-*: who or what starts it; left out with `over`, the one it starts at
  over: id            # optional: existing connection-* from `by` to the part of the first step
  data: id | list     # optional: the data-* it brings. Omission inherits the over list in format 2 and brings nothing in format 3
init: map | list      # optional, not with `hidden`: state map of facts set at the start, or a list of them, each a starting case; a list of tags offers each
steps:                # required, in order. A step is a flow id, the map below or a call with `scenario: id` replacing `flow` and `in`.
  - stage: string     # optional heading on its own, single line, 1..100 chars, no leading or trailing whitespace
  - flow: id          # required: existing flow-* record; it may stand in more than one step
    id: tag           # optional: the step's own id in this scenario; left out, it is the flow's id
    in: id            # only for a flow at a component in several apps: the app-* that runs it here
    when: map | list  # optional: state map, or a list of them, any of; the step is skipped unless it holds
    on: map           # optional: outcome id → an ending id, `next`, `retry` or `review`; `exhausted` → an ending id, `next` or `review`
ends:                 # optional: ending id → ending; `review` is never declared
  paid:
    name: string      # required: the sentence shown at the ending, single line, 1..200 chars
    require: map | list  # optional: state map that must hold there; a list of them means any of
    unchanged: id | list  # optional: data-* with `states` that must be as they were at the start
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `scenario-id` | error | **WHERE** a file is in `scenarios/`, its `id` **MUST** match `^scenario-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). | Rename to `scenario-<name>.yaml`. |
| `scenario-name` | error | **IF** `name` is missing on a Scenario, **REJECT**. | Add `name: <string>`. |
| `scenario-feature` | error | **IF** `feature` is missing on a scenario that is not `hidden`, or is not an existing `feature-*` record, **REJECT**. | Name the feature the journey belongs to; write the feature first if it is not there. |
| `scenario-steps` | error | **IF** `steps` is missing or empty, or a step written as an id, or its `flow`, names no existing `flow-*` record, **REJECT**. | List at least one existing flow. |
| `stage-form` | error | **IF** a heading has another key, a non-string title, no step before the next heading or end, or belongs to a hidden scenario, **REJECT**. **ELSE** apply `string-format` to the title. Headings **MUST NOT** count as steps, change the walk or introduce references. | Write `- stage: Collect the fare` before a flow or call in a visible scenario. |
| `trigger-form` | error | **IF** a trigger asks for a reply in format 3, has no `name`, or `by` is not an existing `person-*`, `app-*` or `system-*`, or `over` is not an existing `connection-*` that starts at `by` (with no `by`: at a person, an app or a system) and ends at the part of the first step, or `data` names no existing `data-*` or one that `over` does not accept, or the first step is at someone outside and the trigger names `by`, `over` or `data`, **REJECT**. Where the first step enters a scenario, the first flow reached inside stands for it. | Keep the sentence; name only what is known. |
| `step-host` | error | **IF** a step's flow is at a component in more than one app and the step has no `in`, or `in` is not one of those apps, or the flow's connection does not start in that app; or the flow's part is in one app, or is someone outside, and the step has `in`, **REJECT**. | Name the app that runs the shared component in this journey, and only there. |
| `step-id` | error | **IF** two steps of a scenario have one id, or a step's `id` is not a `tag` or is the id of an ending, **REJECT**. | Give the second step of one flow an `id` of its own. |
| `route-outcome` | error | **IF** a key of `on` is not an outcome of the step's flow, or is `exhausted` where no result of the step routes to `retry`; or, at a step that enters a scenario, is no ending of that scenario, `exhausted` among them, **REJECT**. | Use an outcome id of that flow; `exhausted` only beside a `retry`. Of a scenario entered, its endings: a step inside may be tried again. |
| `route-target` | error | **IF** a route is not an ending in `ends`, `next`, `retry` or `review`, or `exhausted` routes to `retry`, or a route at a step that enters a scenario is `retry`, **REJECT**. | Name a declared ending; once the tries are used up, not `retry`. An ending of a scenario entered goes to an ending, `next` or `review`. |
| `ending-form` | error | **IF** an ending is named `review`, `next`, `retry` or `exhausted`, or is not a `tag`, or has no `name`, or its `unchanged` names no existing `data-*`, or one with no `states`, **REJECT**. | Give it a name of its own and the sentence shown there. |
| `ending-unused` | warn | **IF** no route names a declared ending, **WARN**. | Route an outcome to it, or remove it. |

## Golden Cases
| Input | Expected |
| :--- | :--- |
| `{stage: Pay}` before a flow or call, repeated titles / alone, consecutive, hidden, with siblings or a non-string / blank, multiline, spaced or too long | `PASS` (same steps and journeys) / `ERROR: stage-form` / `ERROR: string-format` |
| `steps: [flow-verify-card, {flow: flow-lock-voucher, when: {data-card: {status: active}}, on: {duplicate: stopped, timeout: retry}}]`, `ends: {stopped: {name: …}}`; with `exhausted: stopped`, `next` or `review` beside | `PASS` |
| `steps: [flow-verify-card, flow-lock-voucher, {flow: flow-verify-card, id: verify-again}]`; then with no `id` on the third, or with `id: stopped`, an ending | `PASS` (one act twice, each step with its own id); `ERROR: step-id` |
| `{flow: flow-acquire-lease, in: app-server}` in one scenario and `in: app-worker` in another, for a flow at a component that is in both | `PASS` (one flow, two hosts) |
| The same step with no `in`; with `in` an app the component is not in; or `in` on a step whose flow is at an app, or at `person-shopper` | `ERROR: step-host` |
| A scenario with no `name`, or with `steps: []`, or a step `flow-no-such` | `ERROR: scenario-name`; `scenario-steps`; `scenario-steps` |
| A scenario that is not `hidden` with no `feature`, or with `feature: feature-no-such`, or `feature: flow-verify-card` | `ERROR: scenario-feature` |
| `trigger: {name: Every ten seconds the sync wakes up, by: app-engine}`, or a list of two triggers | `PASS` |
| A trigger with `over` and no `by`; with `by` and `data` and no `over`; with `over` and no `data`; a sentence alone, or none, before a first step at `person-shopper` | `PASS` |
| `over` a connection that ends at a component in two apps, one of them the app of the first step | `PASS` (what it brings is at that app) |
| A trigger with no `name`; `by: store-shop-db`; `over` with no `by` that starts at a store; `over` a connection that ends away from the first step; `data` the connection does not accept; `by`, `over` or `data` before a first step at `person-shopper` | `ERROR: trigger-form` |
| `on: {refused: stopped}`, where the flow has no `refused`, or `on: {exhausted: stopped}` with no `retry`; `on: {expired: stoped}`, `on: {expired: flow-lock-voucher}` or `on: {timeout: retry, exhausted: retry}` | `ERROR: route-outcome`; `route-target` |
| `ends: {review: {name: Later}}` or `ends: {exhausted: …}`, or `ends: {paid: {}}`, or `unchanged: data-no-such`, or `unchanged` a Data with no `states` | `ERROR: ending-form` |
| An ending `refunded` that no route names; an ending with `require: [{data-card: {status: active}}, {data-card: {status: expired}}]` | `WARN: ending-unused`; `PASS` (either may hold there) |
| `when: {data-card: {kind: frozen}}`, or `init: {data-card: {kind: frozen}}`, or that map as one of a list in `when` or in `require` | `ERROR: state-ref` |
