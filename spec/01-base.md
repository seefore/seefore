# 01 — Base Format & Primitives
> Status: `trial` | Out of scope: record-specific fields, cross-record references

## Model Root (`seefore.yaml`)
A model directory MUST contain `seefore.yaml` at its root, with record files in `<folder>/<id>.yaml` (filename without `.yaml` is its `id`). The folders are `features`, `systems`, `people`, `groups`, `apps`, `components`, `stores`, `resources`, `connections`, `technologies`, `data`, `flows`, `scenarios`, `rules`, `context`, `repositories`, `changes` and `reviews`.

```yaml
# seefore.yaml (strict YAML, no unknown keys)
format: 3             # required integer
name: string          # required: model name, single line, 1..100 chars
```

## Shape (Shared Primitives)
Every file (`seefore.yaml` and `<folder>/<id>.yaml`) is one UTF-8 strict YAML mapping.

```yaml
# Standard types used in types/*.md:
id:      string   # ≤ 80 chars, kind-prefixed kebab-case (regex per type)
string:  string   # non-blank; trimmed; single-line where marked (default max: 100 / 2000)
enum:    string   # one of the fixed values listed on the field
list:    list     # ≥ 1 unique item (unless marked otherwise)
map:     map      # YAML mapping of ≥ 1 key; the rule of its type says what it holds
true:    boolean  # the YAML boolean literal, never a string; `true | false` where a field says so
tag:     string   # YAML string, ≤ 40 chars, ^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$; never true, false, null, yes, no, on, off, y, n, unset
```

- **Reserved tag words:** other YAML readers turn them into booleans or null, so a model would not read the same everywhere. They are refused in quotes too. `unset` is the state of a fact that nothing has set yet (`02-run.md`).
- **`id` and `tag` are checked by the rule of the type that uses them** (`<type>-id`, `data-states`, `flow-outcomes`, `ending-form`).

## Inside
A component is in its app or apps, an app in its system, a resource in its store, and a store in a system or an app. A group may stand between a system and its apps or stores, or between an app and its components or stores. Follow `in` through the group to find the owner ([Group](types/group.md)).

| Question | Answer | Asked by |
| :--- | :--- | :--- |
| Is a thing at a place? | It is the place, or it is in it at any depth. | rules of place and of state, picks, `within` |
| Where is a Data during a walk? | At an app, or in a resource. A component counts as its app, and one in several apps as the app its step names. A store with no resource named is one place with each of its resources. | `02-run.md` |
| Where does a way go on? | From the far end of the connection it took, never from a hop in `via`. From a system, an app or a component there, also from what it is in and from what is in it. Never sideways to a thing beside it, from a store or a resource only along its own connections, and not at all from a person or an outside system. | `rule-way.md` |

## Rules (EARS)
- **A type's own rule that covers a fault is reported in place of the base rule** (a repeated tag is `data-states`, not `list-unique`).
- **A record whose id does not fit its folder is still read, and a file that does not read still holds its id:** what names either is not told as unknown, and the other files are read all the same.
- **A file with a fault of YAML, of a key or of a value is not checked for the ids it names,** so one fault does not bring a second. They are checked once it is mended.
- **An error stops only what needs its record:** every scenario and every rule that rests on no record with an error is walked and judged all the same (`05-reach.md`).

| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `marker-missing` | error | **IF** `seefore.yaml` is missing from the model root, **REJECT**, and read no record. | Add `seefore.yaml` with `format: 3` and `name`. |
| `marker-format` | error | **IF** `seefore.yaml` does not read, is missing `name`, or `format` is not the integer `3`, **REJECT** and read no record. After YAML parses, another positive integer format MUST yield only this error at `format`. | Supply `name` and `format: 3`. For older models first migrate operations, trigger inputs and replies. For newer models upgrade Seefore. |
| `yaml-strict` | error | **IF** a file is not one plain YAML mapping (or has comments, anchors, aliases, custom tags, directives, duplicate keys, or a key that is not a string), **REJECT**. | Rewrite as one plain YAML mapping. |
| `record-skipped` | info | **IF** discovery sees a linked record folder, a linked YAML record or a matching ID without an extension, skip it without following links. | Use regular files named `<id>.yaml`. |
| `unknown-folder` | error | **IF** a file has suffix `.yml` or a `.yaml` file lies in a folder of the model root that is not one of the eighteen, **REJECT**. | Move the record to the folder of its type, or remove it. The fix names the eighteen. |
| `unknown-key` | error | **IF** a file contains a key not defined in its spec, **REJECT**. | Remove the key or fix its spelling. |
| `id-unique` | error | **IF** two records across any folders share one `id`, **REJECT** at each file; what names that `id` is not faulted until one of them goes. | Give each record a globally unique `id`. |
| `string-format` | error | **IF** a `string` is blank, exceeds its max length, has outer spaces, or has a line break (`\n`, `\r`, U+0085, U+2028 or U+2029) on a single-line field, **REJECT**. | Trim text, keep within limit, or omit if empty. |
| `list-unique` | error | **IF** a `list` or a `map` is empty, or a `list` repeats an item, **REJECT**. Allow `[]` for connection `data`, operation payloads, inline replies and review `took`. Review `took` and `comments` may repeat items. | Keep ≥ 1 unique items, or ≥ 1 key, or omit the key. |
| `record-unused` | info | **WHERE** every file reads, **IF** no other record names a technology or a Data, or a group has no direct members, **REPORT** it. | Name it where it is used, put members in the group or remove the unused record. |
| `part-alone` | info | **WHERE** every file reads, **IF** no connection names an app, a store or a component at `from`, `to` or `via`, nor a component of that app (including one in a group) or a resource of that store, **REPORT** it. | Draw the connection it has, or remove it. |

