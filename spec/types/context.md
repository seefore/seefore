# Context
> Status: `trial` | Folder: `context/` | Out of scope: what a rule can judge (`rule.md`), topics or categories, an expiry date, a `name`

One sentence a design must obey or should prefer, that no rule can judge, with its reason. It is read by people and by agents that draft a design. Nothing judges it.

- **What a rule can judge is a rule.** A line belongs here only when no kind of rule can say it: it is about time, law, scale, cost or people, or it is a preference.
- **`must` binds.** A design that goes against it is wrong.
- **`prefer` decides** between designs that are allowed. It may yield, and its `why` says when.
- **`why` is required:** the reason, and where it comes from. A sentence with no reason is a description, and belongs on the record it describes.
- **What binds a design is read in two places:** the rules, by their `name` and `description`, and these lines.
- **A fault here stops nothing else.** The walk is still run and every rule is still judged. No rule looks at a context line.

## Shape
- **Path:** `context/<id>.yaml`
- **`id`:** `^context-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars)

```yaml
must: string        # one of these two: a line that binds; single line, 1..300 chars
prefer: string      # or a line that decides between allowed designs; single line, 1..300 chars
why: string         # required: its reason and its source; for `prefer`, also when it yields; single line, 1..300 chars
about: id | list    # optional: the existing records it concerns, so it is shown beside them:
                    #   person-*, system-*, group-*, app-*, component-*, store-*, resource-*, connection-*, tech-* or data-*
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `context-id` | error | **WHERE** a file is in `context/`, its `id` **MUST** match `^context-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). | Rename to `context-<name>.yaml`. |
| `context-line` | error | **IF** a context line holds both `must` and `prefer`, or neither, **REJECT**. | Keep the one that fits: it binds, or it decides. |
| `context-why` | error | **IF** `why` is missing, **REJECT**. | Say the reason and where it comes from, or drop the line. |
| `context-about` | error | **WHERE** `about` is present, **IF** an item is not an existing record of the kinds it may name, **REJECT**. | Name parts, groups, connections, technologies or Data. |
| `context-twice` | error | **IF** two context lines hold the same sentence, ignoring case and repeated spaces, **REJECT**. | Keep one. |
| `context-many` | warn | **IF** the model holds more than 12 context lines, **WARN**, once for the model. | Turn a line into a rule where a rule can judge it; merge or drop the rest. |

## Golden Cases
| Input | Expected |
| :--- | :--- |
| `about: group-empty` names an existing group | `PASS` for context. The empty group still has `INFO: record-unused`. |
| `must: Nothing is deployed in the 30 minutes before a sale opens.`, `why: A deploy once took the shop down as a sale began.` | `PASS` |
| `prefer: A new store is a PostgreSQL database.`, `why: The team runs one kind of database. It yields where a search needs another.` | `PASS` |
| `about: app-api`; `about: [data-order, store-db]` | `PASS` |
| `must` beside `prefer`; neither of them | `ERROR: context-line` |
| A line with no `why` | `ERROR: context-why` |
| `about: app-no-such`; `about: flow-save-order`; `about: rule-order-in-its-table` | `ERROR: context-about` |
| `prefer: A new store is a PostgreSQL database.` in one file and `must: a new  store is a postgresql database.` in another | `ERROR: context-twice` |
| `system: system-shop`; `name: A line`; `until: 2028-12` | `ERROR: unknown-key` |
| `context/eu-data.yaml` | `ERROR: context-id` |
| `must` written over two lines, or of 301 chars | `ERROR: string-format` |
| Twelve context lines; thirteen | `PASS`; `WARN: context-many` |
| A model with a faulty context line and a sound rule | the rule is judged all the same |
| A model with a faulty flow that its one scenario needs, and that rule | the rule is `not-judged` (`rule-not-judged`) |
