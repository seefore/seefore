# 02 — Running a Scenario
> Status: `trial` | Out of scope: time, crash recovery, concurrent runs, every order of independent steps, a part's own copy of a fact

How a scenario of `types/scenario.md` is walked, what the walk reports, and where the rules of `types/rule.md` are judged in it. A **configuration** is one step with the current tag of every fact the scenario or a rule it meets names (`unset` for a fact nothing has set yet), the parts and the stores each Data has reached, successful sends in format 2 or pending calls and failed deliveries in format 3, the starting case the journey began from, whether the step is entered again by a retry, for a rule with `after` whether that has held, and inside a scenario entered the facts its endings name in `unchanged`, as they were at the entry. Steps only go forward, except that a result routed to `retry` enters its step again; there `exhausted` is one more choice, the tries used up. Nothing counts them. Each configuration is walked once, so the walk ends; whether every journey can end is `run-no-exit`. A scenario of more than 10 000 configurations is not walked: `run-too-large`. Nor is one that needs a record with an error: `05-reach.md`.

## Shape
For format 3 use [delivery](06-delivery.md) for start payloads, locations, responses and call state. The inheritance and implicit return rules below apply only to format 2. A journey takes these steps in order, and at a step that names a scenario those of `03-enter.md`.

| Step | What happens | What is judged |
| :--- | :--- | :--- |
| `start` | Every fact is `unset`, and `init` sets the facts it names. Each case of an `init` list, each combination of tag lists within a case, and each trigger of a trigger list is one starting case. What a trigger brings is at the part of the first step, or, where that step enters a scenario, of the first flow reached inside: its `data`, or with none, all that its `over` lists. | Nothing. |
| `step` | Test the step's `when` against the current facts. A list holds if one map holds whole. If the test fails, keep the comparisons that explain the skip and go on at the next step with facts and places unchanged. | If the test holds, check each Data named in any map. A Data already somewhere must be at the step's part or come back as under `arrive`. A Data held only in a store fails this check. A Data nowhere yet stays nowhere during the test. |
| `arrive` | The flow uses each Data that passes on its verb, and each it names in a `when` or `set` of an outcome. A Data that is nowhere yet begins at the part when a flow uses it. A Data comes back to the part over a connection that this part sent on with an `ok`, that accepts the Data, and whose far part has it. | Each Data used must be at the flow's part; one that passes on a create, read, update or delete may be in that store instead. Then each rule of place, where the step brings a thing in. |
| `choose` | Every outcome whose own `when` holds, of a list one map of it, is offered, in file order. At a step a retry entered again, `exhausted` is offered after them, while one of them is. | Nothing. |
| `apply` | The `set` of the chosen outcome is applied at once; `exhausted` sets nothing and passes nothing. After an `ok`, a send has brought what passed to the far part. What passed on a create, read, update or delete is at the flow's part. A create or an update has put it in the store, and a delete has taken it out; a read leaves the store as it was. | Each rule of state, against the changes of the chosen outcome, before its `set` is applied. Then each rule of place, where the thing is stored or read. |
| `route` | With a route in `on`: the journey ends at that ending, goes on for `next`, or enters the same step again for `retry`, at `arrive`: its `when` is not tested a second time. With none: an `ok` outcome goes on, any other ends at `review`, `exhausted` among them. | Nothing. |
| `past` | Past the last step the journey ends at `review`. | Nothing. |
| `end` | The journey ends, at an ending of the scenario it began in. | The ending's `require`, and its `unchanged` against the starting case; a `require` that is a list holds where one of its maps holds whole. At a declared ending, each rule of end, whose `debt` names that scenario. |

