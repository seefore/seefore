# A batch tried again whole

A task posts one message to each endpoint of an application. One endpoint fails, and the whole task is tried again: the endpoints that had already taken the message get it a second time. A journey holds one of each Data, so it cannot walk every endpoint. It can follow one.

**The way to write it**
- Follow one endpoint. It is a place of its own, with a fact of its own. The other endpoints are one place and one fact. The endpoints are handled alike, so what holds for the one that is followed holds for each.
- Two steps post, one to each place, and the failure of each goes to `next`. So "ours took it and another failed", and its mirror, come by themselves.
- A rule of place says that the followed endpoint gets the message only while its delivery is `pending`. A rule of state would not see a second post: setting `delivered` again is no change.
- Trying again is a step of its own for each place, under `when` its fact is still `pending`: only what still waits is posted to again.
- A last step with no verb names the ending, since either step of trying again may be skipped. A step that only decides gives one result for one state. "An endpoint still waits" is one result, under a `when` that is a list of two state maps, any of which may hold. A result for each endpoint would both hold where both wait, and that journey would be counted twice.
- The ending that gives up says "an endpoint still waits", either of two. Its `require` is a list of two state maps, any of which may hold.

```yaml
feature-webhook-delivery:
  name: Webhook delivery

system-webhooks:
  name: Webhook service

system-endpoint:
  name: The endpoint that is followed
  external: true

system-other-endpoints:
  name: The other endpoints of the application
  external: true

app-worker:
  name: Worker
  in: system-webhooks
  kind: worker

connection-worker-endpoint:
  from: app-worker
  to: system-endpoint
  data: data-message

connection-worker-others:
  from: app-worker
  to: system-other-endpoints
  data: data-message

data-message:
  name: Message
  states:
    followed: [pending, delivered]
    others: [pending, delivered]

data-attempt:
  name: Current post
  states: {post: [accepted, failed], recorded: [success, failure]}
```

```yaml
flow-post-to-followed:
  name: Post the message to the endpoint that is followed
  at: app-worker
  send: {connection-worker-endpoint: [data-message]}
  outcomes:
    ok:
      name: The endpoint takes the message
      set: {data-message: {followed: delivered}, data-attempt: {post: accepted}}
    failed:
      name: The endpoint does not take it
      set: {data-attempt: {post: failed}}

flow-post-to-others:
  name: Post the message to the other endpoints
  at: app-worker
  send: {connection-worker-others: [data-message]}
  outcomes:
    ok:
      name: Each of them takes the message
      set: {data-message: {others: delivered}}
    failed:
      name: One of them does not take it

flow-see-what-waits:
  name: See which endpoints still wait
  at: app-worker
  outcomes:
    ok:
      name: Every endpoint has the message
      when: {data-message: {followed: delivered, others: delivered}}
    waits:
      name: An endpoint still waits
      when:
        - data-message: {followed: pending}
        - data-message: {others: pending}
```

```yaml
scenario-deliver-a-message:
  name: Deliver a message to each endpoint
  feature: feature-webhook-delivery
  init: {data-message: {followed: pending, others: pending}}
  steps:
    - flow: flow-post-to-followed
      on: {failed: next}
    - flow: flow-post-to-others
      on: {failed: next}
    - flow: flow-post-to-followed
      id: post-to-followed-again
      when: {data-message: {followed: pending}}
      on: {failed: retry, exhausted: next}
    - flow: flow-post-to-others
      id: post-to-others-again
      when: {data-message: {others: pending}}
      on: {failed: retry, exhausted: next}
    - flow: flow-see-what-waits
      on: {ok: delivered, waits: gave-up}
  ends:
    delivered:
      name: Every endpoint has the message.
      require: {data-message: {followed: delivered, others: delivered}}
    gave-up:
      name: The tries are used up, and an endpoint still waits.
      require:
        - data-message: {followed: pending}
        - data-message: {others: pending}

scenario-try-the-whole-task-again:
  name: Deliver a message, and try the whole task again
  feature: feature-webhook-delivery
  description: The mistake this recipe guards against. Where an endpoint still waits, the task posts to every endpoint again.
  init: {data-message: {followed: pending, others: pending}}
  steps:
    - flow: flow-post-to-followed
      on: {failed: next}
    - flow: flow-post-to-others
      on: {failed: next}
    - flow: flow-see-what-waits
      id: see-before-trying-again
      on: {ok: delivered, waits: next}
    - flow: flow-post-to-followed
      id: post-to-followed-again
      on: {failed: next}
    - flow: flow-post-to-others
      id: post-to-others-again
      on: {failed: next}
    - flow: flow-see-what-waits
      on: {ok: delivered, waits: gave-up}
  ends:
    delivered:
      name: Every endpoint has the message.
      require: {data-message: {followed: delivered, others: delivered}}
    gave-up:
      name: The tries are used up, and an endpoint still waits.
      require:
        - data-message: {followed: pending}
        - data-message: {others: pending}
```

