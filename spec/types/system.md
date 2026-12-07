# System
> Status: `trial` | Folder: `systems/` | Out of scope: `owner`, `repository`, profiles

Software seen as one whole — ours or external (C4 Software System). An external one may act in a flow of its own, by one `send`; one of ours acts by its apps (`flow.md`).

## Shape
- **Path:** `systems/<id>.yaml`
- **`id`:** `^system-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars)

```yaml
name: string          # required: single line, 1..100 chars
description: string   # optional: 1..2000 chars (first sentence shown on box)
external: true        # optional: true if outside our control; omit if ours
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `system-id` | error | **WHERE** a file is in `systems/`, its `id` **MUST** match `^system-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). | Rename to `system-<name>.yaml`. |
| `system-name` | error | **IF** `name` is missing on a System, **REJECT**. | Add `name: <string>`. |
| `system-external` | error | **IF** `external` is present and is not the YAML boolean literal `true` (e.g. `false`, `"true"`, `null`), **REJECT**. | Set `external: true` or omit the key. |

## Golden Cases
| Input | Expected |
| :--- | :--- |
| `systems/system-stripe.yaml` (`name: Stripe`, `external: true`) | `PASS` |
| `systems/system-shop.yaml` (`name: Shop`, `description: Online storefront.`) | `PASS` |
| `systems/stripe.yaml` (`name: Stripe`) | `ERROR: system-id` |
| `systems/system-.yaml` (`name: Empty`) | `ERROR: system-id` |
| `systems/system-shop.yaml` (`name: Shop`, `external: false` / `"true"` / `null`) | `ERROR: system-external` |
| `systems/system-shop.yaml` (`external: true`) | `ERROR: system-name` |
