# One against another

Two things of one kind want the same thing at the same time: two checkouts the same voucher, two workers one job, two requests one lock. A journey holds one of each Data and is walked alone, so the other one cannot be walked beside it. What the other does to this one can be said: it is a result of the step where the two meet.

**The way to write it**
- The journey is one checkout's. The other checkout is no Data and no step of it.
- Here `data-voucher` tracks this checkout's lock. On `taken` it never acquires the lock and makes no payment. Both facts stay as they started.
- Use `unchanged` only for facts that really are the same at the end. A shared record can change even when our own write fails. The second example follows that record.
- A decline is an answer from the payment service. Use `ok-declined` on the send. The answer sets `status: declined` and the checkout releases its lock.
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
  update: {connection-checkout-vouchers: [data-voucher]}
  outcomes:
    ok:
      name: The voucher is locked for this checkout
      set: {data-voucher: {status: locked}}
    taken:
      name: Another checkout holds the voucher

flow-charge-card:
  name: Charge the card
  at: app-checkout
  send: {connection-checkout-payment: [data-card]}
  outcomes:
    ok:
      name: The payment is approved
      set: {data-payment: {status: approved}}
    ok-declined:
      name: The payment is declined
      set: {data-payment: {status: declined}}

flow-burn-voucher:
  name: Burn the voucher
  at: app-checkout
  update: {connection-checkout-vouchers: [data-voucher]}
  outcomes:
    ok:
      name: The voucher is used up
      set: {data-voucher: {status: burned}}

flow-release-voucher:
  name: Release the voucher
  at: app-checkout
  update: {connection-checkout-vouchers: [data-voucher]}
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
    - flow-charge-card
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
      name: This checkout recorded no lock or payment.
      unchanged: [data-voucher, data-payment]

scenario-go-on-without-the-voucher:
  name: Pay with a voucher that another checkout holds
  feature: feature-voucher-payment
  description: The mistake this recipe guards against. Where another checkout holds the voucher, this one goes on as if it had it.
  steps:
    - flow: flow-lock-voucher
      on: {taken: next}
    - flow-charge-card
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

## When the other writer changes the voucher

Two registers try to redeem a single-use voucher. Start with the records in this block alone. The shared voucher starts available and ends used in both cases. The losing register gets only a refusal. It has to read the voucher again to report what it saw.

- `data-code` describes the shared voucher. Only `ok` applies this register's update. On `conflict` the other register won. The result sets `status: used` to describe that fact without applying our write.
- `data-attempt` stays at the register. A refusal tells it the outcome of its own attempt. Only the successful `read` sets `reread: used`. A failed read leaves the value unconfirmed.
- The example follows one race in which the other register redeems the voucher. A refusal by itself would be insufficient evidence of the cause in code that can refuse for other reasons.

```yaml
feature-redeem:
  name: Redeeming a single-use voucher

system-tills:
  name: Tills

app-register:
  name: Register
  in: system-tills
  kind: desktop

store-codes:
  name: Vouchers
  in: system-tills
  kind: database

connection-register-codes:
  from: app-register
  to: store-codes
  access: read-write
  data: data-code

data-code:
  name: Single-use voucher
  states: {status: [available, used]}

data-attempt:
  name: What this register learned
  states: {reply: [accepted, refused], reread: [used, failed]}

flow-redeem:
  name: Mark the voucher used if still available
  at: app-register
  update: {connection-register-codes: [data-code]}
  outcomes:
    ok:
      name: This register redeemed the voucher
      set: {data-code: {status: used}, data-attempt: {reply: accepted}}
    conflict:
      name: Another register redeemed the voucher and this update was refused
      set: {data-code: {status: used}, data-attempt: {reply: refused}}

flow-reread:
  name: Read the voucher after a refusal
  at: app-register
  read: {connection-register-codes: [data-code]}
  outcomes:
    ok:
      name: The register read the voucher as used
      when: {data-code: {status: used}}
      set: {data-attempt: {reread: used}}
    failed:
      name: The read failed
      set: {data-attempt: {reread: failed}}

scenario-redeem:
  name: Redeem a voucher at the register
  feature: feature-redeem
  init: {data-code: {status: available}}
  steps:
    - flow: flow-redeem
      on: {ok: redeemed, conflict: next}
    - flow: flow-reread
      on: {ok: observed, failed: unconfirmed}
  ends:
    redeemed:
      name: This register redeemed the voucher.
      require: {data-code: {status: used}, data-attempt: {reply: accepted}}
    observed:
      name: This register was refused and then read the voucher as used.
      require: {data-attempt: {reply: refused, reread: used}}
    unconfirmed:
      name: This register was refused and its attempt to read the voucher failed.
      require: {data-attempt: {reply: refused, reread: failed}}
```

In a copy, route `conflict` straight to `observed`. The shared status already says `used`, but `run-ending` reports the missing observation. Removing the `read` mapping while keeping the `set` is a different mistake. The facts still pass. Compare the verb, connection, payload and chosen result with the code.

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
  scenario-redeem:
    ends: {redeemed: 1, observed: 1, unconfirmed: 1}
    review: []
    issues: [scenario-assumes]
  rule-burn-only-a-voucher-that-is-held: "broken: flow-burn-voucher"
```

- **The first scenario is complete.** Where another checkout holds the voucher, this checkout's lock and payment facts stay as they were.
- **The second reaches its endings.** The rule catches the checkout burning a voucher it never held. The other checkout's payment is outside this journey.
- **The register starts with an assumption.** `scenario-assumes` reports the initial availability. Requiring `unchanged: data-code` after refusal would fail because the other register used the voucher.

## What it cannot show

- **The other checkout's own journey.** It is this scenario, walked for them. Nothing walks the two together.
- **That the lock keeps the other out.** That is the store's work. `taken` only says that it can.
- **A step that needs such a result and has none.** If locking could only work, nothing would say that another may hold the voucher.
- **Which writer really won the race.** The author supplies the possible results. Nothing counts the contenders.
- **What happens after the read.** An observation holds at the time of the read. The walk cannot establish that the value stays current.
