# Change
> Status: `trial` | Folder: `changes/` | Out of scope: the review of a change (`review.md`), merging two changes, an order between changes, a change to a change

- **Start with the person's input.** Record their answers in `given` and each choice made without them in `assumed`, with what would change it. A proposal may have no body. Write `name` last.
- **A change is held alone, against the model as it would be.** That model is checked, walked and judged like any other; a change with an error of its own is not laid. What it says that today's model does not is reported on the change, each under its own check. Two problems are the same only when they name the same thing: the same ending and the result that led to it, the same step, the same Data. A rule's own faults and warnings count too: a change that leaves a rule unjudged, or looking at nothing, is told so. A fault the model has today is not laid on the change, nor one that today's model only withholds: where a record's error keeps a rule from being judged or a scenario from being walked, both are done all the same for this comparison.
- **Once decided, it bears `status`** and is read in its form alone: its keys, paths and status, not the records it holds. `applied` is written by `seefore apply`, never by hand. `rejected` needs the person's reason in `why`.
- **Compare declarations by ID.** Each projection is compared with today's base. `seefore check --against=<dir>` also compares that folder's base with today's. Both bases exclude changes and reviews. Neither a change nor a review can act in a walk or be judged by a rule.
## Shape
Use `changes/<id>.yaml` with `id` matching `^change-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). Each record path pairs a model folder with an ID that fits it, as in `apps/app-ledger`. Exclude `changes` and `reviews`.
```yaml
name: string        # required: what the change is called, single line, 1..100 chars; written last
prompt: string      # required: what the person asked for, 1..4000 chars
given: list         # optional: what the person answered when asked, 1..15 lines of 1..300 chars
assumed: list       # optional: what the assistant chose without the person, 1..15 lines of 1..300 chars
base: map           # optional, original marks by path, one per updated key or one for a whole removal
add: map            # optional: path of a record → the record, whole, as its file would hold it
update: map         # optional, path → changed keys only, each replaced whole or cleared with null
remove: list        # optional: paths of the records that go
status: enum        # only once decided: applied | rejected
why: string         # only with `status: rejected`: the person's reason, single line, 1..300 chars
```
## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `change-id` | error | **WHERE** a file is in `changes/`, its `id` **MUST** match `^change-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). | Rename to `change-<name>.yaml`. |
| `change-input` | error | **IF** `name` or `prompt` is missing, **REJECT**. | Write what was asked for; name the change last. |
| `change-path` | error | **IF** a key of `add` or `update`, or an item of `remove`, is not the path of a record, **REJECT**. | Name the record by its folder and its id, as `apps/app-ledger`. |
| `change-twice` | error | **IF** one record is named twice in a change, under any of `add`, `update` and `remove`, **REJECT**. | Keep it in one place. A record replaced by another takes another id. |
| `change-add-exists` | error | **IF** an open change adds a record that is there, **REJECT**. | Put the keys that change under `update`, or take another id. |
| `change-no-record` | error | **IF** an open change edits a missing record or removes one still named in the projected model, **REJECT**. | Mend the path, or put the record under `add`. |
| `change-base` | error | **IF** present, `base` **MUST** be nonempty and cover exactly the updated paths with a map of their edited keys and the removed paths with single marks, even after a decision. A mark is the first eight lowercase hex digits of SHA-256 of the entire parsed value as JSON with mapping keys sorted, or `"absent"` for a missing key. | Reconcile edits before copying marks from `currentBase` in `seefore list changes --json`. |
| `change-unmarked` | warn | **IF** an effective update or removal lacks `base` or the original is ambiguous or malformed, **WARN**. Both apply modes refuse missing or stale marks and new `review` paths by root, step and reason. | Check originals against `currentBase` and complete new paths. |
| `change-behind` | warn | **IF** an open change would overwrite a key or remove a record whose mark differs from `base`, **WARN** at each such edit. Skip unresolved targets and edits with no effect. `rename` moves paths and carries forward only current marks on open changes. | Reread the record and preserve newer work before refreshing its mark. |
| `change-status` | error | **IF** `status` is neither `applied` nor `rejected`, or `rejected` has no `why`, or `why` stands without `rejected`, **REJECT**. | Leave `status` out while the change is open; give the reason for a no. |
| `change-rule` | warn | **IF** a rule disappears, gains `debt` IDs (including on addition), or its selectors or demands change, **WARN** once for that rule, naming any new exceptions. | Confirm the edit or restore the rule. |
| `change-ending` | warn | **IF** a scenario, ending or `unchanged` target disappears, or a new `require` alternative fails to include all facts of any one old alternative with equal or narrower tag sets, **WARN** once per ending or removed scenario. Absent `require` accepts anything. Include hidden scenarios. | Confirm the edit or restore the check. |
| `change-journey` | warn | **IF** a starting case, trigger or input is lost, a guard changes without strengthening, a failure exit becomes `next` or a step with either safeguard disappears, **WARN** by effective step ID where applicable. | Check the lost path or safeguard. |
| `change-operation` | warn | **IF** a flow loses or replaces a `read`, `send`, `reply`, `create`, `update` or `delete`, changes its target, drops carried Data, adds request Data, loses an outcome or assignment, changes success class or loses a response on a send outcome (including `later`), **WARN** per operation. Match by verb and connection and resolve payloads in each model, even on untouched flows. | Confirm the edit or restore the operation. |
| `change-incomplete` | error / info | **IF** the reference cannot be read, **FAIL**. **IF** a comparison lacks a usable declaration, name it and skip only the affected check or operation. Report an error for a reference fault and information for a current or proposed fault. A unique ID suffices for rule removal. | Mend the declaration or choose a readable reference. |
| `change-no-effect` | warn | **IF** an `update` writes a key as the record has it, or takes out a key the record has not, **WARN**. | Remove the key, its mark and empty maps. |
| `change-same-key` | warn | **IF** two open changes update the same key of one record to two values, **WARN** on both. | Apply one, then write the other against what it left. |
## Golden Cases
| Input | Expected |
| :--- | :--- |
| A proposal with only `name`, `prompt`, `given` and `assumed`, or additions only. Then an unmarked app rename clearing `description` | `PASS`, then `WARN: change-unmarked` per edit |
| Empty or malformed marks, extra or missing key, record mark for an update | `ERROR: change-base`. With valid syntax and resolvable edits, listing still returns the complete candidate. |
| A later addition to a marked list, a later edit to a removed record, or a new value for a marked absent key | `WARN: change-behind` for each. No drift warning for an unrelated key, reordered mapping, already intended value or decided change. |
| Add a refund flow and a scenario saving before refunding. Then omit the save step. | `PASS`, then `ERROR: rules/rule-refund-needs-a-saved-order` on the change |
| `add` a scenario that ends `refunded` with no step that refunds | `ERROR: run-ending`, on the change |
| Lose a concrete start, trigger, input, guard or guarded step, remove a step with a failure exit or continue from one | `WARN: change-journey`. No warning for the reverse, reordered arrivals or equivalent starting cases. |
| Remove `flow-save-order` while still named, drop only its `create`, replace an update with a delete, or remove a send | `WARN: change-operation` in each case, also `ERROR: scenario-steps` in the first |
| Leave a failing ending alone, narrow a demand or reorder alternatives. Then replace `refunded` with `saved` or drop a fact. | No comparison warning, then `WARN: change-ending` even if the walk now passes |
| `--against` a deleted rule with invalid debt, an added exception, reordered debt or a faulty context line | `change-rule` at `seefore.yaml:1:1` with the old path and no `field`, `change-rule` at `debt`, nothing, nothing |
| A rule of shape that is broken today but not judged, because a part has an error; a change that only mends the part | nothing is laid on the change: the break was there |
| `flow-refund-order`, and a scenario that refunds with no save before it, whose step names `flow-refund-ordr`; a change that mends the step | `ERROR: rules/rule-refund-needs-a-saved-order`, on the change (the walk cannot take a step that names no flow, so today the break was not there) |
| An ending that fails today, and a change that makes a second ending of the same scenario fail; a step of a flow at a shared component with no `in` today, and a change that gives it one and takes it from another step of that flow | `ERROR: run-ending`, on the change, for the second ending alone; `ERROR: step-host`, on the change, for the other step (a fault at a step names it by its id) |
| A record with an error today, and a change elsewhere that adds a scenario whose ending fails, or a connection that breaks a rule | `ERROR: run-ending`; `ERROR: rules/<id>`; each on the change (the error withholds nothing of the comparison) |
| `update` of a rule so that it names a table that is not there; so that it holds a key of another kind; so that it looks at nothing | `ERROR: rule-ref`; `ERROR: rule-shape`; `WARN: rule-looks-at-nothing`, each on the change, with `WARN: change-rule` |
| `update` of a rule's `must` to allow one more state; `remove` of a rule | `WARN: change-rule` alone (the rule is still well formed, or gone) |
| `add` a rule without debt, then add it with `debt: scenario-order` | No `change-rule`, then one `WARN: change-rule` naming `scenario-order` in check and apply |
| Redirect a write by a flow with a bad actor, or drop a write on a connection with a bad technology reference. Then widen the connection's permissions alone. | `WARN: change-operation` at the connection or flow edit, then no warning |
| An invalid verb or target, or an unreadable connection alongside a second write that disappears | `change-incomplete` for the unusable declaration and `WARN: change-operation` only for the lost second write |
| A change with no `name`, or no `prompt` | `ERROR: change-input` |
| `add: {flow/flow-x: …}`; `update: {flows/app-api: …}`; `remove: [changes/change-refund]`; `remove: [reviews/review-refund]` | `ERROR: change-path` |
| `add` of `apps/app-api`, which is there; `update` or `remove` of a record that is not | `ERROR: change-add-exists`; `change-no-record`; neither is laid. A removal leaving a stale step host also blocks apply |
| `update` and `remove` of one record | `ERROR: change-twice` |
| `update` of `name` to what it is; `description: null` on a record with no description | `WARN: change-no-effect` |
| `applied` even with an existing addition or unknown record key, or `rejected` with `why`. Then `rejected` without `why`, `why` alone or `status: done` | `PASS`, then `ERROR: change-status` |
| Two open changes that update `name` of `apps/app-api` to two names; then to one name | `WARN: change-same-key`, on both; nothing |
| `changes/refund.yaml`; a key `owner` | `ERROR: change-id`; `unknown-key` |
