# A job that runs again later

A worker submits a job to a provider. If no answer comes back, the worker saves what should happen next and exits. How can we tell that this run really saved another try?

**The way to write it**
- Start a new scenario when the worker picks up the job on a later run. For a caller that repeats one call before returning, see `seefore guide a-retry-that-runs-out`.
- Follow one successful claim per run. A producer queued the job for the first run. A previous worker saved it as `due` for a later run. Each claim changes the row to `claimed`, so the old `due` cannot count as a new schedule.
- Use `tries` for the decision that matters. The first run always has another try available. A later run may be the last. Each starts with the reply `unset`.
- Share the submission and recovery steps in a hidden scenario. Each run submits once. The provider treats repeated submissions with the same job key as one job.

```yaml
feature-dispatch:
  name: Job dispatch

system-operations:
  name: Operations

system-provider:
  name: Job provider
  external: true

app-worker:
  name: Dispatch worker
  in: system-operations
  kind: worker

store-jobs:
  name: Jobs
  in: system-operations
  kind: database

connection-worker-jobs:
  from: app-worker
  to: store-jobs
  access: read-write
  data: data-job

connection-worker-provider:
  from: app-worker
  to: system-provider
  data: data-job

data-job:
  name: Job
  states:
    status: [queued, claimed, due, manual]
    tries: [left, last]
    reply: [accepted, unknown]

flow-claim-job:
  name: Claim the job for this run
  at: app-worker
  update: {connection-worker-jobs: [data-job]}
  outcomes:
    ok:
      name: The worker claimed the job
      when: {data-job: {status: [queued, due]}}
      set: {data-job: {status: claimed}}

flow-submit-job:
  name: Submit the job with its original key
  at: app-worker
  send: {connection-worker-provider: [data-job]}
  outcomes:
    ok:
      name: The provider accepts the job
      set: {data-job: {reply: accepted}}
    timeout:
      name: The worker gets no answer
      set: {data-job: {reply: unknown}}

flow-save-recovery:
  name: Record what should happen after a timeout
  at: app-worker
  update: {connection-worker-jobs: [data-job]}
  outcomes:
    ok-scheduled:
      name: The worker saved the next try
      when: {data-job: {tries: left}}
      set: {data-job: {status: due}}
    ok-manual:
      name: The worker recorded the job for a person
      when: {data-job: {tries: last}}
      set: {data-job: {status: manual}}
    failed:
      name: The update failed and the job stays claimed

scenario-dispatch-job:
  name: Submit once and record the next action if needed
  hidden: true
  steps:
    - flow: flow-submit-job
      on: {ok: accepted, timeout: next}
    - flow: flow-save-recovery
      on: {ok-scheduled: rescheduled, ok-manual: manual, failed: stranded}
  ends:
    accepted:
      name: The provider accepted the job.
      require: {data-job: {reply: accepted}}
    rescheduled:
      name: The worker got no answer and saved another try.
      require: {data-job: {reply: unknown, status: due}}
    manual:
      name: The worker got no answer and recorded the job for a person.
      require: {data-job: {reply: unknown, status: manual}}
    stranded:
      name: The worker got no answer and the job is still claimed.
      require: {data-job: {reply: unknown, status: claimed}}

scenario-first-run:
  name: Run a newly queued job
  feature: feature-dispatch
  trigger: {name: A worker picks up a job the producer queued.}
  init: {data-job: {status: queued, tries: left}}
  steps:
    - flow-claim-job
    - scenario: scenario-dispatch-job
      on: {accepted: accepted, rescheduled: rescheduled, stranded: stranded}
  ends:
    accepted:
      name: The provider accepted the job.
      require: {data-job: {reply: accepted}}
    rescheduled:
      name: The worker got no answer and saved another try.
      require: {data-job: {reply: unknown, status: due}}
    stranded:
      name: The worker got no answer and the job is still claimed.
      require: {data-job: {reply: unknown, status: claimed}}

scenario-later-run:
  name: Run a job that is due again
  feature: feature-dispatch
  trigger: {name: The scheduler starts a worker for a job a previous run saved as due.}
  init: {data-job: {status: due, tries: [left, last]}}
  steps:
    - flow-claim-job
    - scenario: scenario-dispatch-job
      on: {accepted: accepted, rescheduled: rescheduled, manual: manual, stranded: stranded}
  ends:
    accepted:
      name: The provider accepted the job.
      require: {data-job: {reply: accepted}}
    rescheduled:
      name: The worker got no answer and saved another try.
      require: {data-job: {reply: unknown, status: due}}
    manual:
      name: The worker got no answer and recorded the job for a person.
      require: {data-job: {reply: unknown, status: manual}}
    stranded:
      name: The worker got no answer and the job is still claimed.
      require: {data-job: {reply: unknown, status: claimed}}

rule-reschedule-with-tries-left:
  kind: state
  name: Only schedule another run while a try remains
  change: {data-job: status}
  to: due
  must: {data-job: {tries: left}}

rule-manual-on-last-try:
  kind: state
  name: Only the last try may record a job for manual follow-up
  change: {data-job: status}
  to: manual
  must: {data-job: {tries: last}}

rule-recovery-in-jobs:
  kind: state
  name: Only a change in the jobs store can record the next action
  change: {data-job: status}
  to: [due, manual]
  outside: store-jobs
  never: true
```

## What it must give

```yaml
expect:
  static: []
  scenario-dispatch-job:
    ends: {}
    issues: []
  scenario-first-run:
    ends: {accepted: 1, rescheduled: 1, stranded: 1}
    review: []
    issues: [scenario-assumes]
  scenario-later-run:
    ends: {accepted: 2, rescheduled: 1, manual: 1, stranded: 2}
    review: []
    issues: [scenario-assumes]
  rule-reschedule-with-tries-left: holds
  rule-manual-on-last-try: holds
  rule-recovery-in-jobs: holds
```

| Start | Provider accepts | Timeout, update succeeds | Timeout, update fails |
| --- | --- | --- | --- |
| First run | `accepted` | `rescheduled` | `stranded` |
| Later run with tries left | `accepted` | `rescheduled` | `stranded` |
| Last try | `accepted` | `manual` | `stranded` |

Try each mistake in a fresh copy.

- In the later run, route `stranded` to `rescheduled`. The ending fails its `require` because the row is still `claimed`.
- Remove the `when` on `ok-scheduled`. The worker can now schedule another run on its last try. The rule catches this even if the update also sets `tries: left`, because it checks `tries` before the write.
- Remove the `when` on `ok-manual`. The first run and a later run with tries left can now record manual follow-up too early. The rule on the last try breaks.
- Remove the recovery `update` but leave the outcomes. Their `set` still changes the facts. The rule on the jobs store breaks.

Both runs declare `stranded` because the worker knows it failed to save a next action. If the team requires a next action after every timeout, an `end` rule can require `due` or `manual` after the reply becomes `unknown`. It breaks at `stranded` in both callers. Routing that return to `review` would hide it from the rule.

## What it cannot show

- **That a later run happens.** The two `scenario-assumes` messages flag the starting facts supplied by `init`. The scheduler decides when to run the job and how many tries remain. Keep the delays and counts in the description.
- **What the provider did after a timeout.** The job may already have reached it. Even an acceptance says only that the provider took the job.
- **A clock.** Some webhook workers decide by age. After an unsuccessful post, model whether the row has reached the cutoff at the moment the worker checks. A first 503 at 30 days can already be terminal if the worker records the failure. A 2xx at the same age still succeeds.
