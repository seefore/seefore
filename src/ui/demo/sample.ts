// The component gallery uses examples/city-rides, a made-up
// ride app, as its files are on disk when the demo is built, with a short overlay laid over it:
// files added, files replaced whole and files left out. The example has no fault, so the overlay
// puts some in on purpose, so that every part has every state to show. The example gives an
// outside system, an app with components, a store with tables, scenarios with forks, retries and
// three endings, rules that hold, three starts the check tells for information, and an open change
// with its review. The overlay gives a journey that ends with the card still held, so that a rule
// is broken (an error); a flow no scenario names (a warning); a store no connection names
// (information); a second open change, a small one, with its review; and the review of the fuller
// change answered, so that its points stand in each status. The fuller change rewrites the steps
// of the scenario that breaks the rule, so the model as it would be holds the rule again.
// test/demo.test.ts holds what the check says of it.
import type { ModelAnswer } from '../../model/answer.ts';
import { readModel } from '../../model/read.ts';
import type { SourceFile } from '../../model/read.ts';
import { exampleFiles } from '../example.ts';

const EXAMPLE_FILES = exampleFiles(import.meta.glob<string>('./**/*.yaml', { base: '../../../examples/city-rides', query: '?raw', import: 'default', eager: true }));

/** Read City Rides with the gallery's sample changes. */
export const answerOf = (files: readonly SourceFile[]): ModelAnswer => ({ ...readModel(files), folder: 'city-rides' });

/** Files the example does not have. */
const ADDED: Record<string, string> = {
  // A flow no scenario names, so that the check warns of it. Its name is the longest of the sample.
  'flows/flow-refund-no-show.yaml': `
name: Give the fare back to a rider whose driver did not come within ten minutes of taking the ride
at: app-billing
send: {connection-billing-payment: [data-card]}
`,
  // A store no connection names, so that the check tells it for information. The small change names it.
  'stores/store-sessions.yaml': `
name: Session cache
in: system-rides
kind: kv
technology: tech-redis
description: Meant for the sessions of signed-in riders and drivers; nothing uses it yet.
`,
  // A second open change, a small one: it adds a connection, which has no name, and writes the
  // description of that store anew.
  'changes/change-cache-sessions.yaml': `
name: Keep sessions in the cache
prompt: Riders and drivers are signed out whenever the Ride API restarts. Keep their sessions in the session cache, so that they outlive a restart.
given:
  - A session may be lost when the cache restarts; the rider or the driver then signs in again.
assumed:
  - The Ride API alone reads and writes the session cache.
  - A session lasts 30 days; a longer one would change the size of the cache.
add:
  connections/connection-api-sessions:
    from: app-api
    to: store-sessions
    access: read-write
base:
  stores/store-sessions:
    description: "cb2d0e88"
update:
  stores/store-sessions:
    description: The sessions of signed-in riders and drivers, kept for 30 days and lost on a restart.
`,
  // Its review: one block open, and one note fixed.
  'reviews/review-cache-sessions.yaml': `
read: "d0b747c8"
points:
  no-limit:
    name: Nothing says what happens when the session cache is full.
    severity: block
    about:
      - stores/store-sessions
      - need
    finding: A kv store drops keys when it is full. A rider whose session is dropped is signed out while asking for a ride, and the change gives \`store-sessions\` no size.
    recommendation: Say how large the cache is, or what the Ride API does when a session is missing.
  lost-on-restart:
    name: A restart of the session cache signs every rider and driver out.
    severity: note
    about:
      - connections/connection-api-sessions
    finding: Sessions live only in the cache, so a restart of it signs out everyone at once.
    status: fixed
    comments:
      - by: author
        say: "A line of \`given\` now says that the rider or the driver signs in again."
`,
};

