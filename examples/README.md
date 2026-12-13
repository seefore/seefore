# The example model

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

## Share a journey

Open **Finish the ride and pay**. In **Overview**, choose the example where the Payment service
gives no answer and the Push service accepts the message. Billing leaves the charge for later.
The driver is free. Delivery to the phone is still unknown.

To group this journey, use a reader whose `seefore guide scenarios` shows `stage`. The published
0.3.0 reader rejects headings, so the example on disk keeps plain steps. In a copy of
[`scenario-finish-and-pay.yaml`](city-rides/scenarios/scenario-finish-and-pay.yaml), insert these
lines at the same indentation as the other items in `steps`.

| Insert | Immediately before |
| --- | --- |
| `- stage: Finish the ride` | `- flow-ask-finish` |
| `- stage: Collect the fare` | `- flow-ask-charge` |
| `- stage: Free the driver` | `- flow-ask-free-driver` |
| `- stage: Send the update` | `- flow-queue-event` |

Open **Collect the fare** to see the unanswered attempt, exhaustion, the decision in step 6
and the save in step 7. Select an operation to open **Full** at that exact occurrence.
**Copy Overview link** shares that position and all the chosen results. Expanding a stage
only changes what you see.

Under **Send the update**, choose the alternative where the Push service gives no answer.
The earlier payment choices stay in place. **Undo** brings back the original journey.
Saved examples cover only some possible paths. **Explore in Full** lets you try other results.
