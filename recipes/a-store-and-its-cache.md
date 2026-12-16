# A store and its cache

One request changes a row in a database and then writes the same thing to a cache. The two writes do not commit together: the row may be saved and the cache not. The same holds for a row and a message to a broker.

**The way to write it**
- Two stores are two flows, and two steps in the order the code has. One flow cannot hold both: the store verbs of one flow end in one store (`flow-verb`).
- A fact says whether the second store agrees with the first. The first write puts it behind, and the second puts it right.
- The half that nobody handles has an ending of its own, which says what is true there: the row is changed, and the cache is behind.
- A failure of the second write is no failure of the request. Routed to "nothing changed", it is caught by that ending's `unchanged`.
- A rule of place says which write comes first: the cache takes a price only once its row holds it.

```yaml
feature-prices:
  name: Prices

system-shop:
  name: Shop

app-api:
  name: API
  in: system-shop
  kind: service

store-db:
  name: Shop database
  in: system-shop
  kind: database

store-cache:
  name: Price cache
  in: system-shop
  kind: kv

resource-prices:
  name: Prices
  in: store-db
  kind: table

resource-cached-prices:
  name: Cached prices
  in: store-cache
  kind: keyspace

connection-api-prices:
  from: app-api
  to: resource-prices
  access: write
  data: data-price

connection-api-cached-prices:
  from: app-api
  to: resource-cached-prices
  access: read-write
  data: data-price

data-price:
  name: Price
  states:
    row: [old, new]
    cache: [agrees, behind]
```

```yaml
flow-save-price:
  name: Save the new price
  at: app-api
  update: {connection-api-prices: [data-price]}
  outcomes:
    ok:
      name: The row holds the new price, and the cache is behind it
      set: {data-price: {row: new, cache: behind}}
    refused:
      name: The database refuses the price

flow-write-cache:
  name: Write the new price to the cache
  at: app-api
  update: {connection-api-cached-prices: [data-price]}
  outcomes:
    ok:
      name: The cache holds the new price
      set: {data-price: {cache: agrees}}
    failed:
      name: The cache is not written, and keeps the old price
```

```yaml
scenario-change-a-price:
  name: Change a price
  feature: feature-prices
  init: {data-price: {row: old, cache: agrees}}
  steps:
    - flow: flow-save-price
      on: {refused: not-changed}
    - flow: flow-write-cache
      on: {ok: changed, failed: changed-cache-behind}
  ends:
    changed:
      name: The price is changed, in the row and in the cache.
      require: {data-price: {row: new, cache: agrees}}
    changed-cache-behind:
      name: The price is changed, and the cache still holds the old one.
      require: {data-price: {row: new, cache: behind}}
    not-changed:
      name: The price is as it was.
      unchanged: data-price

scenario-as-if-they-commit-together:
  name: Change a price, as if the two writes were one
  feature: feature-prices
  description: The mistake this recipe guards against. Where the cache is not written, the request is answered as if nothing was saved.
  init: {data-price: {row: old, cache: agrees}}
  steps:
    - flow: flow-save-price
      on: {refused: not-changed}
    - flow: flow-write-cache
      on: {ok: changed, failed: not-changed}
  ends:
    changed:
      name: The price is changed, in the row and in the cache.
      require: {data-price: {row: new, cache: agrees}}
    not-changed:
      name: The price is as it was.
      unchanged: data-price
```

```yaml
rule-cache-follows-the-row:
  kind: place
  name: The cache takes a price only once its row holds it
  data: data-price
  at: resource-cached-prices
  must: {data-price: {row: new}}
```

## A reader between the two writes

The reader starts independently. A returned price can lag behind the row. At each use, including a retry, the cache can also report `expired` and supply no price. The API refuses an expired or stale quote.

```yaml
connection-api-quotes:
  from: app-api
  to: store-db
  access: write
  data: data-price

flow-read-price:
  name: Read the cached price
  at: app-api
  read: {connection-api-cached-prices: [data-price]}
  outcomes:
    ok: {name: A price came back}
    expired: {name: The cache entry expired}

flow-save-quote:
  name: Save the quoted price
  at: app-api
  create: {connection-api-quotes: [data-price]}

flow-refuse-quote:
  name: Decline to quote a stale price
  at: app-api

scenario-quote-price:
  name: Quote a price only from a current copy
  feature: feature-prices
  init: {data-price: {row: new, cache: [behind, agrees]}}
  steps:
    - flow: flow-read-price
      on: {expired: refused}
    - flow: flow-save-quote
      when: {data-price: {cache: agrees}}
      on: {ok: quoted}
    - flow: flow-refuse-quote
      on: {ok: refused}
  ends:
    quoted: {name: The quote uses the current price., require: {data-price: {cache: agrees}}}
    refused: {name: The price is left alone., unchanged: data-price}

rule-quote-current-price:
  kind: place
  name: Save a quote only at the current price
  at: connection-api-quotes
  data: data-price
  must: {data-price: {cache: agrees}}
```

Run `seefore trace scenario-quote-price --case=1 --took=ok.ok`. The stale hit skips the write. Remove the `when` on `flow-save-quote` and the same path breaks the rule. Use `--took=expired` to inspect the refusal before the write.

## What it must give

```yaml
expect:
  static: []
  scenario-change-a-price:
    ends: {changed: 1, changed-cache-behind: 1, not-changed: 1}
    review: []
    issues: [scenario-assumes]
  scenario-as-if-they-commit-together:
    ends: {changed: 1, not-changed: 2}
    review: []
    issues: [run-changed, scenario-assumes]
  scenario-quote-price:
    ends: {quoted: 1, refused: 3}
    review: []
    issues: [scenario-assumes]
  rule-cache-follows-the-row: holds
  rule-quote-current-price: holds
```

- **The first scenario is complete,** and the half has a name: one journey ends with the row changed and the cache behind.
- **The second fails `run-changed`:** the cache is not written, the journey ends at "as it was", and the row holds the new price.
- **The rule holds.** Write the cache before the row, and it breaks: the cache would take a price that no row holds yet.
- **`scenario-assumes` is reported,** since the price starts as an earlier journey left it.

### Test the clock separately

For a 30-second cutoff, populate the cache, update the row and hold back invalidation. In an application test, advance a controlled clock to just before, exactly at and just after 30 seconds. Verify the returned value or fallback at each boundary.

## What it cannot show

- **When the reader ran.** Its starting facts describe a possible state. The writer and reader are independent walks.
- **When the cache comes right again.** An entry that ends by itself is a state of its own: see `a-thing-that-expires.md`.
- **A crash between the two writes** as a thing of its own. It leaves what a cache that is not written leaves, and is that result.
- **The cure for a row and a message,** which is to save the message with the row and deliver it later: see `save-together-deliver-later.md`.
