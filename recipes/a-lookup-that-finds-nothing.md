# A lookup that finds nothing

The directory can answer “no match” or fail to answer. Only the first lets the API offer a new name. The Data returned by this query is the answer to “is this name taken?” A negative answer is useful even though there is no account row.

## The way to write it

- Read `data-lookup`. Give the two completed queries the outcomes `ok-found` and `ok-empty`. Both deliver the lookup result to the API.
- Send `timeout` straight to the error ending. Record the failure on a separate local observation. After a failed refresh an earlier answer can remain at the API. Test the latest attempt before relying on it.
- When a missed lookup only chooses an ending and no later step needs a fact, use the route alone. Leave the extra observation out.

```yaml
feature-names:
  name: Choose a name

system-directory:
  name: Directory

app-api:
  name: Directory API
  in: system-directory
  kind: service

store-db:
  name: Directory database
  in: system-directory
  kind: database

connection-api-db:
  from: app-api
  to: store-db
  access: read
  data: data-lookup

data-lookup:
  name: Name lookup result
  states:
    match: [found, empty]

data-attempt:
  name: What the API learned about this request
  states:
    status: [answered, failed]

flow-look-up-name:
  name: Ask whether the name is taken
  at: app-api
  read: {connection-api-db: [data-lookup]}
  outcomes:
    ok-found:
      name: The name is taken
      set: {data-lookup: {match: found}, data-attempt: {status: answered}}
    ok-empty:
      name: No name matched
      set: {data-lookup: {match: empty}, data-attempt: {status: answered}}
    timeout:
      name: The database did not answer
      set: {data-attempt: {status: failed}}

flow-use-answer:
  name: Decide which page to show
  at: app-api
  outcomes:
    ok-taken:
      name: Ask for a different name
      when: {data-lookup: {match: found}}
    ok-free:
      name: Offer the name
      when: {data-lookup: {match: empty}}

scenario-choose-name:
  name: Check a name
  feature: feature-names
  trigger:
    name: A visitor asks about a name.
    by: app-api
  steps:
    - flow: flow-look-up-name
      on: {ok-found: next, ok-empty: next, timeout: unavailable}
    - flow: flow-use-answer
      on: {ok-taken: taken, ok-free: available}
  ends:
    taken:
      name: The name is taken.
      require: {data-lookup: {match: found}, data-attempt: {status: answered}}
    available:
      name: The name was free at the time of the query.
      require: {data-lookup: {match: empty}, data-attempt: {status: answered}}
    unavailable:
      name: The API could not check the name.
      require: {data-attempt: {status: failed}}
      unchanged: data-lookup

scenario-refresh-name:
  name: Refresh an earlier lookup
  feature: feature-names
  trigger:
    name: The API checks the name again before showing it.
    by: app-api
  init: {data-lookup: {match: unset}}
  steps:
    - flow: flow-look-up-name
      on: {ok-found: next, ok-empty: next, timeout: unknown}
    - flow: flow-look-up-name
      id: refresh
      on: {ok-found: fresh, ok-empty: fresh, timeout: stale}
  ends:
    unknown:
      name: The first read failed and there is no answer to show.
      require: {data-attempt: {status: failed}, data-lookup: {match: unset}}
    fresh:
      name: The API has a current answer.
      require: {data-attempt: {status: answered}, data-lookup: {match: [found, empty]}}
    stale:
      name: The refresh failed and only the earlier answer remains.
      require: {data-attempt: {status: failed}, data-lookup: {match: [found, empty]}}
```

## What it must give

```yaml
expect:
  static: []
  scenario-choose-name:
    ends: {taken: 1, available: 1, unavailable: 1}
    review: []
    issues: []
  scenario-refresh-name:
    ends: {unknown: 1, fresh: 2, stale: 2}
    review: []
    issues: [scenario-assumes]
```

Try `ok-empty.ok-free` and `timeout` in `trace`. Inspect the location of `data-lookup` after the read. The first path has the answer at `app-api`. The second has only the local observation there.

The refresh starts with an explicit `unset` fact. This produces `scenario-assumes` and gives the API no copy. Compare `ok-empty.timeout` with `ok-found.timeout`. Each second read fails and the earlier answer survives. The four combinations of two successful reads produce two distinct final answers. This is why the refresh has seven paths but counts only five journeys across its endings. `data-lookup` represents an observation. A state rule forbidding assignments outside the account table would be inappropriate for this result. Keep any account row in separate Data.

**Break it.** Use just the first scenario. Rename `ok-empty` to `empty` in the flow and in the step's `on` map. The model still routes that result to the decision. Now the read supplies no answer and `check` reports `run-absent`. Restore both names. Routing `timeout` to `next` should also fail, even if a guard tests `unset`.

Even an unchosen result can matter. Add an outcome to the decision that handles the local failure fact and route timeout into the decision. The other outcomes still require the missing lookup result at entry. Branch around the entire decision on timeout.

## What it cannot show

The database may have returned the wrong answer. This example checks how the API uses the answer. It cannot prove the contents of the database or that the name will still be free when a second request tries to claim it.
