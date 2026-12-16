# Telling the caller

The gateway asks the engine to take a payment. The engine charges the card and returns the decision before the gateway answers the shopper.

**The way to write it**
- Use `reply: later` when the engine has work to do before it can answer.
- Return the payment on the connection the gateway used. The connection allows the return. The `reply` flow delivers it.
- Track what the gateway actually sends to the shopper with a separate fact. For a response a client app receives, see `follow-a-download.md`.
- A rule of place limits which connections may carry a receipt.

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
  send: {connection-gateway-engine: [data-card]}
  outcomes:
    ok:
      name: The engine accepts the request
      reply: later

flow-return-payment:
  name: Return the payment decision
  at: app-engine
  reply: {connection-gateway-engine: [data-payment]}

flow-charge-card:
  name: Charge the card
  at: app-engine
  send: {connection-engine-payment: [data-card]}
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
    - flow-return-payment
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

- **The first scenario is complete.** The gateway may test the payment, because the engine returned it.
- **The second fails `run-absent`.** The engine knows the risk; no step returns it to the gateway. Widening the connection alone cannot deliver it. Trace the example to see the open call at `shown`. The missing input cuts the walk short, so `run-unanswered` is withheld for this root.
- **The rule is broken by the partner's connection,** which accepts the receipt. No flow uses that connection; what it accepts is enough.

## What it cannot show

- **That the shopper has read the answer.** The receipt's state is what the gateway sent.
- **Another shopper.** The model has one, so a receipt sent to the wrong shopper looks the same. Only another part or another connection can be told apart.
- **How long the gateway waited.** Model a missing answer as an outcome and route it explicitly.
