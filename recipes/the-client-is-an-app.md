# The client is an app

A person does not write into a bucket: their app does. A page in a browser or an app on a phone is a program of its own, outside the server, and it can call the server twice or put a file straight into a store. Here an employee photographs a receipt; the phone app asks the server where to put it, uploads it to the bucket, and tells the server, which reads it there.

**The way to write it**
- The program in the person's hands is an app of the model, of kind `browser` or `mobile`, in the system it belongs to. Nothing new is needed.
- The person starts the journey on that app: the trigger comes `by` the person, `over` their connection to the app, with what they bring.
- Each call the app makes is a step of its own, at the app, with its results. What it learns from an answer is a fact it sets.
- The upload is a flow of the app with a `create` on the bucket. The server then `read`s it there: the calls carry only the upload's address, never the file.

```yaml
feature-expenses:
  name: Expense receipts

system-expenses:
  name: Expenses

person-employee:
  name: Employee

app-phone:
  name: Phone app
  in: system-expenses
  kind: mobile

app-api:
  name: Expenses API
  in: system-expenses
  kind: service

store-files:
  name: Files
  in: system-expenses
  kind: files

resource-receipts:
  name: Receipt images
  in: store-files
  kind: blob

connection-employee-phone:
  from: person-employee
  to: app-phone
  data: data-receipt

connection-phone-api:
  from: app-phone
  to: app-api
  data: data-upload

connection-phone-receipts:
  from: app-phone
  to: resource-receipts
  access: write
  data: data-receipt

connection-api-receipts:
  from: app-api
  to: resource-receipts
  access: read
  data: data-receipt

data-receipt:
  name: Receipt image
  states: {status: [uploaded, accepted, unreadable]}

data-upload:
  name: Upload address
  description: Where the server lets the app put one image, for a short while.
  states: {status: [granted, refused]}
```

```yaml
flow-ask-where-to-upload:
  name: Ask the server where to upload the image
  at: app-phone
  send: {connection-phone-api: [data-upload]}
  outcomes:
    ok:
      name: The server gives an address
      set: {data-upload: {status: granted}}
    refused:
      name: The server refuses the upload
      set: {data-upload: {status: refused}}
    no-answer:
      name: The server does not answer

flow-upload-receipt:
  name: Upload the image to the bucket
  at: app-phone
  create: {connection-phone-receipts: [data-receipt]}
  outcomes:
    ok:
      name: The image is in the bucket
      when: {data-upload: {status: granted}}
      set: {data-receipt: {status: uploaded}}
    failed:
      name: The bucket does not take the image

flow-say-uploaded:
  name: Tell the server the image is uploaded
  at: app-phone
  send: {connection-phone-api: [data-upload]}
  outcomes:
    ok:
      name: The server takes the news
    no-answer:
      name: The server does not answer

flow-read-receipt:
  name: Read the image from the bucket
  at: app-api
  read: {connection-api-receipts: [data-receipt]}
  outcomes:
    ok:
      name: The receipt can be read
      when: {data-receipt: {status: uploaded}}
      set: {data-receipt: {status: accepted}}
    unreadable:
      name: The image cannot be read
      when: {data-receipt: {status: uploaded}}
      set: {data-receipt: {status: unreadable}}
```

```yaml
scenario-hand-in-a-receipt:
  name: Hand in a receipt from the phone
  feature: feature-expenses
  trigger:
    name: The employee photographs a receipt in the app
    by: person-employee
    over: connection-employee-phone
    data: data-receipt
  steps:
    - flow: flow-ask-where-to-upload
      on: {refused: not-uploaded, no-answer: retry, exhausted: not-uploaded}
    - flow: flow-upload-receipt
      on: {failed: retry, exhausted: not-uploaded}
    - flow: flow-say-uploaded
      on: {no-answer: retry, exhausted: untold}
    - flow: flow-read-receipt
      on: {ok: accepted, unreadable: unreadable}
  ends:
    accepted:
      name: The server has read the receipt from the bucket.
      require: {data-receipt: {status: accepted}}
    unreadable:
      name: The server found the image in the bucket and could not read it.
      require: {data-receipt: {status: unreadable}}
    not-uploaded:
      name: The image is not in the bucket.
      require: {data-receipt: {status: unset}}
    untold:
      name: The image is in the bucket, and the server has not been told.
      require: {data-receipt: {status: uploaded}}
```

## What it must give

```yaml
expect:
  static: []
  scenario-hand-in-a-receipt:
    ends: {accepted: 1, unreadable: 1, not-uploaded: 3, untold: 1}
    review: []
    issues: []
```

- **Nothing in it is new.** The phone app is a part as the server is, and its calls and its upload are walked as any.
- **The server finds the image in the bucket.** The trigger brings it to the phone, the upload puts it in the bucket, and the server reads it there. Take the upload out, and the check says `run-absent` at the read: the image is on the phone, not in the bucket.
- **Where the tries run out,** the journey ends at `not-uploaded`, as it does where the server refuses, or, once the image is in the bucket, at `untold`: a file nobody reads.
- **A flow at the person with that `create` is refused:** `flow-verb`. Someone outside acts only by a `send`.

## What it cannot show

- **That the app is in the person's hands.** The model takes the app's flows at their word, as it takes those of the server. A changed app may skip what the real one checks; what the server must check again is a step of its own, as the read here.
- **Many copies of the app.** One app stands for every phone it runs on.
- **That the address runs out.** There is no time. A result for it on the upload, as in `a-thing-that-expires`, says what follows.
- **The server told before the upload ends.** The steps are in order. A phone that calls too early is another order of steps, and another scenario.
