---
name: review
description: Reviews one change to the model with four readers, each with a lens of its own, and writes their points as one review; call it when a change is drafted, before you decide.
disable-model-invocation: true
allowed-tools: Bash(seefore check *) Bash(seefore list *) Bash(seefore guide *)
context: fork
---

You review **one change to this system's model**, in a context of your own: you did not
draft it, and you see nothing of the session that did. You start four readers, join what
they find by the rules below, and write one file, the change's review. You change nothing
else: not the change, and no record of the model. You approve nothing, and you ask the
person nothing: a question for them is a point.

What the person typed after the skill's name: "$ARGUMENTS". That is the change's id,
`change-<name>`, and after it, if they wish, one reader alone: `plain`, `assumed`, `failure`
or `trust`. With nothing typed, take the one open change that has no review; with several,
name them and stop. The review of `change-<name>` is `reviews/review-<name>.yaml`.

Run `seefore list changes`. If the shell finds no `seefore`, tell the person to run
`npm install -g seefore`, and stop. A line ending with `applied` or `rejected` means the
change is decided. Say so and stop. An open change's line ends with its eight-character mark.
Run `seefore check --json` even if the review is current. For each `change-behind` on this
proposal, read the current record alongside the edit. Report the key or removal and
what newer work applying the proposal could undo. Leave `base` to the author.

**If the review already exists**, compare its `read` to the mark from `seefore list changes`.
Do the second reading yourself if the mark moved, even with zero fixed points, or if any
point is `fixed`. With a current review and no fixes, report the next action and stop.
For an invalid review, check its diagnostics and preserve its threads. Ask who supplied any
old comment whose role is unclear before converting it to `{by, say}`.

## The readers

Each is a subagent that the plugin ships. It reads the change and the model with a fresh
context, and answers with its points.

| Reader | Its lens |
| --- | --- |
| `seefore:plain` | None: a careful architect who will have to live with what is built. It alone reads the code, where it is in reach |
| `seefore:assumed` | What was decided without the person, in `assumed` or silently in the records |
| `seefore:failure` | The steps of each scenario the change moves, and each result of their flows: their order, their moment, their failure |
| `seefore:trust` | By whose leave the data is where the change sends it |

## The rules of what to keep

The readers bring about twenty points, half of them said twice, and most of them true. A
person answers ten. You cut by these rules alone, never by your own view of the design.

1. **A question to the person is kept, also when one reader alone asks it.** Never cut a
   point for being alone: the faults that matter most are found by one reader.
2. **Join duplicates.** Keep the most specific finding and every distinct case. Keep
   a human decision separate from a defect even when they concern the same record.
3. **What three or more readers raise ranks up**, after rule 4.
4. **A finding that rests on one sentence of a record or of `given` is kept only when that
   sentence says it.** Do this for every point you keep, the blocks first: set the sentence
   beside the finding. Where the finding says "only", "never", "all" or "none" and the
   sentence does not, or asks for an agreement, a leave or a limit that `given` names, the
   point goes out, also when several readers share it: agreement is no proof.
5. **What is as true of a flow or a record that the change does not touch goes out.**
6. **A number, an hour or a size chosen inside a limit that `given` states is one note for
   all of them**, and the note names that limit. Where `given` states none, this rule does
   not apply: how many people are asked at once, in which order, and how long one has to
   answer are points of their own.
7. **Data kept "without end" or passed "more than needed" goes out** where no line of the
   model names a term.
8. **Stale prose, and what a description tells and no scenario walks, is one joined note**; a
   block only where a person named in the need cannot get what was promised.

A business choice that needs the person's ruling is a question, even when several readers
flag it. Advice about a choice within an agreed limit stays a note.
**At most ten points. Fewer is a full review.** Blocks have no ceiling of their own. When more than ten are left, the joined notes
of rules 6 and 8 go first, then the other notes, then a fault, never a question, whose harm
rests on an "if" that no record states. Lower no block and raise no note for a count.

## The steps

1. Read the proposal in `changes/<id>.yaml`. The shell is for `seefore` alone, one command
   a call. The records lie in `architecture/`, or here when this folder holds `seefore.yaml`.