```yaml
rule-an-endpoint-takes-a-message-once:
  kind: place
  name: An endpoint gets a message only while its delivery is pending
  data: data-message
  at: system-endpoint
  must: {data-message: {followed: pending}}
```

## When the task is handed out again

An earlier delivery stays true when the current post fails. Record this attempt from `data-attempt.post`. The separate place rule still warns when the worker posts to an endpoint that already received the message.

```yaml
flow-record-success:
  name: Record acceptance
  at: app-worker
  outcomes:
    ok: {name: Success recorded, set: {data-attempt: {recorded: success}}}

flow-record-failure:
  name: Record rejection
  at: app-worker
  outcomes:
    ok: {name: Failure recorded, set: {data-attempt: {recorded: failure}}}

scenario-task-handed-out-again:
  name: Record the result of this attempt
  feature: feature-webhook-delivery
  init: {data-message: {followed: [delivered, pending]}}
  steps:
    - flow: flow-post-to-followed
      on: {failed: next}
    - flow: flow-record-success
      when: {data-attempt: {post: accepted}}
      on: {ok: delivered}
    - flow: flow-record-failure
      on: {ok: failed}
  ends:
    delivered:
      name: This attempt succeeded.
      require: {data-message: {followed: delivered}, data-attempt: {post: accepted, recorded: success}}
    failed:
      name: This attempt failed.
      require: {data-attempt: {post: failed, recorded: failure}}
```

Run `seefore trace scenario-task-handed-out-again --case=1 --took=failed.ok`. The earlier `delivered` is assumed and retained. The trace ends at `failed`. Change the success guard to `when: {data-message: {followed: delivered}}` and replay. It now reaches `delivered` and fails its check for `post: accepted`.

## What it must give

```yaml
expect:
  static: []
  scenario-deliver-a-message:
    ends: {delivered: 1, gave-up: 3}
    review: []
    issues: [scenario-assumes]
  scenario-try-the-whole-task-again:
    ends: {delivered: 3, gave-up: 4}
    review: []
    issues: [scenario-assumes, rules/rule-an-endpoint-takes-a-message-once]
  scenario-task-handed-out-again:
    ends: {delivered: 1, failed: 2}
    review: []
    issues: [scenario-assumes, rules/rule-an-endpoint-takes-a-message-once]
  rule-an-endpoint-takes-a-message-once: "broken: flow-post-to-followed"
```

- **The first scenario is complete,** and the rule holds in it: the followed endpoint is posted to again only while it still waits.
- **The second breaks the rule.** Where the followed endpoint took the message and another failed, the whole task runs again, and the message reaches the followed endpoint a second time. The final facts distinguish a failed repeat post from an accepted one even when the endpoint already has the message.
- **`scenario-assumes` is reported,** since both deliveries start `pending` by `init`: the message was queued by an earlier journey.

## What it cannot show

- **A second post to one of the others.** The rule looks at the followed endpoint alone. That it holds for each endpoint is what following one stands for.
- **Which endpoint failed,** or how many there are.
- **One place for all the endpoints.** The rule could then not tell a post to the others from a second post to the followed one, and would break in the first scenario too.
- **One step for the whole task, tried again under a `when`.** A step's `when` is not tested again when a retry enters it.
