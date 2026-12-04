# Feature
> Status: `trial` | Folder: `features/` | Out of scope: `owner`, a condition under which it exists, a list of the parts it touches

A thing the software does for somebody, under the name its own people already use for it. The scenarios of a model are grouped under its features.

- **Every scenario names its feature** (`scenario-feature` in `scenario.md`), so each journey is found under what it is for.
- **A flow names none.** One act may serve several features.
- **What a feature touches is read from its scenarios:** their flows, and the parts, connections and Data those use.

## Shape
- **Path:** `features/<id>.yaml`
- **`id`:** `^feature-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars)

```yaml
name: string          # required: what its own people call it, single line, 1..100 chars
description: string   # optional: what somebody gets from it, and who; 1..2000 chars
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `feature-id` | error | **WHERE** a file is in `features/`, its `id` **MUST** match `^feature-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). | Rename to `feature-<name>.yaml`. |
| `feature-name` | error | **IF** `name` is missing on a Feature, **REJECT**. | Add `name: <string>`. |

## Golden Cases
| Input | Expected |
| :--- | :--- |
| `features/feature-partner-checkout.yaml` (`name: Partner checkout`, `description: A partner's point of sale opens a checkout session and commits the sale.`) | `PASS` |
| `features/feature-pocket-login.yaml` (`name: Pocket login`) | `PASS` |
| A feature that no scenario names | `PASS` (it is known, and its journeys are not written yet) |
| `features/checkout.yaml` (`name: Checkout`) | `ERROR: feature-id` |
| `features/feature-checkout.yaml` (`description: Buying with a token.`) | `ERROR: feature-name` |
| `owner: owner-shop-team`, or `only: when a partner is online`, or `touches: [app-gateway]` | `ERROR: unknown-key` |
| A scenario with `feature: feature-no-such`, or with none | `ERROR: scenario-feature` (see `scenario.md`) |
| A rule of shape with `kind: features` | `not-judged`, `ERROR: rule-shape` (a rule of shape looks at the picture, not at features) |
