# A change on their side

Someone outside does the work on their side and then tells us: a payment provider charges the card and calls the shop back. The call back may be lost after the card is charged, and the shop then has a paid card and an unpaid order, unless it asks.

**The way to write it**
- The act of the provider is a flow at the outside system, with one `send`: the call back, to our app.
- It sets what becomes true on their side, the payment `charged`, on every result where it is so: where the call back arrives, and where it is lost. A result that is not `ok` passes nothing, so on that way the payment stays at the provider.
- Our steps set what we recorded and learned, on the order: `paid` once the payment is with the shop. Let them set what is true on their side, and our steps what we recorded: where both matter, two facts.
- Both the call back and its loss go on to a step of ours that asks the provider, as in `a-lost-reply`. What an outside system did on its side is at that system, and a step of ours that asks over a connection to it gets it back. Nothing like it holds for a person: what only they have comes to us only when they send it.
- The ask may get no answer. Its result says so on the order, and a rule of end holds every journey to it: once the card is charged, the order is paid, or the shop knows it must ask again.
- A rule of state names the outside system in `outside`: the payment turns `charged` nowhere else.

```yaml
feature-card-payment:
  name: Card payment

system-shop:
  name: Shop

system-payment:
  name: Payment provider
  description: Charges the card on its own page, then calls the shop back.
  external: true

app-shop:
  name: Web shop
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

connection-shop-orders:
  from: app-shop
  to: resource-orders
  access: read-write
  data: data-order

connection-shop-charge:
  name: Asks for a charge
  from: app-shop
  to: system-payment
  data: data-order

connection-shop-status:
  name: Asks how a payment went
  from: app-shop
  to: system-payment
  data: [data-order, data-payment]

connection-payment-shop:
  from: system-payment
  to: app-shop
  data: data-payment

data-order:
  name: Order
  description: What the shop has recorded of the order, and what it learned when it asked the provider.
  states: {status: [awaiting, paid], asked: [answered, unanswered]}

data-payment:
  name: Payment
  description: What is true at the provider.
  states: {status: [charged, declined]}
```

```yaml
flow-save-order:
  name: Save the order as awaiting its payment
  at: app-shop
  create: connection-shop-orders
  outcomes:
    ok:
      name: The order waits for its payment
      set: {data-order: {status: awaiting}}

flow-ask-for-charge:
  name: Ask the provider to charge the card
  at: app-shop
  send: connection-shop-charge

flow-charge-card:
  name: Charge the card and tell the shop
  at: system-payment
  send: connection-payment-shop
  outcomes:
    ok:
      name: The card is charged, and the shop is told
      set: {data-payment: {status: charged}}
    unheard:
      name: The card is charged, but the call back is lost
      set: {data-payment: {status: charged}}
    declined:
      name: The card is not charged
      set: {data-payment: {status: declined}}

flow-ask-how-it-went:
  name: Ask the provider how the payment went
  description: The shop asks when the call back comes, to make sure of it, and when none has come in time.
  at: app-shop
  send: connection-shop-status
  data: data-order
  outcomes:
    ok:
      name: The provider answers with the payment
      set: {data-order: {asked: answered}}
    no-answer:
      name: The provider does not answer
      set: {data-order: {asked: unanswered}}

flow-record-payment:
  name: Mark the order paid
  at: app-shop
  update: connection-shop-orders
  outcomes:
    ok:
      name: The order is paid
      when: {data-payment: {status: charged}}
      set: {data-order: {status: paid}}
```

