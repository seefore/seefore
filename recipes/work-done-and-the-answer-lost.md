# Work done, and the answer lost

An order service can lose the answer to a card charge. An upload can report failure even though the file reached the bucket. In each case, track what happened and what the caller learned as separate facts.

## Calling a payment service

For a `send`, both `ok` and `ok-refused` mean the service answered. After silence, Orders cannot tell whether the call arrived.

**The way to write it**
- Keep both ways the call can go silent. With `unheard` the service never gets the call. With `unanswered` it charges the card but the answer is lost.
- Only an answer sets `known`. A later timeout leaves any earlier confirmation intact.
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
  send: {connection-orders-charge: [data-card]}
  outcomes:
    ok:
      name: The card is charged, and Orders is told
      set: {data-payment: {charge: made, known: charged}}
    ok-refused:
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
  send: {connection-orders-ask: [data-payment]}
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
      on: {ok: paid, ok-refused: refused, unanswered: next, unheard: next}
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
      on: {ok: paid, ok-refused: refused, unanswered: retry, unheard: retry, exhausted: by-hand}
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

## Writing a file to a bucket

The API puts a file at a fresh key. No other writer uses that key. The bucket can store the file even when the API reports a failed upload.

- For a store action, `ok` and `ok-*` commit the action. Use `ok-answer-lost` for the write that committed but lost its reply. Route it explicitly to cleanup. A result named `answer-lost` would apply its `set` without storing the file.
- Only `data-object` travels to the bucket. The API records the results of the put and cleanup on `data-upload`. Cleanup leaves the original put result intact.
- The API attempts the same delete after either reported failure. The two failure conditions describe what remains in the bucket. The API still cannot tell which failure occurred.

```yaml
feature-upload:
  name: File upload

system-files:
  name: Files

app-api:
  name: Upload API
  in: system-files
  kind: service

store-bucket:
  name: File bucket
  in: system-files
  kind: files

connection-api-bucket:
  from: app-api
  to: store-bucket
  access: write
  data: data-object

data-object:
  name: File
  states:
    status: [stored, absent]

data-upload:
  name: Results observed by the API
  states:
    put: [confirmed, failed]
    cleanup: [confirmed, failed]

flow-put-object:
  name: Put the file in the bucket
  at: app-api
  create: {connection-api-bucket: [data-object]}
  outcomes:
    ok:
      name: The bucket stores the file and confirms the write
      set: {data-object: {status: stored}, data-upload: {put: confirmed}}
    ok-answer-lost:
      name: The bucket stores the file but the answer is lost
      set: {data-object: {status: stored}, data-upload: {put: failed}}
    failed:
      name: The write fails before the bucket stores the file
      set: {data-object: {status: absent}, data-upload: {put: failed}}

flow-delete-object:
  name: Remove the file if present
  at: app-api
  delete: {connection-api-bucket: [data-object]}
  outcomes:
    ok:
      name: The bucket confirms the key is empty
      set: {data-object: {status: absent}, data-upload: {cleanup: confirmed}}
    failed-stored:
      name: Cleanup fails and the file remains
      when: {data-object: {status: stored}}
      set: {data-upload: {cleanup: failed}}
    failed-empty:
      name: Cleanup fails but the file never arrived
      when: {data-object: {status: absent}}
      set: {data-upload: {cleanup: failed}}

scenario-upload:
  name: Upload a file
  feature: feature-upload
  steps:
    - flow: flow-put-object
      on: {ok: uploaded, ok-answer-lost: next, failed: next}
    - flow: flow-delete-object
      on: {ok: cleaned, failed-stored: stored-though-failed, failed-empty: cleanup-failed-empty}
  ends:
    uploaded:
      name: The bucket stored the file and the API received confirmation.
      require: {data-object: {status: stored}, data-upload: {put: confirmed}}
    stored-though-failed:
      name: The API saw both operations fail and the file remains in the bucket.
      require: {data-object: {status: stored}, data-upload: {put: failed, cleanup: failed}}
    cleanup-failed-empty:
      name: The API saw both operations fail and the key is empty.
      require: {data-object: {status: absent}, data-upload: {put: failed, cleanup: failed}}
    cleaned:
      name: After a reported upload failure the API received confirmation of cleanup. The key is empty.
      require: {data-object: {status: absent}, data-upload: {put: failed, cleanup: confirmed}}

rule-stored-in-bucket:
  kind: state
  name: Only a change at the bucket can mark the file stored
  change: {data-object: status}
  to: stored
  outside: store-bucket
  never: true
```

