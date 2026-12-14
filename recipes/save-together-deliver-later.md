# Save together, deliver later

A change and the record of a message about it are saved in one write. The user is told at once. A worker delivers the message afterwards, and may have to try again.

**The way to write it**
- One outcome sets both facts. They are saved together, or neither is.
- The delivery is a later step, with its failure marked `retry`. Once the tries are used up, `exhausted` ends the journey with the record still `pending`.
- A rule of place says the order that matters: a delivery leaves only once its record is saved.
- A refusal says that nothing changed, with `unchanged` on its ending.
- Telling the user is no step here: it is the answer of their request, once the save is done. Where it matters that they were answered, that is a fact a flow sets and an ending requires, as in `telling-the-caller.md`.

```yaml
feature-document-changes:
  name: Document changes

system-docs:
  name: Documents

system-receiver:
  name: Receiver of the message
  external: true

app-api:
  name: API
  in: system-docs
  kind: service

store-db:
  name: Documents database
  in: system-docs
  kind: database

connection-api-db:
  from: app-api
  to: store-db
  access: write
  data: [data-document, data-delivery]

connection-api-receiver:
  from: app-api
  to: system-receiver
  data: data-delivery

data-document:
  name: Document
  states: {status: [changed, rejected]}

data-delivery:
  name: Delivery of the message
  states: {status: [pending, delivered]}
```

```yaml
flow-save-change:
  name: Save the change and the record of its message
  at: app-api
  create: {connection-api-db: [data-document, data-delivery]}
  outcomes:
    ok:
      name: Both are saved
      set: {data-document: {status: changed}, data-delivery: {status: pending}}
    failed:
      name: Neither is saved

flow-deliver-message:
  name: Deliver the message
  at: app-api
  send: {connection-api-receiver: [data-delivery]}
  outcomes:
    ok:
      name: The receiver has the message
      set: {data-delivery: {status: delivered}}
    failed:
      name: The receiver does not answer
```

```yaml
scenario-change-a-document:
  name: Change a document and tell the receiver
  feature: feature-document-changes
  steps:
    - flow: flow-save-change
      on: {failed: refused}
    - flow: flow-deliver-message
      on: {ok: delivered, failed: retry, exhausted: undelivered}
  ends:
    delivered:
      name: The change is saved and the receiver has the message.
      require: {data-document: {status: changed}, data-delivery: {status: delivered}}
    undelivered:
      name: The change is saved, and its message still waits to be delivered.
      require: {data-document: {status: changed}, data-delivery: {status: pending}}
    refused:
      name: The change is refused and nothing was saved.
      unchanged: [data-document, data-delivery]
```

```yaml
rule-deliver-only-what-is-saved:
  kind: place
  name: A delivery leaves only once its record is saved
  data: data-delivery
  at: system-receiver
  must: {data-delivery: {status: pending}}
```

## What it must give

```yaml
expect:
  static: []
  scenario-change-a-document:
    ends: {delivered: 1, refused: 1, undelivered: 1}
    review: []
    issues: []
  rule-deliver-only-what-is-saved: holds
```

- **The scenario is complete.** The user has their answer once the save is done, before the delivery, and a delivery that fails is tried again. When the tries are used up, the record says the message still waits.
- **The rule holds.** Put the delivery before the save and it breaks: the record is still `unset`.

## What it cannot show

- **A message delivered twice.** After a lost answer the retry may deliver it again, and no fact says so.
- **The worker as a part of its own.** Here the API delivers. With a worker, the delivery is a flow at the worker, which first reads the record from the database.
