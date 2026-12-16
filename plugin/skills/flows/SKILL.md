---
name: flows
description: Run ONLY when the user explicitly asks Seefore to trace a business journey through code and model its outcomes and critical writes.
disable-model-invocation: true
metadata:
  internal: "true"
allowed-tools: Bash(seefore --help) Bash(seefore check *) Bash(seefore list *) Bash(seefore guide *) Bash(seefore trace *)
---

Only act on an explicit request for this Seefore skill. On unrelated prompts leave every model untouched, including root `seefore.yaml`, `architecture/` and custom folders like `models/shop/`.

## Before any edits

1. Run `seefore --help`. If the shell finds no `seefore`, tell the person to run `npm install -g seefore`, and stop. Look for `trace` there and `--change=` in `seefore check --help`.
   If either is absent, the CLI is too old. Recommend `npm install -g seefore@latest` or linking a current checkout. Stop without editing.
2. Resolve `<target>` once. Honor explicit `--workdir` or an explicit model directory even if its marker is missing. Otherwise start at cwd and look for
   `seefore.yaml` then `architecture/seefore.yaml` at each level up through the repository root. Use the first match's folder, else cwd.
   Keep source scope separate. Exclude only the model location from the request. Keep the same working directory and quote paths.
3. Run `seefore check --workdir=<target> --json`. Inspect `problems` on exit 0 or 1. Never infer emptiness from a list alone.
   - On stderr `is not a model: it has no seefore.yaml`, recommend `seefore init --name=<name>` for `architecture/` by default.
     Recommend `seefore init <target> --name=<name>` only for an explicit model path. Stop without writing.
   - On any other non-JSON failure, relay stderr and stop without writing.
   - For any `error` on `seefore.yaml` (including `marker-missing`, `unknown-key` and `marker-format`), relay its `message` and `fix` verbatim and stop without writing.
     Older models (1 or 2) need migration to Format 3. See the checklist in `seefore guide flows`. Newer models (4+) need a CLI upgrade. Leave a malformed marker unchanged.

Use Glob, Grep and Read for inspection. Never run project builds, test suites or unrelated commands.
Edit YAML directly only in the folders specified below inside `<target>/`. All record paths are relative to that folder.
Run Seefore commands one at a time (check, list, guide, trace). Use `seefore guide` without `--workdir`. Pin model commands and follow-ups to `--workdir=<target>`.
Run no mutating CLI command.

Trace one business question from "$ARGUMENTS". For several journeys take the first and say so.
Leave changes to `/seefore:change` and policies, exceptions and team obligations to `/seefore:context`.
Own `features/`, `data/`, `flows/` and `scenarios/`. Add to `connections/`, `rules/` or approved part folders only as specified below.
Keep paths, symbols, lines and revisions in the report, outside the YAML.

## 1. Set the boundary

Run `seefore list --workdir=<target> --json`. Check `notListed` and preflight errors. For an empty model offer `/seefore:model --workdir=<target>` and stop.
With no question, list existing scenarios, ask which journey to trace and stop.
Name the actor, start, promised result and one costly failure. Separate expectations from evidence.
Before shared edits follow `namedBy` through flows and hidden scenarios to every caller with repeated `seefore list --near=<id> --workdir=<target> --json`.

## 2. Follow the code

Name the folder in each search. Inspect up to 40 source files. Report gaps. Use receiving handlers or config for absent code.
Ask **What was saved? What did the caller learn? Who still owes work?** Trace calls, decisions, writes, replies and failures in order.
Check the insert result, scheduling, acknowledgments and handoff into the worker. Check other writers including cancellation and cleanup.
Check all exits before claiming one gate. Inspect `seefore guide recipes` and `seefore guide <recipe>` through its limits.
Look for lost replies, competing writers, compensation, a loop over items or a fan-out (ask which of the four ways in `many-of-one-kind` fits),
steps started together (`Promise.all`, a wait group, `parallelize`), work not awaited. For the last two ask "when this step fails, may the others already have happened?"

## 3. Write only what the trace supports

Use `seefore guide flows`. Keep valid records and ids. Name features as users do. Use one Data per business identity.
Separate saved state, caller knowledge and recovery in `states` when they can differ.
- Name one act per flow, verb first. Set `at` to the acting app or component. For shared components set the host in the step's `in`.
- Use one `send` or one transaction in one store. Split independent operations. Fetch with `read` before a separate write.
  For a worker, taking a job off a queue is a `delete`, or a `read` where the queue keeps it until a `delete` after the work.
- Add a missing connection between existing ends only with evidence, even for a lock on an existing store. See `seefore guide connections`.
  Keep existing parts and edges. Report a wrong edge by id, correction and source. Stop that route at `review`.
- Trace past gaps. Add only parts the person has already approved, as in step 5.
- For a missing part write **no flow on it** and none after it. Route the result that leads to it to `review`, and name the part
  in the scenario's `description`. If the first step is missing, report the gap and wait to write the scenario.