```yaml
scenario-pay-by-card:
  name: Pay for an order by card
  feature: feature-card-payment
  trigger:
    name: The shopper pays for the order
  steps:
    - flow-save-order
    - flow-ask-for-charge
    - flow: flow-charge-card
      on: {unheard: next, declined: not-charged}
    - flow: flow-ask-how-it-went
      on: {no-answer: retry, exhausted: ask-later}
    - flow: flow-record-payment
      on: {ok: paid}
  ends:
    paid:
      name: The card is charged, and the order is paid.
      require: {data-payment: {status: charged}, data-order: {status: paid}}
    not-charged:
      name: The card is not charged, and the order still waits.
      require: {data-payment: {status: declined}, data-order: {status: awaiting}}
    ask-later:
      name: The provider has not answered, and the order waits for the shop to ask again.
      require: {data-order: {status: awaiting, asked: unanswered}}

scenario-trust-a-lost-call-back:
  name: Pay for an order by card, and mark it paid with no call back
  feature: feature-card-payment
  description: A mistake this recipe guards against. The lost call back goes on to the step that marks the order paid, as though it had come.
  trigger:
    name: The shopper pays for the order
  steps:
    - flow-save-order
    - flow-ask-for-charge
    - flow: flow-charge-card
      on: {unheard: next, declined: not-charged}
    - flow: flow-record-payment
      on: {ok: paid}
  ends:
    paid:
      name: The card is charged, and the order is paid.
      require: {data-payment: {status: charged}, data-order: {status: paid}}
    not-charged:
      name: The card is not charged, and the order still waits.
      require: {data-payment: {status: declined}, data-order: {status: awaiting}}

scenario-forget-a-lost-call-back:
  name: Pay for an order by card, and leave it where the call back is lost
  feature: feature-card-payment
  description: The same mistake the other way. The lost call back ends the journey, and nothing asks.
  trigger:
    name: The shopper pays for the order
  steps:
    - flow-save-order
    - flow-ask-for-charge
    - flow: flow-charge-card
      on: {unheard: unrecorded, declined: not-charged}
    - flow: flow-record-payment
      on: {ok: paid}
  ends:
    paid:
      name: The card is charged, and the order is paid.
      require: {data-payment: {status: charged}, data-order: {status: paid}}
    not-charged:
      name: The card is not charged, and the order still waits.
      require: {data-payment: {status: declined}, data-order: {status: awaiting}}
    unrecorded:
      name: The card is charged, and the order still waits.
      require: {data-payment: {status: charged}, data-order: {status: awaiting}}
```

```yaml
rule-charged-means-paid:
  kind: end
  name: Once the card is charged, the order is paid, or the shop knows it must ask again
  after: {data-payment: {status: charged}}
  must: [{data-order: {status: paid}}, {data-order: {asked: unanswered}}]

rule-only-the-provider-charges:
  kind: state
  name: Only the payment provider sets a payment charged
  change: {data-payment: status}
  to: charged
  outside: system-payment
  never: true
```

## What it must give

```yaml
expect:
  static: []
  scenario-pay-by-card:
    ends: {paid: 1, not-charged: 1, ask-later: 1}
    review: []
    issues: []
  scenario-trust-a-lost-call-back:
    ends: {paid: 1, not-charged: 1}
    review: []
    issues: [run-absent]
  scenario-forget-a-lost-call-back:
    ends: {paid: 1, not-charged: 1, unrecorded: 1}
    review: []
    issues: [rules/rule-charged-means-paid]
  rule-charged-means-paid: "broken: scenario-forget-a-lost-call-back at unrecorded"
  rule-only-the-provider-charges: holds
```

- **The first scenario is complete.** On both ways the shop asks: where the provider answers, the payment comes back to the shop and the order is paid; where the tries are used up, the journey ends at `ask-later`, which the rule allows. Each ending is reached once, since both ways end alike.
- **The second fails `run-absent`.** The lost call back goes on to the step that marks the order paid, which tests a payment still at the provider. The walk reports it and goes on to `paid`, as though the call back had come.
- **The third breaks the rule of end** at `unrecorded`: the card is charged, the order still waits, and the shop has not asked.
- **The request for the charge carries only the order.** Were the payment on it too, the payment would come back over it whenever the provider has it, with no step that asks, and the second scenario would pass. Keep the request and the ask on two connections, and let only the ask carry the payment.
- **The rule of state holds.** Only the provider's flow sets the payment `charged`. A step of ours that set it, to say that the shop has recorded the payment, would break it: what the shop recorded is a fact of the order.

## What it cannot show

- **That the shop asks only where no call back came.** The walk tells two ways apart by their facts, not by where a thing is, and the call back and its loss leave the same facts. So the step after them is the same on both: the shop asks, as it would to make sure of a call back.
- **The later ask.** `ask-later` says that the shop must ask again. That ask is a journey of its own, and the walk does not join two journeys.
- **That the call back arrives twice.** A provider may call again when it hears no answer. The journey has one call back, so a step that must take it only once is not tested.
- **How late it may come.** There is no time. A call back that comes after the shop has given up asking is another order of steps, and another scenario.
- **What an app of ours had before the provider acted.** Where a part of ours has a thing already, it stays where it is when the provider acts, and is not put at the provider. Another app of ours that asks the provider for it is then told it is absent.
