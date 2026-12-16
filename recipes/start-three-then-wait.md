# Start three, then wait

An app starts three pieces of work side by side and waits for all of them: three goroutines and a wait group, a task group, a chord. Each can fail by itself, so some may have worked when one fails. What has worked must then be undone.

**The way to write it**
- Ask of each piece of work: when this step fails, may the others already have happened? Started together they may, whichever fails first: a failure does not stop the others.
- **Yes, or not sure:** each piece of work is a flow that sets a fact of its own, and whose failure is routed to `next`, so it does not stop the others.
- The join is a flow with no verb. Its outcomes are guarded by those facts.
- Each undo is a step under `when`: it applies only to what worked.
- A last step with no condition names the ending, since any of the undo steps may be skipped. It stores nothing, and its name says so.
- **No, and it is meant:** the steps stand in a row, a failure ends the journey, and a rule of state says the order, such as "a card is charged only once the stock is reserved": `change` the payment, `to: charged`, `must` the stock be `reserved`. The check then holds every journey to that order.

```yaml
feature-ordering:
  name: Ordering

system-shop:
  name: Shop

system-stock:
  name: Stock service
  external: true

system-payment:
  name: Payment service
  external: true

system-courier:
  name: Courier service
  external: true

app-orders:
  name: Orders
  in: system-shop
  kind: service

connection-orders-stock:
  from: app-orders
  to: system-stock
  data: data-order

connection-orders-payment:
  from: app-orders
  to: system-payment
  data: data-order

connection-orders-courier:
  from: app-orders
  to: system-courier
  data: data-order

data-order:
  name: Order
  states:
    stock: [reserved, refused, released]
    payment: [charged, declined, refunded]
    courier: [booked, refused, cancelled]
    result: [completed, undone]
```

```yaml
flow-reserve-stock:
  name: Reserve the stock
  at: app-orders
  send: {connection-orders-stock: [data-order]}
  outcomes:
    ok:
      name: Stock is reserved
      set: {data-order: {stock: reserved}}
    failed:
      name: Stock is refused
      set: {data-order: {stock: refused}}

flow-charge-card:
  name: Charge the card
  at: app-orders
  send: {connection-orders-payment: [data-order]}
  outcomes:
    ok:
      name: Card is charged
      set: {data-order: {payment: charged}}
    failed:
      name: Card is declined
      set: {data-order: {payment: declined}}

flow-book-courier:
  name: Book the courier
  at: app-orders
  send: {connection-orders-courier: [data-order]}
  outcomes:
    ok:
      name: Courier is booked
      set: {data-order: {courier: booked}}
    failed:
      name: Courier refuses
      set: {data-order: {courier: refused}}

flow-wait-for-all:
  name: Wait for all three
  at: app-orders
  outcomes:
    ok:
      name: All three worked
      when: {data-order: {stock: reserved, payment: charged, courier: booked}}
      set: {data-order: {result: completed}}
    stock-failed:
      name: The stock was refused
      when: {data-order: {stock: refused}}
      set: {data-order: {result: undone}}
    payment-failed:
      name: The card was declined
      when: {data-order: {payment: declined}}
      set: {data-order: {result: undone}}
    courier-failed:
      name: The courier refused
      when: {data-order: {courier: refused}}
      set: {data-order: {result: undone}}

flow-release-stock:
  name: Release the stock
  at: app-orders
  send: {connection-orders-stock: [data-order]}
  outcomes:
    ok:
      name: Stock is released
      set: {data-order: {stock: released}}

flow-refund-card:
  name: Refund the card
  at: app-orders
  send: {connection-orders-payment: [data-order]}
  outcomes:
    ok:
      name: Card is refunded
      set: {data-order: {payment: refunded}}

flow-cancel-courier:
  name: Cancel the courier
  at: app-orders
  send: {connection-orders-courier: [data-order]}
  outcomes:
    ok:
      name: Courier is cancelled
      set: {data-order: {courier: cancelled}}

flow-give-up-order:
  name: Give the order up
  description: Nothing is stored here. The step only ends the journey, since each undo before it may have been skipped.
  at: app-orders
```

