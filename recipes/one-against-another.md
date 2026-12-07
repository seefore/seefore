# One against another

Two things of one kind want the same thing at the same time: two checkouts the same voucher, two workers one job, two requests one lock. A journey holds one of each Data and is walked alone, so the other one cannot be walked beside it. What the other does to this one can be said: it is a result of the step where the two meet.

**The way to write it**
- The journey is one checkout's. The other checkout is no Data and no step of it.
- The step where they meet has a result for the other having been first, here `taken`. It sets nothing, since nothing of ours has changed.
- That result is routed like any refusal: to an ending that says nothing was done, with `unchanged`, or to a way round.
- What leans on having been first says so as a rule: a voucher is burned only while this checkout holds it. A journey that goes on after `taken` then breaks it.

```yaml
feature-voucher-payment:
  name: Paying with a voucher

system-shop:
  name: Shop

system-payment:
  name: Payment service
  external: true

app-checkout:
  name: Checkout
  in: system-shop
  kind: service

store-db:
  name: Shop database
  in: system-shop
  kind: database

resource-vouchers:
  name: Vouchers
  in: store-db
  kind: table

connection-checkout-vouchers:
  from: app-checkout
  to: resource-vouchers
  access: read-write
  data: data-voucher

connection-checkout-payment:
  from: app-checkout
  to: system-payment
  data: data-card

data-card:
  name: Payment card

data-voucher:
  name: Voucher
  states: {status: [locked, burned, released]}

data-payment:
  name: Payment
  states: {status: [approved, declined]}
```

```yaml
flow-lock-voucher:
  name: Lock the voucher for this checkout
  at: app-checkout
  update: connection-checkout-vouchers
  outcomes:
    ok:
      name: The voucher is locked for this checkout
      set: {data-voucher: {status: locked}}
    taken:
      name: Another checkout holds the voucher

flow-charge-card:
  name: Charge the card
  at: app-checkout
  send: connection-checkout-payment
  outcomes:
    ok:
      name: The payment is approved
      set: {data-payment: {status: approved}}
    declined:
      name: The payment is declined
      set: {data-payment: {status: declined}}

flow-burn-voucher:
  name: Burn the voucher
  at: app-checkout
  update: connection-checkout-vouchers
  outcomes:
    ok:
      name: The voucher is used up
      set: {data-voucher: {status: burned}}

flow-release-voucher:
  name: Release the voucher
  at: app-checkout
  update: connection-checkout-vouchers
  outcomes:
    ok:
      name: The voucher is free again
      set: {data-voucher: {status: released}}
```

```yaml
scenario-pay-with-a-voucher:
  name: Pay with a voucher
  feature: feature-voucher-payment
  steps:
    - flow: flow-lock-voucher
      on: {taken: voucher-taken}
    - flow: flow-charge-card
      on: {declined: next}
    - flow: flow-burn-voucher
      when: {data-payment: {status: approved}}
      on: {ok: paid}
    - flow: flow-release-voucher
      on: {ok: not-paid}
  ends:
    paid:
      name: The card is charged and the voucher is used up.
      require: {data-voucher: {status: burned}, data-payment: {status: approved}}
    not-paid:
      name: The card is declined, and the voucher is free again.
      require: {data-voucher: {status: released}, data-payment: {status: declined}}
    voucher-taken:
      name: Another checkout has the voucher, and nothing is charged.
      unchanged: [data-voucher, data-payment]

scenario-go-on-without-the-voucher:
  name: Pay with a voucher that another checkout holds
  feature: feature-voucher-payment
  description: The mistake this recipe guards against. Where another checkout holds the voucher, this one goes on as if it had it.
  steps:
    - flow: flow-lock-voucher
      on: {taken: next}
    - flow: flow-charge-card
      on: {declined: next}
    - flow: flow-burn-voucher
      when: {data-payment: {status: approved}}
      on: {ok: paid}
    - flow: flow-release-voucher
      on: {ok: not-paid}
  ends:
    paid:
      name: The card is charged and the voucher is used up.
      require: {data-voucher: {status: burned}, data-payment: {status: approved}}
    not-paid:
      name: The card is declined, and the voucher is free again.
      require: {data-voucher: {status: released}, data-payment: {status: declined}}
```

```yaml
rule-burn-only-a-voucher-that-is-held:
  kind: state
  name: A voucher is burned only while this checkout holds it
  change: {data-voucher: status}
  to: burned
  must: {data-voucher: {status: locked}}
```

## What it must give

```yaml
expect:
  static: []
  scenario-pay-with-a-voucher:
    ends: {paid: 1, not-paid: 1, voucher-taken: 1}
    review: []
    issues: []
  scenario-go-on-without-the-voucher:
    ends: {paid: 1, not-paid: 1}
    review: []
    issues: [rules/rule-burn-only-a-voucher-that-is-held]
  rule-burn-only-a-voucher-that-is-held: "broken: flow-burn-voucher"
```

- **The first scenario is complete.** Where another checkout holds the voucher, the journey ends with the voucher and the payment as they were.
- **The second raises nothing by itself.** The rule catches it: the voucher is burned for a checkout that never held it, so two checkouts have used one voucher.

## What it cannot show

- **The other checkout's own journey.** It is this scenario, walked for them. Nothing walks the two together.
- **That the lock keeps the other out.** That is the store's work. `taken` only says that it can.
- **A step that needs such a result and has none.** If locking could only work, nothing would say that another may hold the voucher.
- **Who was first,** or how many others there are.
