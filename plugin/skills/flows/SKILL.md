---
name: flows
description: Run ONLY when the user explicitly asks Seefore to trace a business journey through code and model its outcomes and critical writes.
disable-model-invocation: true
metadata:
  internal: "true"
allowed-tools: Bash(seefore --help) Bash(seefore check *) Bash(seefore list *) Bash(seefore guide *) Bash(seefore trace *)
---

Only act on an explicit request for this Seefore skill. Otherwise leave root `seefore.yaml`, `architecture/` and custom models like `models/shop/` untouched.

1. Run `seefore --help`. If the shell finds no `seefore`, tell the person to run `npm install -g seefore`, and stop.
   Look for `trace` there and `--change=` in `seefore check --help`. If missing, suggest `npm install -g seefore@latest`. Stop without editing.
2. Resolve `<target>` once. Honor explicit `--workdir` or model paths even when absent. Otherwise from cwd check
   `seefore.yaml` then `architecture/seefore.yaml` up to the repository root. Use the first match's folder, else cwd.
   Keep source scope separate. Exclude only the model location. Stay in the same directory and quote paths.
3. Run `seefore check --workdir=<target> --json`. Inspect `problems` on exit 0 or 1. A list alone cannot prove emptiness.
   - For a folder confirmed absent from its parent or `is not a model: it has no seefore.yaml`,
     suggest `seefore init --name=<name>` for `architecture/` by default.
     Suggest `seefore init <target> --name=<name>` only for an explicit model path. Stop without writing. Never initialize automatically.
   - For other read failures including permission errors, relay stderr or the JSON `error.message` and stop without writing.
   - For any `error` on `seefore.yaml` (`marker-missing`, `unknown-key`, `marker-format`), relay `message` and `fix` verbatim and stop without writing.
     Older models need migration to Format 3 (`seefore guide flows`), newer ones a CLI upgrade. Leave a malformed marker unchanged.

Use Glob, Grep and Read for inspection. Never run project builds, test suites or unrelated commands.
Edit YAML directly only in the folders specified below inside `<target>/`. All record paths are relative to that folder.
Run Seefore commands one at a time (check, list, guide, trace). Use `seefore guide` without `--workdir`. Pin model commands and follow-ups to `--workdir=<target>`.
Run no mutating CLI command.

Trace one business question from "$ARGUMENTS". For several journeys take the first and say so.
Leave changes to `/seefore:change` and policies, exceptions and team obligations to `/seefore:context`.
Own `features/`, `data/`, `flows/` and `scenarios/`. Add to `connections/`, `rules/` or approved part folders only as specified below.
Keep sources out of YAML. Flag stale IDs for authorized coordinated rename by `/seefore:model`.

## 1. Set the boundary
Run `seefore list --workdir=<target> --json`. Check `notListed` and preflight errors. For an empty model offer `/seefore:model --workdir=<target>` and stop.
With no question, list existing scenarios, ask which journey to trace and stop.
Name the actor, start, promised result and one costly failure. Separate expectations from evidence.
Before shared edits follow `namedBy` through flows and hidden scenarios to every caller with repeated `seefore list --near=<id> --workdir=<target> --json`.

## 2. Follow the code
Name the folder in each search. Inspect up to 40 source files. Report gaps. Use receiving handlers or config for absent code.
Ask **What was saved? What did the caller learn? Who still owes work? Which operation proves it?** Trace calls through failures.
Check the insert result, scheduling, acknowledgments and handoff into the worker. Check other writers including cancellation and cleanup.
Check all exits before claiming one gate. Inspect `seefore guide recipes` and `seefore guide <recipe>` through its limits.
Look for lost replies, competing writers, compensation, a loop over items or a fan-out (ask which of the four ways in `many-of-one-kind` fits),
steps started together (`Promise.all`, a wait group, `parallelize`), work not awaited. For the last two ask "when this step fails, may the others already have happened?"

## 3. Write only what the trace supports
Use `seefore guide flows` for hosts, operations, payloads, outcomes and routing. Keep valid IDs.
Name features as users do. Separate saved state, knowledge and recovery for each business identity.
- Add a missing connection between existing ends only with evidence, even for a lock on an existing store.
  See `seefore guide connections`. Report wrong edges with sources and corrections. Leave them at `review`.
