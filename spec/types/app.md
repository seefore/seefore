# App
> Status: `trial` | Folder: `apps/` | Out of scope: `owner`, profiles

A runnable, independently deployable or scalable unit inside a System (C4 Container). One codebase started under two independent runtime roles (e.g. API server vs. queue worker) is two Apps; replicas of one role are one App.

- **`proxy` vs. `service`:** Use `proxy` for apps whose job is routing or forwarding traffic (keep recognizable names such as *Silo API Gateway* or *TCP Relay*); use `service` when an app owns operations or composes downstream calls.

## Shape
- **Path:** `apps/<id>.yaml`
- **`id`:** `^app-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars)

```yaml
name: string          # required: single line, 1..100 chars
in: id                # required: existing system-* or group-* under a system
kind: enum            # required: service | worker | proxy | browser | mobile | desktop | cli | function | job
technology: id | list # optional: existing tech-* record(s)
repository: id        # optional: existing repo-* record, the repository its code is in
description: string   # optional: 1..2000 chars
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `app-id` | error | **WHERE** a file is in `apps/`, its `id` **MUST** match `^app-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). | Rename to `app-<name>.yaml`. |
| `app-name` | error | **IF** `name` is missing on an App, **REJECT**. | Add `name: <string>`. |
| `app-in` | error | **IF** `in` is missing or does not reference an existing system or a group under one, **REJECT**. | Name the system or one of its groups. |
| `app-kind` | error | **IF** `kind` is missing or not in the allowed enum values, **REJECT**. | Set `kind` to `service`, `worker`, `proxy`, `browser`, `mobile`, `desktop`, `cli`, `function`, or `job`. |
| `app-repository` | error | **WHERE** `repository` is present, **IF** it is not an existing `repo-*` record, **REJECT**. | Name an existing repository, or leave the key out. |

## Golden Cases
| Input | Expected |
| :--- | :--- |
| App in a group under a system or under another app | `PASS` or `ERROR: app-in`, respectively |
| `apps/app-api.yaml` (`name: API`, `in: system-shop`, `kind: service`) | `PASS` |
| `apps/app-worker.yaml` (`name: Worker`, `in: system-shop`, `kind: worker`) | `PASS` |
| `apps/app-apigw.yaml` (`name: Silo API Gateway`, `in: system-sentry`, `kind: proxy`) | `PASS` |
| `apps/app-relay.yaml` (`name: TCP Relay`, `in: system-syncthing`, `kind: proxy`) | `PASS` |
| `apps/api.yaml` (`name: API`, `in: system-shop`, `kind: service`) | `ERROR: app-id` |
| `apps/app-api.yaml` (`name: API`, `in: app-other`, `kind: service`) | `ERROR: app-in` |
| `apps/app-gateway.yaml` (`name: Gateway`, `in: system-shop`, `kind: service`, `repository: repo-gateway`) | `PASS` |
| The same with `repository: repo-no-such`, or `repository: system-shop` | `ERROR: app-repository` |
| `apps/app-api.yaml` (`name: API`, `in: system-shop`) | `ERROR: app-kind` |
| `apps/app-apigw.yaml` (`name: Silo API Gateway`, `in: system-sentry`, `kind: gateway`) | `ERROR: app-kind` |
