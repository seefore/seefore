Review one design change. Write only its `reviews/review-<name>.yaml`. Never edit the proposal, decide it or
approve a design. Record questions for the person as points.

Use {{input}}. Take the id `change-<name>`. Run `seefore list changes --workdir=<target>`.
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

{{method}}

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
`{{answer}} <id> --workdir=<target>`. Leave counts and readiness out of the review file.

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
