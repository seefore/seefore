# Only one part may change a fact

Some facts belong to one place: the payment's state is the engine's to set, an order becomes `saved` only by a write to the orders table. A flow elsewhere that sets such a fact is a mistake, even if no journey uses it yet.

**The way to write it**
- A rule of state with `outside` and `never`: the fact never changes anywhere but there.
- For a part, name the app or the component. For a store, name the store or the table: a change then happens there only by a `create`, `update` or `delete` on it that ends `ok`.
- A write that fails stores nothing. What its result sets, as `rejected`, changes at the part and in no store: say with `to` which values the store holds.
- Such a rule needs no journey. Each flow alone is judged.
- The rule also holds an outcome to its verb. The walk takes an outcome's `set` at its word, so a flow could say "saved" with no write at all. With the fact tied to its table, that flow breaks the rule.

```yaml
feature-ordering:
  name: Ordering

system-shop:
  name: Shop

system-payment:
  name: Payment service
  external: true

app-gateway:
  name: Gateway
  in: system-shop
  kind: service

app-engine:
  name: Engine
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

connection-engine-payment:
  from: app-engine
  to: system-payment
  data: data-card

connection-engine-orders:
  from: app-engine
  to: resource-orders
  access: write
  data: data-order

data-card:
  name: Payment card

data-payment:
  name: Payment
  states: {status: [approved, declined]}

data-order:
  name: Order
  states: {status: [saved, rejected]}
```

```yaml
flow-charge-card:
  name: Charge the card
  at: app-engine
  send: connection-engine-payment
  outcomes:
    ok:
      name: Payment is approved
      set: {data-payment: {status: approved}}
    declined:
      name: Payment is declined
      set: {data-payment: {status: declined}}

flow-save-order:
  name: Save the order
  at: app-engine
  create: connection-engine-orders
  outcomes:
    ok:
      name: The order is saved
      set: {data-order: {status: saved}}
    rejected:
      name: The database rejects the order
      set: {data-order: {status: rejected}}

flow-mark-paid-at-the-gateway:
  name: Mark the payment as approved
  description: The mistake this recipe guards against. No scenario uses it.
  at: app-gateway
  outcomes:
    ok:
      name: The payment is called approved
      set: {data-payment: {status: approved}}
```

```yaml
scenario-pay-and-save:
  name: Pay and save the order
  feature: feature-ordering
  steps:
    - flow: flow-charge-card
      on: {declined: stopped}
    - flow: flow-save-order
      on: {ok: saved, rejected: stopped}
  ends:
    saved:
      name: The payment is approved and the order is saved.
      require: {data-payment: {status: approved}, data-order: {status: saved}}
    stopped:
      name: The order is not saved.
      require: {data-order: {status: [unset, rejected]}}
```

```yaml
rule-payment-changes-only-in-the-engine:
  kind: state
  name: The payment's state changes only in the engine
  change: {data-payment: status}
  outside: app-engine
  never: true

rule-order-changes-only-in-its-table:
  kind: state
  name: An order becomes saved only by a write to the orders table
  change: {data-order: status}
  to: saved
  outside: resource-orders
  never: true
```

## What it must give

```yaml
expect:
  static: [flow-unused]
  scenario-pay-and-save:
    ends: {saved: 1, stopped: 2}
    review: []
    issues: []
  rule-payment-changes-only-in-the-engine: "broken: flow-mark-paid-at-the-gateway"
  rule-order-changes-only-in-its-table: holds
```

- **The first rule is broken by a flow that no scenario uses.** The scenario itself is complete and raises nothing. The check also warns that the flow is unused: `flow-unused`.
- **The second rule holds:** the one flow that sets the order `saved` is a `create` on that table, at its `ok`. Its `rejected` result stored nothing, so `rejected` is set in the engine, and `to` leaves it out of the rule. Without `to` the rule would be broken by that flow.

## What it cannot show

- **Who may read a fact.** That is a rule of place, on where the Data may arrive.
- **A change made outside the model,** by a script or by hand.
