# A crash after taking a job

A worker takes a job off a queue and then does the work. If it crashes in between, the job is gone from the queue and the work is not done.

**The way to write it**
- Where the job is gone as soon as a worker has it, taking it off the queue is a `delete`: it is gone for every other worker.
- A crash is an outcome, as any other result.
- Leave the crash with no route at first. It ends at `review`, which shows the gap.
- The usual cure is a queue that keeps the job until the work is done, which is the common setting. The worker takes the job with a `read`, does the work, and only then takes it off with a `delete`: its acknowledgement.

```yaml
feature-background-jobs:
  name: Background jobs

system-shop:
  name: Shop

app-worker:
  name: Worker
  in: system-shop
  kind: worker

store-queue:
  name: Job queue
  in: system-shop
  kind: broker

connection-worker-queue:
  from: app-worker
  to: store-queue
  access: read-write
  data: data-job

data-job:
  name: Job
  states:
    queue: [waiting, taken]
    work: [done, failed]
```

```yaml
flow-take-job:
  name: Take the job off the queue
  at: app-worker
  delete: {connection-worker-queue: [data-job]}
  outcomes:
    ok:
      name: The job is taken
      set: {data-job: {queue: taken}}

flow-read-job:
  name: Read the job, which the queue keeps
  at: app-worker
  read: {connection-worker-queue: [data-job]}

flow-run-job:
  name: Do the work
  at: app-worker
  outcomes:
    ok:
      name: The work is done
      set: {data-job: {work: done}}
    crashed:
      name: The worker crashes before the work is done
```

```yaml
scenario-take-then-work:
  name: Take a job, then do the work
  feature: feature-background-jobs
  description: The gap. A crash after the job is taken ends at review.
  init: {data-job: {queue: waiting}}
  steps:
    - flow-take-job
    - flow: flow-run-job
      on: {ok: done}
  ends:
    done:
      name: The work is done and the job is off the queue.
      require: {data-job: {queue: taken, work: done}}

scenario-work-then-take:
  name: Read the job, do the work, then take it off
  feature: feature-background-jobs
  init: {data-job: {queue: waiting}}
  steps:
    - flow-read-job
    - flow: flow-run-job
      on: {crashed: left-waiting}
    - flow: flow-take-job
      on: {ok: done}
  ends:
    done:
      name: The work is done and the job is off the queue.
      require: {data-job: {queue: taken, work: done}}
    left-waiting:
      name: The job is still on the queue, and another worker can take it.
      require: {data-job: {queue: waiting}}
```

## What it must give

```yaml
expect:
  static: []
  scenario-take-then-work:
    ends: {done: 1}
    review: [flow-run-job.crashed]
    issues: [scenario-assumes, scenario-incomplete]
  scenario-work-then-take:
    ends: {done: 1, left-waiting: 1}
    review: []
    issues: [scenario-assumes]
```

- **The first scenario is not complete:** `flow-run-job.crashed` ends at `review`, with the job taken and the work not done.
- **The second is complete.** The queue keeps the job while the worker has it, so a crash leaves it waiting.
- Both report `scenario-assumes`, because the job is on the queue before the journey starts.

## What it cannot show

- **The work done twice.** In the second scenario a crash after the work and before the `delete` lets another worker do it again. Nothing counts.
- **How long the queue keeps a job for one worker** before it hands it to the next. There is no time.
- **The second worker itself.** It is another journey, which starts from the job still waiting.
