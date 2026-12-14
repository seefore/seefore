# A rollback that two journeys run

Two journeys undo the same thing in the same way: a declined payment and a cancel both give back the stock an order holds. Written twice, the two copies drift apart.

**The way to write it**
- Write the steps once, as a scenario with `hidden: true`. It has no `feature`, no `trigger` and no `init`: it is entered, not started, and takes the facts as the journey has them.
- Its endings say how the rollback ended, in its own words: here the stock is free, or it is still held.
- Each journey enters it with a step that names it in `scenario`, and routes each of its endings in `on`, as it routes results: to an ending of its own, or `next`.
- An ending of the rollback is no end. Its `require` and `unchanged` are checked there, `unchanged` against the facts where the journey entered it. A rule of end is judged only where the journey really ends.

```yaml
feature-orders:
  name: Orders

system-shop:
  name: Shop

system-payment:
  name: Payment service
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

resource-stock:
  name: Stock
  in: store-db
  kind: table

resource-cases:
  name: Cases for a person
  in: store-db
  kind: table

connection-orders-table:
  from: app-orders
  to: resource-orders
  access: read-write
  data: data-order

connection-orders-stock:
  from: app-orders
  to: resource-stock
  access: read-write
  data: data-stock

connection-orders-cases:
  from: app-orders
  to: resource-cases
  access: write
  data: data-case

connection-orders-payment:
  from: app-orders
  to: system-payment
  data: data-card

data-card:
  name: Payment card

data-order:
  name: Order
  states: {status: [placed, paid, cancelled]}

data-stock:
  name: Stock held for the order
  states: {status: [held, free]}

data-payment:
  name: Payment
  states: {status: [approved, declined]}

data-case:
  name: Case for a person
  states: {status: [open, closed]}
```

```yaml
flow-hold-stock:
  name: Hold the stock for the order
  at: app-orders
  update: {connection-orders-stock: [data-stock]}
  outcomes:
    ok:
      name: The stock is held
      set: {data-stock: {status: held}}

flow-take-payment:
  name: Take the payment
  at: app-orders
  send: {connection-orders-payment: [data-card]}
  outcomes:
    ok:
      name: The payment is approved
      set: {data-payment: {status: approved}}
    declined:
      name: The payment is declined
      set: {data-payment: {status: declined}}

flow-mark-paid:
  name: Mark the order paid
  at: app-orders
  update: {connection-orders-table: [data-order]}
  outcomes:
    ok:
      name: The order is paid
      set: {data-order: {status: paid}}

flow-mark-cancelled:
  name: Mark the order cancelled
  at: app-orders
  update: {connection-orders-table: [data-order]}
  outcomes:
    ok:
      name: The order is cancelled
      set: {data-order: {status: cancelled}}

flow-release-stock:
  name: Release the stock
  at: app-orders
  update: {connection-orders-stock: [data-stock]}
  outcomes:
    ok:
      name: The stock is free again
      set: {data-stock: {status: free}}
    failed:
      name: The stock table does not answer

flow-hand-to-a-person:
  name: Hand the stock to a person
  at: app-orders
  create: {connection-orders-cases: [data-case]}
  outcomes:
    ok:
      name: The case is on record for a person
      set: {data-case: {status: open}}
```

```yaml
scenario-give-back-stock:
  name: Give back the stock an order holds
  hidden: true
  steps:
    - flow: flow-release-stock
      on: {ok: undone, failed: stuck}
  ends:
    undone:
      name: The stock is free again.
      require: {data-stock: {status: free}}
    stuck:
      name: The stock is still held.
      unchanged: data-stock

scenario-pay-for-an-order:
  name: Pay for an order
  feature: feature-orders
  steps:
    - flow-hold-stock
    - flow: flow-take-payment
      on: {declined: next}
    - flow: flow-mark-paid
      when: {data-payment: {status: approved}}
      on: {ok: paid}
    - scenario: scenario-give-back-stock
      on: {undone: refused, stuck: next}
    - flow: flow-hand-to-a-person
      on: {ok: by-hand}
  ends:
    paid:
      name: The order is paid, and its stock is held for it.
      require: {data-order: {status: paid}, data-stock: {status: held}}
    refused:
      name: The payment is declined, and the stock is free again.
      require: {data-payment: {status: declined}, data-stock: {status: free}}
    by-hand:
      name: The payment is declined, and a person has the stock to free.
      require: {data-case: {status: open}}

scenario-cancel-an-order:
  name: Cancel an order
  feature: feature-orders
  description: The mistake this recipe guards against. Where the stock cannot be released, the cancel ends at once, with the stock still held.
  init: {data-order: {status: placed}, data-stock: {status: held}}
  steps:
    - flow-mark-cancelled
    - scenario: scenario-give-back-stock
      on: {undone: cancelled, stuck: cancelled-stock-held}
  ends:
    cancelled:
      name: The order is cancelled, and its stock is free again.
      require: {data-order: {status: cancelled}, data-stock: {status: free}}
    cancelled-stock-held:
      name: The order is cancelled, and its stock is still held.
      require: {data-order: {status: cancelled}}
```

```yaml
rule-no-stock-left-held:
  kind: end
  name: No journey ends with stock held for an order that is not paid, unless a person has the case
  must:
    - data-stock: {status: free}
    - data-order: {status: paid}
    - data-case: {status: open}
```

## What it must give

```yaml
expect:
  static: []
  scenario-give-back-stock:
    ends: {}
    issues: []
  scenario-pay-for-an-order:
    ends: {paid: 1, refused: 1, by-hand: 1}
    review: []
    issues: []
  scenario-cancel-an-order:
    ends: {cancelled: 1, cancelled-stock-held: 1}
    review: []
    issues: [scenario-assumes, rules/rule-no-stock-left-held]
  rule-no-stock-left-held: "broken: scenario-cancel-an-order at cancelled-stock-held"
```

- **The rollback has no journeys of its own.** It is walked only inside the two journeys that enter it. A fault in its steps would be told once, at its own file, with the journeys that show it.
- **The payment is complete.** Where the release fails, the rollback ends at `stuck` with the stock still held, which the rule would not allow at an end. `stuck` is no end: the journey goes on to the step that hands the stock to a person, and the rule holds where it ends.
- **The cancel is not.** It routes `stuck` straight to an ending of its own. The rule is judged there, and breaks once, at `cancelled-stock-held`: not at `stuck`.
- **`stuck` keeps the stock unchanged**, against the stock as the journey brought it in: held in both.

## What it cannot show

- **Values handed in.** The rollback takes the facts as the journey has them, and always starts at its first step.
- **What the rollback expects of its start.** A journey that enters it in a wrong state shows it inside, at the step where no result is possible or a thing is absent, as an error of that journey.
- **Trying the whole rollback again.** A step that enters a scenario takes no `retry`; a step inside it may be tried again.
