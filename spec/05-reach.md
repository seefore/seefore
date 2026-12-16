# 05 — What an Error Stops
> Status: `trial` | Out of scope: walking a scenario up to the record with the error, telling which records a rule of the picture could choose, a state of a rule for "holds so far", a build that passes while a record has an error

An error in one record stops only what needs that record. Every scenario that needs none is walked, and every rule that rests on none is judged, so that while one file is mended the rest of the model still says what it says. The check ends with 1 all the same: the error is an error, and only its reach is smaller.

- **A record has an error** when a rule of this folder of severity `error` is told at its file, or two files hold its id (`id-unique`). What a walk or a judging finds is no such error: it is told, and stops nothing. An error of a rule, a context line, a change or a review stops nothing but itself.
- **A record needs** the records its keys name, as its type's page lists them, and what those need in turn. So a scenario needs its flows, the scenarios it enters, the connection and the Data of its trigger, and the Data its conditions name; a flow its part, its connections and its Data; a connection its ends, its hops and its Data; a part what it is in.
- **Nothing needs a feature, a technology or a repository:** no walk and no judging reads them, so an error in one stops nothing. An id that such a file holds beside a record of another folder is held twice all the same, and that record has an error.
- **A rule needs** what the keys of its kind name. `debt` is held against ids alone, and needs nothing.
- **Nothing is read past a record that has an error,** and no walk goes through one: the check does not guess what a broken file meant.
- **A rule of shape or of ways looks at the whole picture,** every part, group and connection. Left out, one of them can hide a break, or make one. So the rule waits for each part, group and connection that has an error, and for a file that lies where no record does (`unknown-folder`), which may be one.
- **A rule of place with `never`, and one of state with `never` and no `after`, reads every flow** and every connection, and the steps of every scenario, which say where a flow at a shared component runs. That reading waits for each part, group, connection, flow and scenario that has an error.
- **A scenario is walked whole** when it was walked and no error of the walk cut it short (`rule-not-judged`, `types/rule.md`).
- **A rule that needs a journey** and found no break says neither `holds` nor `nothing` while a scenario was not walked whole: it is `not-judged`, with the scenarios it waits for and how many were walked whole.
- **A break that a journey shows is told all the same,** whatever was kept back: every record it rests on is sound.
- **Check a group before its members.** A faulty or duplicate group leaves placements through it unresolved. Suppress errors that depend on the missing level or host, including `flow-verb`, `trigger-form` and `step-host`. Keep independent errors. A scenario that needs the group waits for the group itself.

## Shape
What `seefore check --json` holds of it, and the page reads.

```yaml
walks:     {<scenario id>: map}              # each scenario walked; given wherever the marker reads
notWalked: {<scenario id>: [<record id>]}    # each scenario kept back: the records with an error it needs, sorted, itself where
                                             # the error is its own; left out where every scenario could be walked
rulings:
  <rule id>:
    state: not-judged
    looked: integer                          # optional: observations including partial walks when waiting for a scenario
    waits:                                   # what it waits for; left out where the error is in its own file
      records:   [<record id>]               # the records with an error it needs, sorted; a file that is no record, by its path
      named: true                            # optional: the rule names them itself, so no walk noted it
      scenarios: [<scenario id>]             # the scenarios not walked whole, sorted
      walked: integer                        # with a scenario: how many were walked whole,
      of: integer                            # and of how many; a `hidden` one is not counted
```

