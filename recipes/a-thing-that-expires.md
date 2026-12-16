# A thing that expires

An outside system holds a thing for us for a while, then lets it go by itself. Nobody in the model makes it expire: we learn it when we next touch it.

**The way to write it**
- The thing has a state for it, as `expired`.
- The step that next uses the thing has a result for it beside the others: ok, expired, failed. The scenario routes it, as any other.
- Offer `expired` at each use, including retries. The walk records the observed reply without measuring elapsed time.
- A retry whose tries run out may leave the thing to expire by itself. The ending says it is still held: nothing after it learns otherwise.

```yaml
feature-tickets:
  name: Tickets

system-shop:
  name: Ticket shop

system-venue:
  name: Venue's booking system
  description: It holds a seat for ten minutes, then frees it by itself.
  external: true

app-shop:
  name: Shop
  in: system-shop
  kind: service

connection-shop-venue:
  from: app-shop
  to: system-venue
  data: data-seat

data-seat:
  name: Seat
  states: {status: [held, booked, free, expired]}
```

```yaml
flow-book-seat:
  name: Book the held seat
  at: app-shop
  send: {connection-shop-venue: [data-seat]}
  outcomes:
    ok:
      name: The seat is booked
      set: {data-seat: {status: booked}}
    expired:
      name: The hold had run out before the booking
      set: {data-seat: {status: expired}}
    no-answer:
      name: The venue does not answer

flow-release-seat:
  name: Let the held seat go
  at: app-shop
  send: {connection-shop-venue: [data-seat]}
  outcomes:
    ok:
      name: The seat is free again
      set: {data-seat: {status: free}}
    expired:
      name: The hold had run out already
      set: {data-seat: {status: expired}}
    no-answer:
      name: The venue does not answer
```

```yaml
scenario-book-a-held-seat:
  name: Book the seat a buyer holds
  description: The buyer held the seat in an earlier journey and now pays for it. Time has passed since, so the hold may have run out.
  feature: feature-tickets
  trigger:
    name: The buyer pays for the seat they hold
  init: {data-seat: {status: held}}
  steps:
    - flow: flow-book-seat
      on: {ok: booked, expired: too-late, no-answer: retry, exhausted: next}
    - flow: flow-release-seat
      when: {data-seat: {status: held}}
      on: {ok: not-booked, expired: not-booked, no-answer: retry, exhausted: left-held}
  ends:
    booked:
      name: The seat is booked for the buyer.
      require: {data-seat: {status: booked}}
    too-late:
      name: The hold had run out, so the seat is not booked.
      require: {data-seat: {status: expired}}
    not-booked:
      name: The venue never answered the booking, and the seat is no longer held.
      require: {data-seat: {status: [free, expired]}}
    left-held:
      name: The venue answers neither the booking nor the release, so the seat stays held until it runs out.
      require: {data-seat: {status: held}}
```

```yaml
rule-no-seat-left-held:
  kind: end
  name: No journey ends with a seat held for nobody
  must: {data-seat: {status: [booked, free, expired]}}
  debt: scenario-book-a-held-seat
```

## What it must give

```yaml
expect:
  static: []
  scenario-book-a-held-seat:
    ends: {booked: 1, too-late: 1, not-booked: 2, left-held: 1}
    review: []
    issues: [scenario-assumes]
  rule-no-seat-left-held: holds
```

- **The booking finds the hold run out.** Its result `expired` sets the fact, and the journey ends at `too-late`.
- **The release does too,** since the hold may run out while the booking is tried again.
- **The two retries run out in turn.** The booking's `exhausted` goes on to the release; the release's ends at `left-held`, with the seat still `held`. Without the `debt`, the rule breaks there.
- **`scenario-assumes` is reported,** since the hold comes from an earlier journey.

Compare `seefore trace scenario-book-a-held-seat --case=1 --took=expired` and `seefore trace scenario-book-a-held-seat --case=1 --took=no-answer.exhausted.expired`. The booking discovers expiry in the first replay. The release discovers it in the second. For a clock-based guarantee, see the controlled 30-second test in `a-store-and-its-cache.md`.

## What it cannot show

- **That a step needs the result `expired`.** Nothing reminds the author to write it. A step that uses the thing with no such result walks as though it never expires.
- **The thing expiring after the ending.** A thing left at an ending that nobody touches again has no later step to carry it. So the ending says "held", though the venue will free the seat, and a rule about it breaks or is put in `debt`.
- **What else the debt hides.** For a rule of end, `debt` names the whole scenario, not the one ending. Any other journey of it that ends with the seat held is hidden too: add an ending that asks nothing of the seat, reach it while the seat is held, and the rule still holds.
- **How long the thing is held.** There is no time: ten minutes is a description, not a fact.
