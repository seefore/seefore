# A part the model lacks

A journey passes a part that the model does not hold: a store, a table, a client. A phone app asks the API where to put a photo, uploads it into a bucket, and tells the API. The model has no bucket. Written without that step, the journey looks whole and says less than the truth.

**The way to write it**
- Write no step at the part that is missing, and none after it. A step that comes after leans on what the missing one would have done.
- The result that leads on to the missing part is routed to `review`. The check then counts the journey as unfinished.
- The scenario's `description` says where the journey stops, and which part the model lacks. The check cannot say why a journey ends at `review`.
- Once the part is in the model, the steps that waited are written, the route to `review` gives way to them, and that sentence goes.

```yaml
feature-photos:
  name: Photos

system-photos:
  name: Photo service

app-phone:
  name: Phone app
  in: system-photos
  kind: mobile

app-api:
  name: API
  in: system-photos
  kind: service

connection-phone-api:
  from: app-phone
  to: app-api
  data: data-photo

data-photo:
  name: Photo
  states:
    address: [given, refused]
    record: [saved, rejected]
```

```yaml
flow-ask-for-address:
  name: Ask the API where to put the photo
  at: app-phone
  send: {connection-phone-api: [data-photo]}
  outcomes:
    ok:
      name: The API gives an address
      set: {data-photo: {address: given}}
    refused:
      name: The API gives none
      set: {data-photo: {address: refused}}

flow-tell-the-api:
  name: Tell the API that the photo is up
  at: app-phone
  send: {connection-phone-api: [data-photo]}
  outcomes:
    ok:
      name: The API keeps a record of the photo
      set: {data-photo: {record: saved}}
    rejected:
      name: The API finds no photo at the address
      set: {data-photo: {record: rejected}}
```

```yaml
scenario-upload-a-photo:
  name: Upload a photo
  feature: feature-photos
  description: Stops once the address is given. The model lacks the bucket that the phone app uploads into.
  steps:
    - flow: flow-ask-for-address
      on: {ok: review, refused: no-address}
  ends:
    no-address:
      name: The API gives no address, and nothing is uploaded.
      require: {data-photo: {address: refused}}

scenario-upload-with-the-bucket-left-out:
  name: Upload a photo, with the bucket left out
  feature: feature-photos
  description: What the check cannot notice. The step at the bucket is left out, and the journey goes on as if the photo were there.
  steps:
    - flow: flow-ask-for-address
      on: {refused: no-address}
    - flow: flow-tell-the-api
      on: {ok: uploaded, rejected: not-found}
  ends:
    uploaded:
      name: The API has a record of the photo.
      require: {data-photo: {record: saved}}
    not-found:
      name: The API finds no photo.
      require: {data-photo: {record: rejected}}
    no-address:
      name: The API gives no address, and nothing is uploaded.
      require: {data-photo: {address: refused}}
```

## What it must give

```yaml
expect:
  static: []
  scenario-upload-a-photo:
    ends: {no-address: 1}
    review: [flow-ask-for-address.ok]
    issues: [scenario-incomplete]
  scenario-upload-with-the-bucket-left-out:
    ends: {uploaded: 1, not-found: 1, no-address: 1}
    review: []
    issues: []
```

- **The first scenario is unfinished.** `flow-ask-for-address.ok` ends at `review`. The description names the missing bucket. `seefore check` exits with 1 even though `scenario-incomplete` is informational. While drafting, `seefore check --allow-review` reports the same gap and exits with 0 here.
- **The second raises nothing, and is wrong.** Its name says a photo is uploaded, and no step uploads one. It reads as a whole journey.

## What it cannot show

- **Why a journey stops.** The check says only that nothing is decided there. The `description` says the rest, and no rule reads a description.
- **That a journey was written with a part left out.** The second scenario passes: nothing in a model says what its journeys ought to pass.
- **The journey whole.** With its bucket it is the recipe `the-client-is-an-app.md`.
