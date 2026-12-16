# Starting in the middle

Some journeys begin in the middle of a thing's life. A refund starts from an order that an earlier journey already paid. Every fact starts `unset`, so the starting situation has to be given.

**The way to write it**
- Give the situations that can really occur as a list of starting cases in `init`.
- List whole cases, not one list of tags for each fact: a product of lists would also walk starts that cannot happen.
- The walk reports each fact that `init` sets as assumed, which is true: no flow of this journey confirmed it.

```yaml
feature-refunds:
  name: Refunds

system-shop:
  name: Shop

system-payment:
  name: Payment service
  external: true

app-orders:
  name: Orders
  in: system-shop
  kind: service

store-db:
  name: Shop database
  in: system-shop
  kind: database

connection-orders-db:
  from: app-orders
  to: store-db
  access: read-write
  data: [data-order, data-refund]

connection-orders-payment:
  from: app-orders
  to: system-payment
  data: data-order

data-order:
  name: Order
  states: {status: [placed, paid]}

data-refund:
  name: Refund of the order
  states: {status: [started, done]}
```

```yaml
flow-load-order:
  name: Load the order and its refund
  at: app-orders
  read: {connection-orders-db: [data-order, data-refund]}
  outcomes:
    ok:
      name: The order is paid, and its refund is not done
      when: {data-order: {status: paid}, data-refund: {status: [unset, started]}}
    not-paid:
      name: The order was never paid
      when: {data-order: {status: placed}}
    done-before:
      name: The refund is already done
      when: {data-refund: {status: done}}

flow-start-refund:
  name: Put the refund on record
  at: app-orders
  create: {connection-orders-db: [data-refund]}
  outcomes:
    ok:
      name: The refund is started
      set: {data-refund: {status: started}}

flow-pay-back:
  name: Ask the payment service to pay back
  at: app-orders
  send: {connection-orders-payment: [data-order]}
  outcomes:
    ok:
      name: The money is paid back
      set: {data-refund: {status: done}}
    failed:
      name: The payment service does not pay back
```

```yaml
scenario-refund-an-order:
  name: Refund a paid order
  feature: feature-refunds
  init:
    - data-order: {status: paid}
    - data-order: {status: paid}
      data-refund: {status: started}
    - data-order: {status: paid}
      data-refund: {status: done}
    - data-order: {status: placed}
  steps:
    - flow: flow-load-order
      on: {not-paid: refused, done-before: refunded}
    - flow: flow-start-refund
      when: {data-refund: {status: unset}}
    - flow: flow-pay-back
      on: {ok: refunded, failed: left-started}
  ends:
    refunded:
      name: The order is refunded.
      require: {data-refund: {status: done}}
    left-started:
      name: The refund is on record as started. A repeat takes it up again.
      require: {data-refund: {status: started}}
    refused:
      name: The order was never paid, so nothing is refunded.
      unchanged: [data-order, data-refund]
```

## A mark removed before the next read

A first read or delete can act on a pre-existing row. `init` can assume its age but supplies no location. When the placement matters, show the setup operation. These roots start independently. A refund case with a paid order assumes a payment even if no earlier journey established it.

```yaml
data-mark:
  name: Failure mark
  states: {age: [fresh, removed]}

connection-marks:
  from: app-orders
  to: store-db
  access: read-write
  data: data-mark

flow-put-mark:
  name: Save a fresh mark
  at: app-orders
  create: {connection-marks: [data-mark]}
  outcomes:
    ok: {name: Saved, set: {data-mark: {age: fresh}}}

flow-remove-mark:
  name: Remove the mark
  at: app-orders
  delete: {connection-marks: [data-mark]}
  outcomes:
    ok: {name: Removed, set: {data-mark: {age: removed}}}

flow-read-mark:
  name: Check for a mark
  at: app-orders
  read: {connection-marks: [data-mark]}
  outcomes:
    ok-none: {name: Mark gone, when: {data-mark: {age: removed}}}

scenario-forget:
  name: Forget a mark
  feature: feature-refunds
  steps:
    - flow-put-mark
    - flow-remove-mark
    - flow: flow-read-mark
      on: {ok-none: forgotten}
  ends:
    forgotten:
      name: The mark was removed.
      require: {data-mark: {age: removed}}
```

Run `seefore trace scenario-forget --ending=forgotten`. Removing the `set` on the delete leaves `age: fresh`. A read can still use that retained tag. Deletion changes placement and the explicit assignment records the lifecycle.

### A committed refresh

```yaml
flow-refresh-mark:
  name: Refresh a mark in place
  at: app-orders
  update: {connection-marks: [data-mark]}
  outcomes:
    ok: {name: Refreshed, set: {data-mark: {age: fresh}}}

scenario-refresh-mark:
  name: Refresh an existing mark
  feature: feature-refunds
  init: {data-mark: {age: fresh}}
  steps:
    - flow: flow-refresh-mark
      on: {ok: refreshed}
  ends:
    refreshed: {name: The age tag stayed the same., unchanged: data-mark}
```

Run `seefore trace scenario-refresh-mark --ending=refreshed`. The update commits and `unchanged` passes because the tag stayed `fresh`. Set `age: removed` on that outcome and the same ending fails `run-changed`. See [operation controls](only-one-part-may-change-a-fact.md) to check where a change happened.

## What it must give

```yaml
expect:
  static: []
  scenario-refresh-mark:
    ends: {refreshed: 1}
    review: []
    issues: [scenario-assumes]
  scenario-forget:
    ends: {forgotten: 1}
    review: []
    issues: []
  scenario-refund-an-order:
    ends: {refunded: 2, left-started: 1, refused: 1}
    review: []
    issues: [scenario-assumes]
```

- **Four starting cases are walked, and no others.** "Placed, with a refund done" cannot occur, and is not in the list.
- **A repeat is a starting case,** not a step: the second case starts with the refund already on record, and skips the step that puts it there.
- **`scenario-assumes` is reported,** since the order's state comes from `init`.

## What it cannot show

- **That the starting cases are the right ones.** They are what the author says can occur. The journey that paid the order is another scenario, and nothing ties the two together.
