# A code sent back

A journey waits for a person and then goes on. The shop mails a code; the shopper sends a code back; the shop checks it against the one it keeps. The person's act is a step of the journey, and it may never come.

**The way to write it**
- The act of the person is a flow at the person, with one `send` and nothing else. What they do on their side is not seen.
- Give it a result for when they do not act, as `never`, and route it to an ending that says so. A mail that never reaches them is the same result: from our side nothing comes back.
- What they send is not theirs to judge. Whether the code is right is a result of our step that checks it: right, wrong, run out.
- The code the shop keeps and the code the shopper sends are two things, two Data: the shopper may send any code. Right and wrong are facts of the code sent; kept, run out and locked, of the code kept.
- The check is a `read` of the kept code, and each of its results asks that the code is `kept`, a fact that only the step that keeps it sets. Without that step, the check has no result.
- A wrong code is tried again on our check: `retry`, and `exhausted` once the tries are used up. The walk does not go back to the shopper's step: their next code is the check entered again.
- Use a flow of someone outside where a journey waits for them and then goes on: a code, an approval, a signature, a call back. A visit that nothing waits for is a scenario of its own.

```yaml
feature-sign-in:
  name: Signing in with a code

system-shop:
  name: Shop

system-mail:
  name: Mail service
  external: true

person-shopper:
  name: Shopper

app-web:
  name: Web shop
  in: system-shop
  kind: service

store-db:
  name: Shop database
  in: system-shop
  kind: database

resource-codes:
  name: Codes
  in: store-db
  kind: table

connection-web-codes:
  from: app-web
  to: resource-codes
  access: read-write
  data: data-code-kept

connection-web-mail:
  from: app-web
  to: system-mail
  data: data-code-kept

connection-shopper-web:
  from: person-shopper
  to: app-web
  data: data-code-sent

data-code-kept:
  name: Code the shop keeps
  description: The code the shop made, kept to check against.
  states: {status: [kept, expired, locked]}

data-code-sent:
  name: Code the shopper sends
  description: What the shopper types in. It may be the code of the mail, or not.
  states: {check: [right, wrong]}
```

```yaml
flow-keep-code:
  name: Make a code and keep it
  at: app-web
  create: {connection-web-codes: [data-code-kept]}
  outcomes:
    ok:
      name: The code is kept
      set: {data-code-kept: {status: kept}}

flow-mail-code:
  name: Mail the code to the shopper
  at: app-web
  send: {connection-web-mail: [data-code-kept]}

flow-send-code:
  name: Send the code from the mail
  at: person-shopper
  send: {connection-shopper-web: [data-code-sent]}
  outcomes:
    ok:
      name: The shopper sends a code
    never:
      name: The shopper does not come back

flow-check-code:
  name: Check the code sent against the one kept
  at: app-web
  read: {connection-web-codes: [data-code-kept]}
  outcomes:
    ok:
      name: The code is right
      when: {data-code-kept: {status: kept}}
      set: {data-code-sent: {check: right}}
    wrong:
      name: The code is wrong
      when: {data-code-kept: {status: kept}}
      set: {data-code-sent: {check: wrong}}
    expired:
      name: The kept code has run out
      when: {data-code-kept: {status: kept}}
      set: {data-code-kept: {status: expired}}

flow-lock-code:
  name: Lock the kept code
  at: app-web
  update: {connection-web-codes: [data-code-kept]}
  outcomes:
    ok:
      name: The code is locked
      set: {data-code-kept: {status: locked}}
```

```yaml
scenario-sign-in-with-a-code:
  name: Sign in with a code sent by mail
  feature: feature-sign-in
  trigger:
    name: The shopper asks to sign in
    by: person-shopper
  steps:
    - flow-keep-code
    - flow-mail-code
    - flow: flow-send-code
      on: {never: not-back}
    - flow: flow-check-code
      on: {ok: signed-in, wrong: retry, expired: too-late, exhausted: next}
    - flow: flow-lock-code
      on: {ok: locked}
  ends:
    signed-in:
      name: The shopper sent the right code while it was kept.
      require: {data-code-kept: {status: kept}, data-code-sent: {check: right}}
    too-late:
      name: The shopper sent a code after the kept one had run out.
      require: {data-code-kept: {status: expired}}
    locked:
      name: The last code the shopper sent was wrong, and the kept code is locked.
      require: {data-code-kept: {status: locked}, data-code-sent: {check: wrong}}
    not-back:
      name: The shopper sent no code, and none was checked.
      require: {data-code-sent: {check: unset}}

scenario-check-a-code-never-kept:
  name: Sign in with a code that was never kept
  feature: feature-sign-in
  description: The mistake this recipe guards against. The shop mails a code and keeps none, so the check has nothing to compare with.
  trigger:
    name: The shopper asks to sign in
    by: person-shopper
  steps:
    - flow-mail-code
    - flow: flow-send-code
      on: {never: not-back}
    - flow: flow-check-code
      on: {ok: signed-in, wrong: retry, expired: too-late, exhausted: next}
    - flow: flow-lock-code
      on: {ok: locked}
  ends:
    signed-in:
      name: The shopper sent the right code while it was kept.
      require: {data-code-kept: {status: kept}, data-code-sent: {check: right}}
    too-late:
      name: The shopper sent a code after the kept one had run out.
      require: {data-code-kept: {status: expired}}
    locked:
      name: The last code the shopper sent was wrong, and the kept code is locked.
      require: {data-code-kept: {status: locked}, data-code-sent: {check: wrong}}
    not-back:
      name: The shopper sent no code, and none was checked.
      require: {data-code-sent: {check: unset}}
```

## What it must give

```yaml
expect:
  static: []
  scenario-sign-in-with-a-code:
    ends: {signed-in: 1, too-late: 2, locked: 1, not-back: 1}
    review: []
    issues: []
  scenario-check-a-code-never-kept:
    ends: {not-back: 1}
    review: []
    issues: [ending-unreached, run-no-outcome, step-never-entered]
```

- **The first scenario is complete.** The shopper's step is walked as any step, and where a thing is, is not asked of the shopper. On `ok` the code they send comes to the web shop; on `never` nothing comes, and the journey ends at `not-back`.
- **A wrong code is tried again at the check,** not at the shopper's step. Once the tries are used up, `exhausted` goes on to the step that locks the code. `too-late` is reached twice: by the first code sent, and by a code sent after a wrong one.
- **The second fails `run-no-outcome` at the check.** No step kept a code, so nothing set it `kept`, and every result of the check fails its `when`. The journey stops there, and the endings after it are not reached.

## What it cannot show

- **How long the shopper has.** There is no time. `expired` is a result of the check, and `never` says only that the shopper did not come back.
- **The second code as an act of the shopper.** A retry enters the check again: the shopper's step is not walked a second time, and nothing counts the tries.
- **Which code is right.** The walk does not compare the two codes: right and wrong are both offered, whatever was sent.
