# Component
> Status: `trial` | Folder: `components/` | Out of scope: `owner`, resource ownership, profiles

A logical responsibility or module running inside one or more Apps (C4 Component). One that is in several apps is drawn and connected like any other. A flow may act at it, and each step that names such a flow says which app runs it (`step-host`).

## Shape
- **Path:** `components/<id>.yaml`
- **`id`:** `^component-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars)

```yaml
name: string          # required: single line, 1..100 chars
in: id | list         # required: app-* or group-* under an app, once per host app
technology: id | list # optional: existing tech-* record(s)
description: string   # optional: 1..2000 chars
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `component-id` | error | **WHERE** a file is in `components/`, its `id` **MUST** match `^component-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). | Rename to `component-<name>.yaml`. |
| `component-name` | error | **IF** `name` is missing on a Component, **REJECT**. | Add `name: <string>`. |
| `component-in` | error | **IF** `in` is missing or names anything other than an existing app or a group under one, or distinct placements resolve to the same app, **REJECT**. | Name each host app once, directly or through one of its groups. |

## Golden Cases
| Input | Expected |
| :--- | :--- |
| `components/component-auth.yaml` (`name: Auth`, `in: app-api`) | `PASS` |
| `components/component-pay.yaml` (`name: Payments`, `in: [app-router, app-scheduler-consumer]`) | `PASS` |
| `components/auth.yaml` (`name: Auth`, `in: app-api`) | `ERROR: component-id` |
| `components/component-auth.yaml` (`name: Auth`, `in: system-shop`) | `ERROR: component-in` |
| `in: [group-person-crypto, app-corporate]` with Crypto under Person | `PASS` |
| `in: [app-person, group-person-crypto]` or two groups under Person | `ERROR: component-in` |
| `in: [group-person-crypto, group-person-crypto]` | `ERROR: list-unique` |
| `components/component-auth.yaml` (`name: Auth`, `in: []`) | `ERROR: list-unique` |
