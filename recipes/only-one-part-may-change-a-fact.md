# Only one part may change a fact

The engine decides whether a payment is approved. An order may become `saved` only at the orders table. A flow elsewhere that sets either fact is a mistake, even if no journey uses it yet.

**The way to write it**
- A rule of state with `outside` and `never`: the fact never changes anywhere but there.
- For a part, name the app or component. For a store or table, a `create`, `update` or `delete` must carry the fact's Data there and yield `ok` or `ok-*`.
- A write that fails stores nothing. What its result sets, as `rejected`, changes at the part and in no store: say with `to` which values the store holds.
- Such a rule needs no journey. Each flow alone is judged.
- The walk takes an outcome's `set` at its word. The table rule catches “saved” without a store operation. Check the actual verb separately.

```yaml
feature-ordering:
  name: Ordering

system-shop:
  name: Shop

system-payment:
  name: Payment service
  external: true

app-gateway:
  name: Gateway
  in: system-shop
  kind: service

app-engine:
  name: Engine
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

connection-engine-payment:
  from: app-engine
  to: system-payment
  data: data-card

connection-engine-orders:
  from: app-engine
  to: resource-orders
  access: write
  data: data-order

data-card:
  name: Payment card

data-payment:
  name: Payment
  states: {status: [approved, declined]}

data-order:
  name: Order
  states: {status: [saved, rejected]}
```

```yaml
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

flow-save-order:
  name: Save the order
  at: app-engine
  create: connection-engine-orders
  outcomes:
    ok:
      name: The order is saved
      set: {data-order: {status: saved}}
    rejected:
      name: The database rejects the order
      set: {data-order: {status: rejected}}

flow-mark-paid-at-the-gateway:
  name: Mark the payment as approved
  description: The mistake this recipe guards against. No scenario uses it.
  at: app-gateway
  outcomes:
    ok:
      name: The payment is called approved
      set: {data-payment: {status: approved}}
```

```yaml
scenario-pay-and-save:
  name: Pay and save the order
  feature: feature-ordering
  steps:
    - flow: flow-charge-card
      on: {declined: stopped}
    - flow: flow-save-order
      on: {ok: saved, rejected: stopped}
  ends:
    saved:
      name: The payment is approved and the order is saved.
      require: {data-payment: {status: approved}, data-order: {status: saved}}
    stopped:
      name: The order is not saved.
      require: {data-order: {status: [unset, rejected]}}
```

```yaml
rule-payment-changes-only-in-the-engine:
  kind: state
  name: The payment's state changes only in the engine
  change: {data-payment: status}
  outside: app-engine
  never: true

rule-order-changes-only-in-its-table:
  kind: state
  name: An order becomes saved only at the orders table.
  change: {data-order: status}
  to: saved
  outside: resource-orders
  never: true
```

## Did the API insert the booking?

Try this block on its own. The slot check reads the table. Only the successful insert should put the booking there. The rule covers every flow that sets `status: saved`, including flows outside this scenario.

```yaml
feature-booking:
  name: Booking
system-clinic:
  name: Clinic
app-booking-api:
  name: Booking API
  in: system-clinic
  kind: service
store-clinic-db:
  name: Clinic database
  in: system-clinic
  kind: database
resource-bookings:
  name: Bookings
  in: store-clinic-db
  kind: table
connection-api-bookings:
  from: app-booking-api
  to: resource-bookings
  access: read-write
  data: data-booking
data-booking:
  name: Booking
  states:
    slot: [free, taken]
    status: [saved, failed]
    decision: [approved, refused]

flow-check-slot:
  name: Check the slot
  at: app-booking-api
  read: connection-api-bookings
  outcomes:
    ok-free:
      name: The slot is free
      set: {data-booking: {slot: free}}
    ok-taken:
      name: The slot is taken
      set: {data-booking: {slot: taken}}

flow-save-booking:
  name: Insert the booking
  at: app-booking-api
  create: connection-api-bookings
  data: data-booking
  outcomes:
    ok:
      name: The insert succeeded
      set: {data-booking: {status: saved}}
    failed:
      name: The insert failed
      set: {data-booking: {status: failed}}

scenario-book-a-visit:
  name: Book a visit
  feature: feature-booking
  steps:
    - flow: flow-check-slot
      on: {ok-taken: slot-taken}
    - flow: flow-save-booking
      on: {ok: booked, failed: not-saved}
  ends:
    booked:
      name: The slot was free and the booking was saved.
      require: {data-booking: {slot: free, status: saved}}
    slot-taken:
      name: The slot was taken.
      require: {data-booking: {slot: taken, status: unset}}
    not-saved:
      name: The slot was free and the insert failed.
      require: {data-booking: {slot: free, status: failed}}

rule-booking-saved-only-in-its-table:
  kind: state
  name: A booking becomes saved only at the bookings table.
  change: {data-booking: status}
  to: saved
  outside: resource-bookings
  never: true
```

