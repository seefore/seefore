# Person
> Status: `trial` | Folder: `people/` | Out of scope: profiles, conditions

A role of person who uses or operates the software (C4 Person). A person may act in a flow of their own, by one `send` (`flow.md`).

## Shape
- **Path:** `people/<id>.yaml`
- **`id`:** `^person-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars)

```yaml
name: string          # required: single line, 1..100 chars
description: string   # optional: 1..2000 chars
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `person-id` | error | **WHERE** a file is in `people/`, its `id` **MUST** match `^person-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). | Rename to `person-<name>.yaml`. |
| `person-name` | error | **IF** `name` is missing on a Person, **REJECT**. | Add `name: <string>`. |

## Golden Cases
| Input | Expected |
| :--- | :--- |
| `people/person-shopper.yaml` (`name: Shopper`) | `PASS` |
| `people/shopper.yaml` (`name: Shopper`) | `ERROR: person-id` |
| `people/person-shopper.yaml` (`description: Buys goods.`) | `ERROR: person-name` |
