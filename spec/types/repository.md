# Repository
> Status: `trial` | Folder: `repositories/` | Out of scope: a path into the code, where a checkout lies on a machine, branches and versions, `repository` on a system

A repository that holds code or deploy files of the system. An app names the one its code is in, so that whoever reads the model, a person or an agent, knows which code is behind a box.

- **It says which repository to read, never where a file is.** No record holds a path into the code, and none says where a checkout lies.
- **Its `name` is the folder a plain clone gets.** That is how a checkout beside the model is found.
- **A repository no app names is fine:** one that holds only deploy files, config or shared definitions.
- **An app that names none has its code in the repository the model's folder lies in.** That one needs no record.
- **It changes no verdict.** The walk and the rules do not read it.

## Shape
- **Path:** `repositories/<id>.yaml`
- **`id`:** `^repo-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars)

```yaml
name: string          # required: its own name, as the folder of a plain clone bears it; single line, 1..100 chars, no `/`, `\`, `:` or control character, not `.` or `..`
description: string   # optional: what of the system lies in it; 1..2000 chars
url: string           # optional: where it is cloned from; single line, 1..200 chars, no space;
                      #   begins with https://, http://, ssh:// or git://, or has the form user@host:path, no `/`, `\`, `:` or `@` in user or host
```

An app names it with `repository: id` (`app-repository` in `app.md`).

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `repo-id` | error | **WHERE** a file is in `repositories/`, its `id` **MUST** match `^repo-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). | Rename to `repo-<name>.yaml`. |
| `repo-name` | error | **IF** `name` is missing on a Repository, or is `.` or `..`, or holds `/`, `\`, `:` or a control character (U+0000 to U+001F), **REJECT**. | Give the name of the clone's folder, with no path. |
| `repo-url` | error | **WHERE** `url` is present, **IF** it holds a space, or neither begins with `https://`, `http://`, `ssh://` or `git://` nor has the form `user@host:path` with no `/`, `\`, `:` or `@` in the user or the host, **REJECT**. | Give the address a clone takes, never a path on a disk. |

## Golden Cases
| Input | Expected |
| :--- | :--- |
| `repositories/repo-gateway.yaml` (`name: gateway`, `description: The Go code of the gateway API.`, `url: git@github.com:example/gateway.git`) | `PASS` |
| `repositories/repo-infra.yaml` (`name: infra`), named by no app | `PASS` |
| An app with no `repository`, in a model with no record in `repositories/` | `PASS` (its code is in the repository the model lies in) |
| `url: https://example.com/a.git`, or `ssh://git@example.com/b.git`, or `git://example.com/c.git` | `PASS` |
| `repositories/gateway.yaml` (`name: gateway`) | `ERROR: repo-id` |
| A repository with no `name`; `name: example/gateway`; `name: ../gateway` | `ERROR: repo-name` |
| `name: .`, `name: ..`, or a name with a tab in it | `ERROR: repo-name` |
| `url: /home/me/src/gateway`; `url: https://example.com/my gateway.git` | `ERROR: repo-url` |
| `url: git@example.com/tea:gateway.git` | `ERROR: repo-url` (a slash in the host) |
| `url: deploy@example.com:tea/gateway.git` | `PASS` (any user) |
| `workspace: true`, or `path: cmd/api` | `ERROR: unknown-key` |
| An app with `repository: repo-no-such`, or `repository: system-shop` | `ERROR: app-repository` (see `app.md`) |
