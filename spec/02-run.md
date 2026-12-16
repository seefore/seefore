# 02 — Running a Scenario
> Status: `trial` | Out of scope: time, crash recovery, concurrent runs, every order of independent steps, a part's own copy of a fact

How a scenario of `types/scenario.md` is walked, what the walk reports, and where the rules of `types/rule.md` are judged in it. A **configuration** is one step with the current tag of every fact the scenario or a rule it meets names (`unset` for a fact nothing has set yet), the parts and the stores each Data has reached, pending calls and failed deliveries, the starting case the journey began from, whether the step is entered again by a retry, for a rule with `after` whether that has held, and inside a scenario entered the facts its endings name in `unchanged`, as they were at the entry. Steps only go forward, except that a result routed to `retry` enters its step again; there `exhausted` is one more choice, the tries used up. Nothing counts them. Each configuration is walked once, so the walk ends; whether every journey can end is `run-no-exit`. A scenario of more than 10 000 configurations is not walked: `run-too-large`. Nor is one that needs a record with an error: `05-reach.md`.

## Shape
A journey follows this order, with [delivery](06-delivery.md) at each operation and [entry and return](03-enter.md) at a step that names a scenario.

| Step | What happens | What is judged |
| :--- | :--- | :--- |
| `start` | Every fact is `unset`, and `init` sets the facts it names. Each case of an `init` list, each combination of tag lists within a case, and each trigger of a trigger list is one starting case. What a trigger brings is at the part of the first step, or, where that step enters a scenario, of the first flow reached inside: only its explicit `data`. Start with no pending calls or failed deliveries. | Nothing. |
| `step` | Test the step's `when` against the current facts. A list holds if one map holds whole. If the test fails, explain the skip and go on with facts, places and deliveries unchanged. | If it holds, check each Data named in any map. It must be at the part if it is anywhere or a delivery to that part failed. A test alone places nothing. |
| `arrive` | Check operation inputs and outcome guards. A local input nowhere yet can begin here unless a miss blocks it. A read may inspect its store. An explicit reply needs a pending call and an available body. | Check access as in [delivery](06-delivery.md) and each rule of place on entry, including a send or an attempted explicit reply. |
| `choose` | Every outcome whose own `when` holds, of a list one map of it, is offered, in file order. At a step a retry entered again, `exhausted` is offered after them, while one of them is. | Nothing. |
| `apply` | Resolve the chosen operation's deliveries and store transaction. Then apply its `set` only to accessible Data. `exhausted` sets nothing and passes nothing. | Judge state rules on actual changes against the preceding facts. Judge place rules on storage, reads and inline replies at the times in [rule-place](types/rule-place.md). |
| `route` | With a route in `on`: the journey ends at that ending, goes on for `next`, or enters the same step again for `retry`, at `arrive`: its `when` is not tested a second time. With none: an `ok` outcome goes on, any other ends at `review`, `exhausted` among them. | Nothing. |
| `past` | Past the last step the journey ends at `review`. | Nothing. |
| `end` | The journey ends, at an ending of the scenario it began in. | The ending's `require`, and its `unchanged` against the starting case; a `require` that is a list holds where one of its maps holds whole. At a declared ending, each rule of end, whose `debt` names that scenario. |

