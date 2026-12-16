# Flow
> Status: `trial` | Folder: `flows/` | Out of scope: preconditions (a rule of state or of place says them), timing, counted retries (where a step goes once its tries are used up is its scenario's `exhausted`)

One logical act of an app, a component or someone outside, with every result it can have. A flow is always a record of its own; a scenario names it.

- **The verb says what moves.** `send` calls another part; `create`, `read`, `update` and `delete` act on a store. A compare with a stored value is a `read`; taking a job off a queue is a `delete`. A flow with no verb only decides. Someone outside, a person or a system with `external: true`, acts in a flow of their own by one `send`, to a part of ours or to another outside system: what they keep and decide is not seen, and they may always not act.
- **A response** may be part of a successful `send` outcome. Use `reply: later` if the receiver has work to do before it replies in a separate flow. A person cannot receive a reply. See [delivery](../06-delivery.md).
- **One act per flow.** Choose a send, a reply or a transaction in one store. On success all store operations commit together. On any other result none commit.
- **Each operation lists its own Data** for each connection, even if the connection accepts any Data. Write `[]` for an empty payload.
- **An outcome** whose id is `ok` or begins with `ok-` lets the journey go on. A successful `send` confirms acceptance. Route every other result in the scenario.

## Shape
- **Path:** `flows/<id>.yaml`
- **`id`:** `^flow-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars)

```yaml
name: string          # required: the act, verb first, single line, 1..100 chars
description: string   # optional: 1..2000 chars
at: id                # required: existing app-* or component-*, the part that acts, one in several apps in the app its step names; or someone outside, person-* or external system-*
send: map             # one connection-* → list of data-* sent to an app, component or system
reply: map            # one connection-* → list of data-* returned to its caller
create: map           # each store verb maps connection-* → list of data-* for that operation
read: map             #   the connections end at stores or resources in one store
update: map           #   e.g. update: {connection-engine-vouchers: [data-voucher]}
delete: map           # omit all verbs for a local decision
outcomes:             # optional: outcome id → outcome; left out, one result `ok`, captioned by `name`
  ok:
    name: string      # required: the button caption, single line, 1..100 chars
    when: map | list  # optional: state map, or a list of them, any of; the outcome is offered only while it holds
    set: map          # optional: exact state map, applied after delivery on this outcome
    reply: list | later  # optional, on a successful send only. Omit for no response
```

## Rules (EARS)
| ID | Sev | Rule | Fix |
| :--- | :--- | :--- | :--- |
| `flow-id` | error | **WHERE** a file is in `flows/`, its `id` **MUST** match `^flow-[a-z0-9]+(?:-[a-z0-9]+)*$` (≤ 80 chars). | Rename to `flow-<name>.yaml`. |
| `flow-name` | error | **IF** `name` is missing on a Flow, **REJECT**. | Add `name: <string>`. |
| `flow-at` | error | **IF** `at` is missing or is not an existing `app-*`, `component-*` or `person-*` record, or a `system-*` with `external: true`, **REJECT**. | Name the part of ours that acts, or the person or outside system. |
| `flow-verb` | error | **IF** a flow holds a `send` beside another verb, or store verbs that end in more than one store, or an operation violates [delivery](../06-delivery.md), or a verb names no existing `connection-*`, or the flow's part is on the wrong side of that connection, or the verb does not fit the connection's far end or its `access`, or a `send` ends at a component in more than one app, or a flow at someone outside holds anything but one `send`, or sends to a system of ours, **REJECT**. | Keep one call, one reply from the receiving side, or one store transaction using the required access. |
| `flow-data` | error | **IF** the flow has top-level `data`, or an operation's list is invalid, repeats an id, names missing Data or exceeds the connection's permissions, **REJECT**. | List distinct permitted Data on each connection. |
| `flow-outcomes` | error | **IF** `outcomes` has an invalid [reply](../06-delivery.md), is present and empty, or has a key that is not a `tag`, or the key `exhausted`, **REJECT**. | Name each result, or leave `outcomes` out; `exhausted` is the way out of a retry. |
| `flow-always-acts` | warn | **IF** every result of a flow at someone outside goes on, or it has no `outcomes`, **WARN** unless used only to send unconditionally as the first step of visible scenarios never called by others. | Add the result where they do not act, as `never`, and route it: someone outside may always not act. |
| `flow-unused` | warn | **IF** no scenario names a flow, **WARN**. | Name it in a scenario, or remove it: a flow in no scenario is never walked, and no rule with `must` judges it. |
| `outcome-name` | error | **IF** an outcome has no `name`, or two outcomes of one flow have the same `name` ignoring case and repeated spaces, **REJECT**. | Give each outcome its own caption. |

A connection starts at the flow's part when both are in one app: its `from` is that part, an app that part is in, or any component of such an app; at someone outside, when its `from` is them. A trigger's `over` ends at the part of the first step by the same test. `read` needs `access` `read` or `read-write`; `create`, `update` and `delete` need `write` or `read-write`.

## Golden Cases
Given `connection-gateway-engine` (`app-gateway → app-engine`, `data: [data-card, data-voucher]`), `connection-engine-vouchers` (`app-engine → resource-vouchers`, `access: read-write`, `data: data-voucher`), `system-payment` (`external: true`), `connection-shopper-gateway` from `person-shopper`, and `connection-payment-engine` (`system-payment → app-engine`, `data: data-payment`).

| Input | Expected |
| :--- | :--- |
| `flow-classify-card` (`at: app-gateway`, outcomes `ok-corporate`, `ok-personal`); an outcome with `when: [{data-card: {status: active}}, {data-voucher: {status: locked}}]` | `PASS` (no verb: it decides; either map may hold) |
| `flow-lock-voucher` (`at: app-engine`, `update: {connection-engine-vouchers: [data-voucher]}`) | `PASS` |
| `flow-pass-to-engine` (`at: app-gateway`, `send: {connection-gateway-engine: [data-card, data-voucher]}`, no `outcomes`) | `PASS` (one result, `ok`) |
| `flow-charge` (`at: system-payment`, `send: {connection-payment-engine: []}`, outcomes `ok`, `unheard`, `never`); `at: person-shopper`, `send: {connection-shopper-gateway: []}`, outcomes `ok`, `never`; the same, sending to `system-payment` | `PASS` (someone outside) |
| `at: system-shop`, a system of ours; `at: store-db`; `at: connection-gateway-engine` | `ERROR: flow-at` |
| `at: person-shopper` with no verb; with a `read` of the voucher table; with `send: {connection-gateway-engine: []}`; with a `send` to `system-shop`, a system of ours | `ERROR: flow-verb` |
| `at` a component that is in two apps | `PASS` (each step that names the flow says which app runs it: `step-host`) |
| `at` a component, with a verb on a connection from the component beside it in the same app | `PASS` (both are in one app) |
| `at: app-engine` with `update` on a connection from a component that is in the engine and in the gateway | `PASS` (the app that runs it uses its connection) |
| `update` on the voucher table beside `create` on another table of that database; `read` beside `update` on one connection | `PASS` (one transaction) |
| `send` beside `update`; `update` beside `create` on a table of another database; `send: {connection-engine-vouchers: []}`; `update: {connection-gateway-engine: []}`; `create` on a connection whose `access` is `read`; `send` on a connection that ends at a component in two apps, or at a person | `ERROR: flow-verb` |
| `at: app-gateway` with `update: {connection-engine-vouchers: []}` | `ERROR: flow-verb` (the connection starts at the engine) |
| Top-level `data: data-card` or `update: {connection-engine-vouchers: [data-card]}` | `ERROR: flow-data` |
| `outcomes: {}`, or an outcome `Not OK` or `exhausted`; two outcomes captioned `Payment failed` | `ERROR: flow-outcomes`; `outcome-name` |
| An outside send only as a visible root’s first unconditional step, then also used later | `PASS`, then `WARN: flow-always-acts` |
| A flow that no scenario names; at `person-shopper` with no `outcomes`, or only `ok` and `ok-later` | `WARN: flow-unused`; `flow-always-acts` |
| `require: {data-voucher: {status: locked}}`, or `reply: connection-gateway-engine` | `ERROR: unknown-key` for `require` and `ERROR: flow-verb` for a scalar `reply` |
