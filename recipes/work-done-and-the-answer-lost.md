# Work done, and the answer lost

A part asks another to do something and gets no answer. Seen from the caller there is one thing: silence. Seen from the part that was called there are two: the call never came, or the work was done and the answer was lost on the way back.

**The way to write it**
- The call has a result for each: `unheard`, which sets nothing, and `unanswered`, which sets what the far part did.
- What the caller knows is a fact of its own. Only a result that brings an answer sets it.
- After silence the caller asks. The results of that ask are guarded by what the far part did, so the walk holds the two together.
- A rule of place says that the thing is sent only while the work is not done. Asking the far part to do it again, without finding out, then breaks it.

```yaml
feature-payment:
  name: Payment

system-shop:
  name: Shop

system-payment:
  name: Payment service
  external: true

app-orders:
  name: Orders
  in: system-shop
  kind: service

connection-orders-charge:
  from: app-orders
  to: system-payment
  data: data-card

connection-orders-ask:
  from: app-orders
  to: system-payment
  data: data-payment

data-card:
  name: Payment card

data-payment:
  name: Payment
  states:
    charge: [made, refused]
    known: [charged, refused, not-charged]
```

```yaml
flow-charge-card:
  name: Ask the payment service to charge the card
  at: app-orders
  send: connection-orders-charge
  outcomes:
    ok:
      name: The card is charged, and Orders is told
      set: {data-payment: {charge: made, known: charged}}
    refused:
      name: The card is refused, and Orders is told
      set: {data-payment: {charge: refused, known: refused}}
    unanswered:
      name: The card is charged, and the answer is lost
      set: {data-payment: {charge: made}}
    unheard:
      name: The call does not reach the payment service

flow-ask-how-it-went:
  name: Ask the payment service how the charge went
  at: app-orders
  send: connection-orders-ask
  outcomes:
    ok:
      name: The service says the card was charged
      when: {data-payment: {charge: made}}
      set: {data-payment: {known: charged}}
    ok-not-charged:
      name: The service knows of no charge
      when: {data-payment: {charge: unset}}
      set: {data-payment: {known: not-charged}}
    silent:
      name: The service does not answer
```

```yaml
scenario-charge-for-an-order:
  name: Charge for an order
  feature: feature-payment
  steps:
    - flow: flow-charge-card
      on: {ok: paid, refused: refused, unanswered: next, unheard: next}
    - flow: flow-ask-how-it-went
      on: {ok: paid, ok-not-charged: not-charged, silent: retry, exhausted: by-hand}
  ends:
    paid:
      name: The card is charged, and Orders knows it.
      require: {data-payment: {charge: made, known: charged}}
    refused:
      name: The card is refused.
      require: {data-payment: {charge: refused, known: refused}}
    not-charged:
      name: The card is not charged, and Orders knows it.
      require: {data-payment: {charge: unset, known: not-charged}}
    by-hand:
      name: Orders could not find out, and a person looks.
      require: {data-payment: {known: unset}}

scenario-charge-again-without-asking:
  name: Charge for an order, and charge again after silence
  feature: feature-payment
  description: The mistake this recipe guards against. After silence the call is made again, though the card may be charged.
  steps:
    - flow: flow-charge-card
      on: {ok: paid, refused: refused, unanswered: retry, unheard: retry, exhausted: by-hand}
  ends:
    paid:
      name: The card is charged, and Orders knows it.
      require: {data-payment: {charge: made, known: charged}}
    refused:
      name: The card is refused.
      require: {data-payment: {charge: refused, known: refused}}
    by-hand:
      name: Orders could not find out, and a person looks.
      require: {data-payment: {known: unset}}
```

```yaml
rule-charge-a-card-once:
  kind: place
  name: A card reaches the payment service only while no charge was made
  data: data-card
  at: system-payment
  must: {data-payment: {charge: unset}}
```

## What it must give

```yaml
expect:
  static: []
  scenario-charge-for-an-order:
    ends: {paid: 2, refused: 1, not-charged: 1, by-hand: 2}
    review: []
    issues: []
  scenario-charge-again-without-asking:
    ends: {paid: 1, refused: 1, by-hand: 2}
    review: []
    issues: [rules/rule-charge-a-card-once]
  rule-charge-a-card-once: "broken: flow-charge-card"
```

- **The first scenario is complete.** After silence Orders asks, and learns that the card was charged or that it was not. `by-hand` is reached with the card charged and with it not: Orders could not tell which.
- **The second breaks the rule.** The answer was lost, the card is charged, and the same call sends the card again.

## What it cannot show

- **That Orders cannot see `charge`.** A fact has one value for every part. A step at Orders that tested `charge` would pass; the recipe holds while Orders tests `known` alone.
- **A call that is safe to make again.** Where the far part knows a second call as the first, by a key, no second charge is made. The rule would then be too strict: say so in the flow's description, as `a-lost-reply.md` does.
- **How long Orders waits** before it asks, or how often.
