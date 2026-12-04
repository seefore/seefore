# An answer that comes later

A call is answered at once with "not yet". The work is finished afterwards, and the caller has to ask again to get the result.

**The way to write it**
- What the caller has learned is a fact of its own, and only the caller's calls set it: the first call sets it `pending`, the second sets it `complete`.
- What the other part has done is a second fact. The second call has a result only once that fact says the work is done.
- The step that uses the result runs under `when` the caller's fact is `complete`. Without the second call it is never entered.
- A rule of state says that only the caller changes what the caller has learned.

```yaml
feature-configuration:
  name: Configuration

system-settings:
  name: Settings

app-client:
  name: Client
  in: system-settings
  kind: service

app-server:
  name: Configuration server
  in: system-settings
  kind: service

connection-client-server:
  from: app-client
  to: app-server
  data: data-config

data-config:
  name: Configuration
  states: {build: [started, done], answer: [pending, complete]}
```

```yaml
flow-ask-for-config:
  name: Ask for the configuration
  at: app-client
  send: connection-client-server
  outcomes:
    ok:
      name: The server says it is not ready yet
      set: {data-config: {answer: pending}}
    failed:
      name: The server does not answer

flow-start-build:
  name: Start building the configuration
  at: app-server
  outcomes:
    ok:
      name: The build has started
      set: {data-config: {build: started}}

flow-finish-build:
  name: Finish building the configuration
  at: app-server
  outcomes:
    ok:
      name: The configuration is built
      set: {data-config: {build: done}}

flow-fetch-config:
  name: Ask again and take the configuration
  at: app-client
  send: connection-client-server
  outcomes:
    ok:
      name: The server hands over the finished configuration
      when: {data-config: {build: done}}
      set: {data-config: {answer: complete}}
    not-ready:
      name: The server is still building
      when: {data-config: {build: started}}

flow-apply-config:
  name: Apply the configuration
  at: app-client
```

```yaml
scenario-ask-and-ask-again:
  name: Ask for a configuration, and fetch it once it is built
  feature: feature-configuration
  steps:
    - flow: flow-ask-for-config
      on: {failed: refused}
    - flow-start-build
    - flow-finish-build
    - flow: flow-fetch-config
      on: {not-ready: retry}
    - flow: flow-apply-config
      when: {data-config: {answer: complete}}
      on: {ok: applied}
  ends:
    applied:
      name: The client runs with the finished configuration.
      require: {data-config: {build: done, answer: complete}}
    refused:
      name: The server did not answer, and the client has no configuration.
      unchanged: data-config

scenario-skip-the-second-call:
  name: Use the configuration without asking again
  feature: feature-configuration
  description: The mistake this recipe guards against. The server finishes the build, and the client never fetches the result.
  steps:
    - flow: flow-ask-for-config
      on: {failed: refused}
    - flow-start-build
    - flow-finish-build
    - flow: flow-apply-config
      when: {data-config: {answer: complete}}
      on: {ok: applied}
  ends:
    applied:
      name: The client runs with the finished configuration.
      require: {data-config: {build: done, answer: complete}}
    refused:
      name: The server did not answer, and the client has no configuration.
      unchanged: data-config
```

```yaml
rule-only-the-client-changes-what-it-learned:
  kind: state
  name: What the client has learned changes only at the client
  change: {data-config: answer}
  outside: app-client
  never: true
```

## What it must give

```yaml
expect:
  static: []
  scenario-ask-and-ask-again:
    ends: {applied: 1, refused: 1}
    review: []
    issues: []
  scenario-skip-the-second-call:
    ends: {refused: 1}
    review: ["after skipping flow-apply-config, past the last step"]
    issues: [ending-unreached, scenario-incomplete, step-never-entered]
  rule-only-the-client-changes-what-it-learned: holds
```

- **The first scenario is complete.** The client applies the configuration only after its second call has set `answer: complete`.
- **The second never applies it.** The build is done, but the client's fact is still `pending`, so the step is skipped in every journey and no journey reaches `applied`.
- **The rule holds.** A step at the server that set `answer` would break it.

## What it cannot show

- **That the client cannot see the build.** A fact has one value for every part that has the Data. A step at the client that tested `build` directly would pass, and no rule says who may test a fact. The recipe holds only while the client tests its own fact.
- **How long the build takes.** There is no time. The second call comes after the build because the steps are in that order.
- **How often the client asks.** `not-ready` is marked `retry`, and nothing counts the tries.