/** Files of the example, each replaced whole. */
const REPLACED: Record<string, string> = {
  // Cancel a ride: once the tries to release the hold have had no answer, the cancel stops there,
  // where the example leaves the release to a later try. That journey ends with the ride
  // cancelled and the card still held, and breaks the rule rule-no-hold-left. The open change
  // rewrites these steps, and leaves the release to a later try, so the model as it would be
  // holds the rule. Its saved marks let the demo show exactly which edits it would overwrite.
  'scenarios/scenario-cancel-a-ride.yaml': `
name: Cancel a ride
description: A rider can cancel until the ride starts. Cancelling frees the driver. If the Payment service never answers the request to release the hold, the scenario stops there. Otherwise the Notifier asks the Push service to send the driver a message.
feature: feature-cancel-a-ride
trigger:
  name: A rider cancels the ride
  by: person-rider
  over: connection-rider-phone
  data: data-ride
init:
  - data-ride:
      status: matched
    data-hold:
      status: held
    data-driver:
      status: busy
  - data-ride:
      status: started
    data-hold:
      status: held
    data-driver:
      status: busy
steps:
  - flow-ask-cancel
  - flow: flow-cancel-ride
    on:
      started: too-late
  - flow-ask-free-driver
  - flow-free-driver
  - flow-ask-release
  - flow-find-hold
  - flow: flow-release-hold
    on:
      expired: next
      no-answer: retry
      exhausted: hold-left
  - flow-update-hold
  - flow-return-hold
  - flow-queue-event
  - flow-take-event
  - flow: flow-push-message
    id: tell-driver
    on:
      ok: cancelled
      no-answer: retry
      exhausted: untold
ends:
  cancelled:
    name: The ride is cancelled and the driver is free. Billing released the hold or found it expired. The Push service accepted the message for the driver.
    require:
      data-ride:
        status: cancelled
      data-driver:
        status: free
      data-hold:
        status:
          - released
          - expired
      data-event:
        status: sent
  too-late:
    name: The ride has already started, so nothing is cancelled.
    unchanged:
      - data-ride
      - data-hold
      - data-driver
  untold:
    name: The ride is cancelled and the driver is free. The Push service did not confirm the message for the driver.
    require:
      data-ride:
        status: cancelled
      data-driver:
        status: free
      data-event:
        status: queued
  hold-left:
    name: The ride is cancelled. Billing still shows the fare as held.
    require:
      data-ride:
        status: cancelled
      data-hold:
        status: held
`,
  // The review of the fuller change: the example's ten points, six of them answered, so that one
  // stands in each status, with the comments each needs. Two blocks and two notes are still open.
  'reviews/review-late-cancel-fee.yaml': `
read: "889a437d"
summary: "A late cancellation can leave the driver unpaid, and Billing keeps no separate fee outcome."
points:
  fee-never-reaches-driver:
    name: "Nothing takes the fee to the driver, though the need asks for it."
    severity: block
    about:
      - "need"
      - "scenarios/scenario-cancel-a-ride#cancelled-with-fee"
      - "flows/flow-charge-fee#ok"
    finding: "The need says \\"pay it to the driver\\", and \`given\` says the whole fee goes to the driver. \`flow-charge-fee\` takes the fee from the rider's hold and stops there. No flow, connection or Data moves the fee, or a claim to it, to the driver, and the ending \`cancelled-with-fee\` asks only that the fee is charged. The rider pays, and the driver still gets nothing."
    recommendation: "Show where the driver receives the fee or where it remains owed. If another system pays the driver, show the handoff to that system."
  rider-not-told-of-fee:
    name: "The rider is charged a fee with no word before the cancel and none after."
    severity: question
    about:
      - "scenarios/scenario-cancel-a-ride#cancelled-with-fee"
      - "scenarios/scenario-cancel-a-ride#tell-driver-of-fee"
      - "need"
    finding: "No step warns the rider of a fee before \`flow-ask-cancel\`. The messages after it, \`tell-driver\`, \`tell-driver-of-fee\` and \`tell-driver-fee-later\`, are all for the driver. In \`scenario-finish-and-pay\`, the Notifier submits a receipt for the rider to the Push service after a confirmed charge. The change removes the promise of a free cancel without saying where the rider agrees to a fee from the hold."
    recommendation: "Must the rider be told of the fee, and be able to keep the ride, before a late cancel goes through? Do they agree to it before a driver takes the ride? Should the Notifier also send a receipt for the fee to the Push service?"
    status: reopened
    comments:
      - by: author
        say: "The step \`tell-driver-of-fee\` sends a message after a late cancel."
      - by: reviewer
        say: "That message goes to the driver. The rider is still told nothing, before the cancel or after it."
  fee-kept-in-no-store:
    name: "No store keeps the fee, and a hold charged for a fee looks like one charged for a fare."
    severity: block
    about:
      - "data/data-fee"
      - "flows/flow-update-hold"
      - "resources/resource-holds"
    finding: "\`data-fee\` travels over \`connection-api-billing\` alone, between two services. No connection to a store carries it: \`flow-update-hold\` saves \`data-hold\` alone to \`resource-holds\`. After a late cancel the one trace is a hold that is \`charged\`, or \`charge-due\` for a later try, as after a fare. A rider who disputes the charge, and whoever pays the driver, find nothing that says it was a fee, or for which ride."
    recommendation: "The fee's outcome for each ride, charged or refused, is kept in a named store by a named part, and a hold charged for a fee can be told from one charged for a fare."
  declined-fee-is-lost:
    name: "A declined fee leaves the driver unpaid and looks like a free cancel in the message."
    severity: question
    about:
      - "flows/flow-charge-fee#declined"
      - "scenarios/scenario-cancel-a-ride#cancelled"
      - "need"
    finding: "\`assumed\` says that a fee the card declines is lost, and the cancel goes on free. \`flow-charge-fee#declined\` sets the fee \`refused\`, the journey goes on to release the whole hold, and it ends at \`cancelled\`, \\"cancelled with no fee\\", which takes a fee \`waived\` or \`refused\` alike. \`given\` says the whole fee goes to the driver. The driver gets nothing. Both paths use \`tell-driver\`, with no sign in the event of a declined fee."
    recommendation: "When the card declines the fee, does the driver still get it, and who carries the loss? And is the driver told that a fee was due and not paid?"
    status: settled
    comments:
      - by: author
        say: "Collecting a declined fee would cost more than it brings."
      - by: person
        say: "A declined fee is lost, and the driver gets nothing for it."
  fee-larger-than-hold:
    name: "Nothing says what happens when the fixed fee is more than the fare held on the card."
    severity: question
    about:
      - "flows/flow-charge-fee"
      - "data/data-hold"
      - "need"
    finding: "\`given\` says the fee is fixed and the same in every city. \`data-hold\` is the fare of one ride, so its size differs from ride to ride. The fee is taken from the hold alone, and \`flow-charge-fee\` has no outcome for a hold smaller than the fee. For a short ride the fare may be less than the fee, and no line of the need, of \`given\` or of \`assumed\` says what the rider then pays and what the driver gets."
    recommendation: "May the fee ever be more than the fare held on the card, and if so, what does the rider pay?"
    status: declined
    comments:
      - by: author
        say: "The fee is less than the least fare a ride can have, so the hold always covers it."
  clock-of-the-two-minutes:
    name: "The change takes the server's clock for the two minutes, and the ride keeps no time of the take."
    severity: block
    about:
      - "flows/flow-check-late#late"
      - "data/data-ride"
      - "need"
    finding: "\`assumed\` says the Ride API tells a late cancel by the time the ride was matched, kept in its row. \`flow-check-late\` runs at \`app-api\` after the cancel has arrived, so the two minutes end when the server gets the request, and a rider who cancels at 1:58 on a slow line pays. \`given\` says only \\"within two minutes of a driver taking the ride\\". \`data-ride\` names no time of the take, and the change adds none."
    recommendation: "Identify the clock used to check the two minutes and where the ride records the time a driver took it."
    status: closed
    comments:
      - by: author
        say: "\`assumed\` says that the Ride API tells a late cancel by the time the ride was matched, kept in its row."
      - by: reviewer
        say: "Verified the server uses the match time stored with the ride."
  part-of-a-hold-unconfirmed:
    name: "No record says that the Payment service can take part of a hold and free the rest."
    severity: block
    about:
      - "flows/flow-charge-fee#ok"
      - "systems/system-payment"
      - "connections/connection-billing-payment"
    finding: "\`assumed\` says the fee is taken from the hold and the Payment service frees the rest. \`flow-charge-fee\` adds that the charge carries the number of the ride, so the fee is taken once however often it is asked. \`system-payment\` is outside, and is described only as holding and charging a card. If it cannot do either, the rest of the hold stays on the rider's card, or the try after no answer takes the fee twice."
    recommendation: "Whoever holds the contract with the Payment service confirms that it takes part of a hold, frees the rest, and takes a repeated charge once; or the change stops leaning on it."
    status: fixed
    comments:
      - by: author
        say: "The Payment service contract confirms partial charges, release of the balance and one charge per number."
  driver-message-has-no-fee:
    name: "The message for the driver about the fee comes from an event that carries no fee."
    severity: note
    about:
      - "scenarios/scenario-cancel-a-ride#tell-driver-of-fee"
      - "flows/flow-queue-event"
    finding: "The step \`tell-driver-of-fee\` sends the event that \`flow-queue-event\` put on the queue at \`app-api\`. That flow and \`connection-api-events\` carry \`data-event\`, \`data-ride\` and \`data-hold\`, not \`data-fee\`, and \`flow-return-hold\` brings only the hold back to \`app-api\`. The one sign of a fee in the message is a hold that is \`charged\`, as after a fare."
    recommendation: "The event carries the fee's outcome, and the part that queues it learns that outcome."
  free-window-in-no-context:
    name: "With the line of context gone, the free two minutes stand in no record of context."
    severity: note
    about:
      - "need"
      - "flows/flow-check-late#ok"
    finding: "The change removes \`context-free-cancel\`, whose own reason says that it yields once drivers lose too much to late cancels. \`given\` keeps part of it: a rider who cancels within two minutes still pays nothing. That promise, its two minutes and its reason now live in the names of the outcomes of \`flow-check-late\` alone."
    recommendation: "The free two minutes and their reason stand in a line of context."
    status: declined
    comments:
      - by: author
        say: "The person already specified the free two minutes in \`given\`."
  payment-connection-unnamed-fee:
    name: "The charge of the fee sends more to the Payment service than its connection names."
    severity: note
    about:
      - "flows/flow-charge-fee"
      - "connections/connection-billing-payment"
    finding: "\`flow-charge-fee\` goes over \`connection-billing-payment\` to the outside Payment service with \`data-card\`. Its description says the charge carries the number of the ride, and it must carry the amount of the fee. The change adds \`data-fee\` to \`connection-api-billing\`, and leaves \`connection-billing-payment\` as it was. The model says that less leaves City rides than does."
    recommendation: "The data of \`flow-charge-fee\` and of \`connection-billing-payment\` name what of the fee and of the ride goes to the Payment service."
`,
};