- **Someone outside acts as a trigger does.** At a step whose flow is at a person or an outside system (`flow.md`), they need no prior location for inputs. Only an external system can receive a format 3 reply. A Data that their flow uses while it is nowhere yet, or only outside, begins at an outside system, a place like any other, and comes back from it as from a part. An `ok` of a `send` of someone outside to an outside system brings what passed there too. With a person, who is no place, a Data nowhere yet is outside. A later step of ours that needs it on entry raises `run-absent` until an `ok` of their `send` brings it to a place, and it is outside no more. A Data a part of ours has stays where it is.
- **A part is an app, and a store is a place too** (`01-base.md`, Inside). A part finds in a store what a part put there, and what is put in one table is not in the table beside it. A component in several apps does not receive.
- **`ok`** means an outcome whose id is `ok` or begins with `ok-`.
- **A fact has one value for all.** A part that has a Data sees its state as it is now, and in format 2 a Data can come back whenever the far part has it. What a part has learned is written as a fact of its own, set by its own call.
- **`unset` is a reserved tag.** A condition may name it; `set` and a Data's own list may not.
- **The walk reports and goes on.** An error does not stop it, so one run shows every fault, and each names the step by its id. Only a step where no outcome is possible ends its journey there.
- **A scenario is complete** when it raises no error, no journey ends at `review`, and none is stuck.

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `run-absent` | error | **WHEN** a step of ours is entered, **IF** a Data its `when` tests or its flow uses is only elsewhere and cannot come back to the part, **REJECT**. Only a use under `arrive` may count the store of its verb. | Send it there first, read it from the store or [deliver the reply](06-delivery.md). |
| `run-no-outcome` | error | **IF** at a reachable step no outcome's `when` holds, **REJECT**. | Add the outcome for that case, or put a `when` on the step. |
| `run-ending` | error | **IF** the `require` of a reachable ending does not hold, of a list no map of it, **REJECT**. | Route that outcome elsewhere, or add the missing step. |
| `run-changed` | error | **IF** at a reachable ending a Data in its `unchanged` differs from the starting case, or, of a scenario entered, from the state at `enter`, **REJECT**. | Route that outcome to another ending, or undo the change first. |
| `run-no-exit` | error | **IF** a reachable configuration can reach no ending but by an `exhausted` that `on` routes to no ending and not to `next`, **REJECT**. | Route the step's `exhausted` to an ending or `next`, or give it a result that is possible there and goes on or ends. |
| `run-too-large` | error | **IF** a scenario has more than 10 000 reachable configurations, its starting cases and the steps of the scenarios it enters among them, **REJECT**: it is not walked, and no other rule of this table is told of it. | Let `init` list fewer tags for a fact, enter fewer scenarios, or split the scenario in two. |
| `scenario-assumes` | info | **IF** `init` sets a fact, **REPORT** it as assumed, not confirmed by a flow. | None, where the journey starts in the middle of a thing's life. |
| `scenario-incomplete` | info | **IF** a journey ends at `review`, **REPORT** each such outcome, the last step, a step whose tries are used up while `on` names no `exhausted`, or an ending of a scenario entered that a journey leaves at and the calling step does not route. | Decide what happens there: an ending, or `next`; for used-up tries, as the step's `exhausted`. |
| `ending-unreached` | warn | **IF** no journey reaches a declared ending, of any walk that enters its scenario or of its own, **WARN**. | Mend the conditions before it, or remove it. |
| `step-never-entered` | warn | **IF** a step is skipped in every journey that reaches it, or none reaches it, of any walk that enters its scenario or of its own, **WARN**. | Mend its `when`, or the steps before it. |

