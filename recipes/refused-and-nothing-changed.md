# Refused, and nothing changed

When a request is turned down, what was begun for it must be put back. "Nothing changed" cannot be said with a fixed state once a journey has more than one way to be refused, or more than one start.

**The way to write it**
- Put `unchanged` on the ending, with the Data that must be as they were at the start.
- Give the thing its starting state in `init`. A step that puts it back sets that same tag.

```yaml
feature-seat-booking:
  name: Seat booking

system-booking:
  name: Booking

system-payment:
  name: Payment service
  external: true

app-booking:
  name: Booking service
  in: system-booking
  kind: service

store-db:
  name: Booking database
  in: system-booking
  kind: database

resource-seats:
  name: Seats
  in: store-db
  kind: table

connection-booking-seats:
  from: app-booking
  to: resource-seats
  access: read-write
  data: data-seat

connection-booking-payment:
  from: app-booking
  to: system-payment
  data: data-card

data-card:
  name: Payment card

data-seat:
  name: Seat
  states: {status: [free, reserved]}

data-payment:
  name: Payment
  states: {status: [approved, declined]}
```

```yaml
flow-reserve-seat:
  name: Reserve the seat
  at: app-booking
  update: {connection-booking-seats: [data-seat]}
  outcomes:
    ok:
      name: The seat is reserved
      set: {data-seat: {status: reserved}}
    taken:
      name: Somebody else has the seat

flow-charge-card:
  name: Charge the card
  at: app-booking
  send: {connection-booking-payment: [data-card]}
  outcomes:
    ok:
      name: Payment is approved
      set: {data-payment: {status: approved}}
    declined:
      name: Payment is declined
      set: {data-payment: {status: declined}}

flow-release-seat:
  name: Release the seat
  at: app-booking
  update: {connection-booking-seats: [data-seat]}
  outcomes:
    ok:
      name: The seat is free again
      set: {data-seat: {status: free}}
```

```yaml
scenario-book-a-seat:
  name: Book a seat
  feature: feature-seat-booking
  init: {data-seat: {status: free}}
  steps:
    - flow: flow-reserve-seat
      on: {taken: refused}
    - flow: flow-charge-card
      on: {ok: booked, declined: next}
    - flow: flow-release-seat
      on: {ok: refused}
  ends:
    booked:
      name: The seat is booked and paid.
      require: {data-seat: {status: reserved}, data-payment: {status: approved}}
    refused:
      name: The booking is refused, and the seat is as it was.
      unchanged: data-seat

scenario-refuse-without-release:
  name: Book a seat, refusing without the release
  feature: feature-seat-booking
  description: The mistake this recipe guards against.
  init: {data-seat: {status: free}}
  steps:
    - flow: flow-reserve-seat
      on: {taken: refused}
    - flow: flow-charge-card
      on: {ok: booked, declined: refused}
  ends:
    booked:
      name: The seat is booked and paid.
      require: {data-seat: {status: reserved}, data-payment: {status: approved}}
    refused:
      name: The booking is refused, and the seat is as it was.
      unchanged: data-seat
```

## What it must give

```yaml
expect:
  static: []
  scenario-book-a-seat:
    ends: {booked: 1, refused: 2}
    review: []
    issues: [scenario-assumes]
  scenario-refuse-without-release:
    ends: {booked: 1, refused: 2}
    review: []
    issues: [run-changed, scenario-assumes]
```

- **Two ways lead to `refused`** in the first scenario, and the seat is free in both.
- **The second scenario fails `run-changed`:** a declined payment ends the journey with the seat still reserved.

## What it cannot show

- **A thing that had no state at the start.** `unset` cannot be set again, so a step cannot put a thing back to "nothing known". That is why the seat starts as `free`.