/** Files of the example that the sample leaves out: none. */
const LEFT_OUT: readonly string[] = [];

const there = (path: string): boolean => EXAMPLE_FILES.some((file) => file.path === path);
// The overlay is held to the example as it is: what it adds is not there, what it replaces or leaves out is.
for (const path of Object.keys(ADDED)) if (there(path)) throw new Error(`The example has ${path} now: replace it, or add a file of another name.`);
for (const path of [...Object.keys(REPLACED), ...LEFT_OUT]) if (!there(path)) throw new Error(`The example has no ${path} now.`);

/** A file of the overlay as a model folder holds it: its text without the line break it opens with here. */
const fileOf = (path: string, text: string): SourceFile => ({ path, text: text.replace(/^\n/, '') });

/** The files of the sample model, as a model folder holds them, in the order of their paths. */
export const SAMPLE_FILES: readonly SourceFile[] = [
  ...EXAMPLE_FILES.filter((file) => !LEFT_OUT.includes(file.path)).map((file) => (REPLACED[file.path] !== undefined ? fileOf(file.path, REPLACED[file.path]) : file)),
  ...Object.entries(ADDED).map(([path, text]) => fileOf(path, text)),
].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

/** What the page would get from `/api/model` for the sample model, read here in the browser. */
export const SAMPLE: ModelAnswer = answerOf(SAMPLE_FILES);