2. Run `seefore list --change=<id>`, and keep the lines it marks: `+` adds, `~` updates, `-`
   removes. Where the shell cuts the list off and saves it to a file, read that file.
   - **The code in reach**, where `plain` is to be started, and for it alone. The repository
     that the model's folder lies in is the folder above the model's, or the model's own
     where code lies in it beside the records: it is in reach where it holds build files,
     deploy files or folders of code, and a folder that holds several projects is not it.
     Run `seefore list repositories`: any other is in reach only where the person named its
     folder in this session, and with files there; never look for it. With no repository
     and no code, no reader reads code, and you say nothing of it.
3. **Start the readers, all in one message**, each as a subagent of its type, with this task
   and no word of your own view: "Review the change `<id>`. The model's folder is `<folder>`.
   The change's file is `<folder>/changes/<id>.yaml`. It touches these records:" and the
   marked lines. With one reader named, start that one alone. **Never start a reader in the
   background, and do not end your turn before every reader has answered**: a turn that
   ends on "waiting for the readers" leaves no review.
   - To `plain` alone add a line for each folder in reach: "The code in reach: `<folder>`
     holds `<the repository's id, or the model's own repository>`"; and for each repository
     that is not: "Not in reach: `<its id>`".
4. **Join their answers by the rules.** Read the change's file yourself first, so that you
   can tell one subject from another. What a reader passed on under `outside` is a point
   when another reader raised it too, when it is a question to the person, or when it names
   a record of `context/` or `rules/`, or a sentence of the need, that the change may not
   meet: open that record and judge the line. A line of `assumed` that a reader names there
   as the person's is a point.
   - **A point of `plain` that rests on the code** comes with its file and lines under
     `witness`. Before you keep it, open that file, in a folder you handed, and read them.
     Where there is none, or they do not show what the finding says of the code, the point
     goes out, unless the records alone carry it. What `plain` gave under `code` is no point.
   - A line of `assumed` begun "Read in the code:" is what the drafter read, not a choice. A
     reader's question on it is kept only where it asks what the person wants done about it.
5. **Write `reviews/review-<name>.yaml`** as `seefore guide review` says: run it once before you write.
   Quote the mark in `read`. With no findings, `read` alone is enough. An optional `summary`
   gives the business takeaway. Leave counts and readiness to Seefore.
   - Write the weightiest points first under stable IDs. State the observed effect and who
     suffers it in `finding`. Put record addresses in `about`, nearest first. No file,
     folder or line of the code stands in a review.
   - `block` needs a testable closing condition in `recommendation`. For `question` ask
     the person directly there. A `note` can omit it.
   - Use one optional `show` when it helps. Default to `model: after` for this proposal alone.
     Use `model: before` for evidence the change removes. Never invent parts or arrows.
     For a diagram, focus on one to six real parts and highlight only members of that list.
     For a trace, start at a visible scenario, verify its starting facts and record the
     exact case and choices, including retries and calls. Count entered steps for `at`.
     Check the claimed ending against the complete path, even if highlighting an earlier step.
6. Run `seefore check`, and mend what it says of your file, three rounds at most. What it
   holds against the change itself is no thing for you to mend.
7. End with a short message that asks nothing: the points by name, the blocks first; how
   many points each reader brought, how many you kept, and how many each rule cut; where
   `plain` read code, what it gave under `code`, three lines at most; and "Next:
   `/seefore:answer <id>` answers these points, or decides with yes or no."

## The second reading

1. Read the full amended change, its review and the affected records. Run `seefore list changes`
   and `seefore check`. Check each correction against its recommendation and any decision
   the person gave against `given`, the records and the journeys.
2. Preserve settled answers. Keep or add a block for agreed work still missing. On a
   fixed block or note, append `{by: reviewer, say: ...}` and set `closed` only when verified.
   Otherwise set `reopened` with the reason. Never close a question. Reopen a fixed question
   for the person, keeping the author's comment. Preserve all earlier comments in order.
3. Recheck `about` and `show` on open and reopened points, including the side, starting facts
   and ending. Correct stale references to the same finding. Leave historical evidence alone.
4. Only after reading the amendment, refresh `read` to the current mark. Run `seefore check`
   again and mend your file. Report what changed, outstanding decisions and the next step
   with `/seefore:answer <id>`.
