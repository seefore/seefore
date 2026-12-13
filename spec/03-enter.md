# 03 — Entering a Scenario
> Status: `trial` | Out of scope: entering a scenario in its middle or handing it values

A step of a scenario of `types/scenario.md` that enters another scenario, and a scenario that is only entered. The rest of the walk is in `02-run.md`.

- **`scenario` enters.** A step may name a scenario in place of a flow. The journey walks that scenario's steps there, with the facts as they are, and comes back at each of its endings, which the step routes like results. A scenario with `hidden: true` is only entered so: a piece of journeys, with no start of its own.

## Shape
```yaml
# scenarios/<id>.yaml, beside the keys of types/scenario.md
hidden: true          # optional: only entered from other scenarios, and walked only inside their journeys
steps:
  - scenario: id      # required here: existing scenario-* record, entered at this step; `id`, left out, is the scenario's id
    when: map | list  # optional: as on a flow step, skip the whole call unless it holds
    on: map           # optional: ending id of that scenario → an ending id of this one, `next` or `review`; with none, `review`
```

Beside the steps of the walk of `02-run.md`, a journey takes these, in order.

| Step | What happens | What is judged |
| :--- | :--- | :--- |
| `enter` | If the calling step is skipped, pass over the whole scenario. Otherwise go on at its first step with the facts and places as they stand. Its `trigger` does not fire and its `init` sets nothing. | Only when the calling step's `when` holds, check the Data it names at the part of the first flow reached inside, as under `step` in `02-run.md`. |
| inside | Its steps are walked as written there, with their own `when`, routes, `retry` and `exhausted`. A step inside is told as `<the calling step>/<its own id>`; past its last step the journey ends at `review`. | As at any step, in the journey that entered. |
| `leave` | At an ending of that scenario the journey comes back to the calling step, which routes the ending: with a route in `on`, an ending of its own, or `next` past the scenario's steps; with none, `review`. An ending named `ok` does not go on by itself. | The ending's `require`, and its `unchanged` against the state at `enter`. No rule of end: the journey has not ended. |

- **A scenario entered takes the facts as they are.** Nothing is asked of its start, and nothing is handed in. A wrong state on entry shows inside, at the step where no result is possible or a thing is absent: an error of the journey that entered.
- **A scenario that is not `hidden` is walked by itself too,** from its own `trigger` and `init`. A `hidden` one is walked only inside the journeys that enter it.
- **A fault inside is told once,** at the file of the scenario entered, with the scenarios whose journeys show it: not once for each journey, nor for each step that enters it. An ending left with no route is told at the calling step. A step or an ending of a scenario entered is reached when any walk reaches it, its own among them; nothing is told of its reach where a walk that enters it was not whole, or where no walk enters it.

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `hidden-form` | error | **IF** `hidden` is not the literal `true`, or a `hidden` scenario holds a `feature`, a `trigger` or an `init`, **REJECT**. | Leave them out: it is entered, not started. |
| `hidden-unused` | warn | **IF** no scenario that is not `hidden` enters a `hidden` scenario, straight or through others, **WARN**: nothing walks it. | Enter it from a scenario, or remove it. |
| `step-form` | error | **IF** a step mapping holds both `flow` and `scenario`, or neither, or `scenario` is no existing `scenario-*`, or `in` stands beside `scenario`, **REJECT**. | Name one flow, or one scenario. |
| `step-circle` | error | **IF** a scenario enters itself, straight or through the scenarios it enters, **REJECT**, naming the circle. | Take one of the steps out. |

## Golden Cases
| Input | Expected |
| :--- | :--- |
| A step `{scenario: scenario-roll-back, on: {undone: next, stuck: stopped}}`, where `roll-back` is `hidden` and ends at `undone` or `stuck`; a second such step with `id: roll-back-again` | `PASS` |
| `on` of that step names `done`, no ending of `roll-back`; or `exhausted`; or routes `undone: retry` | `ERROR: route-outcome`; `route-outcome`; `route-target` |
| A step with `flow` and `scenario`; with neither; with `scenario: flow-verify-card`; with `in` beside `scenario` | `ERROR: step-form` |
| `a` enters `b`, and `b` enters `a`; `a` enters `a` | `ERROR: step-circle` |
| `hidden: false`; a `hidden` scenario with a `trigger`, with a `feature`, or with an `init`; with a `trigger` or an `init` that has a fault of its own | `ERROR: hidden-form`; `hidden-form` alone |
| A `hidden` scenario that nothing enters; a `hidden` one that only such a one enters | `WARN: hidden-unused`, for each, and nothing of their steps or endings |
| A first step that enters `roll-back`, under a trigger whose `over` ends away from the part of `roll-back`'s first flow; then at it | `ERROR: trigger-form`; `PASS` |

Given `roll-back`, `hidden`, whose one step `release` releases a `reserved` order and frees its hold (`ok`, to its ending `undone`) or fails (`failed`, to `stuck`); and `refund`, whose step `hold` reserves the order and holds it, then a step `roll-back` that enters it with `undone: next` and `stuck: refund-stuck`, then `pay-back`, to `refunded`.

| Input | Expected |
| :--- | :--- |
| `refund` | `PASS`; its journeys hold the step `roll-back/release` |
| A second scenario `cancel` enters `roll-back` too | `PASS`; a fault put into `roll-back` is told once, at its file, with both journeys |
| The order `shipped` at the step, where no result of `release` is possible | `ERROR: run-no-outcome`, at `release` of `roll-back`, in the journey of `refund`; `run-no-exit` before it, as before any step that is always stuck; `WARN: step-never-entered`, `ending-unreached` |
| A rule of state that `release` would break from a start with nothing set | `PASS`: `roll-back` is not walked by itself |
| `stuck` with no route at the step; an ending of `roll-back` named `ok` with none | `INFO: scenario-incomplete`, at the calling step; the same: `ok` does not go on by itself |
| `refund` too large to walk, and `cancel` reaches only `stuck` | `ERROR: run-too-large` for `refund`; no `ending-unreached` for `undone` |
| `refund` enters `roll-back` twice, under two ids, and `release` has a fault; `roll-back` is not `hidden`, and its own walk shows the fault too | the fault is told once |
| `refund` can only leave at `undone`, and `cancel` only at `stuck`, each with no route for the other; then an ending of `roll-back` that neither reaches | `PASS`: an ending no journey leaves at needs no route; `WARN: ending-unreached`, once |
| An ending of `roll-back` with `unchanged: data-order`, reached after `release` changes the order | `ERROR: run-changed` |
| `undone` with `require` a list, the hold `freed` or the order `shipped`; then the hold `held` or the order `shipped` | `PASS`; `ERROR: run-ending`: a list is held at `leave` as at an end |
| `outer` enters `middle`, which begins by entering `roll-back`, under a `when` that names a Data not at the part of `release` | `ERROR: run-absent`, at the step of `outer` |
| The gateway display of `02-run.md` inside a hidden scenario, with the same `when` on the calling step | Skipping the call leaves the payment at the engine and bypasses the display. Entering the call brings the payment back or raises `ERROR: run-absent` at the calling step. |
| `release` at a person, under a `when` on the calling step that names a Data of ours | `PASS`: it is not asked where the Data is |
| The step that enters `roll-back` under `when` a list, the order `reserved` or the hold `freed`; then the order `shipped` or the hold `freed` | `PASS`, it is entered; `WARN: step-never-entered`, `ending-unreached`: no map holds there, and it is skipped |
