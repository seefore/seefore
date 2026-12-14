# Telling the caller

This recipe uses format 2. For explicit replies in format 3, see `format-3.md`.

A part calls another, and later uses what the other found out: the gateway asks the engine to take a payment, then tells the shopper how it went. An answer has no step and no verb of its own.

**The way to write it**
- The part that was called sets a fact.
- The connection that was called on lists that Data among what it accepts. A Data comes back over a connection that was sent on with an `ok` and accepts it, from the part at its far end.
- "The caller was answered" is a fact too, which a flow at the calling part sets and an ending requires. It says what that part did, not what the caller knows.
- A rule of place says where the answer may travel: only on the caller's own connection.

```yaml
feature-card-payment:
  name: Card payment

system-shop:
  name: Shop

system-payment:
  name: Payment service
  external: true

person-shopper:
  name: Shopper

person-partner:
  name: Partner

app-gateway:
  name: Gateway
  in: system-shop
  kind: service

app-engine:
  name: Engine
  in: system-shop
  kind: service

connection-shopper-gateway:
  from: person-shopper
  to: app-gateway
  data: [data-card, data-receipt]

connection-partner-gateway:
  from: person-partner
  to: app-gateway
  description: The mistake this recipe guards against. It accepts the receipt, so a shopper's receipt could go to a partner.
  data: [data-card, data-receipt]

connection-gateway-engine:
  from: app-gateway
  to: app-engine
  data: [data-card, data-payment]

connection-engine-payment:
  from: app-engine
  to: system-payment
  data: data-card

data-card:
  name: Payment card

data-payment:
  name: Payment
  states: {status: [approved, declined]}

data-risk:
  name: Risk of the payment
  states: {level: [low, high]}

data-receipt:
  name: Receipt
  description: What the gateway has sent back. Whether the shopper has read it is not known here.
  states: {status: [sent-paid, sent-declined]}
```

```yaml
flow-ask-engine:
  name: Ask the engine to take the payment
  at: app-gateway
  send: connection-gateway-engine
  data: data-card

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

flow-score-risk:
  name: Score the risk of the payment
  at: app-engine
  outcomes:
    ok:
      name: The risk is low
      set: {data-risk: {level: low}}
    high:
      name: The risk is high
      set: {data-risk: {level: high}}

flow-answer-shopper:
  name: Answer the shopper with how the payment went
  at: app-gateway
  outcomes:
    ok:
      name: The gateway answers that it is paid
      when: {data-payment: {status: approved}}
      set: {data-receipt: {status: sent-paid}}
    declined:
      name: The gateway answers that it is declined
      when: {data-payment: {status: declined}}
      set: {data-receipt: {status: sent-declined}}
    lost:
      name: The answer cannot be sent

flow-show-risk:
  name: Show the risk to the shopper
  at: app-gateway
  outcomes:
    ok:
      name: A low risk is shown
      when: {data-risk: {level: low}}
    high:
      name: A high risk is shown
      when: {data-risk: {level: high}}
```

```yaml
scenario-pay:
  name: Pay, and be answered how it went
  feature: feature-card-payment
  trigger:
    name: A shopper pays at the till
    by: person-shopper
    over: connection-shopper-gateway
    data: data-card
  steps:
    - flow-ask-engine
    - flow: flow-charge-card
      on: {declined: next}
    - flow: flow-answer-shopper
      on: {ok: answered, declined: answered, lost: not-answered}
  ends:
    answered:
      name: The gateway has answered the shopper.
      require: {data-receipt: {status: [sent-paid, sent-declined]}}
    not-answered:
      name: The payment is settled, and no answer was sent.
      require: {data-payment: {status: [approved, declined]}, data-receipt: {status: unset}}

scenario-show-what-never-came-back:
  name: Pay, and show the risk
  feature: feature-card-payment
  description: The mistake this recipe guards against. The connection to the engine does not accept the risk.
  trigger:
    name: A shopper pays at the till
    by: person-shopper
    over: connection-shopper-gateway
    data: data-card
  steps:
    - flow-ask-engine
    - flow: flow-score-risk
      on: {high: next}
    - flow: flow-show-risk
      on: {ok: shown, high: shown}
  ends:
    shown:
      name: The gateway shows the risk it was given.
      require: {data-risk: {level: [low, high]}}
```

```yaml
rule-receipt-only-to-the-shopper:
  kind: place
  name: A receipt passes only on the shopper's connection
  data: data-receipt
  outside: connection-shopper-gateway
  never: true
```

## What it must give

```yaml
expect:
  static: []
  scenario-pay:
    ends: {answered: 2, not-answered: 2}
    review: []
    issues: []
  scenario-show-what-never-came-back:
    ends: {shown: 2}
    review: []
    issues: [run-absent]
  rule-receipt-only-to-the-shopper: "broken: connection-partner-gateway"
```

- **The first scenario is complete.** The gateway may test the payment, because it sent on a connection that accepts the payment.
- **The second fails `run-absent`.** The engine knows the risk; the connection does not list it, so the gateway never has it.
- **The rule is broken by the partner's connection,** which accepts the receipt. No flow uses that connection; what it accepts is enough.

## What it cannot show

- **That the shopper has read the answer.** The receipt's state is what the gateway sent.
- **Another shopper.** The model has one, so a receipt sent to the wrong shopper looks the same. Only another part or another connection can be told apart.
- **A call that never answers.** A call is taken to return. Write a result such as `no-answer` on the flow that calls, if it matters.
- **The answer as a step of its own** on the diagram.
