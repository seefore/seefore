# A retry that runs out

A call is tried again when it fails, but not for ever. Once the tries are used up, the journey must still go somewhere.

**The way to write it**
- Route the result that is tried again to `retry`, and give the step an `exhausted`: where the journey goes once the tries are used up. It is offered only after a retry, and it sets nothing.
- `exhausted` to an ending, where nothing more is done: here the customer is not told, and the ending says so.
- `exhausted` to `next`, where a step follows that marks the task as given up: here a mark in the table, for a person to see to. That step runs under `when` the fact the call would have set is as it was, so that it is skipped once a try worked.
- One `exhausted` a step: it serves every result of that step that is tried again.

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
  states: {status: [paid, shipping, given-up], mail: [sent, unsent]}
```

```yaml
flow-save-order:
  name: Save the paid order
  at: app-orders
  create: connection-orders-table
  outcomes:
    ok:
      name: The order is saved as paid
      set: {data-order: {status: paid}}

flow-send-to-warehouse:
  name: Send the order to the warehouse
  description: The order carries its number, so the warehouse takes it once however often it is sent.
  at: app-orders
  send: connection-orders-warehouse
  outcomes:
    ok:
      name: The warehouse takes the order
      set: {data-order: {status: shipping}}
    failed:
      name: The warehouse does not answer

flow-give-up-order:
  name: Mark the order as given up
  at: app-orders
  update: connection-orders-table
  outcomes:
    ok:
      name: The order is marked for a person to see to
      set: {data-order: {status: given-up}}

flow-mail-customer:
  name: Tell the customer the order is on its way
  at: app-orders
  send: connection-orders-mail
  outcomes:
    ok:
      name: The mail service takes the mail
      set: {data-order: {mail: sent}}
    failed:
      name: The mail service does not answer
      set: {data-order: {mail: unsent}}
```

```yaml
scenario-ship-a-paid-order:
  name: Send a paid order to the warehouse, and tell the customer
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
      name: The warehouse has the order, and the customer is told.
      require: {data-order: {status: shipping, mail: sent}}
    untold:
      name: The warehouse has the order, but the customer is not told.
      require: {data-order: {status: shipping, mail: unsent}}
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
      name: The warehouse has the order, and the customer is told.
      require: {data-order: {status: shipping, mail: sent}}
    untold:
      name: The warehouse has the order, but the customer is not told.
      require: {data-order: {status: shipping, mail: unsent}}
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

- **The first scenario is complete.** A failed send is tried again; once the tries are used up, the order is marked as given up. The mark is skipped where a try worked, since the order is `shipping` then.
- **The mail ends the journey either way.** Sent, it ends at `shipping`; once its tries are used up, at `untold`, which requires that the mail is still unsent.
- **The second is not.** The walk offers `exhausted` all the same, and with nothing in `on` for it, the journey ends at `review`: "the tries at the step … are used up, and nothing says what follows".

## What it cannot show

- **How many tries are made, and how long the step waits between them.** `exhausted` says that the tries end, not when. Say the number in the flow's description.
- **Tries across later runs.** `exhausted` covers the tries of one step in one journey, not a schedule of tries across later runs.
- **Whether the last try got through.** A try with no answer may have reached the warehouse. `a-lost-reply.md` shows how to find out.