```yaml
scenario-place-order:
  name: Place an order
  feature: feature-ordering
  steps:
    - flow: flow-reserve-stock
      on: {failed: next}
    - flow: flow-charge-card
      on: {failed: next}
    - flow: flow-book-courier
      on: {failed: next}
    - flow: flow-wait-for-all
      on: {ok: placed, stock-failed: next, payment-failed: next, courier-failed: next}
    - flow: flow-release-stock
      when: {data-order: {result: undone, stock: reserved}}
    - flow: flow-refund-card
      when: {data-order: {result: undone, payment: charged}}
    - flow: flow-cancel-courier
      when: {data-order: {result: undone, courier: booked}}
    - flow: flow-give-up-order
      on: {ok: undone}
  ends:
    placed:
      name: All three worked and the order is placed.
      require: {data-order: {stock: reserved, payment: charged, courier: booked}}
    undone:
      name: The order is not placed, and nothing that worked is left standing.
      require: {data-order: {stock: [refused, released], payment: [declined, refunded], courier: [refused, cancelled]}}

scenario-stop-at-the-first-failure:
  name: Place an order, stopping at the first failure
  feature: feature-ordering
  description: The mistake this recipe guards against.
  steps:
    - flow: flow-reserve-stock
      on: {failed: undone}
    - flow: flow-charge-card
      on: {failed: undone}
    - flow: flow-book-courier
      on: {failed: undone}
    - flow: flow-wait-for-all
      on: {ok: placed, stock-failed: undone, payment-failed: undone, courier-failed: undone}
  ends:
    placed:
      name: All three worked and the order is placed.
      require: {data-order: {stock: reserved, payment: charged, courier: booked}}
    undone:
      name: The order is not placed, and nothing that worked is left standing.
      require: {data-order: {stock: [unset, refused, released], payment: [unset, declined, refunded], courier: [unset, refused, cancelled]}}

scenario-in-a-row-with-a-stop:
  name: Place an order, in a row with a stop
  feature: feature-ordering
  description: What the check cannot notice. A failure ends the journey, once what worked before it is undone. That is true of an app that asks one after the other, and not of one that starts the three together.
  steps:
    - flow: flow-reserve-stock
      on: {failed: undone}
    - flow: flow-charge-card
      on: {failed: next}
    - flow: flow-release-stock
      when: {data-order: {payment: declined}}
      on: {ok: undone}
    - flow: flow-book-courier
      on: {ok: placed, failed: next}
    - flow-refund-card
    - flow: flow-release-stock
      id: release-stock-again
      on: {ok: undone}
  ends:
    placed:
      name: All three worked and the order is placed.
      require: {data-order: {stock: reserved, payment: charged, courier: booked}}
    undone:
      name: The order is not placed, and nothing that worked is left standing.
      require: {data-order: {stock: [unset, refused, released], payment: [unset, declined, refunded], courier: [unset, refused, cancelled]}}
```

## Did each service get a turn?

If the team requires all three attempts even after a refusal, check the final facts. The first alternative allows no refusal. The second requires a result from every service, including any result that was later undone.

```yaml
rule-all-three-tried-when-one-fails:
  kind: end
  name: No journey ends with one of the three refused while another was never tried.
  must:
    - data-order: {stock: [unset, reserved, released], payment: [unset, charged, refunded], courier: [unset, booked, cancelled]}
    - data-order: {stock: [reserved, refused, released], payment: [charged, declined, refunded], courier: [booked, refused, cancelled]}
```

## What it must give

```yaml
expect:
  static: []
  scenario-place-order:
    ends: {placed: 1, undone: 7}
    review: []
    issues: []
  scenario-stop-at-the-first-failure:
    ends: {placed: 1, undone: 3}
    review: []
    issues: [run-ending, rules/rule-all-three-tried-when-one-fails]
  scenario-in-a-row-with-a-stop:
    ends: {placed: 1, undone: 3}
    review: []
    issues: [rules/rule-all-three-tried-when-one-fails]
  rule-all-three-tried-when-one-fails: "broken: scenario-in-a-row-with-a-stop at undone, scenario-stop-at-the-first-failure at undone"
```

- **All eight combinations are walked** in the first scenario: one ends at `placed`, the other seven at `undone`, each with what worked put back.
- **The second scenario fails `run-ending`:** a declined card ends the journey while the stock is still reserved.
- **Both early stops break the end rule.** Run `seefore trace scenario-in-a-row-with-a-stop --rule=rule-all-three-tried-when-one-fails`. When stock is refused, payment and courier are still `unset` at `undone`. The third scenario passes its cleanup check but misses those attempts.

## What it cannot show

- **The order of the three.** They are walked in the order written. If one reads what another writes, the model does not show the race.
- **That they run side by side.** A reader sees three steps in a row.
- **Stopping the others on the first failure.** That would be an outcome of its own, such as `cancelled`.
- **Whether the attempts overlapped.** A sequential implementation that tries all three also passes the end rule. Verify overlap in an application test that pauses the first request while the other two start.
