# A retry that runs out

The order service tries a call again before it returns. Once the tries are used up, the journey must still go somewhere.

**The way to write it**
- Route a failed call to `retry`. Its `set` takes effect before the same step runs again. Every re-entry via `retry` offers `exhausted` alongside the usual outcomes. The walk counts no tries. Exhaustion changes no facts and moves no data.
- Route `exhausted` to an ending when the caller stops there. After an unanswered mail request, the order service still lacks confirmation.
- Route `exhausted` to `next` when work remains. Here a separate step marks the order for a person. It runs only while the order is still `paid`, so a successful warehouse call skips it.
- One `exhausted` route serves every result of the step that is tried again.

```yaml
feature-shipping:
  name: Shipping

system-shop:
  name: Shop

system-warehouse:
  name: Warehouse
  external: true

system-mail:
  name: Mail service
  external: true

app-orders:
  name: Order service
  in: system-shop
  kind: service

store-db:
  name: Shop database
  in: system-shop
  kind: database

resource-orders:
  name: Orders
  in: store-db
  kind: table

connection-orders-table:
  from: app-orders
  to: resource-orders
  access: read-write
  data: data-order

connection-orders-warehouse:
  from: app-orders
  to: system-warehouse
  data: data-order

connection-orders-mail:
  from: app-orders
  to: system-mail
  data: data-order

data-order:
  name: Order
  states: {status: [paid, shipping, given-up], mail: [accepted, unconfirmed]}
```

```yaml
flow-save-order:
  name: Save the paid order
  at: app-orders
  create: {connection-orders-table: [data-order]}
  outcomes:
    ok:
      name: The order is saved as paid
      set: {data-order: {status: paid}}

flow-send-to-warehouse:
  name: Send the order to the warehouse
  description: The order carries its number, so the warehouse takes it once however often it is sent.
  at: app-orders
  send: {connection-orders-warehouse: [data-order]}
  outcomes:
    ok:
      name: The warehouse takes the order
      set: {data-order: {status: shipping}}
    failed:
      name: The warehouse does not answer

flow-give-up-order:
  name: Mark the order as given up
  at: app-orders
  update: {connection-orders-table: [data-order]}
  outcomes:
    ok:
      name: The order is marked for a person to see to
      set: {data-order: {status: given-up}}

flow-mail-customer:
  name: Ask the mail service to send a shipping notice
  at: app-orders
  send: {connection-orders-mail: [data-order]}
  outcomes:
    ok:
      name: The mail service accepts the notice
      set: {data-order: {mail: accepted}}
    failed:
      name: The mail service does not answer
      set: {data-order: {mail: unconfirmed}}
```

```yaml
scenario-ship-a-paid-order:
  name: Send a paid order to the warehouse and request a shipping notice
  feature: feature-shipping
  steps:
    - flow-save-order
    - flow: flow-send-to-warehouse
      on: {failed: retry, exhausted: next}
    - flow: flow-give-up-order
      when: {data-order: {status: paid}}
      on: {ok: given-up}
    - flow: flow-mail-customer
      on: {ok: shipping, failed: retry, exhausted: untold}
  ends:
    shipping:
      name: The warehouse has the order and the mail service accepted the notice.
      require: {data-order: {status: shipping, mail: accepted}}
    untold:
      name: The warehouse has the order. The mail service never confirmed the notice.
      require: {data-order: {status: shipping, mail: unconfirmed}}
    given-up:
      name: The warehouse never answered, and the order waits for a person.
      require: {data-order: {status: given-up}}

scenario-no-way-out:
  name: Send a paid order, with no way out of the tries
  feature: feature-shipping
  description: The mistake this recipe guards against. The order is sent again and again, and nothing says what follows once the tries are used up.
  steps:
    - flow-save-order
    - flow: flow-send-to-warehouse
      on: {failed: retry}
    - flow: flow-mail-customer
      on: {ok: shipping, failed: retry, exhausted: untold}
  ends:
    shipping:
      name: The warehouse has the order and the mail service accepted the notice.
      require: {data-order: {status: shipping, mail: accepted}}
    untold:
      name: The warehouse has the order. The mail service never confirmed the notice.
      require: {data-order: {status: shipping, mail: unconfirmed}}
```

## What it must give

```yaml
expect:
  static: []
  scenario-ship-a-paid-order:
    ends: {shipping: 1, untold: 1, given-up: 1}
    review: []
    issues: []
  scenario-no-way-out:
    ends: {shipping: 1, untold: 1}
    review: [flow-send-to-warehouse.exhausted]
    issues: [scenario-incomplete]
```

- **The first scenario is complete.** Once the warehouse tries run out, the next step writes the mark for a person. A successful try skips that write.
- **Try the mail step twice.** Choose `failed` to set `mail: unconfirmed`. Choosing `ok` next changes it to `accepted` and ends at `shipping`. Choosing `exhausted` instead leaves it `unconfirmed` and ends at `untold`.
- **The second scenario has a gap.** The warehouse step has no route for `exhausted`, so the journey ends at `review`. This makes `seefore check` exit with 1. The first scenario's `given-up` and `untold` are complete endings.

### When the number matters

Compare these two replays. Both finish at `given-up` with the order marked for a person. Each warehouse failure leaves the order paid, so the facts alone cannot say how many calls were made.

```sh
seefore trace scenario-ship-a-paid-order --case=1 --took=ok.failed.exhausted.ok
seefore trace scenario-ship-a-paid-order --case=1 --took=ok.failed.failed.exhausted.ok
```

To illustrate a maximum of two warehouse calls, replace that one step in the first scenario with the following pair. A successful first call sets `shipping` and skips the second call. After two failures the order is still `paid` and the next step marks it for a person.

```text
- id: first-call
  flow: flow-send-to-warehouse
  on: {failed: next}
- id: second-call
  flow: flow-send-to-warehouse
  when: {data-order: {status: paid}}
  on: {failed: next}
```

Check the real bound in the scheduler. Count attempts per message and endpoint across requeues and a worker restart. Use a controlled clock to check that each delay doubles up to one hour.

## What it cannot show

- **How many tries are made, and how long the step waits between them.** Give the count and delays in the flow's description.
- **Tries across later runs.** When a worker saves a job and exits, use a fresh scenario for the next run. See `seefore guide a-job-that-runs-again-later`.
- **Whether the customer received the notice.** Even an unanswered request may have reached the mail service. A retry could send a duplicate. `a-lost-reply.md` shows how to check what an earlier call did.
