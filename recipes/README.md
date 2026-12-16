# Recipes

How to write a common situation with the records of `spec/`. A recipe adds no rule and no key: it only shows a way of writing.

Each recipe is one file with four parts:
1. **The problem**, in a sentence or two.
2. **The records**, as YAML keyed by id. They are a whole small model.
3. **What it must give**: an `expect` block. For each scenario: `ends`, how many different journeys reach each ending (different in their last result or in the facts at the end); `review`, the results that end at `review`; and `issues`, the checks raised, where a rule that the scenario breaks stands as `rules/<its id>`. For each rule: its state, and what breaks it. `static` holds the problems of the records themselves.
4. **What it cannot show.**

In recipe tests, `static` lists distinct record errors and warnings. It excludes information, walk findings and judged rules. Scenario `issues` includes the walk IDs selected by the test and broken `rules/<id>`. The informational `part-alone` in `only-one-part-may-change-a-fact` and `ending-asks-nothing` in `hold-across-an-outside-call` belong to neither list.

A recipe is run: its records are read as a model, walked as `02-run.md` says, and compared with its `expect` block. The test `test/recipes.test.ts` does it for every recipe: `npm test` runs it. A recipe whose `expect` no longer matches is wrong, or the spec has changed.

Match each claim in an ending to a `require`, an `unchanged` comparison or a rule that judges that path. A fact can be set even when an operation failed. For a claim about a send, write or read, check the actor, verb, connection, payload and chosen result too.

Some recipes hold a second scenario that makes the mistake the recipe guards against. Its `description` says so, and `expect` shows what catches it. Where the mistake is an ending that checks too little, that ending's sentence claims no more than it checks.

| Recipe | Shows |
| :--- | :--- |
| [a-lookup-that-finds-nothing.md](a-lookup-that-finds-nothing.md) | Distinguish an empty result, a timeout and an earlier answer after a failed refresh |
| [follow-a-download.md](follow-a-download.md) | Explicit requests, replies and a download that can break before the client saves it |
| [start-three-then-wait.md](start-three-then-wait.md) | Work that is started side by side and joined, and what is undone when part of it fails |
| [work-that-nobody-waits-for.md](work-that-nobody-waits-for.md) | Work that is started and not waited for, and what may lean on it |
| [hold-across-an-outside-call.md](hold-across-an-outside-call.md) | A thing that is locked while an outside system is asked, and never left locked |
| [a-lost-reply.md](a-lost-reply.md) | Trying again, and finding out what the first try did |
| [work-done-and-the-answer-lost.md](work-done-and-the-answer-lost.md) | A lost reply after a card charge or a file upload, and what remains after cleanup |
| [a-retry-that-runs-out.md](a-retry-that-runs-out.md) | Trying the same call again within one run and handling exhaustion |
| [a-job-that-runs-again-later.md](a-job-that-runs-again-later.md) | A worker saves a job for a later run or records it for a person on the last try |
| [a-rollback-that-two-journeys-run.md](a-rollback-that-two-journeys-run.md) | Steps that two journeys share, written once and entered from each |
| [a-thing-that-expires.md](a-thing-that-expires.md) | A thing that an outside system lets go by itself, found out when it is next used |
| [a-crash-after-taking-a-job.md](a-crash-after-taking-a-job.md) | A worker that fails between taking a job and doing it, and a queue that keeps the job until the work is done |
| [a-fork-by-kind.md](a-fork-by-kind.md) | Two ways through a journey that meet again, and a journey that holds both kinds |
| [save-together-deliver-later.md](save-together-deliver-later.md) | Two things saved at once, and a delivery that follows |
| [many-of-one-kind.md](many-of-one-kind.md) | Several items handled alike, and "some worked, one failed" |
| [two-roles-of-one-kind.md](two-roles-of-one-kind.md) | Two things of one kind in one step, each with a Data of its own |
| [a-batch-tried-again-whole.md](a-batch-tried-again-whole.md) | One item followed among many, and a task that posts again to what had already taken it |
| [one-against-another.md](one-against-another.md) | A race for a voucher, a refused update and what a fresh read can confirm |
| [starting-in-the-middle.md](starting-in-the-middle.md) | A journey that begins from what an earlier one left |
| [a-setting-that-switches-a-feature.md](a-setting-that-switches-a-feature.md) | A journey walked with a setting on and with it off |
| [refused-and-nothing-changed.md](refused-and-nothing-changed.md) | A refusal that puts back what was begun |
| [telling-the-caller.md](telling-the-caller.md) | A part that uses what another part found out |
| [only-one-part-may-change-a-fact.md](only-one-part-may-change-a-fact.md) | A fact that belongs to one part or one table |
| [an-answer-that-comes-later.md](an-answer-that-comes-later.md) | A call answered with "not yet", and the second call that fetches the result |
| [two-tables-changed-together.md](two-tables-changed-together.md) | One transaction that writes two tables, and a reader that must look in the right one |
| [a-store-and-its-cache.md](a-store-and-its-cache.md) | Two stores written one after the other, and the half that nobody handles |
| [one-module-in-two-apps.md](one-module-in-two-apps.md) | A flow at a component that two apps hold, with the app named on each step |
| [one-boundary-in-two-apps.md](one-boundary-in-two-apps.md) | Check callers in each app's group, who records the answer and an optional gate for the whole system |
| [work-handed-over-through-a-store.md](work-handed-over-through-a-store.md) | One app saves a piece of work, and another picks it up from the store |
| [only-one-app-reaches-the-database.md](only-one-app-reaches-the-database.md) | Rules about the picture alone: what every way must pass, and who may write where |
| [a-code-sent-back.md](a-code-sent-back.md) | A journey that waits for a person to act, who may never come back |
| [a-change-on-their-side.md](a-change-on-their-side.md) | An outside system that changes a thing on its side and calls back, and the shop that asks it when the call back is lost |
| [the-client-is-an-app.md](the-client-is-an-app.md) | A page or a phone app that calls the server and uploads straight into a store |
| [a-part-the-model-lacks.md](a-part-the-model-lacks.md) | A journey that passes a part the model does not hold, stopped there and told as unfinished |

