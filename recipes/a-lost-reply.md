# A lost reply

A call gets no answer. Trying again is safe for some calls and not for others.

**The way to write it**
- **The same call again, with the same meaning:** route the result to `retry`, and say in `exhausted` where the journey goes once the tries are used up. A read is the usual case. How many tries there are is not written.
- **A write whose reply was lost:** do not write again. Go on to a `read` that finds out what the first try did, and decide from its outcomes.

```yaml
feature-voucher-payment:
  name: Voucher payment

system-shop:
  name: Shop

app-engine:
  name: Engine
  in: system-shop
  kind: service

store-db:
  name: Shop database
  in: system-shop
  kind: database

resource-vouchers:
  name: Vouchers
  in: store-db
  kind: table

connection-engine-vouchers:
  from: app-engine
  to: resource-vouchers
  access: read-write
  data: data-voucher

data-voucher:
  name: Discount voucher
  states:
    known: [found, missing]
    lock: [ours, theirs, free]
```

```yaml
flow-look-up-voucher:
  name: Look the voucher up
  at: app-engine
  read: {connection-engine-vouchers: [data-voucher]}
  outcomes:
    ok:
      name: The voucher is there
      set: {data-voucher: {known: found}}
    missing:
      name: No such voucher
      set: {data-voucher: {known: missing}}
    timeout:
      name: The database does not answer

flow-lock-voucher:
  name: Lock the voucher
  at: app-engine
  update: {connection-engine-vouchers: [data-voucher]}
  outcomes:
    ok:
      name: The voucher is locked for us
      set: {data-voucher: {lock: ours}}
    taken:
      name: Another sale holds the lock
      set: {data-voucher: {lock: theirs}}
    timeout:
      name: The database does not answer

flow-whose-lock:
  name: Find out whose lock it is
  at: app-engine
  read: {connection-engine-vouchers: [data-voucher]}
  outcomes:
    ok:
      name: The lock is ours, so the first try worked
      set: {data-voucher: {lock: ours}}
    theirs:
      name: Another sale holds the lock
      set: {data-voucher: {lock: theirs}}
    free:
      name: Nobody holds it, so the first try did nothing
      set: {data-voucher: {lock: free}}

flow-use-voucher:
  name: Go on with the locked voucher
  at: app-engine
```

```yaml
scenario-lock-a-voucher:
  name: Lock a voucher for a sale
  feature: feature-voucher-payment
  steps:
    - flow: flow-look-up-voucher
      on: {missing: stopped, timeout: retry, exhausted: stopped}
    - flow: flow-lock-voucher
      on: {taken: stopped, timeout: next}
    - flow: flow-whose-lock
      when: {data-voucher: {lock: unset}}
      on: {theirs: stopped, free: stopped}
    - flow: flow-use-voucher
      on: {ok: locked}
  ends:
    locked:
      name: The voucher is locked for this sale.
      require: {data-voucher: {known: found, lock: ours}}
    stopped:
      name: The sale goes on without the voucher.
      require: {data-voucher: {lock: [unset, theirs, free]}}
```

## What it must give

```yaml
expect:
  static: []
  scenario-lock-a-voucher:
    ends: {locked: 1, stopped: 5}
    review: []
    issues: []
```

- **The look-up is retried.** Its `timeout` ends no journey by itself. Once the tries are used up, `exhausted` ends the sale without the voucher, at `stopped`.
- **The lock is not.** After its `timeout` the lock is still `unset`, so the step "find out whose lock it is" applies, and the journey ends by what that read finds.

## What it cannot show

- **How many tries are made, or how long apart.** `retry` and `exhausted` say that the tries end, not when.
- **That a second write would be safe.** If a write may be repeated, say why in its description; the walk cannot tell.
