# Format 3 · Follow a download

The client asks for a file. The API may refuse, lose the request or start a stream that breaks.
Only a complete stream lets the client save the file.

Use a separate model with `format: 3` and a name in `seefore.yaml`. The usual folder guides and
other recipes show format 2. Changing an existing model's marker alone will leave invalid flows.

- Map **each verb** to connections and their exact Data lists. Use `[]` for no body. Leave out
  top-level flow `data`. A connection without `data` allows any Data. `data: []` allows none.
- A trigger brings only its explicit Data and opens no call. A person can initiate a send.
  Model a client app if you need to show what it receives.
- For a one-step fetch, put `reply: [data-file]` on the successful send outcome. Omit it on a
  refusal. The client receives only the chosen list. `by: reply` checks the result after its `set`.
- With work between request and response, use `reply: later` as below. The API replies on the
  same connection. A bodyless refusal can use `reply: {connection-fetch: []}`.
  A place rule checks the attempted transmission before streaming, even if it breaks.
- Keep a failed lookup's result on a separate Data record. A read may retry and test the store's
  fact on its own outcome. A consumer cannot assume the missing body arrived.

```yaml
feature-files: {name: Save a file}
system-library: {name: Library}
app-client: {name: Reader, in: system-library, kind: browser}
app-api: {name: Library API, in: system-library, kind: service}
store-library: {name: Library files, in: system-library, kind: files}
store-local: {name: Saved files, in: app-client, kind: files}
data-file: {name: File contents, states: {status: [available, saved]}}
data-download: {name: Download, states: {phase: [waiting, received, failed]}}
connection-fetch: {from: app-client, to: app-api, data: [data-file]}
connection-open: {from: app-api, to: store-library, access: read, data: [data-file]}
connection-save: {from: app-client, to: store-local, access: write, data: [data-file]}

flow-request:
  name: Ask for the file
  at: app-client
  send: {connection-fetch: []}
  outcomes:
    ok: {name: Request accepted, reply: later, set: {data-download: {phase: waiting}}}
    unavailable: {name: No answer, set: {data-download: {phase: failed}}}

flow-open:
  name: Open the file
  at: app-api
  read: {connection-open: [data-file]}
  outcomes:
    ok: {name: Ready to stream, set: {data-file: {status: available}}}
    missing: {name: File unavailable}

flow-stream:
  name: Return the file
  at: app-api
  reply: {connection-fetch: [data-file]}
  outcomes:
    ok: {name: Complete file received}
    truncated: {name: Transfer interrupted}

flow-confirm:
  name: Confirm receipt
  at: app-client
  outcomes:
    ok:
      name: The reader has the complete file
      when: {data-file: {status: available}}
      set: {data-download: {phase: received}}

flow-save:
  name: Save locally
  at: app-client
  create: {connection-save: [data-file]}
  outcomes:
    ok: {name: File saved, set: {data-file: {status: saved}}}

rule-save-received:
  name: Save only after receiving the complete file
  kind: place
  at: connection-save
  by: create
  data: data-file
  must: {data-download: {phase: received}}

scenario-fetch:
  name: Save a library file
  feature: feature-files
  steps:
    - flow: flow-request
      on: {unavailable: unanswered}
    - flow: flow-open
      on: {missing: unavailable}
    - flow: flow-stream
      on: {truncated: interrupted}
    - flow-confirm
    - flow: flow-save
      on: {ok: saved}
  ends:
    unanswered: {name: No answer arrived., require: {data-download: {phase: failed}}}
    unavailable: {name: The API could not open the file., unchanged: data-file}
    interrupted: {name: The reader has no complete file., require: {data-download: {phase: waiting}}}
    saved: {name: The file was saved., require: {data-file: {status: saved}, data-download: {phase: received}}}
```

## What it must give

```yaml
expect:
  format: 3
  static: []
  scenario-fetch:
    ends: {unanswered: 1, unavailable: 1, interrupted: 1, saved: 1}
    review: []
    issues: []
  rule-save-received: holds
```

Route `truncated` to `next` and `flow-confirm` raises `run-absent`. Skip confirmation on the successful
path and the rule breaks at the save. The rule tests the phase before the write.

## What it cannot show

A missing file ends this journey at the API. To continue in the client after a refusal, model its
empty reply first. A failed transfer leaves earlier copies intact. For a second download, start a
new waiting phase and consume it on analysis. Use separate Data records for two simultaneous copies.