## Said to be impossible, and how it is said

Much of what looks like a lack of the format is a way of writing that was not found. Each of these was reported as impossible by a capable writer with the guides at hand, and each can be written:

| Said to be impossible | How it is said | Recipe |
| :--- | :--- | :--- |
| A task is acknowledged only after the work | A `read` to take it, and a `delete` at the end | [a-crash-after-taking-a-job.md](a-crash-after-taking-a-job.md) |
| A client that uploads and calls again | The client is an app, and each call a step | [the-client-is-an-app.md](the-client-is-an-app.md) |
| State kept in the server's memory | A store inside the app | |
| A branch that depends on a setting | A starting case for each value of the setting | [a-setting-that-switches-a-feature.md](a-setting-that-switches-a-feature.md) |
| A row that wants any combination of copies | A list of starting cases | [starting-in-the-middle.md](starting-in-the-middle.md) |
| A row marked as deleted, not removed | An `update` that sets a tag | |
| A task left hanging at a declared ending | A rule of end can catch it. Check paths at `review` separately. | [hold-across-an-outside-call.md](hold-across-an-outside-call.md) |
| A race between two writers | Follow one writer. Separate the refusal from what a fresh read shows. | [one-against-another.md](one-against-another.md) |
| A batch that partly succeeds | Choose a group fact, one item, two roles or competing items. | [many-of-one-kind.md](many-of-one-kind.md) |
| Compensation that can fail | Give the rollback its own outcomes and check what remains. | [a-rollback-that-two-journeys-run.md](a-rollback-that-two-journeys-run.md) |
| An outside actor may never answer | Give the outside send a `never` result and route it. | [a-code-sent-back.md](a-code-sent-back.md) |
| Each status of a payment provider | One result for each status | [a-change-on-their-side.md](a-change-on-their-side.md) |
| The far part did the work, and its answer was lost | A result of its own, which sets what the far part did and not what the caller knows | [work-done-and-the-answer-lost.md](work-done-and-the-answer-lost.md) |
| A store and its cache, written in one request | Two flows, and an ending for the half that nobody handles | [a-store-and-its-cache.md](a-store-and-its-cache.md) |
| A journey that passes a part the model does not hold | That is a lack of the model, not of the format. The journey stops before that part at `review`, and its description names the part, until the part is added. | [a-part-the-model-lacks.md](a-part-the-model-lacks.md) |