## Check the operation separately

```yaml
rule-charge-observed:
  kind: state
  name: Record a charge only while its answer is unknown
  at: connection-orders-charge
  change: {data-payment: charge}
  to: made
  must: {data-payment: {known: unset}}

rule-empty-after-failure:
  kind: state
  name: Clear a stored object only after a reported upload failure
  at: store-bucket
  change: {data-object: status}
  to: absent
  must: {data-upload: {put: failed}}
```

- In `flow-charge-card` replace the request with `send: {connection-orders-charge: []}`. Trace `scenario-charge-for-an-order --case=1 --took=unanswered.silent.exhausted`. The charge rule still sees the local assignment to `made` even though the request carries no card. Check the payload and delivery result directly.
- Trace `scenario-upload --case=1 --took=failed.failed-empty`. The failed put sets `status: absent` locally and commits no row. Now change only the second rule to `at: connection-api-bucket`. The same failed put breaks it because `put` is still `unset` before that outcome sets both facts. Restore `at: store-bucket` and it holds. The successful cleanup after a lost answer changes the stored status after the API has recorded the failure.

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
  scenario-upload:
    ends: {uploaded: 1, stored-though-failed: 1, cleanup-failed-empty: 1, cleaned: 1}
    review: []
    issues: []
  rule-charge-a-card-once: "broken: flow-charge-card"
  rule-stored-in-bucket: holds
  rule-charge-observed: holds
  rule-empty-after-failure: holds
```

- **Asking after silence** can settle the charge. Try `unanswered.silent.exhausted` and `unheard.silent.exhausted`. Both end at `by-hand` with `known: unset`. Only the first has `charge: made`.
- **Charging again** breaks the place rule on the second send if the first charge went through. Setting `charge: made` twice leaves the fact unchanged on the second attempt, so a rule on changes would miss it.
- **Uploading** has five paths to four endings. Both successful deletes reach `cleaned` with the same last result and facts. The ending `stored-though-failed` describes a real failure. Add a rule forbidding it only if the team requires that guarantee.

### Test each promise

Start with the upload records alone so the deliberate second charge stays out of the check. Try each swap in a fresh copy. Each should give two `run-ending` errors, one at each ending.

| Exchange the targets of | What stays the same | What catches the mistake |
| --- | --- | --- |
| Put `ok` and delete `failed-stored` | The file is stored | The API's `put` result at both endings and `cleanup` at `stored-though-failed` |
| Delete `failed-stored` and `failed-empty` | The API saw both operations fail | The file's `status` |
| Delete `ok` and `failed-empty` | The API saw the upload fail and the key is empty | The API's `cleanup` result |

For the first swap, remove only `cleanup: failed` from `stored-though-failed`. Both errors remain because each ending checks the API's `put` result. Leave just `require: {data-object: {status: stored}}` on both endings and the mistake passes.

In a fresh copy, route `ok-answer-lost` straight to `stored-though-failed`. The ending fails its check because skipping cleanup leaves its result `unset`. Remove `cleanup: failed` from that ending and the shortcut passes. In both cases `outcome-never-offered` points to `failed-stored`. The only path where the file reached the bucket now skips the delete.

A `must` on a transition uses the facts before the assignment. A check set alongside the new status cannot satisfy that prerequisite. Model a separate earlier check only when it actually exists. Verify atomic check-and-write behavior in the implementation. See [the capture and cleanup example](only-one-part-may-change-a-fact.md).

## What it cannot show

- **A write from the `stored` tag alone.** The state rule catches a result that sets `stored` without committing a store action. Replace `create` with `delete` and the rule still holds, because a delete also counts as a change at the bucket. Check the verb, the file it carries and where the file is after the step.
- **That Orders cannot see `charge`.** A fact has one value for every part. A step at Orders that tested `charge` would pass; the recipe holds while Orders tests `known` alone.
- **A call that is safe to make again.** Where the far part knows a second call as the first, by a key, no second charge is made. The rule would then be too strict: say so in the flow's description, as `a-lost-reply.md` does.
- **How long Orders waits** before it asks, or how often.
