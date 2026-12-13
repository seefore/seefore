# Group
> Status: `trial` | Folder: `groups/` | Out of scope: groups in groups, runtime actors, tags, ordering steps

A named boundary inside one system or app. Members point to it with `in`. Moving the group moves all its members with it.

## Shape
- **Path:** `groups/<id>.yaml`
- **`id`:** `^group-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars)

```yaml
name: Trusted Kernel       # required, single line, 1..100 chars
in: app-core               # required, one existing system-* or app-* id
description: Checks calls. # optional, 1..2000 chars
```

| Owner | Direct members | Depth |
| :--- | :--- | :--- |
| System | Apps and stores | Containers |
| App | Components and stores | Components |

- Follow `in` through a group for [Inside](../01-base.md#inside). The group adds no host, Data location, connection end, hop or step.
- A [way](rule-way.md) can name the group directly. Select members with `within`. A [place](rule-place.md) or [state](rule-state.md) rule can name the boundary. [Context](context.md) can explain it.
- Software lists every group under its owner. At the chosen depth, count direct members after focus and scenario filtering. Omit an ancestor group of the focus. Show no group for zero members, a selectable label on the member for one, a frame for two or more. Selecting either opens the group.

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `group-id` | error | **WHERE** a file is in `groups/`, its `id` **MUST** match the pattern above. | Rename to `group-<name>.yaml`. |
| `group-name` | error | **IF** `name` is missing, **REJECT**. | Give the boundary a name. |
| `group-in` | error | **IF** `in` does not name one existing system or app, **REJECT**. | Name the owner directly. |
| `record-unused` | info | **WHERE** every file reads, **IF** the group has no direct members, **REPORT** it even if a rule or context names it. | Place a member in the group or remove it. |

## Golden Cases
| Input | Expected |
| :--- | :--- |
| `group-signing` under a system with two apps and a store | `PASS` |
| Two groups called Crypto in different apps, a component in both | `PASS` |
| `groups/kernel.yaml` or no `name` | `ERROR: group-id` or `ERROR: group-name` |
| `in: group-signing`, `component-auth`, `app-absent` or `[app-person]` | `ERROR: group-in` |
| A component inside a nested or misnamed group with an app above it | `ERROR: group-in` or `ERROR: group-id`. The app still contains the component on the diagram and remains a focus choice. |
| Empty group named by a rule or context | `INFO: record-unused` |
| A component placed directly and through a group in the same app | `ERROR: component-in` |
| Two apps in a system group, one active in the scenario | A label on the active app. Both active give one frame. |