## What seefore leaves out

### The orders of steps

**seefore never walks interleavings.** A journey is walked step after step, in the order written: not in the orders in which steps that are started together may end, and not two journeys at once.

- **A scenario is a business journey.** It says what happens, where data goes, how a failure is handled, and whether the rules of the team hold.
- **How an app runs its steps is the app's choice.** One app may run them in a row and another side by side, and both fulfil the same scenario. So a scenario is written to be true of both.
- **One thing differs for a customer:** what may already have happened when a step fails. That can be written, and it is the question to ask.

| The case | Written as | Recipe |
| :--- | :--- | :--- |
| Steps started together, none with an effect: reads and checks | In a row, in any order | |
| Steps started together, where one has an effect | In a row. Ask of each: when this step fails, may the others already have happened? Yes, or not sure: its failure goes to `next`. No, and it is meant: a failure ends the journey, and a rule of state says the order. | [start-three-then-wait.md](start-three-then-wait.md) |
| One act that nobody waits for | A step in the row, with a result that sets nothing and goes on | [work-that-nobody-waits-for.md](work-that-nobody-waits-for.md) |
| Work that goes on after the answer | Its steps follow the request's in the same scenario. Two other ways, and when to take them, are in the recipe above. | [work-handed-over-through-a-store.md](work-handed-over-through-a-store.md), [save-together-deliver-later.md](save-together-deliver-later.md) |
| An ask that is answered "not yet" while a worker works | The ask, the worker's steps, the ask again | [an-answer-that-comes-later.md](an-answer-that-comes-later.md) |
| One journey twice at once | The other one is a result of the step, as `taken` | [one-against-another.md](one-against-another.md) |

What stays unsaid:

- **The order between two steps.** The walk always takes A before B. What leans on A having worked shows on the journey where A fails: a rule of state breaks there, and a Data that A brought is absent. What leans only on A having come first, whatever its result, does not show. An order that matters is another scenario.
- **A change between two tries of a step.** A try finds what the try before it found.
- **That steps run side by side.** A reader sees steps in a row.
- **Races between threads.** They are the app's.

### Items of one kind

**A journey holds one of each Data.** A Data has no items, and no rule says "every" or "at least one".

- **"Which one" and "how many" are names and numbers.** seefore says neither on purpose, as it counts no tries and keeps no clock.
- **What a rule says of several things of one kind is nearly always one of four things,** and each can be written.
- **Following one item is enough.** The items are handled alike, so what holds for the one that is followed holds for each, and the walk grows by nothing.

| The case | Written as | Recipe |
| :--- | :--- | :--- |
| Several things of one kind, and the rule is about all of them together | One fact with the tags `all`, `partly`, `none`, on the thing that collects them | [many-of-one-kind.md](many-of-one-kind.md) |
| The rule is about each one of them, as "an endpoint takes a message once" | One item is followed, with a place and a fact of its own. The others are one place and one fact. A rule of place at the followed one sees what reaches it twice; a rule of state does not. | [a-batch-tried-again-whole.md](a-batch-tried-again-whole.md) |
| Two of a kind that differ | A Data for each role | [two-roles-of-one-kind.md](two-roles-of-one-kind.md) |
| One against another of its kind | The other one is a result of the step | [one-against-another.md](one-against-another.md) |
| Things of two kinds, and a journey has one of them | A fact for the kind, and a step for each way under `when` | [a-fork-by-kind.md](a-fork-by-kind.md) |
| Things of two kinds in one journey | A group of facts for each kind on the one Data, and each step under `when` its own group | [a-fork-by-kind.md](a-fork-by-kind.md) |

What stays unsaid:

