# Review
> Status: `trial` | Folder: `reviews/` | Out of scope: verifying speaker identity, multiple reviews per change, blocking apply

## Shape
- `reviews/review-<name>.yaml` reads `changes/change-<name>.yaml`. Review ID `^review-[a-z0-9]+(?:-[a-z0-9]+)*$` and point ID `^[a-z0-9]+(?:-[a-z0-9]+)*$` each allow up to 80 characters.
- `read` holds the first eight hex digits of SHA-256 over UTF-8 JSON of the parsed change, omitting top-level `status` and `why` and sorting keys in every mapping. It covers the proposal alone.
- An address is `need`, a model record path, `flows/<id>#<outcome>` or `scenarios/<id>#<ending>` or `#<step-id>`. Use valid tags for outcomes, endings and explicit steps. An implicit step takes its flow or scenario ID. A reachable step link opens at that step even when all saved journeys skip it.

```yaml
read: "889a437d"            # required, eight lowercase hex digits
summary: string             # optional business takeaway, one line of 1..300 characters
points:                     # optional, stable point IDs, weightiest first
  no-refund-window:
    name: string            # required, one line of 1..100 characters
    severity: question      # required, block | question | note
    about: [need]           # required, 1..3 distinct addresses, nearest first
    finding: string         # required, observed effect and who it affects, 1..500 characters
    recommendation: string  # 1..300 characters, closing condition for a block, decision to ask for a question, optional for notes
    show: {kind: trace, scenario: scenario-refund, took: [ok, ok], case: 1, at: 1, ending: refunded}
    # or show: {kind: diagram, model: before, focus: [app-api, store-db], highlight: [app-api]}
    status: settled         # optional, open (default) | fixed | declined | closed | reopened | settled
    comments:               # append one per status change, repetitions allowed
      - by: person          # required, author | reviewer | person
        say: string         # required, one line of 1..300 characters
```

- Optional `show` uses only `model: after` (default, this proposal alone) or `model: before` (baseline). A missing preview, unreadable record or blocked walk leaves only dependent targets unavailable. Check Before evidence even when a readable open change lacks required fields.
- A trace requires a visible root `scenario` with an ordinary walk and an exact `took` sequence, possibly empty. Include retries and calls, skipping headings and skipped steps. Optional `case` starts at 1 (default). Optional `at` defaults to the last position. Zero shows the start, entered steps count from 1, then the ending if reached. Optional `ending` must match the full replay regardless of `at`. Without it a partial replay suffices.
- A diagram needs 1..6 distinct IDs in `focus`. Optional `highlight` is a nonempty distinct subset. Both use full person, system, group, app, component, store or resource IDs, including in history. Include ancestors and connections only between selected placements. Show resources at their stores. Mark additions and edits after, removals before, including groups drawn as badges.
- Check live targets only on open changes for `open` and `reopened` points. Missing targets are errors for a current reading and warnings for a stale one. Keep other targets as history. Always check form and status.
- A clear review is valid and current with no open or disputed blocks or questions and no fixes awaiting verification. A changed mark alone needs another reading. Notes alone need no action unless fixed.

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `review-id` | error | **IF** the review ID fails the pattern or length, **REJECT**. | Rename the file to `review-<name>.yaml`. |
| `review-no-change` | error | **IF** no change has the review's name, **REJECT**. | Use the change's name. |
| `review-read` | error | **IF** `read` is absent or fails its form, **REJECT**. | Quote the mark. |
| `review-point` | error | **IF** a point lacks its name, finding, severity or 1..3 distinct addresses, or uses an unknown severity, **REJECT**. | Supply the required fields. |
| `review-status` | error | **IF** a block or question lacks a recommendation, a question is closed, a status or comment is malformed, or the last speaker or count fails, **REJECT**. | Minimum and last speaker are 1 author for fixed/declined, 1 reviewer for closed, 2 ending with reviewer for reopened, 2 ending with person for settled (1 on a question). Open needs none. |
| `review-about` | error/warn | **IF** an address is malformed, **REJECT**. **IF** a live address including its fragment fails after and then before, **REPORT** at the reading's severity. | Cite an existing target. |
| `review-show` | error/warn | **IF** evidence is malformed, **REJECT**. **IF** a live replay fails or a selection cannot be drawn, **REPORT** at the reading's severity. | Check the selected side, choices, position and focus. |
| `review-many` | warn | **WHERE** the change is open, **IF** the review holds more than 12 points, **WARN**. | Keep the points that must be answered, and join two that say one fault. |
| `review-thread` | warn | **WHERE** the change is open, **IF** a point that is not `settled` has more than four comments, **WARN**. | Ask the person to settle it, and write their word as its last comment. |
| `review-invalid` | info | **IF** the selected preview has an invalid review, **REPORT** the advisory error. | Mend the review separately. |
| `review-behind` | warn | **IF** the change is open and its mark differs from `read`, **WARN** once. | Refresh after reading the amendment. Rename refreshes only current marks. |
## Golden Cases
| Input | Expected |
| :--- | :--- |
| `review-refund` with `read` alone | `PASS` |
| A block about `flows/flow-refund-order` and `need`; a point about `flows/flow-save-order#failed`, `scenarios/scenario-order#refused` and the step `scenarios/scenario-order#flow-save-order` | `PASS` |
| Points that are `fixed`, `closed` or `declined` with one comment, and `reopened` or `settled` with two | `PASS` |
| A `reopened` point whose two comments say the same words | `PASS` (a thread is a sequence: `comments` may repeat) |
| A person settles a question directly | `PASS` |
| Question without recommendation, closed by reviewer, wrong last speaker, one-comment settled block or string comment | `ERROR: review-status` |
| Trace of a hidden root, impossible or surplus choice, wrong case, position or ending | `ERROR: review-show` |
| Visible caller through a hidden step, partial replay, repeated retries outside saved examples | `PASS` |
| Diagram with `near`, missing focus, malformed or duplicate ID or highlight outside focus, even after a decision | `ERROR: review-show` |
| Fixed point citing removed targets, then reopened on a current reading | `PASS` then `ERROR: review-about` and `review-show` |
| Stale reading with both targets gone | `WARN: review-behind`, `review-about` and `review-show` |
| `review-returns`, where no `change-returns` is there | `ERROR: review-no-change` |
| No `read`; `read: 12345678` unquoted; `"c10dcc9"`; `"C10DCC9B"` | `ERROR: review-read` |
| A point with no `name`, or no `finding`, or `severity: major`, or no address, four addresses, or one address twice | `ERROR: review-point` |
| A block with no `recommendation`; `fixed` with no comment; `reopened` with one; `status: done` | `ERROR: review-status` (a note with no `recommendation` is a `PASS`) |
| `about: [apps/app-no-such]`; `flows/flow-save-order#saves`; `flows/flow-refund-order#declined`; `apps/app-api#placed` | `ERROR: review-about` |
| Thirteen points; a `reopened` point with five comments (a `settled` one with five is a `PASS`) | `WARN: review-many`; `review-thread` |
| A line added to `given` of the change after the reading | `WARN: review-behind` |
| `flow-save-order` renamed by `seefore rename` after the reading: the change names it | `PASS` (the rename writes the change's new mark in `read`; a `read` that was behind stays: `WARN: review-behind`) |
| A decided change, including thirteen points citing a removed record | `PASS` (history) |
| `reviews/refund.yaml`; a key `reviewer`; a key `owner` on a point | `ERROR: review-id`; `unknown-key` |
