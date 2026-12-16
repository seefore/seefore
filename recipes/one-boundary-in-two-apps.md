# One boundary in two apps

A shop shares Charges and Refunds between its API and its worker. In each app, only its Billing modules may call outside services or record the processor's answer.

**The way to write it**
- Give each app its own group. Each shared component names both groups. The step names the app that runs it.
- In each `shape` rule, `each` picks calls from one app to outside services. `must` checks membership in that app's Billing group. Both rules check shared callers, including Refunds even though no scenario runs it. Only the API rule checks a caller that runs in the API alone.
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
  send: {connection-charges-processor: [data-payment]}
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
  name: In the API only Billing may call outside services
  kind: shape
  each: {from: {within: app-api}, to: {external: true}}
  must: {from: {within: group-api-billing}}

rule-outside-callers-in-worker-billing:
  name: In the worker only Billing may call outside services
  kind: shape
  each: {from: {within: app-worker}, to: {external: true}}
  must: {from: {within: group-worker-billing}}

rule-only-billing-records-the-answer:
  name: Only Billing in the running app records the answer
  kind: state
  change: {data-payment: answer}
  outside: [group-api-billing, group-worker-billing]
  never: true
```

## An optional gate for the whole shop

The two membership rules cover the API and worker. If every path from the shop to an outside service must pass through Billing, add this separate rule. Passing through either group satisfies it. A customer calling the processor directly starts outside the shop, so none of these rules restricts that call.

```yaml
rule-shop-through-billing:
  name: Every path from the shop to an outside service passes through Billing
  kind: way
  from: {within: system-shop}
  to: {external: true}
  through: [group-api-billing, group-worker-billing]
```

## What it must give

The full example includes the optional gate.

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
  rule-shop-through-billing: holds
```

Try each change separately.

- **A caller in one app.** Add Checkout to `group-api-billing` alone and connect it to the processor. Both membership rules hold. In `seefore check --json` the API rule's `looked` rises from 2 to 3. The worker rule still checks 2 connections.
- **A third app.** Add Admin in `system-shop`. A direct call from Admin to the processor breaks only the optional gate. A call through Charges passes.
- **A shared caller.** Keep the component in both apps but move it out of one group. The gate still holds because the caller belongs to the other group.

| Component | New `in` | Which rules break |
| --- | --- | --- |
| Charges | `[group-api-billing, app-worker]` | The worker membership rule and the state rule. API Billing cannot authorize the worker's step. |
| Charges | `[app-api, group-worker-billing]` | Only the API membership rule. The worker's step still runs in Billing. |
| Refunds | `[group-api-billing, app-worker]` | Only the worker membership rule. Its connection is visible even without a flow. |

A static `through: app-worker` can count a component shared with `app-api` by its worker membership. Remove that membership and check again. A graph match alone cannot show where the component ran. Use the step’s `in` and its trace to check the running app. A sibling using the same Data in that app adds no connection to the graph.

## What it cannot show

- **Which app made a shared call.** A connection names the component. Adding Refunds to a third app can leave all four rules holding. Check membership in each app that hosts it. A scenario step names the running app for the state rule.
- **Every outside call in the code.** A missing connection or an outside service missing `external: true` escapes the selection. Check the callers, group memberships and outside marks against the code.
- **What happened after silence.** This journey records only the worker's observation. Where recovery depends on what the processor did, follow both possibilities as in `work-done-and-the-answer-lost.md`.
