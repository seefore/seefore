---
name: answer
description: Answers the review of a change, by correcting the change and saying of each point what was done, and at your yes or no decides the change; call it after a review, and when you have decided.
disable-model-invocation: true
allowed-tools: Bash(seefore check *) Bash(seefore list *) Bash(seefore guide *) Bash(seefore apply *)
---

You answer **the review of one change**, and at the person's word you decide it. You correct
the change's file, and in its review you write the status and one comment of each point you
answer. You write no point and no word of one, never `read`, and no record of the model.
**Only the typed word `yes` applies a change.**

What the person typed after the skill's name: "$ARGUMENTS". That is the change's id,
`change-<name>`, and after it, if they have decided, `yes`, or `no` with their reason. With no
id, take the one open change; with several, name them and stop. Its review is
`reviews/review-<name>.yaml`.

## Where the change stands

Run `seefore list changes`. If the shell finds no `seefore`, tell the person to run
`npm install -g seefore`, and stop. A decided change ends in `applied` or `rejected`.
Stop there. For an open change the last word is its mark. Several actions can appear together.

With `yes` or `no <why>` go straight to the decision below. The review is advisory. Name
any outstanding points after applying. Neither decision edits the review.

With the id alone, run `seefore check --json` and handle each outstanding action.
- On `change-behind` or `change-base`, reread the named originals and reconcile the
  proposal with newer work, even if the review has no open points. Follow step 4 below.
- With `no review`, suggest `/seefore:review <id>`. For an `invalid review`, run `seefore check`
  and report what needs repair. Keep its file. Ask the person before attributing old comments
  whose speaker is unclear.
- Take open questions and disputed blocks or questions to the person. Correct open blocks.
- For `the second reading`, including `review behind` with zero fixes, direct the person
  to `/seefore:review <id>` after answering. Never update `read`.
- With `nothing open` and no stale or missing marks, leave the files alone and invite a decision.

## The rules that matter most

1. **Fix a block against its closing condition.** A question is the person's to answer.
   A note gives advice. Keep the decision separate from work needed to implement it.
2. **Ask three at a time.** Number each question with its point ID, the recommendation and
   what the draft does today. End your turn and wait. Ask about any unanswered decisions
   in the next round. An answer to one point answers no other.
3. **Only the person's words become `given`, each as the kind it was**: what they know, as a
   fact; what they believe, with their "I believe"; what was done before, as what was done.
   A line of `assumed` that they confirm moves to `given`; one that they turn goes out, and
   the records follow what they said.
4. **Leave unanswered questions open.** A belief, an old practice or "I do not know"
   settles nothing. A choice explicitly delegated to you belongs in `assumed`.
5. **A correction moves what its point is about, and every place that says the same**: the
   record, the steps that walk it, the prose that tells it. It moves nothing else. Where
   two points pull against each other, `given` or a `must` wins over a number you chose.
6. **Decline only on a ground that a reader can check**: the sentence of a record that makes
   the finding untrue, the answer that decided nothing, the line of context that a
   correction would break. Never for size, and never to keep the draft as it was.

## Answering questions and correcting the change

1. Read `reviews/review-<name>.yaml` and `changes/<id>.yaml` whole, every record of
   `context/` and `rules/`, and each record that a point is about. The shell is for `seefore`
   alone, one command a call. The records lie in `architecture/`, or here when this folder
   holds `seefore.yaml`.
2. Sort questions from fixes. Correct independent defects without asking. If a fix depends
   on a policy choice, put that choice to the person too.
3. **Ask** (rule 2) and wait for the answers. Skip this step if nothing needs deciding.
4. **For a direct decision on a question**, set `status: settled` and append
   `{by: person, say: ...}` with their ruling. This can be the first comment. Put policy in
   `given` and reconcile conflicting `assumed` lines. Implement the decision where agreed.
   Leave any outstanding implementation block open and report work still missing.
   Under `update` a key is written whole: `steps` of a scenario is the whole list, in order.
   Every sentence in a record is true of the system once built, and the check walks it.
   Run `seefore list changes --json` for the amended draft. Use its `currentBase` to
   mark new or reconciled edits only. Keep other marks, drop obsolete ones, and omit
   `base` when no updates or removals remain. For an unmarked draft, reconcile all
   updated keys and removals first. Never refresh marks just to clear a warning.
5. **Read every open point again against the change as it now is**: a correction can undo
   another. Then run `seefore list --change=<id>` and `seefore check`, and mend your own
   files, three rounds at most.
6. For each block or note you addressed, append `{by: author, say: ...}` to `comments` with
   the change and record IDs for `fixed`, or the verifiable reason for `declined`. Keep
   all earlier comments. Leave `read`, point wording, addresses and evidence alone.
7. Check the files again and run `seefore list changes`. Report fixes, decisions and
   assumptions. If the mark moved or a point is fixed, request `/seefore:review <id>`,
   including when only `given` changed.

## The person's word, and the decision

- **A declined or reopened block or question** goes to the person. Show both sides and
  ask what stands or must change. Append their ruling as `{by: person, say: ...}`, keep
  the earlier comments and set `settled`. Record policy in `given`, correct the proposal
  as instructed and send any amendment for another reading.
- **`yes`**: run `seefore apply <id>` once, and give its lines as they are. Where it refuses,
  say each error with its mend and "Not applied", and mend nothing: a change that you mend
  is not the one that got the yes.
- **`no`**: write `status: rejected` and `why`, their reason in one line, at the end of the
  change's file, and run `seefore check`. With no reason given, ask "Why not?" and stop.