The last lines of the check say it: `3 of 4 scenarios walked.`; then `` Not walked: `scenario-ask`, which needs `system-maps`. ``, the first three by name, each with the first three records it waits for; and, after the count of the rules, `Of those not judged, 2 found no break in the scenarios that were walked.`, or `walked whole` where a walk was cut short. The page of a scenario that was not walked names what it waits for; the others can be followed.

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `scenario-not-walked` | info | **IF** a scenario that is not `hidden` needs a record that has an error, **REPORT** it with those records, the first three by name, and do not walk it. **WHERE** the error is the scenario's own, it is not walked, and its error says why. | Mend the records named first. |
| `outcome-never-offered` | info | **IF** a flow is entered, every caller is walked whole and a declared outcome is never offered, **REPORT** it once at its key with the flow, outcome and `when` condition. | Check the condition against the starting cases and what earlier steps set. |
| `rule-not-judged` | info | **IF** a rule whose own file has no error needs a record that has an error, or waits for a record or a scenario as said above, **REPORT** it as `not-judged` with what it waits for, and nothing else of it. | Mend the files named first. |

- **`rule-debt-paid` and `rule-looks-at-nothing` are not told of a rule that waits:** what stands in `debt` may break it only in what was kept back, and so may what it looks at.
- **`step-never-entered` and `ending-unreached` are not told** of a scenario that a scenario not walked enters, nor of any scenario while a scenario's file does not read: nobody knows what that one enters.
- **An offer counts** whenever the step is entered and the outcome is possible, even if no saved journey takes it. Combine all starts, calls, hosts and retries by flow id. Ignore the implicit `ok` and synthetic `exhausted`.
- **A caller** is a starting scenario that names the flow directly or through other scenarios, including hidden ones. A blocked or cut caller withholds this finding even for calls beyond the fault.
- **Resolve calls by folder.** Follow the steps in the scenario file even if another folder holds the same id. Withhold the finding for all flows if a scenario cannot be read or a call cannot be traced to a flow or scenario file of the right kind.
- **An open change** is compared with today's model, including findings a forced walk reveals (`types/change.md`). This keeps a repair from being blamed for an existing fault. Under the change, report `outcome-never-offered` only if the ordinary walk establishes it.

`run-no-call` and `run-open-call` cut a walk like `run-absent`. A cut walk keeps local observations and proven breaks. Only whole walks count toward “found no break”. Withhold affected rule verdicts and unoffered outcome findings.

## Golden Cases
Given the model of `02-run.md`, `rule-burn` of `types/rule.md`, and beside `scenario-pay` a second scenario `scenario-check`, which only verifies the card at the gateway: it needs neither the engine, nor the payment service, nor the payment.

