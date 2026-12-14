# Two tables changed together

One transaction changes a row in one table and adds a row to another. Either both are saved or neither is. A second app later picks up the new row.

**The way to write it**
- One flow holds both store verbs, each on the connection to its own table. They commit together: `ok` saves both, and any other result saves neither.
- Each Data is then in the table it was written to. A read from the table beside it finds nothing.
- Written as two flows, the journey would pass through a state the database never holds: one table changed and the other not.
- Written as one write to the database, with no table named, the walk could not tell the two tables apart.
- The walk catches a read from the wrong table only when the reader does not already have the Data. A rule of shape says it for every reader: a connection that reads the notice ends at the outbox.

```yaml
feature-account-changes:
  name: Account changes

system-accounts:
  name: Accounts

app-api:
  name: API
  in: system-accounts
  kind: service

app-sender:
  name: Notice sender
  in: system-accounts
  kind: worker

store-db:
  name: Accounts database
  in: system-accounts
  kind: database

resource-accounts:
  name: Accounts
  in: store-db
  kind: table

resource-outbox:
  name: Outbox
  in: store-db
  kind: table

connection-api-accounts:
  from: app-api
  to: resource-accounts
  access: write
  data: data-account

connection-api-outbox:
  from: app-api
  to: resource-outbox
  access: write
  data: data-notice

connection-sender-outbox:
  from: app-sender
  to: resource-outbox
  access: read
  data: data-notice

connection-sender-accounts:
  from: app-sender
  to: resource-accounts
  access: read
  data: [data-account, data-notice]

data-account:
  name: Account
  states: {status: [changed, closed]}

data-notice:
  name: Notice of the change
  states: {status: [pending, sent]}
```

```yaml
flow-change-account:
  name: Change the account and record a notice
  description: One transaction. The account row is updated and the notice row is inserted, or neither.
  at: app-api
  update: {connection-api-accounts: [data-account]}
  create: {connection-api-outbox: [data-notice]}
  outcomes:
    ok:
      name: Both are committed
      set: {data-account: {status: changed}, data-notice: {status: pending}}
    rolled-back:
      name: The transaction is rolled back

flow-read-notice:
  name: Read the next notice from the outbox
  at: app-sender
  read: {connection-sender-outbox: [data-notice]}
  outcomes:
    ok:
      name: A pending notice is there
      when: {data-notice: {status: pending}}

flow-read-notice-from-accounts:
  name: Read the next notice from the accounts table
  at: app-sender
  read: {connection-sender-accounts: [data-notice]}
  outcomes:
    ok:
      name: A pending notice is there
      when: {data-notice: {status: pending}}
```

```yaml
scenario-change-and-hand-over:
  name: Change an account and hand its notice to the sender
  feature: feature-account-changes
  steps:
    - flow: flow-change-account
      on: {rolled-back: unchanged}
    - flow: flow-read-notice
      on: {ok: handed-over}
  ends:
    handed-over:
      name: The account is changed, and the sender has read its pending notice.
      require: {data-account: {status: changed}, data-notice: {status: pending}}
    unchanged:
      name: Nothing was saved.
      unchanged: [data-account, data-notice]

scenario-read-the-wrong-table:
  name: The sender looks for the notice in the accounts table
  feature: feature-account-changes
  description: The mistake this recipe guards against. Both rows are in one database, but each is in its own table.
  steps:
    - flow: flow-change-account
      on: {rolled-back: unchanged}
    - flow: flow-read-notice-from-accounts
      on: {ok: handed-over}
  ends:
    handed-over:
      name: The account is changed, and the sender has read its pending notice.
      require: {data-account: {status: changed}, data-notice: {status: pending}}
    unchanged:
      name: Nothing was saved.
      unchanged: [data-account, data-notice]
```

```yaml
rule-a-notice-changes-only-in-the-outbox:
  kind: state
  name: A notice changes only in the outbox
  change: {data-notice: status}
  outside: resource-outbox
  never: true

rule-a-notice-is-read-from-the-outbox:
  kind: shape
  name: A notice is read only from the outbox
  each: {to: {within: store-db}, access: [read, read-write], data: data-notice, not: {data: none}}
  must: {to: {id: resource-outbox}}
```

## What it must give

```yaml
expect:
  static: []
  scenario-change-and-hand-over:
    ends: {handed-over: 1, unchanged: 1}
    review: []
    issues: []
  scenario-read-the-wrong-table:
    ends: {handed-over: 1, unchanged: 1}
    review: []
    issues: [run-absent]
  rule-a-notice-changes-only-in-the-outbox: holds
  rule-a-notice-is-read-from-the-outbox: "broken: connection-sender-accounts"
```

- **The first scenario is complete.** One result saves both rows, and the other leaves both Data as they were: there is no journey with the account changed and no notice.
- **The second fails `run-absent`.** The notice is in the outbox, not in the accounts table, though both are in one database.
- **The first rule holds.** The transaction also writes the accounts table, but the notice passes only on the connection to the outbox, and that is where its state changes.
- **The second rule is broken by the connection of the mistake.** It lets the sender read a notice from the accounts table. The rule finds it without any journey, and would find it even if the sender already had the notice.

## What it cannot show

- **Two databases.** Store verbs in one flow must end in one store. A row in a database and a message on a broker cannot commit together, and the format will not let a flow say they do.
- **What another request sees meanwhile.** Isolation and locks are the database's work. The walk has one journey at a time.
- **Which notice.** Two notices in the outbox are one Data.
