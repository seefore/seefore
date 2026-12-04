# Two roles of one kind

Two things of the same kind take part in one step, each in its own role: stamps are taken off a stamp card and a reward coupon is made. In the code both are instruments. One Data "instrument" could not say which is which.

**The way to write it**
- Give each role a Data of its own, named for the role.
- A rule can then say how the two depend on each other.

```yaml
feature-stamp-cards:
  name: Stamp cards

system-loyalty:
  name: Loyalty

app-engine:
  name: Engine
  in: system-loyalty
  kind: service

store-db:
  name: Engine database
  in: system-loyalty
  kind: database

resource-instruments:
  name: Instruments
  in: store-db
  kind: table

connection-engine-instruments:
  from: app-engine
  to: resource-instruments
  access: read-write
  data: [data-stamp-card, data-reward-coupon]

data-stamp-card:
  name: Stamp card
  description: An instrument, in the role of the card the stamps come from.
  states: {stamps: [full, taken]}

data-reward-coupon:
  name: Reward coupon
  description: An instrument, in the role of the coupon that is made.
  states: {status: [minted, burned]}
```

```yaml
flow-take-stamps:
  name: Take a full threshold of stamps off the card
  at: app-engine
  update: connection-engine-instruments
  data: data-stamp-card
  outcomes:
    ok:
      name: The stamps are taken
      set: {data-stamp-card: {stamps: taken}}
    failed:
      name: The stamps cannot be taken

flow-mint-coupon:
  name: Mint the reward coupon
  at: app-engine
  create: connection-engine-instruments
  data: data-reward-coupon
  outcomes:
    ok:
      name: The coupon is minted
      set: {data-reward-coupon: {status: minted}}
    failed:
      name: The mint fails

flow-give-stamps-back:
  name: Give the stamps back
  at: app-engine
  update: connection-engine-instruments
  data: data-stamp-card
  outcomes:
    ok:
      name: The card is full again
      set: {data-stamp-card: {stamps: full}}
```

```yaml
scenario-earn-a-reward:
  name: Exchange a full stamp card for a coupon
  feature: feature-stamp-cards
  init: {data-stamp-card: {stamps: full}}
  steps:
    - flow: flow-take-stamps
      on: {failed: nothing-done}
    - flow: flow-mint-coupon
      on: {ok: rewarded, failed: next}
    - flow: flow-give-stamps-back
      on: {ok: nothing-done}
  ends:
    rewarded:
      name: The stamps are taken and the coupon is there.
      require: {data-stamp-card: {stamps: taken}, data-reward-coupon: {status: minted}}
    nothing-done:
      name: The card is as it was, and there is no coupon.
      unchanged: [data-stamp-card, data-reward-coupon]
```

```yaml
rule-coupon-needs-taken-stamps:
  kind: state
  name: A coupon is minted only once the stamps are taken
  change: {data-reward-coupon: status}
  to: minted
  must: {data-stamp-card: {stamps: taken}}
```

## What it must give

```yaml
expect:
  static: []
  scenario-earn-a-reward:
    ends: {rewarded: 1, nothing-done: 2}
    review: []
    issues: [scenario-assumes]
  rule-coupon-needs-taken-stamps: holds
```

- **The rule joins the two roles:** a fact of one may change only while a fact of the other holds.
- **A failed mint gives the stamps back,** and the ending then finds both as they were at the start.

## What it cannot show

- **A third thing of the same kind** that turns up while the journey runs. Each role must be named beforehand.
- **Which stamp card.** The journey has one, and no way to say "the card of this shopper".
