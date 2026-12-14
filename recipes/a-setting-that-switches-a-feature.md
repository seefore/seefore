# A setting that switches a feature on

A shop mails a receipt for each order, where a setting says so. The setting is not found out by a step of the journey: it is as somebody left it before the journey began.

**The way to write it**
- The setting is a Data of its own, with a fact for what is switched: `enabled` or `disabled`.
- No flow sets that fact. `init` lists a starting case for each of its tags, so the journey is walked both ways.
- The step that the setting switches runs under `when` the fact is `enabled`.
- A rule of state says that no journey changes the setting, and a rule of place what "off" means: a receipt reaches the mail service only while receipts are on.
- A setting that changes no step and no result is words alone: a sentence in a description. The walk has no numbers, so a limit or a size is such a setting.

```yaml
feature-ordering:
  name: Ordering

system-shop:
  name: Shop

system-mail:
  name: Mail service
  external: true

app-orders:
  name: Orders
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

connection-orders-table:
  from: app-orders
  to: resource-orders
  access: write
  data: data-order

connection-orders-mail:
  from: app-orders
  to: system-mail
  data: data-receipt

data-settings:
  name: Shop settings
  states: {receipts: [enabled, disabled]}

data-order:
  name: Order
  states: {status: [saved, confirmed]}

data-receipt:
  name: Receipt
  states: {mail: [sent, failed]}
```

```yaml
flow-save-order:
  name: Save the order
  at: app-orders
  create: {connection-orders-table: [data-order]}
  outcomes:
    ok:
      name: The order is saved
      set: {data-order: {status: saved}}

flow-mail-receipt:
  name: Mail the receipt
  at: app-orders
  send: {connection-orders-mail: [data-receipt]}
  outcomes:
    ok:
      name: The receipt is mailed
      set: {data-receipt: {mail: sent}}
    failed:
      name: The mail service does not take it
      set: {data-receipt: {mail: failed}}

flow-confirm-order:
  name: Confirm the order
  at: app-orders
  update: {connection-orders-table: [data-order]}
  outcomes:
    ok:
      name: The order is confirmed
      set: {data-order: {status: confirmed}}
```

```yaml
scenario-place-an-order:
  name: Place an order
  feature: feature-ordering
  init:
    - data-settings: {receipts: enabled}
    - data-settings: {receipts: disabled}
  steps:
    - flow-save-order
    - flow: flow-mail-receipt
      when: {data-settings: {receipts: enabled}}
      on: {failed: next}
    - flow: flow-confirm-order
      on: {ok: placed}
  ends:
    placed:
      name: The order is confirmed.
      require: {data-order: {status: confirmed}}

scenario-mail-whatever-the-setting-says:
  name: Place an order, and mail the receipt whatever the setting says
  feature: feature-ordering
  description: The mistake this recipe guards against. The step that the setting switches has lost its condition.
  init:
    - data-settings: {receipts: enabled}
    - data-settings: {receipts: disabled}
  steps:
    - flow-save-order
    - flow: flow-mail-receipt
      on: {failed: next}
    - flow: flow-confirm-order
      on: {ok: placed}
  ends:
    placed:
      name: The order is confirmed.
      require: {data-order: {status: confirmed}}
```

```yaml
rule-no-journey-changes-the-setting:
  kind: state
  name: No journey changes whether receipts are mailed
  change: {data-settings: receipts}
  never: true

rule-receipts-only-while-switched-on:
  kind: place
  name: A receipt reaches the mail service only while receipts are switched on
  data: data-receipt
  at: system-mail
  must: {data-settings: {receipts: enabled}}
```

## What it must give

```yaml
expect:
  static: []
  scenario-place-an-order:
    ends: {placed: 3}
    review: []
    issues: [scenario-assumes]
  scenario-mail-whatever-the-setting-says:
    ends: {placed: 4}
    review: []
    issues: [scenario-assumes, rules/rule-receipts-only-while-switched-on]
  rule-no-journey-changes-the-setting: holds
  rule-receipts-only-while-switched-on: "broken: flow-mail-receipt"
```

- **The first scenario is walked both ways.** With receipts on, the order is confirmed with the receipt mailed or not; with receipts off, the step is skipped.
- **The second breaks the rule of place:** with receipts off, a receipt still reaches the mail service.
- **The setting stays as it started.** No flow sets it, so the rule of state holds without a journey.
- **`scenario-assumes` is reported,** which is true of a setting: nothing in the journey confirms it.

## What it cannot show

- **Who changes the setting, and when.** Switching it is another journey, in which a flow does set the fact; the rule of state then names where that may happen.
- **A setting that changes while the journey runs.** It has one value from the start to the end.
- **That every setting was thought of.** Only the cases that `init` lists are walked. A journey written for "on" alone says nothing of "off".
- **A number.** A limit, a size or a count of tries is words in a description.