## Golden Cases
| Input | Expected |
| :--- | :--- |
| `seefore.yaml` (`format: 3`, `name: Shop`) + plain YAML record | `PASS` |
| Model folder with no `seefore.yaml` | `ERROR: marker-missing` |
| `seefore.yaml` (`format: "3"`, `name: Shop`) or (`format: 4`, `name: Shop`) | `ERROR: marker-format` |
| `seefore.yaml` (`format: 1` or `format: 2`, `name: Shop`) | `ERROR: marker-format` |
| `format: 2` or `format: 4` with an unfamiliar key, missing `name` and unreadable record | `ERROR: marker-format` alone at `format`. Migrate the older model or upgrade Seefore for the newer one. |
| Missing `format`, `0`, `-1`, `4.5` or quoted `"3"` with `name: Shop` and an unfamiliar key | `ERROR: marker-format` and `ERROR: unknown-key` |
| `seefore.yaml` with `format: 1`, or one that does not read, beside `owners/owner-team.yaml` and an app with `owner: owner-team` | `ERROR: marker-format` alone: no record is read |
| File containing `# comment`, `&anchor`, or duplicate key | `ERROR: yaml-strict` |
| A key `1: x` or `true: x`, or a `%YAML 1.2` directive | `ERROR: yaml-strict` |
| `apps/app-api` without extension, linked `apps` or linked `apps/app-api.yaml` | `INFO: record-skipped` |
| `flow/flow-pay.yaml`, or `notes/todo.yaml` | `ERROR: unknown-folder` |
| `technologies/tech-go.yaml` and `data/data-receipt.yaml`, which no other record names | `INFO: record-unused`, for each |
| An empty group named in context, and an app reached only by a connection to a grouped component | `INFO: record-unused` on the group alone |
| An app reached through a component with a blank description or a second placement in a group with a missing owner | `ERROR: string-format` or `ERROR: group-in` alone. The connection still counts for the app. |
| An app whose component alone a connection names, and a store whose table alone one names; then a second component of that app, which none names | `PASS`; `INFO: part-alone` (the component) |
| Record with unrecognized key `color: red` | `ERROR: unknown-key` |
| `name: " Stripe "` or `name: "Line 1\nLine 2"` or `description: "   "` | `ERROR: string-format` |
| `name: "Line 1\u2028Line 2"` or `name: "Line 1\u0085Line 2"` | `ERROR: string-format` (each breaks a line) |
| `add: {}` or `update: {apps/app-api: {}}` in a change; `points: {}` in a review | `ERROR: list-unique` (an empty map) |
| `to: [burned, burned]` or `by: [read, read]` in a rule; a `trigger`, an `init`, a `when` or a `require` list that holds one item twice; `{data-voucher: {status: [burned, burned]}}` in a state map | `ERROR: list-unique` (an item twice; an empty list of tags is `state-ref`) |
| A result of a flow, an ending, a group of states or a route named `off`, in quotes or not; one named `Not OK`; a key `true` with no quotes | The rule of its type (`flow-outcomes`, `ending-form`, `data-states`, `route-outcome`), at the key, naming the word and what a YAML reader may take it for; the same rule, naming the word; `ERROR: yaml-strict`, naming it too |
| Two files resolving to the same `id` | `ERROR: id-unique` |
| `apps/app-api.yaml` beside `rules/app-api.yaml`, and a connection to `app-api` | `ERROR: id-unique` at both files, and `rule-id`; the connection is not faulted, and every rule is `not-judged` |
| `stores/store-bad.yaml` that does not read, and a connection to `store-bad` | `ERROR: yaml-strict` alone: the file still holds its id |
| `people/shopper.yaml`, and a connection from `shopper` | `ERROR: person-id` alone: the record is read |
| `apps/app-api.yaml` with `colour: red` and `in: system-shopp` | `ERROR: unknown-key` alone; `app-in` once the key is mended |