## What if the decision comes first?

Add these records to the booking example. The API decides whether to approve an existing request. The update can fail after approval. Keep `decision` at the API and let the table rule constrain `status: saved`. Moving the decision into the update would lose the approved but unsaved case.

```yaml
flow-decide-booking:
  name: Decide whether to approve the request
  at: app-booking-api
  outcomes:
    approved:
      name: The API approves
      set: {data-booking: {decision: approved}}
    refused:
      name: The API refuses
      set: {data-booking: {decision: refused}}

flow-save-approval:
  name: Record the approval
  at: app-booking-api
  update: connection-api-bookings
  outcomes:
    ok:
      name: The update succeeded
      set: {data-booking: {status: saved}}
    failed:
      name: The update failed
      set: {data-booking: {status: failed}}

scenario-approve-a-booking:
  name: Approve a booking request
  feature: feature-booking
  steps:
    - flow: flow-decide-booking
      on: {approved: next, refused: refused}
    - flow: flow-save-approval
      on: {ok: recorded, failed: unsaved}
  ends:
    recorded:
      name: The API approved the request and saved its decision.
      require: {data-booking: {decision: approved, status: saved}}
    unsaved:
      name: The API approved the request but the update failed.
      require: {data-booking: {decision: approved, status: failed}}
    refused:
      name: The API refused the request.
      require: {data-booking: {decision: refused, status: unset}}
```

## What it must give

```yaml
expect:
  static: [flow-unused]
  scenario-pay-and-save:
    ends: {saved: 1, stopped: 2}
    review: []
    issues: []
  rule-payment-changes-only-in-the-engine: "broken: flow-mark-paid-at-the-gateway"
  rule-order-changes-only-in-its-table: holds
  scenario-book-a-visit:
    ends: {booked: 1, slot-taken: 1, not-saved: 1}
    review: []
    issues: []
  scenario-approve-a-booking:
    ends: {recorded: 1, unsaved: 1, refused: 1}
    review: []
    issues: []
  rule-booking-saved-only-in-its-table: holds
```

- **The first rule is broken by a flow that no scenario uses.** The scenario itself is complete and raises nothing. The check also warns that the flow is unused: `flow-unused`.
- **The order rule holds.** Only the successful `create` sets `saved`. The rejected insert sets `rejected` in the engine. Without `to: saved`, that result would break the rule.
- **The booking rule holds.** Both the insert and the later example's update can set `saved`. A rule requiring `decision: approved` at the table would break at `flow-decide-booking`, even though a successful update follows on one path.

### Try weakening the booking example

Start with the booking block alone. Make a temporary copy outside the repository, including `seefore.yaml`. Check the unchanged copy, then restore it before each edit. Run `seefore check --workdir=<copy> --against=<original> --json`. Read the matching problems even on exit 0. If `seefore check --help` lacks `--against`, omit that option and leave the comparison column unverified.

| Edit | What the copy catches on its own | What comparison adds |
| --- | --- | --- |
| Remove `create` and its explicit `data` from `flow-save-booking`. Keep `outcomes` and `set`. | The booking rule breaks at that flow. With the rule omitted from both models, the copy passes. | `change-operation` in either case |
| Replace `create` with `delete` on the same connection. | The rule holds. The deletion still carries the booking to the table, then removes it there. | `change-operation` |
| Remove only `status: saved` from `booked.require`. | The remaining slot check passes. A weaker ending can still be true. | `change-ending` |

If you remove `create` but leave the flow's `data`, `flow-data` prevents the rule from running. Comparison can still warn about the lost operation. Correct the copy and repeat the test before claiming the rule caught the missing insert.

## What it cannot show

- **Which operation ran or what remains in storage.** Check the actor, verb, connection, payload and chosen outcome. A table rule alone cannot distinguish an insert from a delete. An earlier write can also leave Data in a store when a later update never ran. See `a-job-that-runs-again-later.md`.
- **Whether a decision was saved later.** Check the later operation separately. A rule about the decision applies when it changes.
- **Who may read a fact.** That is a rule of place, on where the Data may arrive.
- **A change made outside the model,** by a script or by hand.
