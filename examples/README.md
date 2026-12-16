# Example models

## Studio Pro

The [live demo](https://seefore.dev/demo/) and `npm run dev` open [Studio Pro](studio-pro/).
From the repository root, run `npm ci` before starting the development server for the first time.
Open **Features** → **Upgrade to Pro** → [**The same Pay request arrives twice**](studio-pro/scenarios/scenario-pay-twice.yaml)
to follow a single $49 payment through two deliveries of the same request.

## City Rides

`city-rides/` is a whole model of a made-up ride app: a rider asks for a ride on a phone, a driver
takes it, and the card is held and then charged. It is here to be checked and opened, and to be
read as an example of the format.

    seefore check --workdir=examples/city-rides      # says what it holds, and that nothing is wrong with it
    seefore --server --workdir=examples/city-rides   # the page, at http://127.0.0.1:4400

What to look at on the page:

- **Architecture:** a rider and a driver, each with an app on a phone; a ride API, a matching
  service with two components, a billing service, and a notifier that reads a queue; a database, a
  cache and the queue; and three outside services, for payment, maps and push messages.
- **Features:** four scenarios to follow result by result. "Ask for a ride" can end with no driver
  in three ways, and each of them releases the hold on the card, finds it expired, or leaves the
  release to a later try. The others start a ride, cancel one, and finish one and pay. Each step
  that is tried again says where the journey goes once the tries are used up.
- **Rules:** four rules of the team, of four kinds, which hold. One says that no journey may end
  with the card still held and no ride, unless a later try is to charge or release it; another
  that the card never reaches the driver's app.
- **Changes:** one open change, "Charge a fee when a rider cancels late". Its page shows what it
  writes and the scenario of cancelling as it would be. Its review was written by the four readers
  of the skill `review`: ten points, seven of which block it, and none is answered yet.

The check tells three things for information: three of the scenarios start in the middle of a
ride's life, from facts they assume.

A test, `test/example.test.ts`, holds what the check says of the example, and that nothing in it
stands alone.

## Ask for a ride

In **Overview**, the 25 steps of **Ask for a ride** fit into five stages. Price the ride,
hold the fare and save the ride, then find a driver. If a driver accepts, you go straight
to **Send the update**. If no driver takes the ride, **Cancel an unmatched ride** lets you
see what happens when the hold is released, has expired or needs another try.

## Walk a journey in four stages

Open **Finish the ride and pay** and switch to **Overview**. Choose **Start**, then follow
one possible journey through the four stages in
[`scenario-finish-and-pay.yaml`](city-rides/scenarios/scenario-finish-and-pay.yaml).

1. **Finish the ride** — Choose **The ride is finished**.
2. **Collect the fare** — Choose **No answer from the Payment service**. Billing runs out of
   tries and saves the decision to charge later.
3. **Free the driver** — Confirm that the driver is free again.
4. **Send the update** — Choose the result where the Push service accepts the message.
   Delivery to the phone remains unconfirmed.

Select **Send the update** again and try the result where the Push service gives no answer.
The earlier payment choices stay in place. **Undo** brings back the previous position.

**Full** shows the individual steps, including retries. **Overview** groups them by stage.
Switch views at any point. The browser address keeps your choices and position.
Scenarios without stages work the same in both views.
