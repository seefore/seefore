---
name: flows
description: Traces one business question through code, models success and failure and checks critical writes. Use when the parts are modelled and a journey is named.
disable-model-invocation: true
allowed-tools: Bash(seefore check *) Bash(seefore list *) Bash(seefore guide *)
---

Trace one question from "$ARGUMENTS" through this repository. For unrelated requests take the first and say so.
Leave changes to `/seefore:change` and policies, exceptions and team obligations to `/seefore:context`.
Keep source paths, symbols, lines and revisions in the report, outside the YAML.

## 1. Set the boundary

Run `seefore list --json`. If the shell finds no `seefore`, tell the person to run `npm install -g seefore`, and stop.
Read any saved output. Check `notListed` and run `seefore check` before treating a faulty record as missing.
For "is not a model" or an empty model, offer `/seefore:model` and stop.
With no question, list existing scenarios, ask which journey to trace and stop.
Shell only for `seefore`, one command per call. Use Glob, Grep and Read. Name the code folder in each search.
Read at most 40 source files. Report gaps at the limit.
Name the actor, start, promised result and one costly failure. Separate expectations from evidence.
`seefore list --near=<id> --json` goes one hop. Before a shared edit follow `namedBy`
through flows and hidden scenarios to every caller. Preserve their starting cases and promises.

## 2. Follow the code

Trace calls, decisions, writes, replies and failures in order from entry.
Ask **What was saved? What did the caller learn? Who still owes work?** For storage, stop at the insert result.
For execution, trace scheduling, acknowledgments and the handoff into the worker. Name other writers,
including cancellation and cleanup. Trace any that affect the answer. Check all exits before claiming one gate or group.
Use code read this session. Documents guide the search. For absent code rely on configuration or receiving handlers.

Read `seefore guide recipes` and `seefore guide <recipe>` through its limits. Look for lost replies,
competing writers, compensation, a loop over items or a fan-out (ask which of the four ways in
`many-of-one-kind` fits), steps started together (`Promise.all`, a wait group, `parallelize`), work
not awaited. Of the last two ask: when this step fails, may the others already have happened?

## 3. Write only what the trace supports

Read `seefore.yaml` and `seefore guide flows`. Keep valid records and ids. Name features as users do.
Use one Data per business identity. Separate saved state, caller knowledge and recovery in `states` when they can differ.

- Name one act per flow, verb first. Set `at` to the acting app or component. For a shared component
  name the host in the step's `in`. With no verb the part only decides.
- Use one `send` or one transaction in one store. Split independent operations. Read a stored value with
  `read` before deciding to write in another flow. A queue has a writer and a reader. In particular,
  taking a job off a queue is a `delete`, or a `read` where the queue keeps it until a `delete` after the work.
- Reuse the right connection. If both ends exist and code shows a new use on this journey, add the missing
  connection, even for a lock on an existing store. See `seefore guide connections`.
  Keep existing parts and edges. Report a wrong edge by id, correction and source. Stop that route at `review`.
- Trace past gaps to collect missing parts. Add only parts the person has already approved, as in step 5.
- For a missing part write **no flow on it** and none after it. Route the result that leads to it to `review`,
  and name the part in the scenario's `description`. If the first step is missing, report the gap and wait to write the scenario.
- A callback or approval can be a flow at the outside person or system, with one `send` and a
  `never` result for no action. Cite the receiving handler. See `a-code-sent-back`.
- A `trigger` names `by`, `over` and `data` as known. Before an outside actor use the sentence alone.
- Format 2 inherits omitted trigger or flow `data` from each connection. Specify shared payloads explicitly.
- For `format: 3` read `seefore guide format-3`. Map each verb to connections and exact lists. Use `[]` for none.
  Triggers bring only declared Data. Put `reply: [data-id]` or `reply: later` on the accepting send result.
  Keep a miss on separate Data. A retry can check the store input on the read's outcome. Keep writes atomic.
- Give each result a distinct caption. Name remote effects even when the caller gets no answer.
  Never claim the caller confirmed an unobserved effect. Omit `outcomes` only for one unconditional
  `ok` with no `when` or `set` and no reply. Use `when` to skip a step or offer a result. Even failed results apply their `set`.
