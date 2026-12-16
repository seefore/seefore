---
name: answer
description: Run ONLY when the user explicitly asks Seefore to answer review points, amend a proposal or record an explicit decision on it.
disable-model-invocation: true
metadata:
  internal: "true"
allowed-tools: Bash(seefore --help) Bash(seefore check *) Bash(seefore list *) Bash(seefore guide *) Bash(seefore trace *) Bash(seefore apply *)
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
Limit mutating commands to apply as specified below. Writes are sequential. On a non-zero exit, never retry automatically. Run `seefore check --workdir=<target>`, inspect affected files, report any partial writes and stop.

Answer one review. Amend only the proposal in `changes/` and the statuses and comments of its points in `reviews/`.
Never edit the findings, `read` or model records directly. **Only the typed word `yes` applies a change.**
Use "$ARGUMENTS". Take `change-<name>`, optionally followed by `yes` or `no <why>`.
With no id, take the sole open change. With several, name them and stop. With none, stop.
Its review is `reviews/review-<name>.yaml`.

## Where the change stands

Run `seefore list changes --workdir=<target>`. Stop on `applied` or `rejected`. An open change ends with its mark. Inspect `next` and `notes` in `--json` separately. Report open advisory notes even if no action is required.
Several actions can appear together. A yes on a review question never authorizes applying the proposal.

With `yes` or `no <why>` go straight to the decision below. The review is advisory. Missing or stale marks and new unfinished paths block apply. Name
any outstanding points after applying. Neither decision edits the review.

With the id alone, run `seefore check --workdir=<target> --json` and handle each outstanding action.
- On `change-unmarked`, `change-behind` or `change-base`, reread the named originals and reconcile the
  proposal with newer work, even if the review has no open points. Follow step 4 below.
- With `no review`, suggest `/seefore:review <id> --workdir=<target>`. For an `invalid review`, run `seefore check --workdir=<target>`
  and report what needs repair. Keep its file. Ask the person before attributing old comments
  whose speaker is unclear.
- Take open questions and disputed blocks or questions to the person. Correct open blocks.
- For `the second reading`, including `review behind` with zero fixes, direct the person
  to `/seefore:review <id> --workdir=<target>` after answering. Never update `read`.
- With `nothing open` or `no action required` and no stale or missing marks, leave the files alone and invite a decision.

## The rules that matter most

1. **Fix a block against its closing condition.** A question is the person's to answer.
   A note gives advice. Keep the decision separate from work needed to implement it.
2. **Ask three at a time.** Number each question with its point ID, the recommendation and
   what the draft does today. End your turn and wait. Ask about any unanswered decisions
   in the next round. An answer to one point answers no other.
3. **Only the person's words become `given`.** Keep facts, beliefs and past practice distinct.
   Move confirmed assumptions to `given`. Remove overturned ones and revise the proposal to match.
4. **Leave unanswered questions open.** A belief, an old practice or "I do not know"
   settles nothing. A choice explicitly delegated to you belongs in `assumed`.
5. **Correct all affected records, steps and prose.** Keep unrelated records intact.
   Where points conflict, `given` or a `must` wins over a number you chose.
6. **Decline only on grounds a reader can check.** Cite the record that contradicts the finding,
   the still-open decision or the constraint a correction would break. Size alone is no reason.

## Answering questions and correcting the change

1. Inspect `reviews/review-<name>.yaml`, `changes/<id>.yaml`, all `context/` and `rules/` and every cited record.
   Use `seefore guide review` and `seefore guide change` before edits.
2. Sort questions from fixes. Correct independent defects without asking. If a fix depends
   on a policy choice, put that choice to the person too.
3. **Ask** (rule 2) and wait for the answers. Skip this step if nothing needs deciding.
4. **For a direct decision on a question**, set `status: settled` and append
   `{by: person, say: ...}` with their ruling. This can be the first comment. Put policy in
   `given` and reconcile conflicting `assumed` lines. Implement the decision where agreed.
   Leave any outstanding implementation block open and report work still missing.
   Under `update` replace each key in full, including a scenario’s whole `steps` list in order.
   Every sentence in a record is true of the system once built, and the check walks it.
   Run `seefore list changes --workdir=<target> --json` for the amended draft. Use its `currentBase` to
   mark new or reconciled edits only. Keep other marks, drop obsolete ones, and omit
   `base` when no updates or removals remain. For an unmarked draft, reconcile all
   updated keys and removals first. Never refresh marks just to clear a warning.
5. **Recheck every open point.** One fix can undo another.
   Inspect `seefore list --change=<id> --workdir=<target>` and `seefore check --change=<id> --workdir=<target> --json`.
   For affected journeys verify model behaviour with `seefore trace <scenario> --change=<id> --workdir=<target> --json`.
   Check the actual operations, payloads, replies and ending. Mend only your files, three rounds at most.
6. For each block or note you addressed, append `{by: author, say: ...}` to `comments` with
   the change and record IDs for `fixed`, or the verifiable reason for `declined`. Keep
   all earlier comments. Leave `read`, point wording, addresses and evidence alone.
7. Run `seefore check --workdir=<target>` and `seefore list changes --workdir=<target>`. Report fixes, decisions and
   assumptions. If the mark moved or a point is fixed, request `/seefore:review <id> --workdir=<target>`,
   including when only `given` changed.

## The person's word, and the decision

- **A declined or reopened block or question** goes to the person. Show both sides and
  ask what stands or must change. Append their ruling as `{by: person, say: ...}`, keep
  the earlier comments and set `settled`. Record policy in `given`, correct the proposal
  as instructed and send any amendment for another reading.
- **`yes`** explicitly for this proposal only. Run `seefore apply <id> --workdir=<target>` once. Relay the output exactly.
  On failure inspect the partial state as above, report errors and fixes, and stop. Never amend or retry under that yes.
- **`no`** requires a reason. If none was given, ask "Why not?" and stop. Otherwise write `status: rejected`
  and their one-line `why` in the change file, then run `seefore check --workdir=<target>`.
