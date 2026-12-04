# Only one app reaches the database

People must reach the orders only through the API, and inside the API only through its check. Nothing else may write the database. These are rules about the picture itself: no flow and no scenario is needed.

**The way to write it**
- A rule of ways with `through` says what every way must pass. A picked thing counts with everything in it, so "through the API" is met by a way that passes one of its components.
- A rule of shape says who may hold a connection of a kind: each connection that writes into the database starts inside the API.
- A way never goes sideways. A connection to one component does not go on along the connections of the component beside it, so the model must draw the step between them.

```yaml
system-shop:
  name: Shop

person-shopper:
  name: Shopper

app-web:
  name: Web shop
  in: system-shop
  kind: browser

app-api:
  name: API
  in: system-shop
  kind: service

component-auth:
  name: Check of the session
  in: app-api

component-orders:
  name: Orders
  in: app-api

store-db:
  name: Shop database
  in: system-shop
  kind: database

resource-orders:
  name: Orders
  in: store-db
  kind: table

connection-shopper-web:
  from: person-shopper
  to: app-web
  name: Uses the shop

connection-web-auth:
  from: app-web
  to: component-auth
  name: Calls the API

connection-auth-orders:
  from: component-auth
  to: component-orders
  name: Passes a checked request on

connection-orders-table:
  from: component-orders
  to: resource-orders
  access: read-write
  name: Keeps the orders

connection-web-orders:
  from: app-web
  to: component-orders
  name: Loads the list of orders
  description: A shortcut past the check. The second rule finds it.
```

```yaml
rule-people-reach-the-database-through-the-api:
  kind: way
  name: People reach the database only through the API
  from: {kind: people}
  to: store-db
  through: app-api

rule-people-reach-the-database-through-the-check:
  kind: way
  name: People reach the database only through the check of the session
  from: {kind: people}
  to: store-db
  through: component-auth

rule-only-the-api-writes-the-database:
  kind: shape
  name: Only the API writes into the database
  each: {to: {within: store-db}, access: [write, read-write]}
  must: {from: {within: app-api}}
```

## What it must give

```yaml
expect:
  static: []
  rule-people-reach-the-database-through-the-api: holds
  rule-people-reach-the-database-through-the-check: "broken: person-shopper -> resource-orders"
  rule-only-the-api-writes-the-database: holds
```

- **The first rule holds,** though no connection ends at the API itself: both ways pass one of its components, and that counts as passing the API. The way ends at the table, and that counts as reaching the database.
- **The second rule is broken by the shortcut.** The web shop reaches the orders component without the check. To let it stand for now, the rule lists `debt: connection-web-orders`; it then holds, with one connection in debt.
- **The third rule holds.** The one connection that writes into the database starts at a component of the API.

## What it cannot show

- **What the code does.** A rule of ways reads the connections that are drawn. A call that nobody drew is not seen.
- **Which request takes the shortcut.** The rule names the two ends of the way, not the journey. A scenario would say which.