- Only `ok` and `ok-*` apply the verb and go on by default. On a send both acceptance (`ok`) and
  explicit refusal (`ok-refused`) are answers. A 2xx proves only the acceptance it documents.
  Silence confirms nothing (`silent`). Preserve earlier confirmation. If the effect changes recovery,
  show both a missed call and work done with a lost reply. See `work-done-and-the-answer-lost`.
  A successful store operation with a lost reply uses `ok-answer-lost`. A read brings Data to
  the part. A create or update puts it in the store. Trace missing hops. Never invent one.
- Route results in the step's `on` to an ending, `next` or `retry`. With `retry` also route
  `exhausted` to an ending, `next` or `review`. Model the limit without counting tries.
  Give known failures declared endings. Use `review` for an unknown continuation and say why.
  Steps two journeys share stand once, in a scenario with `hidden: true` that each enters in a
  step `scenario: <id>`, as the recipe `a-rollback-that-two-journeys-run` does.
- Model each relevant worker run separately. Label `init` facts as assumptions. Find the producer and check
  its write. Enter it only for a linked journey. See `a-job-that-runs-again-later`.
- Combine results only when effect, observation, remedy, next actor and rule verdict agree.
- Check every clause of an ending against `require`, `unchanged` or a specific rule that judged that path.
  `unchanged` compares facts with entry. Narrow unsupported claims and report discrepancies with the promise.
- For one critical write, check every setter (even unused flows) and caller. Add a technical `state` rule only
  if the code and question require a successful write carrying the Data to one table or store for that transition.
  First read `seefore guide rules` and `seefore guide only-one-part-may-change-a-fact`. Reuse an equivalent rule if present.
  Limit the rule to that transition. It checks where the fact changes. It cannot prove the verb or that a row remains.
- Keep a local decision at the deciding part. Check the later save separately and give it its own fact when needed.

## 4. Challenge the model

Use `--allow-review` only while drafting. Finish with `seefore check --json`. A base journey at `review` gives exit 1.
Read the report on either exit, including errors, warnings, walks and rules. Report rules that missed the path.
Trace an ordinary path and a costly failure in code. After shared edits recheck each caller's cases, routes and endings.
Verify one critical write or handoff by actor, verb, target, actual payload and chosen result. A `set` alone proves no read or write.
Mend from evidence and recheck up to three times. Never drop cases, weaken checks, invent evidence or add `debt` to improve counts.

Use file tools to copy the model including `seefore.yaml` to a temporary folder outside the repository.
Never alter the original for this test. If no safe copy is available, mark it untested.
Check the unchanged copy, then each independent edit. If `seefore check --help` lists `--against`, run
`seefore check --workdir=<copy> --against=<original> --json`. Otherwise use `seefore check --workdir=<copy> --json`.
1. Remove the chosen write or send. Drop only invalid flow `data` (format 2) or orphaned replies (format 3). Keep outcomes, sets and routes.
2. Restore the copy. Remove one material `require` fact or `unchanged` target from an ending.

Read the JSON even on exit 0. Count only new findings for the edit. Fix `flow-data` or `flow-verb` in the copy and retry.
If the edit cannot be valid (an outside actor needs its `send`) or `scenario-not-walked` persists, mark the test unverified.
- A matching rule error, `run-absent` or ending error means the model protects the promise.
- A `change-operation` or `change-ending` warning alone means the standalone model accepted the edit. Only the comparison caught it.
  Report the unprotected operation in test 1. Expect this result for the weaker ending in test 2.
- If comparison is unavailable or reports `change-incomplete`, report the standalone result and mark comparison unverified.
- Report a miss only after a valid, complete comparison if both checks let the edit through.

For a risky first model, give a reviewer the question and entry point. Have them read code before scenarios,
check late, failed or missing steps and what already happened. Compare traces and recheck corrections.

## 5. Report briefly

- Name the feature, scenarios, Data, flows and added connections. Give each promise's file, symbol, observed effect,
  check and source revision if known. Say when the revision is unknown. Name each added or reused rule and its limits.
- Report gaps, open routes, both paths, both test results and any independent review. Offer to follow the journey with `seefore --server`.
- List **what the model lacks**, numbered, with each part, its waiting flow and evidence. Write no part they did not agree to.
  Ask "Shall I add them?" for any listed parts not yet approved. A request to trace a journey alone gives no such approval.

Use approval already given. Add each agreed part as `seefore guide <its folder>` shows, then write its connections,
the flows that waited for it and the steps after them, in place of the route to `review`. Check again.
