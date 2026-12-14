# A fork by kind

A journey goes one of two ways and then goes on as one: a corporate card is paid by one service, a personal card by another, and the payment is recorded either way. And a journey may hold both kinds at once: a cart of physical and digital items, where each kind goes its own way in the same journey.

**The way to write it**
- A flow finds out the kind and sets it. Both of its outcomes are good, so both begin with `ok`.
- Each way is a step under `when` on that fact. The step that does not apply is skipped.
- The step after them is where the two ways meet. No jump is needed. Here it saves the payment, and leaves a fact that the ending asks for.
- A rule of place says what the two conditions together are for: the card is charged once.
- **Both kinds in one journey** are not a third tag, `both`, which every step of either kind would have to list. Each kind has a group of facts of its own on the one Data, and each step runs under `when` its own group.
- In such a group `unset` says there is none of that kind, and a tag such as `wanted` says there are some, not seen to yet.
- The starting cases list the mixes: one kind, the other, both.
- The step where the kinds meet again only decides, and gives one result for one state: where both kinds were refused, one result says so, not two.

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

feature-checkout:
  name: Checkout

system-warehouse:
  name: Warehouse
  external: true

system-licences:
  name: Licence service
  external: true

connection-engine-warehouse:
  from: app-engine
  to: system-warehouse
  data: data-cart

connection-engine-licences:
  from: app-engine
  to: system-licences
  data: data-cart

data-cart:
  name: Cart
  states:
    physical: [wanted, reserved, refused]
    digital: [wanted, granted, refused]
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
  send: {connection-engine-personal-payment: [data-card]}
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
  send: {connection-engine-corporate-payment: [data-card]}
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
  create: {connection-engine-payments: [data-payment]}
  outcomes:
    ok:
      name: The payment is recorded
      set: {data-payment: {record: saved}}
    rejected:
      name: The database rejects the record
      set: {data-payment: {record: rejected}}

flow-reserve-goods:
  name: Reserve the physical items
  at: app-engine
  send: {connection-engine-warehouse: [data-cart]}
  outcomes:
    ok:
      name: The goods are reserved
      set: {data-cart: {physical: reserved}}
    refused:
      name: The warehouse refuses
      set: {data-cart: {physical: refused}}

flow-grant-licences:
  name: Grant the digital items
  at: app-engine
  send: {connection-engine-licences: [data-cart]}
  outcomes:
    ok:
      name: The licences are granted
      set: {data-cart: {digital: granted}}
    refused:
      name: The licence service refuses
      set: {data-cart: {digital: refused}}

flow-close-order:
  name: Close the order
  at: app-engine
  outcomes:
    ok:
      name: Everything in the cart is seen to
      when: {data-cart: {physical: [unset, reserved], digital: [unset, granted]}}
    goods-refused:
      name: The goods were refused
      when: {data-cart: {physical: refused}}
    licences-refused:
      name: Only the licences were refused
      when: {data-cart: {physical: [unset, reserved], digital: refused}}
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

scenario-check-out-a-cart:
  name: Check out a cart of physical items, digital items, or both
  feature: feature-checkout
  init:
    - data-cart: {physical: wanted}
    - data-cart: {digital: wanted}
    - data-cart: {physical: wanted, digital: wanted}
  steps:
    - flow: flow-reserve-goods
      when: {data-cart: {physical: wanted}}
      on: {refused: next}
    - flow: flow-grant-licences
      when: {data-cart: {digital: wanted}}
      on: {refused: next}
    - flow: flow-close-order
      on: {ok: seen-to, goods-refused: part-refused, licences-refused: part-refused}
  ends:
    seen-to:
      name: Everything in the cart is seen to.
      require: {data-cart: {physical: [unset, reserved], digital: [unset, granted]}}
    part-refused:
      name: A part of the cart was refused.
      require:
        - data-cart: {physical: refused}
        - data-cart: {digital: refused}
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
  scenario-check-out-a-cart:
    ends: {seen-to: 3, part-refused: 5}
    review: []
    issues: [scenario-assumes]
  rule-pay-once: "broken: flow-pay-with-corporate-card"
  rule-record-changes-only-in-its-table: holds
```

- **The first scenario is complete,** and both ways end at the same step. No journey reaches `recorded` without the write: the fact would be `unset`.
- **The second rule keeps it so.** A flow with no verb that set `record: saved` would break it.
- **The second raises nothing by itself.** The rule catches it: a personal card is sent to the corporate service after its payment was already asked for.
- **The cart is walked for each mix.** A cart of one kind skips the step of the other, and a cart of both takes both. `seen-to` is reached once for each mix, and the step of one kind does not list the other.
- **`scenario-assumes` is reported** for the cart, since what is in it comes from `init`.

## What it cannot show

- **More than the kinds listed.** A third kind of card would skip both ways and reach the record with no payment. The ending's `require` would then fail, which is the signal to add a way.
- **How many items of a kind,** or which of them was refused. A group says of its kind what `many-of-one-kind.md` says of a whole batch.