## Golden Cases
Given steps `verify` (at the gateway: `ok` sets the card `active`, `expired`), `pass` (the gateway `send`s the card and the voucher to the engine), `lock` (the engine `update`s the voucher in the checkout's own name, so asking again is safe: `ok` sets it `locked`, `duplicate` when another checkout holds it, `timeout`), `pay` (the engine `send`s the card to a payment service: `ok` sets the payment `approved`, `declined` sets it `declined`), `burn` under `when` the payment is `approved` (`ok` sets the voucher `burned`), `restore` under `when` it is `declined` (`ok` sets the voucher `released`); a trigger that brings the card and the voucher to the gateway; and endings `paid` (`require` the voucher `burned`) and `stopped`. The model is here to show the walk; how to try a call again safely is in the recipe `a-lost-reply.md`. Where a row takes a step out, its flow stays in the model, and `flow-unused` is raised as well.

| Input | Expected |
| :--- | :--- |
| `on`: `expired → stopped`, `duplicate → stopped`, `timeout → retry`, `exhausted → stopped`, `declined → next`, burn `ok → paid`, restore `ok → stopped` | `PASS` (complete) |
| Its journeys | `paid` 1: a `timeout` before `ok` sets nothing, so it is the journey that locks at once; `stopped` 4, one by `timeout`, then `exhausted` |
| The same without the route for `duplicate` | `INFO: scenario-incomplete` (`lock.duplicate` ends at `review`) |
| The same without the route for burn's `ok` | `INFO: scenario-incomplete` (past the last step); `WARN: ending-unreached`, `ending-unused` (`paid`) |
| The same without the route for `declined` | `INFO: scenario-incomplete`; `WARN: step-never-entered` (`restore`) |
| The same without the route for `exhausted` | `INFO: scenario-incomplete` (the tries at `lock` are used up, and nothing says what follows) |
| `pass` with a result `lost` routed to `retry`, and `exhausted → next`; then `exhausted → stopped` | `ERROR: run-absent` (`exhausted` passes nothing); `PASS` |
| Each outcome of `lock` only for an `unset` voucher, and `timeout` sets it `released` | `ERROR: run-no-outcome` (entered again, `lock` is stuck: `exhausted` is not offered) |
| `pass` removed | `ERROR: run-absent` (the card and the voucher never reach the engine) |
| A last step at the gateway that tests the payment in an outcome's `when`, where the connection to the engine accepts the payment; then where it does not | `PASS` (it comes back); `ERROR: run-absent` |
| The same test moved to the step's `when` | the same: `PASS`; `ERROR: run-absent` |
| After approval, before `burn`, the gateway displays the result under `when` the payment is `declined`, then under `approved`. Only the card and voucher went out. Try each with and without a connection accepting the payment back. | Skipped in both cases for `declined`. The payment stays at the engine, `WARN: step-never-entered`. For `approved` it comes back or raises `ERROR: run-absent`. All four reach `paid`. |
| A worker runs only for an accepted job. The caller finishes after acceptance or refusal. Then send no job on acceptance, or remove the worker's `when` on refusal. | `PASS` with one worker action and two endings checked. Missing job on acceptance gives `ERROR: run-absent`. Running after refusal gives `ERROR: run-absent`, `run-ending` and a broken rule that only accepted jobs run. |
| A first step at the gateway under `when` the payment is `approved`, before any step has used the payment | skipped, and no `run-absent` later: the test did not place the payment at the gateway |
| A `read` under a step `when` that tests a Data only its store holds; then the same test in the `when` of the read's outcome | `ERROR: run-absent`; `PASS` |
| A gateway that `send`s the card to the engine on a connection that lists no `data`, a payment set at the engine, and a last step at the gateway that tests it | `PASS` (it comes back) |
| The same, where the `send` has a `failed` result routed to `next`; or where the payment is set at a third app | `ERROR: run-absent` (no `ok` send on that path; the engine never had it) |
| A flow at a component that is in the gateway and the engine stores the voucher, on a step with `in` the gateway; then a step at the engine tests the voucher without reading it | `ERROR: run-absent` (the flow acted in the gateway) |
| `pass` with no `data`, on a connection that lists none; then with `data` the card and the voucher | `ERROR: run-absent` (nothing named, nothing moves); `PASS` |
| `pass` sends only the card, and the trigger names no `data` over a connection that lists both; then the trigger names only the card | `ERROR: run-absent` (the voucher came to the gateway); `PASS` (it begins at the engine) |
| A trigger `by` the engine with `data` and no `over` | `PASS` (what it brings is at the gateway, the part of the first step) |
| A first step where the shopper `send`s the card and the voucher to the gateway, `never` routed to `stopped`, under a trigger that is its sentence alone | `PASS`; `stopped` 5, one by `never`: nothing is at the shopper, and after `ok` both are at the gateway |
| The same with `never` routed to `next` | `ERROR: run-absent` (on that way the gateway uses a card only the shopper had) |
| `pay` only asks; then the payment service `send`s the payment to the engine: `ok` sets it `approved`, `ok-declined` `declined`, `unheard` `approved` and is routed to `next`, `never` to `stopped`; then `unheard` routed to `stopped` | `ERROR: run-absent` (after a lost call back the payment is at the service, and no connection of the engine brings it back); `PASS` |
| The same with `unheard → next`, and a step where the engine asks the service by the card, over a connection of its own that carries the payment; then with the ask taken out; then over a connection that carries the card alone | `PASS` (the payment comes back to `burn`); `ERROR: run-absent`; `ERROR: run-absent` |
| A hosted checkout: the shopper pays on the page of the payment service, the service calls the gateway back with `unheard → next`, the gateway asks the service how it went and confirms the payment; then with no step of the call back | `PASS`; `WARN: flow-unused` alone (what the shopper sent is at the service, and the ask brings it back) |
| The same, where the page sends the voucher and the shopper's `ok` sets the payment; then with no step of the call back | `PASS` (the service takes the payment only the shopper had); `ERROR: run-absent`, `WARN: flow-unused` |
| A fork whose ways meet with the card at the gateway, one by the shopper's `send`, one by a flow of ours; a rule of state at the step where they meet | `PASS`; the rule looked at 1: where they meet is one configuration |
| A step of the payment service after `pay`, under `when` the card is `active`, that `send`s the payment to the engine, `unheard` and `never` routed to `next` | `PASS` (where a thing is, is not asked of someone outside) |
| The same, sending to the gateway, before a step at the gateway under `when` the payment is `approved`; then `unheard` and `never` routed to `stopped` | `ERROR: run-absent` (neither passes anything); `PASS` |
| `pass` sends only the card, after a step where the gateway `create`s the voucher in the store that `lock` updates | `PASS` (the engine finds it in the store) |
| The same, where the gateway `create`s it in another table of that database; then in the database with no table named | `ERROR: run-absent`; `PASS` |
| The same without that step; with its failed result routed to `next`; with a `read` in place of the `create`; or with a `delete` of the voucher from that store before `lock` | `ERROR: run-absent` (a read puts nothing in the store) |
| One flow at the gateway `create`s the voucher in its table and the card in another table of that database; the engine reads the card from that table, then from the voucher table | `PASS`; `ERROR: run-absent` (each Data is in the table it was written to) |
| The same, with the failed result of that flow routed to `next` | `ERROR: run-absent` for the card and for the voucher (one result undoes both writes) |
| `pay` under `when` the payment is `unset`, with `declined` routed to `retry` | `WARN: step-never-entered` (`restore`): the retry enters `pay` again, though its `when` no longer holds; `INFO: scenario-incomplete` |
| The same with `exhausted → next` | `PASS` (the payment stays `declined`, and `restore` is entered) |
| A second `pay` step with `id: pay-again`, under a `when` that never holds; then under a `when` on a Data that is not at the engine | `WARN: step-never-entered`; `ERROR: run-absent`, each naming `pay-again` |
| `lock` with `ok` and `duplicate` possible only for a `locked` voucher, and no route for `exhausted`; or `exhausted → review` | `ERROR: run-no-exit` (only the retried result can happen, and used-up tries that end at `review` decide nothing: the mend routes `exhausted`); `WARN: step-never-entered`, `ending-unreached`; `INFO: scenario-incomplete` |
| The same with `exhausted → stopped` | `WARN: step-never-entered`, `ending-unreached` (the tries end at `stopped`) |
| burn's `ok` routed to `stopped`, where `stopped` has `require` the voucher is `unset`, `locked` or `released` | `ERROR: run-ending`; `WARN: ending-unreached`, `ending-unused` (`paid`) |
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
| A last step at the gateway under `when` a list, the card `active` or the payment `approved`, where the connection to the engine does not accept the payment; the two maps the other way round | `ERROR: run-absent`, both: each Data a list names is looked at, whichever map holds |
| A first step at the gateway under `when` a list, the card `unset` or the payment `approved`, before any step has used the payment | `PASS`: a Data that is nowhere yet is not asked for |
