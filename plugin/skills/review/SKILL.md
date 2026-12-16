---
name: review
description: Run ONLY when the user explicitly asks Seefore to review a proposed design change or explicitly review the whole model read-only.
disable-model-invocation: true
metadata:
  internal: "true"
allowed-tools: Bash(seefore --help) Bash(seefore check *) Bash(seefore list *) Bash(seefore guide *) Bash(seefore trace *)
context: fork
background: false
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

Use "$ARGUMENTS". Take the id `change-<name>`. Run `seefore list changes --workdir=<target>`.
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

## First reading with isolated readers

Work in a fresh context. Start four isolated subagents together, each with its own context.
If the person specified one reader after the id, start that reader alone.

| Reader | Lens |
| --- | --- |
| `seefore:plain` | A careful architect who will have to live with the design. Only this reader sees source code |
| `seefore:assumed` | What was decided without the person, in `assumed` or silently in the records |
| `seefore:failure` | The steps of each scenario the change moves, and each result of their flows |
| `seefore:trust` | By whose leave the data is where the change sends it |

Send each the same task with the resolved paths and marked lines. Give no opinion or other reader's findings.
> Review `<id>` in the model `<target>`. The file is `<target>/changes/<id>.yaml`. It touches these records.
> `<marked lines>`

To `plain` alone add a line for each folder in reach ("The code in reach: `<folder>` holds `<repository>`")
and each missing one ("Not in reach: `<repository>`"). Give no code folders to the other three.
Wait for all requested readers in the foreground. If isolation is unavailable, report it and stop.
Never substitute repeated readings in a shared context.

### Weigh the findings

1. Check every claim against the precise sentence that supports it, blocks first. Reject an unsupported
   "only", "all" or "never", or a request for permission already granted in `given`.
2. `plain` supplies a file and lines under `witness` for any point based on code. Before you keep it,
   open that file, in a folder you handed to `plain`, and verify those lines. Without a verified witness,
   keep only what the records independently prove. Its `code` observations stay in the report.
3. Inspect `outside` for issues another reader also found, human decisions, or a specific unmet need,
   context line or rule. Check that record. Retain the person's choices even if only one reader raised them.
4. Join duplicates. Rank verified findings raised by three or more independent readers higher.
   Keep a lone question. No count establishes a fact or changes severity.
5. Group numbers chosen within an agreed limit into one note naming it. Without a limit, review
   priority, batch size and response time separately. Drop retention claims without a stated term.
6. Join stale descriptions and unwalked prose into a note. Block only where a promised result is impossible.
   To fit ten points drop grouped notes first, then other notes, then speculative harm. Preserve questions.

In the final report include counts from each reader, points kept and cut by rule, and a short account of
what `plain` found in code.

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
`/seefore:answer <id> --workdir=<target>`. Leave counts and readiness out of the review file.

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
