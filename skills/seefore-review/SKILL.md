---
name: seefore-review
description: Run ONLY when the user explicitly asks Seefore to review a proposed design change or explicitly review the whole model read-only.
disable-model-invocation: true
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

Use file search and read tools or read-only shell commands for inspection. Never run project builds, test suites or unrelated commands.
Edit YAML directly only in the folders specified below inside `<target>/`. All record paths are relative to that folder.
Run Seefore commands one at a time (check, list, guide, trace). Use `seefore guide` without `--workdir`. Pin model commands and follow-ups to `--workdir=<target>`.
Run no mutating CLI command.

## Explicit whole-model review

Only when explicitly asked to review the whole model, use this read-only procedure before selecting a change.
Work alone in a single pass, even with `changes: []`. Use the preflight check and `seefore list --workdir=<target> --json`.
Inspect structure, context, assumptions, ownership, rule coverage and debt. Compare promises with actual operations.
Using the source scope below, open at most 12 source files in total. Verify active code and conditions this session.
Cite each source witness or gap. A model trace alone proves no code behaviour.
Where walks permit, sample 2–3 high-impact paths including failures with `seefore trace <scenario> --workdir=<target> --json`.
Check starts, payloads, outcomes and endings. Identify blocked paths and omitted areas. With no walks continue structural review.
Rank distinct findings by severity, impact and evidence in the session. Include checks run, gaps and unverified claims.
Stop here. No writes, proposals, review records, answer threads, isolated proposal reviews or challenge copies.

## Proposal review

Review one design change. Write only its `reviews/review-<name>.yaml`. Never edit the proposal, decide it or
approve a design. Record questions for the person as points.

Use any arguments or request passed by the user. Take the id `change-<name>`. Run `seefore list changes --workdir=<target>`.
With no id, take the sole unreviewed open change. With several, name them and stop. With none, stop.
Stop on `applied` or `rejected`. Save the open change's eight-character mark.
Use the preflight report even if the review is current. For each `change-behind` on this proposal, compare
the current record and the edit. Report what applying the change could overwrite. Leave `base` to the author.

**Existing review.** Preserve all threads. If a thread cannot be parsed or a speaker is unclear, stop and report
the diagnostic. Never guess who wrote a comment. If `read` differs from the mark, even with zero fixed points, or any point
is `fixed`, use the second reading below. Otherwise report the next action and stop.

## Evidence for either reading

Inspect `changes/<id>.yaml` in full. Run `seefore list --change=<id> --workdir=<target>`.
Keep the marked lines (`+` adds, `~` updates, `-` removes). Inspect both sides of changed connections,
callers of shared flows and hidden scenarios, all of `context/` and `rules/`, and any truncated output.
Run `seefore check --change=<id> --workdir=<target> --json`. On either exit compare its diagnostics,
`walks` and `rulings` with the baseline. Check what each rule looked at, missed or assigned to debt.
Always inspect `shape`, `way` and static `never` rules. With `walks: {}` or no affected walks, continue
the structural review, including assumptions. Skip unavailable probes and report the gap. A blocked walk is inconclusive.

**The code in reach.** Use `seefore list repositories --workdir=<target>`. An app's `repository` also
locates its components. Default to the repository containing `<target>`. Check its root once for source,
build or deployment files. Exclude unrelated projects and nested repositories. For another repository,
use only a folder the person supplied in this session. Never look for it. With no source code continue
the model review, including any available walks. Report missing source evidence by repository id.

**Model evidence.** For a trace start at a visible scenario. Run
`seefore trace <scenario> --change=<id> --workdir=<target> --json` for after.
For before use `seefore trace <scenario> --workdir=<target> --json`. Select an ending with `--ending=<id>`,
a step with `--via=<id>` or replay with `--case=<n> --took=<a.b.c>`. Check the starting facts, actual operations,
payloads, replies and complete ending. A `set` alone proves no write. A trace verifies the YAML model only.
For `no-match`, `unavailable` or an error, report the limitation. Never invent a path or a source witness.

## First reading in a single pass

Review the proposal yourself in one pass. This combined method has yet to be benchmarked.

1. **Only the design.** Does the proposal meet `prompt`, `given`, context, rules and earlier decisions?
   For each promise in a name, caption or ending, find the actual operation or check that supports it.
   For each discrepancy ask which proposed record, step or assumption would change. Exclude unrelated code defects.
   A missing dependency on existing behaviour matters if the design relies on it.
2. **Verify source witnesses when code is in reach.** Open at most 12 source files in total.
   Follow the entry point, active configuration and lines that perform the act, including the conditions.
   Open each cited file and verify its lines this session. Discard unsupported code claims.
   A comment, an old report, a search miss or a model trace cannot verify source behaviour.
3. **What was decided without asking the person?** Examine each `assumed` line, then silent choices in
   the records. Check priority, exclusions, timing, limits, new holders, vendor abilities and recovery.
   Distinguish past practice and beliefs from decisions. Ask only about choices still open to the person.
4. **Probe examples only for affected walked scenarios.** Trace 2–3 concrete edge or legacy cases
   with the trace commands above, such as a prior caller, a refused operation or a lost reply.
   Compare the proposed outcome with the baseline where available. When source is in reach, cross-check
   each case against the actual implementation within the same file limit. Flag unverified cases.

Rank strictly by severity, impact and verified evidence. Keep the highest-impact distinct findings.

## Write the review

Write `reviews/review-<name>.yaml` as `seefore guide review` says. Run it once before you write.
Confirm the mark still matches what you read. If it changed, review the amendment first.
Quote the mark in `read`. With no findings, `read` alone is enough. An optional `summary` gives the business takeaway.

- Use at most ten points, weightiest first under stable ids. Join duplicates and preserve distinct cases.
  Keep decisions separate from defects. Drop faults independent of this proposal and unsupported claims.
  Check each cited sentence against the actual record or `given`. A verified source observation in `assumed`
  is a fact to check. Only what to do about it could be the person's choice.
- Say what goes wrong for whom in `finding`. Put one to three record addresses in `about`, nearest first.
  No file, folder or line of the code stands in a review. Give source witnesses only in the final report.
- A `block` needs a verified defect and a testable closing condition in `recommendation`.
  For a `question` ask for the person's decision directly there. Advice is a `note`.
- When useful, copy the exact returned `show` from a successful trace on the right side, including retries and calls.
  For a diagram focus on one to six real parts and highlight only members of that list.

Run `seefore check --workdir=<target>`. Mend only the review, three rounds at most.
Report points with blocks first, what source and walk evidence was available or missing, and the next step
`seefore-answer <id> --workdir=<target>`. Leave counts and readiness out of the review file.

## The second reading

1. Recheck the full amendment, review and affected records yourself using the evidence steps above.
   Verify each correction against its recommendation and the person's decisions against `given` and the journeys.
   Recheck any source claims against the implementation within the same 12-file limit. Report missing evidence.
2. Preserve settled answers. Keep or add a block for agreed work still missing. On a fixed block or note,
   append `{by: reviewer, say: ...}` and set `closed` only when verified. Otherwise set `reopened` with the reason.
   Never close a question. Reopen a fixed question for the person, keeping the author's comment.
   Preserve all earlier comments in order.
3. Recheck `about` and `show` on open and reopened points, including side, starting facts and ending.
   Correct stale references to the same finding. Leave historical evidence alone.
4. Only after reading the amendment, refresh `read` to the current mark. Follow the writing and checking
   instructions above. Report what changed, outstanding decisions and the next step.
