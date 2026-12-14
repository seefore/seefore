# Work handed over through a store

One app saves a piece of work, and another app picks it up later. The two never talk to each other: the store is the only thing between them.

**The way to write it**
- The first app `create`s the Data in the store. From then on the store holds it.
- The second app `read`s it there. A part finds in a store what a part put there, so nothing has to be sent.
- The read says what it expects to find: its `ok` holds only for a `pending` delivery. A fact nobody set is `unset`, so a read of what nobody saved has no result.
- The call to the receiver sets a fact of its own, and the ending requires it. The mark in the outbox says what the worker wrote, not what the receiver got.
- A step that only prepares the Data, and saves nothing, leaves it with the first app. The second app then reads what is not there.

```yaml
feature-message-delivery:
  name: Message delivery

system-docs:
  name: Documents

system-receiver:
  name: Receiver of the message
  external: true

app-api:
  name: API
  in: system-docs
  kind: service

app-worker:
  name: Delivery worker
  in: system-docs
  kind: worker

store-db:
  name: Documents database
  in: system-docs
  kind: database

resource-outbox:
  name: Outbox
  in: store-db
  kind: table

connection-api-outbox:
  from: app-api
  to: resource-outbox
  access: write
  data: data-delivery

connection-worker-outbox:
  from: app-worker
  to: resource-outbox
  access: read-write
  data: data-delivery

connection-worker-receiver:
  from: app-worker
  to: system-receiver
  data: data-delivery

data-delivery:
  name: Delivery of the message
  states: {status: [pending, delivered], receiver: [accepted, no-answer]}
```

```yaml
flow-save-delivery:
  name: Save the delivery in the outbox
  at: app-api
  create: {connection-api-outbox: [data-delivery]}
  outcomes:
    ok:
      name: The delivery waits in the outbox
      set: {data-delivery: {status: pending}}
    failed:
      name: Nothing is saved

flow-prepare-delivery:
  name: Prepare the delivery
  description: The API only builds it. Nothing is stored.
  at: app-api
  outcomes:
    ok:
      name: The delivery is prepared
      set: {data-delivery: {status: pending}}

flow-read-outbox:
  name: Read the next delivery from the outbox
  at: app-worker
  read: {connection-worker-outbox: [data-delivery]}
  outcomes:
    ok:
      name: A pending delivery is there
      when: {data-delivery: {status: pending}}

flow-deliver-message:
  name: Deliver the message
  at: app-worker
  send: {connection-worker-receiver: [data-delivery]}
  outcomes:
    ok:
      name: The receiver has the message
      set: {data-delivery: {receiver: accepted}}
    failed:
      name: The receiver does not answer
      set: {data-delivery: {receiver: no-answer}}

flow-mark-delivered:
  name: Mark the delivery as delivered
  at: app-worker
  update: {connection-worker-outbox: [data-delivery]}
  outcomes:
    ok:
      name: The outbox says delivered
      set: {data-delivery: {status: delivered}}
    failed:
      name: The outbox is not changed
```

```yaml
scenario-deliver-through-the-outbox:
  name: Save a delivery and let the worker deliver it
  feature: feature-message-delivery
  steps:
    - flow: flow-save-delivery
      on: {failed: refused}
    - flow-read-outbox
    - flow: flow-deliver-message
      on: {failed: retry, exhausted: undelivered}
    - flow: flow-mark-delivered
      on: {ok: delivered, failed: retry, exhausted: unmarked}
  ends:
    delivered:
      name: The receiver has the message, and the outbox says so.
      require: {data-delivery: {status: delivered, receiver: accepted}}
    undelivered:
      name: The receiver does not have the message, and the outbox says it still waits.
      require: {data-delivery: {status: pending, receiver: no-answer}}
    unmarked:
      name: The receiver has the message, but the outbox still says it waits.
      require: {data-delivery: {status: pending, receiver: accepted}}
    refused:
      name: Nothing was saved, and nothing is delivered.
      unchanged: data-delivery

scenario-read-what-nobody-saved:
  name: The worker reads a delivery that was never saved
  feature: feature-message-delivery
  description: A mistake this recipe guards against. The API prepares the delivery and forgets to save it.
  steps:
    - flow-prepare-delivery
    - flow-read-outbox
    - flow: flow-deliver-message
      on: {failed: retry, exhausted: undelivered}
    - flow: flow-mark-delivered
      on: {ok: delivered, failed: retry, exhausted: unmarked}
  ends:
    delivered:
      name: The receiver has the message, and the outbox says so.
      require: {data-delivery: {status: delivered, receiver: accepted}}
    undelivered:
      name: The receiver does not have the message, and the outbox says it still waits.
      require: {data-delivery: {status: pending, receiver: no-answer}}
    unmarked:
      name: The receiver has the message, but the outbox still says it waits.
      require: {data-delivery: {status: pending, receiver: accepted}}

scenario-read-with-no-save-at-all:
  name: The worker reads, and no step saved anything
  feature: feature-message-delivery
  description: The same mistake with the first step left out. Nothing set the delivery, so the read finds nothing.
  steps:
    - flow-read-outbox
    - flow: flow-deliver-message
      on: {failed: retry, exhausted: undelivered}
    - flow: flow-mark-delivered
      on: {ok: delivered, failed: retry, exhausted: unmarked}
  ends:
    delivered:
      name: The receiver has the message, and the outbox says so.
      require: {data-delivery: {status: delivered, receiver: accepted}}
    undelivered:
      name: The receiver does not have the message, and the outbox says it still waits.
      require: {data-delivery: {status: pending, receiver: no-answer}}
    unmarked:
      name: The receiver has the message, but the outbox still says it waits.
      require: {data-delivery: {status: pending, receiver: accepted}}
```

## What it must give

```yaml
expect:
  static: []
  scenario-deliver-through-the-outbox:
    ends: {delivered: 1, refused: 1, undelivered: 1, unmarked: 1}
    review: []
    issues: []
  scenario-read-what-nobody-saved:
    ends: {delivered: 1, undelivered: 1, unmarked: 1}
    review: []
    issues: [run-absent, run-ending]
  scenario-read-with-no-save-at-all:
    ends: {}
    review: []
    issues: [ending-unreached, run-no-outcome, step-never-entered]
```

- **The first scenario is complete.** The worker never gets the delivery from the API: it finds it in the outbox, where the save put it. Where the tries of a step are used up, the journey ends with the delivery still `pending` in the outbox.
- **The second fails `run-absent`.** The delivery is with the API and in no store, so the worker's read has nothing to find. The walk still counts the endings. The worker cannot change the missing delivery, so their checks fail with `run-ending`.
- **The third fails `run-no-outcome`.** With no step before it, the delivery is nowhere, and the walk lets the read begin with it: a journey may start in the middle of a thing's life. But nothing set it `pending`, so the read has no result and the journey stops there.

## What it cannot show

- **Which delivery the worker reads.** A store does not know one item from another: two deliveries in the outbox are one Data.
- **The message delivered twice.** If the mark fails after the receiver has the message, the outbox still says `pending`, and a later run of the worker may deliver it again. No fact says so.
- **When the worker runs.** The read follows the save in one journey. That the worker wakes up later, by itself, is another scenario with a trigger of its own.