- A callback can be an outside actor's `send` with a `never` result for no action. Cite the receiving handler. See `a-code-sent-back`.
- Map each verb to connections and exact lists. Use `[]` for none. A `trigger` brings only declared Data. Before an outside actor use prose alone.
  On the accepting send result use `reply: [data-id]` or `reply: later` with a later `reply` flow. See `follow-a-download`.
  Keep a miss on separate Data. A retry can check store input on the read's outcome. Keep writes atomic.
- Give each result a distinct caption. Name remote effects even when the caller gets no answer. Never claim the caller confirmed an unobserved effect.
  Omit `outcomes` only for one unconditional `ok` with no `when` or `set` and no reply. Even failed results apply their `set`.
- Only `ok` and `ok-*` apply the verb and continue by default. Acceptance (`ok`) and explicit refusal (`ok-refused`) are answers.
  Silence confirms nothing. Preserve earlier confirmation. If recovery differs, show a missed call and work done with a lost reply.
  See `work-done-and-the-answer-lost`. For a successful store operation with a lost reply use `ok-answer-lost`.
- Route results in `on` to an ending, `next` or `retry`. Route `exhausted` too. Model the limit without counting tries.
  Give known failures declared endings. Use `review` for an unknown continuation and say why.
  Steps two journeys share stand once, in a scenario with `hidden: true` that each enters in a step `scenario: <id>`,
  as the recipe `a-rollback-that-two-journeys-run` does.
- Model worker runs separately. Label `init` facts as assumptions. Find the producer and check its write. Enter it only for a linked journey.
- Combine results only when effect, observation, remedy, next actor and rule verdict agree.
- Check every clause of an ending against `require`, `unchanged` or a specific rule that judged that path. Report unsupported promises.
- Check every setter (even unused flows) and caller. Add a technical `state` rule only if the code and question require a successful write carrying the Data
  to one table or store for that transition. See `seefore guide rules` and `seefore guide only-one-part-may-change-a-fact`. Reuse an equivalent rule if present.
  Limit it to that transition. It checks where a fact changes. It cannot prove the verb or that a row remains.
- Keep a local decision at the deciding part. Check the later save separately and give it its own fact when needed.

## 4. Challenge the model

Use `--allow-review` only while drafting. Finish with `seefore check --workdir=<target> --json`. A base journey at `review` gives exit 1.
Inspect the report on either exit, including errors, warnings, walks and rules. Report rules that missed the path.
Trace an ordinary path and a costly failure in code. Compare the model with `seefore trace <scenario> --workdir=<target> --json`,
selecting `--ending=<id>` as needed. After shared edits recheck each caller's cases, routes and endings.
Verify one critical write or handoff by actor, verb, target, actual payload and chosen result. A `set` alone proves no read or write.
Mend from evidence and recheck up to three times. Never drop cases, weaken checks, invent evidence or add `debt` to improve counts.

Only for this comparison, copy the marker and record folders from `<target>` into a fresh isolated temporary folder outside the repository.
File operations here are limited to that copy. Avoid links and unrelated files. Mutate only `<copy>` and remove it afterward, even on failure.
Never alter the original for this test. If no safe copy is available, mark it untested.
Check the unchanged copy, then each independent edit. If `seefore check --help` lists `--against`, run
`seefore check --workdir=<copy> --against=<target> --json`. Otherwise use `seefore check --workdir=<copy> --json`.
1. Remove the chosen write or send. Drop any orphaned replies. Keep outcomes, sets and routes.
2. Restore the copy. Remove one material `require` fact or `unchanged` target from an ending.

Inspect the JSON even on exit 0. Count only new findings for the edit. Fix `flow-data` or `flow-verb` in the copy and retry.
If the edit cannot be valid (an outside actor needs its `send`) or `scenario-not-walked` persists, mark the test unverified.
- A matching rule error, `run-absent` or ending error means the model protects the promise.
- A `change-operation` or `change-ending` warning alone means the standalone model accepted the edit. Only the comparison caught it.
  Report the unprotected operation in test 1. Expect this result for the weaker ending in test 2.
- If comparison is unavailable or reports `change-incomplete`, report the standalone result and mark comparison unverified.
- Report a miss only after a valid, complete comparison if both checks let the edit through.
- For a risky first model, seek independent review from code before showing the scenarios. Recheck discrepancies.

## 5. Report briefly

- Name the feature, scenarios, Data, flows and added connections. Give each promise's file, symbol, observed effect,
  check and source revision if known. Say when the revision is unknown. Name each added or reused rule and its limits.
- Report gaps, open routes, both paths, both test results and any independent review. Offer to follow the journey with `seefore --server --workdir=<target>`.
- List **what the model lacks**, numbered, with each part, its waiting flow and evidence. Write no part they did not agree to.
  Ask "Shall I add them?" for any listed parts not yet approved. A request to trace a journey alone gives no such approval.

Use approval already given. Add each agreed part as `seefore guide <its folder>` shows, then write its connections,
the flows that waited for it and the steps after them, in place of the route to `review`. Check again.
