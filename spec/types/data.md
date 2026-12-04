# Data
> Status: `trial` | Folder: `data/` | Out of scope: `sensitivity`, where a thing is kept, where a fact may change, two items of one Data

A named thing that a flow carries or changes, with the symbolic facts a scenario tracks about it.

- **A state is what the scenario has confirmed so far**, not hidden runtime truth. Every fact starts `unset` until a flow sets it (`02-run.md`); keep a tag such as `unknown` for a fact that was asked for and got no answer.
- **One thing, one record.** Every tracked fact is a named **group** inside `states` (`{auth: [...], signature: [...]}`), so adding another fact never changes existing references. A copy of a thing that is kept in another place, and whose state can differ from the original's, is a `Data` record of its own. What a part has learned about a thing is a group of that thing.
- **One fact, one usual name.** Where a Data tracks a single fact, name its group `status`. A tag belongs to its group, so two groups may hold the same tag.
- **Absence is an explicit tag** (e.g. `unsigned`, `none`), never empty/null, so a condition can name it.

## Shape
- **Path:** `data/<id>.yaml`
- **`id`:** `^data-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars)
- **group, tag:** each a `tag` (see `01-base.md`)
- **state map:** `{<data id>: {<group>: <tag>}}`, the one way another record names states. All its entries must hold together. A tag may be a list, meaning any of them, or the reserved `unset`, unless the field is marked **exact** (it sets a state).

```yaml
name: string          # required: single line, 1..100 chars
description: string   # optional: 1..2000 chars
states: map           # optional: nonempty map of group → list of ≥ 2 unique tags
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `data-id` | error | **WHERE** a file is in `data/`, its `id` **MUST** match `^data-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). | Rename to `data-<name>.yaml`. |
| `data-name` | error | **IF** `name` is missing on a Data, **REJECT**. | Add `name: <string>`. |
| `data-states` | error | **IF** `states` is present and is not a nonempty `map` of `tag` group → `list` of ≥ 2 unique `tag`s, **REJECT**. | Use named groups (`{status: [a, b]}`), ≥ 2 unique tags each, none a reserved word; omit for carried-only Data. |
| `state-ref` | error | **WHERE** a field of any record is a state map, **IF** it is not a nonempty `map`, or a key is not an existing `data-*` with `states`, or its value is not a nonempty `map` of that Data's groups → its tags or `unset`, or an exact state map holds a list or `unset`, **REJECT**. | Use the full Data id, one of its groups, and tags of that group. |

## Golden Cases
| Input | Expected |
| :--- | :--- |
| `data/data-voucher.yaml` (`name: Discount voucher`, `states: {status: [presented, authorized, rejected, burned]}`) | `PASS` |
| `data/data-document.yaml` (`name: Document`, `states: {auth: [unknown, unauthorized, authorized], signature: [unsigned, signed]}`) | `PASS` |
| `states: {auth: [unknown, authorized], signature: [unknown, signed]}` | `PASS` (a tag belongs to its group) |
| `data/data-receipt.yaml` (`name: Receipt`) | `PASS` (carried only) |
| `data/voucher.yaml` (`name: Voucher`) | `ERROR: data-id` |
| `data/data-order.yaml` (`states: {status: [unconfirmed, saved]}`) | `ERROR: data-name` |
| `states: [presented, authorized, rejected, burned]` | `ERROR: data-states` (flat list rejected) |
| `states: {}` or `states: {signature: [signed]}` or `states: {status: [saved, saved]}` | `ERROR: data-states` |
| `states: {Signed By: [unsigned, signed]}` or `states: {status: [true, false]}` or `states: {status: [saved, Not Sure]}` | `ERROR: data-states` |
| `states: {step: [1st, 2nd]}`, or a tag of 41 chars | `ERROR: data-states` (a tag starts with a letter, ≤ 40 chars) |
| `states: {enabled: [off, on]}` or `states: {verified: [no, yes]}` or `states: {status: [unset, saved]}` | `ERROR: data-states` (reserved words) |
| `states: {status: [saved, held], status: [none, spent]}` | `ERROR: yaml-strict` (a group written twice) |
| `stored_in: resource-orders` or `fields: [{name: status}]` | `ERROR: unknown-key` |
| State map `{data-voucher: {status: burned}}` | `PASS` |
| State map `{data-document: {auth: authorized, signature: signed}}` | `PASS` (both must hold) |
| State map `{data-voucher: {status: [presented, authorized]}}`, or `{data-voucher: {status: unset}}` | `PASS` (any of; not set yet); `ERROR: state-ref` where the field is exact |
| State map `{data-voucher: burned}` or `{voucher: {status: burned}}` or `{data-receipt: {status: kept}}` | `ERROR: state-ref` (no group; no full id; a Data without `states`) |
| State map `{data-voucher: {use: burned}}` or `{data-voucher: {status: expired}}` or `{data-voucher: {status: []}}` | `ERROR: state-ref` (no such group; no such tag; an empty list) |
| State map `{}` or `{data-voucher: {}}` | `ERROR: state-ref` |
