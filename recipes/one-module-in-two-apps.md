# One module in two apps

The same module is built into two apps: a server that answers requests, and a worker that handles events. Both take the same lock through it. The act should be written once.

**The way to write it**
- The module is one component that is `in` both apps. The connection to the store starts at the component.
- A flow is `at` the component. It says what the module does, and not which app runs it.
- Each step that names such a flow says the app with `in`. The same flow then serves both journeys.
- What the flow brings is at the app its step names. The other app does not have it.

```yaml
feature-checkout:
  name: Checkout

system-shop:
  name: Shop

app-server:
  name: Server
  in: system-shop
  kind: service

app-worker:
  name: Event worker
  in: system-shop
  kind: worker

component-locks:
  name: Locking module
  in: [app-server, app-worker]

store-cache:
  name: Cache
  in: system-shop
  kind: kv

resource-cart-locks:
  name: Cart locks
  in: store-cache
  kind: lock

connection-locks-cart-locks:
  from: component-locks
  to: resource-cart-locks
  access: write
  data: data-cart-lock

data-cart-lock:
  name: Lock on a cart
  states: {status: [held, released]}

data-cart:
  name: Cart
  states: {status: [completed, updated]}
```

```yaml
flow-take-cart-lock:
  name: Take the lock on the cart
  at: component-locks
  create: {connection-locks-cart-locks: [data-cart-lock]}
  outcomes:
    ok:
      name: The lock is held
      set: {data-cart-lock: {status: held}}
    busy:
      name: Another request holds the lock

flow-release-cart-lock:
  name: Release the lock on the cart
  at: component-locks
  delete: {connection-locks-cart-locks: [data-cart-lock]}
  outcomes:
    ok:
      name: The lock is released
      set: {data-cart-lock: {status: released}}

flow-complete-checkout:
  name: Complete the checkout
  at: app-server
  outcomes:
    ok:
      name: The cart is completed under the lock
      when: {data-cart-lock: {status: held}}
      set: {data-cart: {status: completed}}

flow-apply-payment-event:
  name: Apply a payment event to the cart
  at: app-worker
  outcomes:
    ok:
      name: The cart is updated under the lock
      when: {data-cart-lock: {status: held}}
      set: {data-cart: {status: updated}}
```

```yaml
scenario-check-out:
  name: A shopper checks out
  feature: feature-checkout
  steps:
    - flow: flow-take-cart-lock
      in: app-server
      on: {busy: refused}
    - flow-complete-checkout
    - flow: flow-release-cart-lock
      in: app-server
      on: {ok: done}
  ends:
    done:
      name: The cart is completed and the lock is released.
      require: {data-cart: {status: completed}, data-cart-lock: {status: released}}
    refused:
      name: The cart is busy, and nothing was changed.
      unchanged: [data-cart, data-cart-lock]

scenario-handle-payment-event:
  name: A payment event arrives
  feature: feature-checkout
  steps:
    - flow: flow-take-cart-lock
      in: app-worker
      on: {busy: refused}
    - flow-apply-payment-event
    - flow: flow-release-cart-lock
      in: app-worker
      on: {ok: done}
  ends:
    done:
      name: The cart is updated and the lock is released.
      require: {data-cart: {status: updated}, data-cart-lock: {status: released}}
    refused:
      name: The cart is busy, and nothing was changed.
      unchanged: [data-cart, data-cart-lock]

scenario-use-a-lock-the-other-app-took:
  name: The worker goes on under a lock the server took
  feature: feature-checkout
  description: The mistake this recipe guards against. The lock is taken in one app and relied on in the other.
  steps:
    - flow: flow-take-cart-lock
      in: app-server
      on: {busy: refused}
    - flow-apply-payment-event
    - flow: flow-release-cart-lock
      in: app-worker
      on: {ok: done}
  ends:
    done:
      name: The cart is updated and the lock is released.
      require: {data-cart: {status: updated}, data-cart-lock: {status: released}}
    refused:
      name: The cart is busy, and nothing was changed.
      unchanged: [data-cart, data-cart-lock]
```

```yaml
rule-a-lock-changes-only-in-the-locking-module:
  kind: state
  name: A lock changes only in the locking module
  change: {data-cart-lock: status}
  outside: component-locks
  never: true
```

## What it must give

```yaml
expect:
  static: []
  scenario-check-out:
    ends: {done: 1, refused: 1}
    review: []
    issues: []
  scenario-handle-payment-event:
    ends: {done: 1, refused: 1}
    review: []
    issues: []
  scenario-use-a-lock-the-other-app-took:
    ends: {done: 1, refused: 1}
    review: []
    issues: [run-absent]
  rule-a-lock-changes-only-in-the-locking-module: holds
```

- **Both journeys are complete,** and they share the two lock flows. Only `in` differs.
- **The third fails `run-absent`.** The lock was taken in the server, so the worker does not have it when its step tests it.
- **The rule holds.** The flows are at the component, whichever app runs them. A flow at the server that set the lock itself would break it.
- **A step with no `in`** for such a flow is rejected as `step-host`, before any walk.

### Verify the host of each call

Run `seefore trace scenario-check-out --ending=done` and `seefore trace scenario-handle-payment-event --ending=done`. Both run `flow-take-cart-lock` and `flow-release-cart-lock`. The checkout uses `component-locks` in `app-server`. The event uses the same component in `app-worker`. Each host is explicit on both flow steps.

A call to a hidden scenario has no host parameter. Putting `in` on the call gives `step-form`. If the sequence must be hidden, write one short wrapper per host and keep the shared operations in the flows.

## What it cannot show

- **Every wrong host.** Naming the wrong app is caught only where the Data would then be in the wrong place. Two apps that both reach the same store can hide it. So let a step in the app that should have the result test it, as the two steps under the lock do here. Which app really runs the code is still read from the source.
- **A call to the module from outside.** A `send` cannot end at a component that is in several apps: the walk would not know which app received it.
- **Two requests at once.** Whether the lock keeps a second request out is the store's work. `busy` only says that it can.
