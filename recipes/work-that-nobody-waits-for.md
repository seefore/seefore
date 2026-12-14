# Work that nobody waits for

An app starts a piece of work and goes on without waiting for it: it tells an alerting service, writes an event, hands a mail to a queue, in a call it does not await or a task it leaves running. The journey goes on the same way whether that work is done, late or lost.

**The way to write it**
- The act is a step in the row, where the app starts it.
- It has a result for "not done", which sets nothing and is routed to `next`. For every step after it, work that is not finished yet looks the same as work that failed, so that one journey stands for both.
- Nothing after it leans on it: no later step, no ending and no rule of end asks for what its `ok` sets.
- What it sends is still looked at. A rule of place on the far side holds here as anywhere.
- Work with steps of its own, such as a worker with tries, follows the request's steps in the same scenario, as `work-handed-over-through-a-store.md` and `save-together-deliver-later.md` do. That is the way to start from.
- Where two requests share that work, it is a scenario with `hidden: true`, and each request enters it after its own steps, as in `a-rollback-that-two-journeys-run.md`. A rule of end is judged at the true end alone.
- Where the worker also starts by itself, it is a scenario of its own, and the request ends before it. A rule of end is then judged at the request's ending too, where the work still waits, and has to allow it. A scenario that enters both ties the worker's start to what the request left.

```yaml
feature-ordering:
  name: Ordering

system-shop:
  name: Shop

system-alerts:
  name: Alerting service
  external: true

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

resource-orders:
  name: Orders
  in: store-db
  kind: table

connection-orders-table:
  from: app-orders
  to: resource-orders
  access: write
  data: data-order

connection-orders-alerts:
  from: app-orders
  to: system-alerts
  data: data-order

connection-orders-payment:
  from: app-orders
  to: system-payment
  data: data-order

data-order:
  name: Order
  states:
    status: [saved, shipped]
    payment: [charged, declined]
    notice: [sent, acknowledged]
```

```yaml
flow-save-order:
  name: Save the order
  at: app-orders
  create: {connection-orders-table: [data-order]}
  outcomes:
    ok:
      name: The order is saved
      set: {data-order: {status: saved}}

flow-tell-the-alerts:
  name: Tell the alerting service of the order
  at: app-orders
  send: {connection-orders-alerts: [data-order]}
  outcomes:
    ok:
      name: The alerting service has the notice
      set: {data-order: {notice: sent}}
    failed:
      name: The notice is not sent, or not yet

flow-tell-the-alerts-for-sure:
  name: Tell the alerting service, as if that always worked
  description: The mistake of the third scenario. With one result, nothing stands for a notice that fails or is late.
  at: app-orders
  send: {connection-orders-alerts: [data-order]}
  outcomes:
    ok:
      name: The alerting service has the notice
      set: {data-order: {notice: sent}}

flow-charge-card:
  name: Charge the card
  at: app-orders
  send: {connection-orders-payment: [data-order]}
  outcomes:
    ok:
      name: The card is charged
      set: {data-order: {payment: charged}}
    declined:
      name: The card is declined
      set: {data-order: {payment: declined}}
```

```yaml
scenario-place-an-order:
  name: Place an order
  feature: feature-ordering
  steps:
    - flow-save-order
    - flow: flow-tell-the-alerts
      on: {failed: next}
    - flow: flow-charge-card
      on: {ok: placed, declined: refused}
  ends:
    placed:
      name: The order is saved and paid.
      require: {data-order: {status: saved, payment: charged}}
    refused:
      name: The card is declined, and the order is saved unpaid.
      require: {data-order: {status: saved, payment: declined}}

scenario-lean-on-the-notice:
  name: Place an order, and lean on the notice
  feature: feature-ordering
  description: The mistake this recipe guards against. An ending asks for what the step that nobody waits for sets.
  steps:
    - flow-save-order
    - flow: flow-tell-the-alerts
      on: {failed: next}
    - flow: flow-charge-card
      on: {ok: placed, declined: refused}
  ends:
    placed:
      name: The order is saved and paid, and the alerting service has the notice.
      require: {data-order: {status: saved, payment: charged, notice: sent}}
    refused:
      name: The card is declined, and the order is saved unpaid.
      require: {data-order: {status: saved, payment: declined}}

scenario-with-one-result:
  name: Place an order, where the notice has one result
  feature: feature-ordering
  description: What the check cannot notice. The ending that leans on the notice passes, since the notice can only work.
  steps:
    - flow-save-order
    - flow-tell-the-alerts-for-sure
    - flow: flow-charge-card
      on: {ok: placed, declined: refused}
  ends:
    placed:
      name: The order is saved and paid, and the alerting service has the notice.
      require: {data-order: {status: saved, payment: charged, notice: sent}}
    refused:
      name: The card is declined, and the order is saved unpaid.
      require: {data-order: {status: saved, payment: declined}}
```

```yaml
rule-alerts-get-saved-orders-only:
  kind: place
  name: The alerting service gets an order only once it is saved
  data: data-order
  at: system-alerts
  must: {data-order: {status: saved}}
```

## What it must give

```yaml
expect:
  static: []
  scenario-place-an-order:
    ends: {placed: 2, refused: 2}
    review: []
    issues: []
  scenario-lean-on-the-notice:
    ends: {placed: 2, refused: 2}
    review: []
    issues: [run-ending]
  scenario-with-one-result:
    ends: {placed: 1, refused: 1}
    review: []
    issues: []
  rule-alerts-get-saved-orders-only: holds
```

- **The first scenario is complete.** Each ending is reached twice, with the notice and without it, and asks for neither.
- **The second fails `run-ending`:** where the notice is not sent, the journey still reaches `placed`, and its `require` does not hold there.
- **The third raises nothing, and is wrong.** With one result the notice can only work, so the same ending passes.
- **The rule holds.** What the step sends is looked at like any other send: tell the alerting service before the order is saved, and the rule breaks.

## What it cannot show

- **When the work is done:** before the next step, after the journey has ended, or never. The journey where it is not done stands for all three.
- **That it runs beside the journey.** A reader sees steps in a row.
- **A step that nobody waits for, written with one result.** The third scenario passes. Only its second result makes the check look at a journey without the work.
- **What the work does when it fails by itself.** Its tries and its endings are steps of its own, written in one of the three ways above.
