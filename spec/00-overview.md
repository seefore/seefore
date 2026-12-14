# 00 — Overview
> Status: `trial`

A compact, YAML-backed C4 architecture workbench for humans and AI agents. A model is a folder of YAML files, one record a file. This folder says what each file may hold, and what `seefore check` holds it to.

## Read first
| File | What it holds |
| :--- | :--- |
| [`01-base.md`](01-base.md) | The root file `seefore.yaml`, the folders of a model, the types every record shares, and what is inside what. |
| [`02-run.md`](02-run.md) | How a scenario is walked, what the walk reports, and where the rules are judged in it. |
| [`03-enter.md`](03-enter.md) | A step that enters another scenario, how the walk goes in and comes back, and a scenario that is only entered. |
| [`04-held.md`](04-held.md) | How much of a model is held to something: what asks nothing, told for information, and what the check counts. |
| [`05-reach.md`](05-reach.md) | What an error stops: the walks and the rules that need the record with the error, and no other. |
| [`06-delivery.md`](06-delivery.md) | Explicit operations, deliveries and pending calls for format 3. |

## The records
One file a kind, each with its shape, its rules and its golden cases.

**The parts**, what the system is made of:

| Kind | Folder | What a record is |
| :--- | :--- | :--- |
| [System](types/system.md) | `systems/` | Software seen as one whole, ours or outside (C4 Software System). |
| [Person](types/person.md) | `people/` | A role of person who uses or runs the software (C4 Person). |
| [Group](types/group.md) | `groups/` | A named boundary in a system or app, shared by diagrams, rules and context. |
| [App](types/app.md) | `apps/` | A unit that runs, deployed or scaled apart from the rest (C4 Container). |
| [Component](types/component.md) | `components/` | A module or responsibility inside one or more apps (C4 Component). |
| [Store](types/store.md) | `stores/` | Data or messages kept, in a system or private to one app (C4 Container). |
| [Resource](types/resource.md) | `resources/` | A table, topic, stream, queue, keyspace, lock, blob group or search index inside a store. |
| [Connection](types/connection.md) | `connections/` | One thing acting on another along one route (C4 Relationship). |
| [Technology](types/technology.md) | `technologies/` | A language, runtime, framework, product, protocol or format. |
| [Repository](types/repository.md) | `repositories/` | A repository that holds code or deploy files of the system. |

**The journeys**, what happens in it:

| Kind | Folder | What a record is |
| :--- | :--- | :--- |
| [Feature](types/feature.md) | `features/` | A thing the software does for somebody, under the name its own people use for it. |
| [Data](types/data.md) | `data/` | A thing a flow carries or changes, with the facts a scenario tracks about it. |
| [Flow](types/flow.md) | `flows/` | One act of an app, a component or someone outside, with every result it can have. |
| [Scenario](types/scenario.md) | `scenarios/` | One journey: what starts it, flows in order, each under a condition, and how it ends. |

**What a design is held to:**

| Kind | Folder | What a record is |
| :--- | :--- | :--- |
| [Rule](types/rule.md) | `rules/` | One sentence a team holds the model to, with what the check needs to judge it. It is of one of five kinds: |
| [Rule of shape](types/rule-shape.md) | `rules/` | Nothing a selector chooses may be there, or each record it chooses also matches a second selector. |
| [Rule of ways](types/rule-way.md) | `rules/` | Where the connections can lead, connection after connection. |
| [Rule of place](types/rule-place.md) | `rules/` | Where a thing may be, and in what state. |
| [Rule of state](types/rule-state.md) | `rules/` | How a thing's state may change. |
| [Rule of end](types/rule-end.md) | `rules/` | How a journey may end. |
| [Context](types/context.md) | `context/` | One sentence a design must obey or should prefer, that no rule can judge, with its reason. |

**What is proposed:**

| Kind | Folder | What a record is |
| :--- | :--- | :--- |
| [Change](types/change.md) | `changes/` | A proposal: what a person asked for, what they answered, what was assumed, and the records it adds, updates and removes. |
| [Review](types/review.md) | `reviews/` | The reading of one change: the mark of the change as it was read, and the points the reader found. |

## Beside this folder
| Where | What it holds |
| :--- | :--- |
| [`SPEC_RULES.md`](SPEC_RULES.md) | How a file of this folder is written, and what its status means. |
| [`../schema/`](../schema) | A JSON Schema for the files of each folder, written by `npm run schema` from the shapes the check reads. |
| [`../recipes/`](../recipes/README.md) | Situations that come up often, each written in the format with what the check must say of it. |
| [`../examples/`](../examples/README.md) | A whole model, a ride app, to check and to open. |
| `seefore guide <folder>` | The words of the format for one folder, in the terminal. |
