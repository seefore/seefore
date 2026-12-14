# Hold a thing across an outside call

A voucher is locked, an outside payment service is asked, and then the voucher is burned or put back. The danger is every way out between the lock and the end: a decline, no answer, a failed burn.

**The way to write it**
- The outside call sets a fact for each answer, and `unknown` for no answer.
- The burn and the restore are steps under `when` on that fact.
- A case that nobody can settle is handed to a person: a write to a table of cases, which sets a fact too.
- One rule of end says it for every scenario: no journey ends with the voucher locked, unless a person has the case.

```yaml
feature-voucher-payment:
  name: Voucher payment

system-shop:
  name: Shop

system-payment:
  name: Payment service
  external: true

app-engine:
  name: Engine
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

connection-engine-vouchers:
  from: app-engine
  to: resource-vouchers
  access: read-write
  data: data-voucher

resource-cases:
  name: Cases for a person
  in: store-db
  kind: table

connection-engine-cases:
  from: app-engine
  to: resource-cases
  access: write
  data: data-case

connection-engine-payment:
  from: app-engine
  to: system-payment
  data: data-card

data-card:
  name: Payment card

data-voucher:
  name: Discount voucher
  states: {status: [locked, burned, released]}

data-payment:
  name: Payment
  states: {status: [approved, declined, unknown]}

data-case:
  name: Case for a person
  states: {status: [open, closed]}
```

```yaml
flow-lock-voucher:
  name: Lock the voucher
  at: app-engine
  update: {connection-engine-vouchers: [data-voucher]}
  outcomes:
    ok:
      name: Voucher is locked
      set: {data-voucher: {status: locked}}
    taken:
      name: Another sale holds the voucher

flow-pay:
  name: Ask the payment service
  at: app-engine
  send: {connection-engine-payment: [data-card]}
  outcomes:
    ok:
      name: Payment is approved
      set: {data-payment: {status: approved}}
    declined:
      name: Payment is declined
      set: {data-payment: {status: declined}}
    no-answer:
      name: The payment service does not answer
      set: {data-payment: {status: unknown}}

flow-burn-voucher:
  name: Burn the voucher
  at: app-engine
  update: {connection-engine-vouchers: [data-voucher]}
  outcomes:
    ok:
      name: Voucher is burned
      set: {data-voucher: {status: burned}}
    failed:
      name: The burn fails

flow-restore-voucher:
  name: Put the voucher back
  at: app-engine
  update: {connection-engine-vouchers: [data-voucher]}
  outcomes:
    ok:
      name: Voucher is released
      set: {data-voucher: {status: released}}
    failed:
      name: The restore fails

flow-hand-to-a-person:
  name: Hand the case to a person
  at: app-engine
  create: {connection-engine-cases: [data-case]}
  outcomes:
    ok:
      name: The case is on record for a person
      set: {data-case: {status: open}}
```

```yaml
scenario-pay-with-a-voucher:
  name: Pay with a voucher
  feature: feature-voucher-payment
  steps:
    - flow: flow-lock-voucher
      on: {taken: stopped}
    - flow: flow-pay
      on: {declined: next, no-answer: next}
    - flow: flow-burn-voucher
      when: {data-payment: {status: approved}}
      on: {ok: paid, failed: next}
    - flow: flow-restore-voucher
      when: {data-payment: {status: declined}}
      on: {ok: stopped, failed: next}
    - flow: flow-hand-to-a-person
      on: {ok: by-hand}
  ends:
    paid:
      name: The payment went through and the voucher is burned.
      require: {data-voucher: {status: burned}}
    stopped:
      name: Nothing was paid and the voucher is free.
      require: {data-voucher: {status: [unset, released]}}
    by-hand:
      name: A case is open for a person to settle the payment and the voucher.
      require: {data-case: {status: open}}

scenario-forget-the-restore:
  name: Pay with a voucher, forgetting the restore
  feature: feature-voucher-payment
  description: The mistake this recipe guards against.
  steps:
    - flow: flow-lock-voucher
      on: {taken: stopped}
    - flow: flow-pay
      on: {declined: stopped, no-answer: stopped}
    - flow: flow-burn-voucher
      on: {ok: paid, failed: stopped}
  ends:
    paid:
      name: The journey ends as paid.
    stopped:
      name: The journey stops.
```

```yaml
rule-no-voucher-left-locked:
  kind: end
  name: No journey ends with a locked voucher, unless a person has the case
  must:
    - data-voucher: {status: [unset, burned, released]}
    - data-case: {status: open}

rule-burn-needs-an-approved-payment:
  kind: state
  name: A voucher is burned only while it is locked and the payment is approved
  change: {data-voucher: status}
  to: burned
  must: {data-voucher: {status: locked}, data-payment: {status: approved}}
```

## What it must give

```yaml
expect:
  static: []
  scenario-pay-with-a-voucher:
    ends: {paid: 1, stopped: 2, by-hand: 3}
    review: []
    issues: []
  scenario-forget-the-restore:
    ends: {paid: 1, stopped: 4}
    review: []
    issues: [rules/rule-no-voucher-left-locked]
  rule-no-voucher-left-locked: "broken: scenario-forget-the-restore at stopped"
  rule-burn-needs-an-approved-payment: holds
```

- **The first scenario is complete,** and every way out leaves the voucher burned, free, or with a person.
- **The second scenario raises no error by itself,** because its endings ask for nothing: the check says that much, for information. The rule of end catches it: three of its results end with the voucher still locked.

## What it cannot show

- **How long the voucher stays locked.** Time is not modelled.
- **Another sale that wants the same voucher meanwhile.** A scenario is one journey.
