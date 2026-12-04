# A fork by kind

A journey goes one of two ways and then goes on as one: a corporate card is paid by one service, a personal card by another, and the payment is recorded either way.

**The way to write it**
- A flow finds out the kind and sets it. Both of its outcomes are good, so both begin with `ok`.
- Each way is a step under `when` on that fact. The step that does not apply is skipped.
- The step after them is where the two ways meet. No jump is needed. Here it saves the payment, and leaves a fact that the ending asks for.
- A rule of place says what the two conditions together are for: the card is charged once.

```yaml
feature-card-payment:
  name: Card payment

system-shop:
  name: Shop

system-personal-payment:
  name: Personal payment service
  external: true

system-corporate-payment:
  name: Corporate payment service
  external: true

app-engine:
  name: Engine
  in: system-shop
  kind: service

store-db:
  name: Shop database
  in: system-shop
  kind: database

resource-payments:
  name: Payments
  in: store-db
  kind: table

connection-engine-payments:
  from: app-engine
  to: resource-payments
  access: write
  data: data-payment

connection-engine-personal-payment:
  from: app-engine
  to: system-personal-payment
  data: data-card

connection-engine-corporate-payment:
  from: app-engine
  to: system-corporate-payment
  data: data-card

data-card:
  name: Payment card
  states: {kind: [corporate, personal]}

data-payment:
  name: Payment
  states:
    status: [approved, declined]
    record: [saved, rejected]
```

```yaml
flow-classify-card:
  name: Find out what kind of card it is
  at: app-engine
  outcomes:
    ok-corporate:
      name: Card is corporate
      set: {data-card: {kind: corporate}}
    ok-personal:
      name: Card is personal
      set: {data-card: {kind: personal}}

flow-pay-with-personal-card:
  name: Pay with the personal card
  at: app-engine
  send: connection-engine-personal-payment
  outcomes:
    ok:
      name: Payment is approved
      set: {data-payment: {status: approved}}
    declined:
      name: Payment is declined
      set: {data-payment: {status: declined}}

flow-pay-with-corporate-card:
  name: Pay with the corporate card
  at: app-engine
  send: connection-engine-corporate-payment
  outcomes:
    ok:
      name: Payment is approved
      set: {data-payment: {status: approved}}
    declined:
      name: Payment is declined
      set: {data-payment: {status: declined}}

flow-record-payment:
  name: Record how the payment went
  at: app-engine
  create: connection-engine-payments
  outcomes:
    ok:
      name: The payment is recorded
      set: {data-payment: {record: saved}}
    rejected:
      name: The database rejects the record
      set: {data-payment: {record: rejected}}
```

```yaml
scenario-pay:
  name: Pay with a card
  feature: feature-card-payment
  steps:
    - flow-classify-card
    - flow: flow-pay-with-personal-card
      when: {data-card: {kind: personal}}
      on: {declined: next}
    - flow: flow-pay-with-corporate-card
      when: {data-card: {kind: corporate}}
      on: {declined: next}
    - flow: flow-record-payment
      on: {ok: recorded, rejected: not-recorded}
  ends:
    recorded:
      name: The payment is recorded, approved or declined.
      require: {data-payment: {status: [approved, declined], record: saved}}
    not-recorded:
      name: The payment is settled, and no record of it was saved.
      require: {data-payment: {record: rejected}}

scenario-pay-with-a-condition-lost:
  name: Pay with a card, where one way has lost its condition
  feature: feature-card-payment
  description: The mistake this recipe guards against.
  steps:
    - flow-classify-card
    - flow: flow-pay-with-personal-card
      when: {data-card: {kind: personal}}
      on: {declined: next}
    - flow: flow-pay-with-corporate-card
      on: {declined: next}
    - flow: flow-record-payment
      on: {ok: recorded, rejected: not-recorded}
  ends:
    recorded:
      name: The payment is recorded, approved or declined.
      require: {data-payment: {status: [approved, declined], record: saved}}
    not-recorded:
      name: The payment is settled, and no record of it was saved.
      require: {data-payment: {record: rejected}}
```

```yaml
rule-pay-once:
  kind: place
  name: A card reaches a payment service only while no payment was asked for
  data: data-card
  at: [system-personal-payment, system-corporate-payment]
  must: {data-payment: {status: unset}}

rule-record-changes-only-in-its-table:
  kind: state
  name: A payment's record is saved only by a write to the payments table
  change: {data-payment: record}
  to: saved
  outside: resource-payments
  never: true
```

## What it must give

```yaml
expect:
  static: []
  scenario-pay:
    ends: {recorded: 4, not-recorded: 4}
    review: []
    issues: []
  scenario-pay-with-a-condition-lost:
    ends: {recorded: 4, not-recorded: 4}
    review: []
    issues: [rules/rule-pay-once]
  rule-pay-once: "broken: flow-pay-with-corporate-card"
  rule-record-changes-only-in-its-table: holds
```

- **The first scenario is complete,** and both ways end at the same step. No journey reaches `recorded` without the write: the fact would be `unset`.
- **The second rule keeps it so.** A flow with no verb that set `record: saved` would break it.
- **The second raises nothing by itself.** The rule catches it: a personal card is sent to the corporate service after its payment was already asked for.

## What it cannot show

- **More than the kinds listed.** A third kind of card would skip both ways and reach the record with no payment. The ending's `require` would then fail, which is the signal to add a way.