- Trace past gaps. Add only parts the person has already approved. For a missing part write **no flow on it** and none after it.
  Route the result that leads to it to `review`, and name the part in the scenario's `description`.
  If the first step is missing, report the gap and wait to write the scenario.
- Check deliveries with `follow-a-download` and queues with `a-crash-after-taking-a-job`.
  For callbacks cite the receiving handler. See `a-code-sent-back`.
- Give each result a distinct caption. Name remote effects even when the caller gets no answer.
  Never claim the caller confirmed an unobserved effect. Preserve earlier confirmation. See `work-done-and-the-answer-lost`.
- Give known failures declared endings. Use `review` for an unknown continuation and say why.
  Share steps in a hidden scenario as in `a-rollback-that-two-journeys-run`. Split by effect, observation, remedy, actor or verdict.
- Model worker runs separately. Label `init` facts as assumptions. Find the producer and check its write. Enter it only for a linked journey.
- Check every clause of an ending against `require`, `unchanged` or a specific rule that judged that path. Report unsupported promises.
- Check every setter (even unused flows) and caller. Add a technical `state` rule only if the code and question require
  a successful write carrying the Data to one table or store for that transition. Reuse an equivalent rule if present.
  See `seefore guide rules` and `seefore guide only-one-part-may-change-a-fact`. It cannot prove the verb or that a row remains.
- Keep a local decision at the deciding part. Check the later save separately.
- Propose place, end, shape or way checks in the report only. Cite code, a counterexample and limits.
  Observation creates no policy. Send confirmed policies to `/seefore:context`.

## 4. Challenge the model
Use `--allow-review` only while drafting. Finish with `seefore check --workdir=<target> --json`. A base journey at `review` gives exit 1.
Inspect the report on either exit, including errors, warnings, walks and rules. Report rules that missed the path.
Compare success and costly failure with code via `seefore trace <scenario> --workdir=<target> --json` and `--ending=<id>`. Recheck all callers.
Verify one critical write or handoff by actor, verb, target, actual payload and chosen result. A `set` alone proves no read or write.
Mend from evidence and recheck up to three times. Never drop cases, weaken checks, invent evidence or add `debt` to improve counts.

Only for this comparison, copy the marker and record folders from `<target>` into a fresh isolated temporary folder outside the repository.
Avoid links and unrelated files. Mutate only `<copy>` and remove it afterward, even on failure.
Never alter the original for this test. If no safe copy is available, mark it untested.
Check the unchanged copy, then each independent edit. If `seefore check --help` lists `--against`, run
`seefore check --workdir=<copy> --against=<target> --json`. Otherwise use `seefore check --workdir=<copy> --json`.
1. Remove the chosen write or send. Drop any orphaned replies. Keep outcomes, sets and routes.
2. Restore the copy. Remove one material `require` fact or `unchanged` target from an ending.
Inspect JSON on both exits. Count only new findings. Fix `flow-data` or `flow-verb` in the copy and retry.
- Invalid edits or a persistent `scenario-not-walked` leave the test unverified.
- A matching rule error, `run-absent` or ending error means the model protects the promise.
- A walked rule with `looked: 0` or `rule-looks-at-nothing` is inconclusive for that promise, even with comparison warnings.
- Only `change-operation` or `change-ending` warns? The comparison alone caught it. For a weaker ending, inspect remaining checks.
  Report missing standalone protection only for the specific unprotected promise.
- Missing comparison or `change-incomplete` leaves comparison unverified. Report the standalone result.
- Report a miss only after a valid, complete comparison if both checks let the edit through.
For a risky first model seek independent review from code before showing scenarios. Recheck discrepancies.

## 5. Report briefly
- Name the feature, scenarios, Data, flows and added connections. Give each promise's file, symbol, observed effect,
  check and source revision if known. Say when the revision is unknown. Name each added or reused rule and its limits.
- Report gaps, open routes, both paths, both test results and any independent review. Offer to follow the journey with `seefore --server --workdir=<target>`.
- List **what the model lacks**, numbered, with each part, its waiting flow and evidence. Write no part they did not agree to.
  Ask "Shall I add them?" for any listed parts not yet approved. A request to trace a journey alone gives no such approval.

Use approval already given. Add each agreed part as `seefore guide <its folder>` shows, then write its connections,
the flows that waited for it and the steps after them, in place of the route to `review`. Check again.
