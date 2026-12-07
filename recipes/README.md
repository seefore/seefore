# Recipes

How to write a common situation with the records of `spec/`. A recipe adds no rule and no key: it only shows a way of writing.

Each recipe is one file with four parts:
1. **The problem**, in a sentence or two.
2. **The records**, as YAML keyed by id. They are a whole small model.
3. **What it must give**: an `expect` block. For each scenario: `ends`, how many different journeys reach each ending (different in their last result or in the facts at the end); `review`, the results that end at `review`; and `issues`, the checks raised, where a rule that the scenario breaks stands as `rules/<its id>`. For each rule: its state, and what breaks it. `static` holds the problems of the records themselves.
4. **What it cannot show.**

A recipe is run: its records are read as a model, walked as `02-run.md` says, and compared with its `expect` block. The test `test/recipes.test.ts` does it for every recipe: `npm test` runs it. A recipe whose `expect` no longer matches is wrong, or the spec has changed.

An ending claims only what its `require` checks. Where it says a thing was sent, saved or told, a fact says so and the ending requires it.

Some recipes hold a second scenario that makes the mistake the recipe guards against. Its `description` says so, and `expect` shows what catches it. Where the mistake is an ending that checks too little, that ending's sentence claims no more than it checks.

| Recipe | Shows |
| :--- | :--- |
| [start-three-then-wait.md](start-three-then-wait.md) | Work that is started side by side and joined, and what is undone when part of it fails |
| [work-that-nobody-waits-for.md](work-that-nobody-waits-for.md) | Work that is started and not waited for, and what may lean on it |
| [hold-across-an-outside-call.md](hold-across-an-outside-call.md) | A thing that is locked while an outside system is asked, and never left locked |
| [a-lost-reply.md](a-lost-reply.md) | Trying again, and finding out what the first try did |
| [a-retry-that-runs-out.md](a-retry-that-runs-out.md) | Trying again until the tries are used up, and where the journey goes then |
| [a-rollback-that-two-journeys-run.md](a-rollback-that-two-journeys-run.md) | Steps that two journeys share, written once and entered from each |
| [a-thing-that-expires.md](a-thing-that-expires.md) | A thing that an outside system lets go by itself, found out when it is next used |
| [a-crash-after-taking-a-job.md](a-crash-after-taking-a-job.md) | A worker that fails between taking a job and doing it |
| [a-fork-by-kind.md](a-fork-by-kind.md) | Two ways through a journey that meet again, and a journey that holds both kinds |
| [save-together-deliver-later.md](save-together-deliver-later.md) | Two things saved at once, and a delivery that follows |
| [many-of-one-kind.md](many-of-one-kind.md) | Several items handled alike, and "some worked, one failed" |
| [two-roles-of-one-kind.md](two-roles-of-one-kind.md) | Two things of one kind in one step, each with a Data of its own |
| [a-batch-tried-again-whole.md](a-batch-tried-again-whole.md) | One item followed among many, and a task that posts again to what had already taken it |
| [one-against-another.md](one-against-another.md) | Two of one kind that want the same thing, and what the one finds where the other was first |
| [starting-in-the-middle.md](starting-in-the-middle.md) | A journey that begins from what an earlier one left |
| [refused-and-nothing-changed.md](refused-and-nothing-changed.md) | A refusal that puts back what was begun |
| [telling-the-caller.md](telling-the-caller.md) | A part that uses what another part found out |
| [only-one-part-may-change-a-fact.md](only-one-part-may-change-a-fact.md) | A fact that belongs to one part or one table |
| [an-answer-that-comes-later.md](an-answer-that-comes-later.md) | A call answered with "not yet", and the second call that fetches the result |
| [two-tables-changed-together.md](two-tables-changed-together.md) | One transaction that writes two tables, and a reader that must look in the right one |
| [one-module-in-two-apps.md](one-module-in-two-apps.md) | A flow at a component that two apps hold, with the app named on each step |
| [work-handed-over-through-a-store.md](work-handed-over-through-a-store.md) | One app saves a piece of work, and another picks it up from the store |
| [only-one-app-reaches-the-database.md](only-one-app-reaches-the-database.md) | Rules about the picture alone: what every way must pass, and who may write where |
| [a-code-sent-back.md](a-code-sent-back.md) | A journey that waits for a person to act, who may never come back |
| [a-change-on-their-side.md](a-change-on-their-side.md) | An outside system that changes a thing on its side and calls back, and the shop that asks it when the call back is lost |
| [the-client-is-an-app.md](the-client-is-an-app.md) | A page or a phone app that calls the server and uploads straight into a store |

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
