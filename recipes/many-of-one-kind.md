# Many of one kind

An order has several batches, and each is minted the same way. A journey holds one of each Data, so it cannot walk three batches. What matters is still sayable: all of them worked, none did, or some did and one failed.

Several things of one kind are written in one of four ways, by what the rule is about:

| The rule is about | Written as | Example | Recipe |
| :--- | :--- | :--- | :--- |
| All of them together | One fact with the tags `all`, `partly`, `none`, on the thing that collects them | Every batch of the order is minted | This one |
| Each one of them | One item is followed, with a place and a fact of its own. The others are one place and one fact. | An endpoint takes a message once | `a-batch-tried-again-whole.md` |
| Two that differ | A Data for each role | The stamp card and the coupon | `two-roles-of-one-kind.md` |
| One against another | The other one is a result of the step | Another checkout holds the voucher | `one-against-another.md` |

**The way to write it**
- Tell the work once, for all the items: "mint each batch of the order".
- Keep the result on the thing that collects them, as a fact with three tags: `all`, `none`, `partly`.
- Give `partly` its own way on: a step that only it leads to.

```yaml
feature-voucher-orders:
  name: Voucher orders

system-shop:
  name: Shop

app-worker:
  name: Worker
  in: system-shop
  kind: worker

store-db:
  name: Shop database
  in: system-shop
  kind: database

resource-vouchers:
  name: Vouchers
  in: store-db
  kind: table

connection-worker-vouchers:
  from: app-worker
  to: resource-vouchers
  access: write
  data: data-voucher

data-voucher:
  name: Voucher

data-order:
  name: Voucher order
  states: {minting: [all, partly, none]}
```

```yaml
flow-mint-batches:
  name: Mint each batch of the order
  at: app-worker
  create: {connection-worker-vouchers: [data-voucher]}
  outcomes:
    ok:
      name: Every batch is minted
      set: {data-order: {minting: all}}
    partly:
      name: Some batches are minted, and one failed
      set: {data-order: {minting: partly}}
    failed:
      name: No batch is minted
      set: {data-order: {minting: none}}

flow-mint-what-is-left:
  name: Mint the batches that are left
  at: app-worker
  create: {connection-worker-vouchers: [data-voucher]}
  outcomes:
    ok:
      name: The rest is minted
      set: {data-order: {minting: all}}
    failed:
      name: A batch still fails
```

```yaml
scenario-mint-an-order:
  name: Mint the vouchers of an order
  feature: feature-voucher-orders
  steps:
    - flow: flow-mint-batches
      on: {ok: fulfilled, partly: next, failed: not-minted}
    - flow: flow-mint-what-is-left
      on: {ok: fulfilled, failed: by-hand}
  ends:
    fulfilled:
      name: Every batch of the order is minted.
      require: {data-order: {minting: all}}
    not-minted:
      name: Nothing was minted.
      require: {data-order: {minting: none}}
    by-hand:
      name: Some batches are minted, and a person looks at the rest.
      require: {data-order: {minting: partly}}
```

## What it must give

```yaml
expect:
  static: []
  scenario-mint-an-order:
    ends: {fulfilled: 2, not-minted: 1, by-hand: 1}
    review: []
    issues: []
```

- **Three endings, and each says how much was minted.** Two journeys end as fulfilled, at once or after the rest was minted, and none with a batch missing.

## What it cannot show

- **Which batch failed,** or how many.
- **A second item walked by itself.** If two items must be told apart, they are two roles: see `two-roles-of-one-kind.md`.
- **That `partly` follows from the items.** The flow sets it, as the code finds it. The walk does not work it out from two items.
- **That a group fact agrees with an item that is followed beside it.** Where a journey keeps both, an ending's `require` ties the two. A rule of state cannot where one outcome sets both: its `must` is judged before that outcome's `set`.