| Input | Expected |
| :--- | :--- |
| The model as it is | Both scenarios are walked; `rule-burn` `holds` (looked at 1); no `notWalked`, and no `waits` |
| `system-payment` with a quote left open | `ERROR: yaml-strict`; `scenario-check` is walked as it was; `INFO: scenario-not-walked` at `scenario-pay`, which names `system-payment`; `notWalked: {scenario-pay: [system-payment]}` |
| The same, and a rule of state on the card's status, which both scenarios set | `not-judged`, looked at 2; it waits for `scenario-pay`, 1 of 2 walked: "it found no break in the 1 of 2 scenarios that were walked" |
| The same, and `rule-burn`, which only `scenario-pay` meets | `not-judged`: "it looked at nothing in the 1 of 2 scenarios that were walked"; no `rule-looks-at-nothing` |
| The same, and a rule of state with `never` and `after` the card is active, which `scenario-check` meets; `after` the voucher is burned, which it does not meet | `not-judged`, looked at 1: "it found no break in the 1 of 2 scenarios that were walked"; `not-judged`: "it looked at nothing…" |
| The same, and a rule of end that `scenario-check` breaks | `broken`: `scenario-check at fine` (a break that a journey shows is told all the same) |
| The same rule with `debt: scenario-pay` | `broken`, and no `rule-debt-paid` |
| The same fault, and a rule of shape; a rule of ways | `not-judged`, each: it waits for `system-payment` |
| A component of the payment scenario in a group with a missing owner, files read in either order | `ERROR: group-in` alone. The payment scenario and picture rules wait for the group. Independent scenarios still run. |
| A fault in a spare Data, in `flow-pay`, or in `scenario-pay` itself; the same two rules | `holds`, each: they look at no Data, no flow and no scenario |
| `flow-pay` `at` a store, and a rule of place with `never`; then a fault in a spare Data in its place | `not-judged`: it waits for `flow-pay`; `holds` |
| A fault in `data-payment`, and a rule of state that names it | `not-judged`: "it needs `data-payment`, which has an error"; no walk notes it |
| A step of `scenario-pay` that names no flow | `ERROR: scenario-steps`; `notWalked: {scenario-pay: [scenario-pay]}`, and no `scenario-not-walked`: its error says why; `scenario-check` is walked |
| `stores/system-payment.yaml` beside `systems/system-payment.yaml` | `ERROR: id-unique`; `scenario-pay`, which needs that id, is not walked, and `scenario-check` is walked |
| `technologies/system-shop.yaml` beside `systems/system-shop.yaml`; `features/data-payment.yaml` beside `data/data-payment.yaml` | `ERROR: id-unique`; the file that no walk reads hides nothing: each scenario that needs the id is not walked, and is told to mend the record's own file; a rule that names the id is `not-judged` |
| A file `sytems/system-x.yaml` | `ERROR: unknown-folder`; both scenarios are walked and `rule-burn` `holds`; a rule of shape is `not-judged`, and waits for that path |
| A fault in `feature-pay`, in a technology or in a repository | Both scenarios are walked, and every rule is judged |
| The models of `03-enter.md`, where `refund` needs a record with an error, and `cancel`, which enters `roll-back` too, reaches only `stuck` | No `ending-unreached` for `undone` |
| The same, where the file of `refund` does not read | No `ending-unreached` and no `step-never-entered`, of any scenario |
| In the booking example of `only-one-part-may-change-a-fact`, add `conflict` to the insert for a taken slot. Only free slots reach it. | One `INFO: outcome-never-offered` at `conflict`. Same configurations, journeys, rules and exit status. |
| The same change alone and another proposal that also adds a caller starting with a free or taken slot | Only the first proposal reports `conflict`. |
| A change repairs the booking app's missing system. The insert already declares `conflict`. | The repaired model reports `conflict` at the flow. Nothing is laid on the repair. |
| A change adds `conflict` while the booking app is blocked, then also repairs the app | Withhold the finding until the repair. Report the new outcome on the change even when an unrelated scenario is blocked. |
| A system duplicates the direct caller's id, or an app or store duplicates a hidden scenario's id | Withhold the finding for the flows the blocked caller names. Independent findings remain. |
| Two other folders hold a called scenario's id but its scenario file is missing, or a step misspells a flow id | Withhold `outcome-never-offered` for all flows. |
| Only `cancel` enters `roll-back` and offers only `failed` at `release`. Then `refund` also calls it through another hidden scenario. | Report `ok` for `cancel` alone. Withhold it if `refund` offers it, is blocked, stops before the call or exceeds the limit. |
| An unrelated blocked scenario with known steps and an unused copy of the insert. Then a scenario with unreadable or ambiguous steps. | The original insert alone reports `conflict`. With unknown calls no such finding is made. |
| The gateway verifies a card and the engine verifies it again with the same flow. Only the engine can see an already active card. | No finding until a step condition skips the second call. Withhold it again if a missing send causes `run-absent`. |
| A choice offered only on retry at `lock`, absent from the saved journeys | Offered in replay. No `outcome-never-offered`. |
| A step with no possible outcome | `ERROR: run-no-outcome` without `outcome-never-offered` |
| `app-engine` `in` a system that is not there, and an open change that mends it | Nothing is laid on the change; under it both scenarios are walked |
| The same error, and an open change that renames `flow-verify` | Under the change too, `scenario-pay` is not walked |
| A walk that asks for a record with an error all the same | It is stopped there: with the record merely left out, it would be walked as if that record were empty |
| Every walk of the example, of these models and of the recipes | It reads only what its scenario needs, and the rules it is given with what they need |