- **Someone outside needs no prior location for inputs.** An external system is a place and can receive a response. A person is no place. Data they alone have stays outside until a successful send brings it in. A failed send grants no access to the destination and a successful one preserves existing copies.
- **A part is an app, and a store is a place too** (`01-base.md`, Inside). A part finds in a store what a part put there, and what is put in one table is not in the table beside it. A component in several apps does not receive.
- **`ok`** means an outcome whose id is `ok` or begins with `ok-`.
- **A fact has one value for all.** A part with the Data sees its current state. Record what the caller learned as a separate fact set by its own call.
- **`unset` is a reserved tag.** A condition may name it; `set` and a Data's own list may not.
- **The walk reports and goes on.** An error does not stop it, so one run shows every fault, and each names the step by its id. Only a step where no outcome is possible ends its journey there.
- **A scenario is complete** when it raises no error, no journey ends at `review`, and none is stuck.

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `run-absent` | error | **IF** an entered step needs an unavailable input, a responder lacks the chosen body or an assignment needs inaccessible Data, **REJECT** under [delivery](06-delivery.md). | Send it there first, read it from the store or deliver the reply. |
| `run-no-outcome` | error | **IF** at a reachable step no outcome's `when` holds, **REJECT**. | Add the outcome for that case, or put a `when` on the step. |
| `run-ending` | error | **IF** the `require` of a reachable ending does not hold, of a list no map of it, **REJECT**. | Route that outcome elsewhere, or add the missing step. |
| `run-changed` | error | **IF** at a reachable ending a Data in its `unchanged` differs from the starting case, or, of a scenario entered, from the state at `enter`, **REJECT**. | Route that outcome to another ending, or undo the change first. |
| `run-no-exit` | error | **IF** a reachable configuration can reach no ending but by an `exhausted` that `on` routes to no ending and not to `next`, **REJECT**. | Route the step's `exhausted` to an ending or `next`, or give it a result that is possible there and goes on or ends. |
| `run-too-large` | error | **IF** a scenario has more than 10 000 reachable configurations, its starting cases and the steps of the scenarios it enters among them, **REJECT**: it is not walked, and no other rule of this table is told of it. | Let `init` list fewer tags for a fact, enter fewer scenarios, or split the scenario in two. |
| `run-unanswered` | info | **IF** a walk without a cut leaves a pending call at a declared root ending, **REPORT** once per ending, connection and sending host. | Check whether a deferred response is intended. |
| `scenario-assumes` | info | **IF** `init` sets a fact, **REPORT** it as assumed, not confirmed by a flow. | None, where the journey starts in the middle of a thing's life. |
| `scenario-incomplete` | info | **IF** a journey ends at `review`, **REPORT** each such outcome, the last step, a step whose tries are used up while `on` names no `exhausted`, or an ending of a scenario entered that a journey leaves at and the calling step does not route. | Decide what happens there: an ending, or `next`; for used-up tries, as the step's `exhausted`. |
| `ending-unreached` | warn | **IF** a route names an ending but no journey reaches it, of any walk that enters its scenario or of its own, **WARN**. | Check its incoming routes and conditions. An ending with no route gets only `ending-unused`. |
| `step-never-entered` | warn | **IF** a step is skipped in every journey that reaches it, or none reaches it, of any walk that enters its scenario or of its own, **WARN**. | Mend its `when`, or the steps before it. |
## Golden Cases
Given steps `verify` (at the gateway: `ok` sets the card `active`, `expired`), `pass` (the gateway `send`s the card and the voucher to the engine), `lock` (the engine `update`s the voucher in the checkout's own name, so asking again is safe: `ok` sets it `locked`, `duplicate` when another checkout holds it, `timeout`), `pay` (the engine `send`s the card to a payment service: `ok` sets the payment `approved`, `declined` sets it `declined`), `burn` under `when` the payment is `approved` (`ok` sets the voucher `burned`), `restore` under `when` it is `declined` (`ok` sets the voucher `released`); a trigger that brings the card and the voucher to the gateway; and endings `paid` (`require` the voucher `burned`) and `stopped`. The model is here to show the walk; how to try a call again safely is in the recipe `a-lost-reply.md`. Where a row takes a step out, its flow stays in the model, and `flow-unused` is raised as well.

| Input | Expected |
| :--- | :--- |
| `on`: `expired → stopped`, `duplicate → stopped`, `timeout → retry`, `exhausted → stopped`, `declined → next`, burn `ok → paid`, restore `ok → stopped` | `PASS` (complete) |
| Its journeys | `paid` 1: a `timeout` before `ok` sets nothing, so it is the journey that locks at once; `stopped` 4, one by `timeout`, then `exhausted` |
| The same without the route for `duplicate` | `INFO: scenario-incomplete` (`lock.duplicate` ends at `review`) |
| The same without the route for burn's `ok` | `INFO: scenario-incomplete` (past the last step); `WARN: ending-unused` (`paid`) |
| The same without the route for `declined` | `INFO: scenario-incomplete`; `WARN: step-never-entered` (`restore`) |
| The same without the route for `exhausted` | `INFO: scenario-incomplete` (the tries at `lock` are used up, and nothing says what follows) |
| `pass` with a result `lost` routed to `retry`, and `exhausted → next`; then `exhausted → stopped` | `ERROR: run-absent` and `ERROR: run-ending` (`exhausted` passes nothing); `PASS` |
| Each outcome of `lock` only for an `unset` voucher, and `timeout` sets it `released` | `ERROR: run-no-outcome` (entered again, `lock` is stuck: `exhausted` is not offered) |
| `pass` removed | `ERROR: run-absent` and `ERROR: run-ending` (the card and the voucher never reach the engine) |
| A last step at the gateway tests payment in an outcome's `when`. Let `pass` open a call with `reply: later` and the engine explicitly return the payment. Then keep only the connection's permission. | `PASS` with the reply, `ERROR: run-absent` with permission alone |
| The same test moved to the step's `when` | the same: `PASS`; `ERROR: run-absent` |
| After approval, before `burn`, the gateway displays the result under `when` the payment is `declined`, then under `approved`. Try each with and without a prior reply. | The `declined` check skips the display and preserves locations, `WARN: step-never-entered`. The `approved` check needs the reply or raises `ERROR: run-absent`. All four reach `paid`. |
| A worker runs only for an accepted job. Then send no job on acceptance, or remove the worker's `when` on refusal. | `PASS` with one worker action and two endings checked. Missing job on acceptance gives `ERROR: run-absent` and `ERROR: run-ending`. Running after refusal gives `ERROR: run-absent` and leaves the worker rule unjudged. |
| A first step at the gateway under `when` the payment is `approved`, before any step has used the payment | skipped, and no `run-absent` later: the test did not place the payment at the gateway |
| A `read` under a step `when` that tests a Data only its store holds; then the same test in the `when` of the read's outcome | `ERROR: run-absent` and `ERROR: run-ending`; `PASS` |
| The gateway sends the card to the engine on a connection with no `data`. The engine returns payment on the pending call before the gateway tests it. | `PASS` |
| The same, where a failed send goes on to the explicit reply, or where only a third app has the payment | `ERROR: run-absent`, `ERROR: run-ending` and `ERROR: run-no-call` on the failed send path. `ERROR: run-absent` in the third app case. |
| A flow at a component that is in the gateway and the engine stores the voucher, on a step with `in` the gateway; then a step at the engine tests the voucher without reading it | `ERROR: run-absent` (the flow acted in the gateway) |
| `pass` sends `[]` over a connection allowing any Data, then sends both card and voucher | `ERROR: run-absent` and `ERROR: run-ending` for the empty request, then `PASS` |
| `pass` sends only the card. The trigger omits `data`, names only the card, or names both card and voucher. Its connection permits both. | `PASS` for the first two (voucher begins at the engine). `ERROR: run-absent` and `ERROR: run-ending` when the voucher stays at the gateway. |
| A trigger `by` the engine with `data` and no `over` | `PASS` (what it brings is at the gateway, the part of the first step) |
| A first step where the shopper `send`s the card and the voucher to the gateway, `never` routed to `stopped`, under a trigger that is its sentence alone | `PASS`; `stopped` 5, one by `never`: nothing is at the shopper, and after `ok` both are at the gateway |
| The same with `never` routed to `next` | `ERROR: run-absent` and `ERROR: run-ending` (on that way the gateway uses a card only the shopper had) |
| `pay` only asks; then the payment service `send`s the payment to the engine: `ok` sets it `approved`, `ok-declined` `declined`, `unheard` `approved` and is routed to `next`, `never` to `stopped`; then `unheard` routed to `stopped` | `ERROR: run-absent` (after a lost call back the payment is at the service, and no connection of the engine brings it back); `PASS` |
| With `unheard → next`, the engine asks the service by card and gets `reply: [data-payment]`. Then take the ask out, or omit its reply. | `PASS` with the reply. Both omissions give `ERROR: run-absent` at `burn`. |
| A hosted checkout: the shopper pays on the page of the payment service, the service calls the gateway back with `unheard → next`, the gateway asks the service how it went and confirms the payment; then with no step of the call back | `PASS`; `WARN: flow-unused` alone (what the shopper sent is at the service, and the ask brings it back) |
| The same, where the page sends the voucher and the shopper's `ok` sets the payment; then with no step of the call back | `PASS` (the service takes the payment only the shopper had); `ERROR: run-absent`, `WARN: flow-unused` |
| A fork whose ways meet with the card at the gateway, one by the shopper's `send`, one by a flow of ours; a rule of state at the step where they meet | `PASS`; the rule looked at 1: where they meet is one configuration |
| A step of the payment service after `pay`, under `when` the card is `active`, that `send`s the payment to the engine, `unheard` and `never` routed to `next` | `PASS` (where a thing is, is not asked of someone outside) |
| The same, sending to the gateway, before a step at the gateway under `when` the payment is `approved`; then `unheard` and `never` routed to `stopped` | `ERROR: run-absent` (neither passes anything); `PASS` |
| `pass` sends only the card, after a step where the gateway `create`s the voucher in the store that `lock` updates | `PASS` (the engine finds it in the store) |
| The same, where the gateway `create`s it in another table of that database; then in the database with no table named | `ERROR: run-absent` and `ERROR: run-ending`; `PASS` |
| The same without that step; with its failed result routed to `next`; with a `read` in place of the `create`; or with a `delete` of the voucher from that store before `lock` | `ERROR: run-absent` and `ERROR: run-ending` (a read puts nothing in the store) |
| One flow at the gateway `create`s the voucher in its table and the card in another table of that database; the engine reads the card from that table, then from the voucher table | `PASS`; `ERROR: run-absent` (each Data is in the table it was written to) |
| The same, with the failed result of that flow routed to `next` | `ERROR: run-absent` and `ERROR: run-ending` for the card and for the voucher (one result undoes both writes) |
| `pay` under `when` the payment is `unset`, with `declined` routed to `retry` | `WARN: step-never-entered` (`restore`): the retry enters `pay` again, though its `when` no longer holds; `INFO: scenario-incomplete` |
| The same with `exhausted → next` | `PASS` (the payment stays `declined`, and `restore` is entered) |
| A second `pay` step with `id: pay-again`, under a `when` that never holds; then under a `when` on a Data that is not at the engine | `WARN: step-never-entered`; `ERROR: run-absent`, each naming `pay-again` |
| `lock` with `ok` and `duplicate` possible only for a `locked` voucher, and no route for `exhausted`; or `exhausted → review` | `ERROR: run-no-exit` (only the retried result can happen, and used-up tries that end at `review` decide nothing: the mend routes `exhausted`); `WARN: step-never-entered`, `ending-unreached`; `INFO: scenario-incomplete` |
| The same with `exhausted → stopped` | `WARN: step-never-entered`, `ending-unreached` (the tries end at `stopped`) |
| burn's `ok` routed to `stopped`, where `stopped` has `require` the voucher is `unset`, `locked` or `released` | `ERROR: run-ending`; `WARN: ending-unused` (`paid`) |
| `stopped` with `require` a list, the voucher `unset` or `released`; then with the first map alone | `PASS` (each way there holds one of the two); `ERROR: run-ending` (after `restore`) |
| The list names two facts, the card `expired` or the voucher not `locked`; then the card `active` with the voucher `released`, or the card `expired` | `PASS`; `ERROR: run-ending` (after `duplicate` one fact of the first map holds, and not the map) |
| `stopped` with `unchanged` the voucher | `ERROR: run-changed` (reached after `restore`) |
| `pay` with every `set` removed | `WARN: step-never-entered` (`burn`, `restore`: the payment stays `unset`), `ending-unreached`; `INFO: scenario-incomplete` |
| `burn` under `when` the voucher is `unset` | `WARN: step-never-entered`, `ending-unreached`; `INFO: scenario-incomplete` |
| `verify` with its only outcome under `when` the card is `expired` | `ERROR: run-no-outcome`; `WARN: step-never-entered`, `ending-unreached` |
| `init` that sets the voucher `locked` | `INFO: scenario-assumes` |
| `init` that lists both tags of each of 14 facts of a new Data (16 384 starting cases); then of 3 of them | `ERROR: run-too-large`, and nothing else of the walk; `INFO: scenario-assumes` |
| `set` that names `unset`; a Data that lists `unset` | `ERROR: state-ref`; `ERROR: data-states` |
| `restore` under `when` a list, the payment `declined` or the card `expired`; then the payment `approved` or the card `expired` | `PASS`, the same journeys; `INFO: scenario-incomplete`, `WARN: step-never-entered` (no map holds where `restore` is reached, and the journey runs past the last step) |
| A result of `lock` under `when` a list, the voucher `unset` or `released`; then every result of `lock` under a list of `locked` or `burned` | `PASS`; `ERROR: run-no-outcome` |
| A last step at the gateway under `when` a list, the card `active` or the payment `approved`, where the engine does not return the payment; the two maps the other way round | `ERROR: run-absent`, both: each Data a list names is looked at, whichever map holds |
| A first step at the gateway under `when` a list, the card `unset` or the payment `approved`, before any step has used the payment | `PASS`: a Data that is nowhere yet is not asked for |
