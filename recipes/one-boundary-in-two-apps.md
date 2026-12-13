# One boundary in two apps

A shop builds the same billing modules into its API and its worker. Only modules in both billing groups may call outside services. When the worker submits a charge, only its own billing group may record the answer.

**The way to write it**
- Give each app its own group. Each shared component names both groups. The step names the app that runs it.
- Check each outside connection twice with `shape`, once per required membership. This covers Refunds even though no scenario runs it.
- A `state` rule follows the app named on the step. List both permitted groups so the same flow can also run in the API.

```yaml
system-shop:
  name: Shop

system-processor:
  name: Payment processor
  external: true

app-api:
  name: Shop API
  kind: service
  in: system-shop

app-worker:
  name: Payment worker
  kind: worker
  in: system-shop

group-api-billing:
  name: Billing
  in: app-api

group-worker-billing:
  name: Billing
  in: app-worker

component-charges:
  name: Charges
  in: [group-api-billing, group-worker-billing]

component-refunds:
  name: Refunds
  in: [group-api-billing, group-worker-billing]

connection-charges-processor:
  from: component-charges
  to: system-processor
  data: data-payment

connection-refunds-processor:
  from: component-refunds
  to: system-processor
  data: data-payment
```

```yaml
feature-billing:
  name: Billing

data-payment:
  name: Payment
  states: {answer: [accepted, refused, unknown]}

flow-submit-charge:
  name: Submit the charge
  at: component-charges
  send: connection-charges-processor
  data: data-payment
  outcomes:
    ok:
      name: The processor accepts the request
      set: {data-payment: {answer: accepted}}
    ok-refused:
      name: The processor refuses the request
      set: {data-payment: {answer: refused}}
    silent:
      name: No answer arrives
      set: {data-payment: {answer: unknown}}

scenario-worker-charge:
  name: The worker submits a charge
  feature: feature-billing
  steps:
    - flow: flow-submit-charge
      in: app-worker
      on: {ok: accepted, ok-refused: refused, silent: unconfirmed}
  ends:
    accepted:
      name: The processor accepted the request.
      require: {data-payment: {answer: accepted}}
    refused:
      name: The processor refused the request.
      require: {data-payment: {answer: refused}}
    unconfirmed:
      name: The worker has no answer from the processor.
      require: {data-payment: {answer: unknown}}
```

```yaml
rule-outside-callers-in-api-billing:
  name: Only modules in API Billing may call outside services
  kind: shape
  each: {to: {external: true}}
  must: {from: {within: group-api-billing}}

rule-outside-callers-in-worker-billing:
  name: Only modules in worker Billing may call outside services
  kind: shape
  each: {to: {external: true}}
  must: {from: {within: group-worker-billing}}

rule-only-billing-records-the-answer:
  name: Only Billing in the running app records the answer
  kind: state
  change: {data-payment: answer}
  outside: [group-api-billing, group-worker-billing]
  never: true
```

## What it must give

```yaml
expect:
  static: []
  scenario-worker-charge:
    ends: {accepted: 1, refused: 1, unconfirmed: 1}
    review: []
    issues: []
  rule-outside-callers-in-api-billing: holds
  rule-outside-callers-in-worker-billing: holds
  rule-only-billing-records-the-answer: holds
```

Try each change separately. Keep the component in both apps but move it out of one group.

| Component | New `in` | Which rules break |
| --- | --- | --- |
| Charges | `[group-api-billing, app-worker]` | The worker membership rule and the state rule. API Billing cannot authorize the worker's step. |
| Charges | `[app-api, group-worker-billing]` | Only the API membership rule. The worker's step still runs in Billing. |
| Refunds | `[group-api-billing, app-worker]` | Only the worker membership rule. Its connection is visible even without a flow. |

## What it cannot show

- **A specific gate on every path.** These shape rules check direct callers. For a required hop use `through` in a way rule, as in `only-one-app-reaches-the-database.md`.
- **Every outside call in the code.** A missing connection or an outside service missing `external: true` escapes the selection. Check the callers, group memberships and outside marks against the code.
- **What happened after silence.** This journey records only the worker's observation. Where recovery depends on what the processor did, follow both possibilities as in `work-done-and-the-answer-lost.md`.
