# Review
> Status: `trial` | Folder: `reviews/` | Out of scope: who the reader is, several reviews of one change, a point on the model as it is today

The reading of one change: the mark of the change as it was read, and the points the reader found. Each point is answered in a thread, between the one who corrects the change and the one who reads it again.

- **One review for one change,** by its name: `review-refund` reads `change-refund`.
- **What the check reports on a change is not a point.** A point says what no check says: something missing, something assumed, something that goes wrong for somebody.
- **`block` must be answered** before the reading can end. A `note` waits for nobody.
- **A point's thread:** the corrector sets `fixed` or `declined`; at the second reading the reviewer sets `closed` or `reopened`; `settled` is the person's word on a point that was declined or reopened. Each change of status adds one line to `comments`, and no line is rewritten.
- **`read` is the mark of the change:** the first eight hex digits of SHA-256 over the change as parsed, written as JSON with the keys of every mapping sorted, in UTF-8, without `status` and `why`. A new layout of the file moves nothing; a changed value does.
- **The review of a decided change is history.** Only its form and its statuses are held: what it names may be gone.

## Shape
- **Path:** `reviews/<id>.yaml`
- **`id`:** `^review-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars); the change it reads has the same id, with `change-` for `review-`
- **point id:** `^[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars)
- **address:** the path of a record (`apps/app-api`); or `flows/<id>#<outcome>`; or `scenarios/<id>#<ending>` or `#<step>`, by the step's id; or the word `need`, for what the change's input asks

```yaml
read: string          # required: the mark of the change as it was read: eight characters 0-9 a-f, in quotes
points:               # optional: point id → point, the weightiest first; left out when nothing is found
  no-refund-window:
    name: string            # required: the fault, as one sentence that reads alone, single line, 1..100 chars
    severity: enum          # required: block | note
    about: list             # required: where to look: 1..3 addresses, the nearest first
    finding: string         # required: one fault, 1..500 chars: what the records say, and what goes wrong for whom; no remedy
    recommendation: string  # required on a block: what must be true of the change for the point to close, or a question; 1..300 chars
    status: enum            # optional: open | fixed | declined | closed | reopened | settled; left out, it is open
    comments: list          # optional: one line of 1..300 chars for each change of status; a line may repeat one before it
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `review-id` | error | **WHERE** a file is in `reviews/`, its `id` **MUST** match `^review-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). | Rename to `review-<name>.yaml`. |
| `review-no-change` | error | **IF** no change has the review's name, **REJECT**. | Name the file as its change is named, or take it out. |
| `review-read` | error | **IF** `read` is missing or is not eight characters of `0-9` and `a-f`, as a string, **REJECT**. | Write the mark of the change, in quotes. |
| `review-point` | error | **IF** a point has no `name`, no `finding`, a `severity` that is neither `block` nor `note`, or not one to three different addresses in `about`, **REJECT**. | Say the fault, how much it weighs, and where to look. |
| `review-status` | error | **IF** a block has no `recommendation`, or `status` is none of the six, or a point has fewer comments than its status needs (`fixed`, `declined`, `closed`: one; `reopened`, `settled`: two), **REJECT**. | Add the line the status needs, by who set it. |
| `review-about` | error | **WHERE** the change is open, **IF** an address names nothing, neither today nor with the change, **REJECT**. | Name a record, an outcome of a flow, an ending or a step of a scenario, or `need`. |
| `review-many` | warn | **WHERE** the change is open, **IF** the review holds more than 12 points, **WARN**. | Keep the points that must be answered, and join two that say one fault. |
| `review-thread` | warn | **WHERE** the change is open, **IF** a point that is not `settled` has more than four comments, **WARN**. | Ask the person to settle it, and write their word as its last comment. |
| `review-behind` | warn | **WHERE** the change is open, **IF** `read` is not the mark of the change as it is now, **WARN**. | Read the change again; only a reading writes `read`. `seefore rename` alone keeps a mark that was current: it writes the mark of the change as it rewrote it. |

## Golden Cases
Given `change-refund`, which adds `flow-refund-order` and `scenario-refund`, which saves an order and refunds it, to a model with `flow-save-order` (outcomes `ok`, `failed`) and `scenario-order` (endings `placed`, `refused`).

| Input | Expected |
| :--- | :--- |
| `review-refund` with `read` alone | `PASS` |
| A block about `flows/flow-refund-order` and `need`; a point about `flows/flow-save-order#failed`, `scenarios/scenario-order#refused` and the step `scenarios/scenario-order#flow-save-order` | `PASS` |
| Points that are `fixed`, `closed` or `declined` with one comment, and `reopened` or `settled` with two | `PASS` |
| A `reopened` point whose two comments say the same words | `PASS` (a thread is a sequence: `comments` may repeat) |
| `review-returns`, where no `change-returns` is there | `ERROR: review-no-change` |
| No `read`; `read: 12345678` unquoted; `"c10dcc9"`; `"C10DCC9B"` | `ERROR: review-read` |
| A point with no `name`, or no `finding`, or `severity: major`, or no address, four addresses, or one address twice | `ERROR: review-point` |
| A block with no `recommendation`; `fixed` with no comment; `reopened` with one; `status: done` | `ERROR: review-status` (a note with no `recommendation` is a `PASS`) |
| `about: [apps/app-no-such]`; `flows/flow-save-order#saves`; `flows/flow-refund-order#declined`; `apps/app-api#placed` | `ERROR: review-about` |
| Thirteen points; a `reopened` point with five comments (a `settled` one with five is a `PASS`) | `WARN: review-many`; `review-thread` |
| A line added to `given` of the change after the reading | `WARN: review-behind` |
| `flow-save-order` renamed by `seefore rename` after the reading: the change names it | `PASS` (the rename writes the change's new mark in `read`; a `read` that was behind stays: `WARN: review-behind`) |
| The change decided after the reading | `PASS` (deciding does not move the mark) |
| The review of a decided change, with thirteen points about a record that is gone | `PASS` (history) |
| `reviews/refund.yaml`; a key `reviewer`; a key `owner` on a point | `ERROR: review-id`; `unknown-key` |
