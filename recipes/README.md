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
| [hold-across-an-outside-call.md](hold-across-an-outside-call.md) | A thing that is locked while an outside system is asked, and never left locked |
| [a-lost-reply.md](a-lost-reply.md) | Trying again, and finding out what the first try did |
| [a-retry-that-runs-out.md](a-retry-that-runs-out.md) | Trying again until the tries are used up, and where the journey goes then |
| [a-rollback-that-two-journeys-run.md](a-rollback-that-two-journeys-run.md) | Steps that two journeys share, written once and entered from each |
| [a-thing-that-expires.md](a-thing-that-expires.md) | A thing that an outside system lets go by itself, found out when it is next used |
| [a-crash-after-taking-a-job.md](a-crash-after-taking-a-job.md) | A worker that fails between taking a job and doing it |
| [a-fork-by-kind.md](a-fork-by-kind.md) | Two ways through a journey that meet again |
| [save-together-deliver-later.md](save-together-deliver-later.md) | Two things saved at once, and a delivery that follows |
| [many-of-one-kind.md](many-of-one-kind.md) | Several items handled alike, and "some worked, one failed" |
| [two-roles-of-one-kind.md](two-roles-of-one-kind.md) | Two things of one kind in one step, each with a Data of its own |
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