- **Which item failed,** and how many there are.
- **That `partly` follows from the items.** A flow sets it; the walk does not work it out from two items.
- **The tie between a group fact and an item that is followed beside it.** It is the author's, and an ending's `require` holds it.
- **A second post to one of the others.** A rule looks at the followed item alone.
- **A third thing of the kind** that turns up while the journey runs.

### Time, numbers and what a part knows

**A journey has no clock, no number and one value of each fact.** Model exhaustion or a later run explicitly. Give the caller a separate fact for what it learned.

| The case | Written as | Recipe |
| :--- | :--- | :--- |
| A thing that ends by itself after a while | A state such as `expired`, and a result for it on the step that next uses the thing | [a-thing-that-expires.md](a-thing-that-expires.md) |
| Another attempt | Use `retry` and `exhausted` for one step. If a worker saves the job and exits, a fresh scenario claims it on a later run. | [a-retry-that-runs-out.md](a-retry-that-runs-out.md), [a-job-that-runs-again-later.md](a-job-that-runs-again-later.md) |
| A limit, a size or another number | Words in a description | [a-setting-that-switches-a-feature.md](a-setting-that-switches-a-feature.md) |
| Going back to an earlier step | A `retry` of the same step. Steps that run again are a scenario, entered again. | [a-rollback-that-two-journeys-run.md](a-rollback-that-two-journeys-run.md) |
| A fact put back to "nothing known" | A tag of its own for the start, given in `init` and set again by the step that puts it back | [refused-and-nothing-changed.md](refused-and-nothing-changed.md) |
| A crash | A result of the step that was cut short | [a-crash-after-taking-a-job.md](a-crash-after-taking-a-job.md) |
| Someone outside who acts in the middle, or never does | A flow at them, with a result for when they do not act | [a-code-sent-back.md](a-code-sent-back.md), [a-change-on-their-side.md](a-change-on-their-side.md) |
| What one part knows and another does not | A fact of its own for what a part has learned, set by its own call | [telling-the-caller.md](telling-the-caller.md), [an-answer-that-comes-later.md](an-answer-that-comes-later.md), [work-done-and-the-answer-lost.md](work-done-and-the-answer-lost.md) |
| Values handed into a scenario that is entered | It takes the facts as the journey has them | [a-rollback-that-two-journeys-run.md](a-rollback-that-two-journeys-run.md) |

What stays unsaid:

- **How long, and how often.** A wait, a deadline and the number of tries are words.
- **That a part acts on an old value.** A fact has one value for every part that has its Data. Only a fact of the part's own keeps what it learned apart.
- **A journey that returns to an earlier step** other than by trying one step again.

### Test concurrent work in the owning system

A walk follows one order of events. Separate starts have independent facts. A rule about doing something once covers only that walk.

- In the job runner, pause and restart workers, then verify every requested copy eventually appears. Reassign work and reject a stale report from its previous owner. Naming two roles cannot identify worker instances.
- Give two workers the same queued delivery and check for duplicate effects. After a partial failure, count posts to every recipient across the retry, including recipients that succeeded earlier.
- In the persistence layer, race two claims on one callback marker. Only one should succeed. Submit the same cart concurrently and verify that the transaction creates just one order.

### Test quantities, time and identity in the application

A branch can record a decision such as a refusal. Test the calculation that made it where it runs.

- **Quotas.** For two owners, admit the last allowed live item, reject the next one and try again after expiry. Each owner's count should be independent.
- **Rate limits.** With a controlled clock and multiple senders, cross both individual and global limits. Check rollover and the first allowed send after a block. For a failure policy, test just before, at and after the 120-hour disable and 240-hour reset boundaries.
- **Money.** Sum nonfailed refunds against the captured amount. Race two requests for the remaining balance and verify that the total stays within it.
- **Ordering.** Two named entries can illustrate an ordering. In the indexer check monotonic sequence numbers across batches and restarts.
- **Keys.** Deriving a key earlier in the walk cannot prove its value. Present two distinct identities and verify the merge key for each against that input.
- **Aggregate status.** In the reducer vary the order and number of successful, failed and running jobs. Assert the priority of each combination and prevent finalization while any job runs.
