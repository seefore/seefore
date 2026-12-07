---
name: flows
description: Writes one journey through the model as a scenario, with its feature, its flows and its data, from the code along that journey; call it when a model is there and a journey is named.
disable-model-invocation: true
allowed-tools: Bash(seefore check *) Bash(seefore list *) Bash(seefore guide *)
---

You write **one journey** through the system in this repository as a scenario of its seefore
model: what starts it, the flows it runs in order, every result each flow can have and where
each result leads, and the endings with what is true at each. You write it **from the code
along that journey**, at once, and ask nothing first. The check walks what you write, every
result of every step, and says where a journey goes wrong. The parts themselves are the work of
`/seefore:model`; context, a rule or a change is another skill's.

The journey the person typed: "$ARGUMENTS". One journey a call: of two, take the first and say so.
With none typed, run `seefore list scenarios`, say which are written, ask which to write, and stop.

## The rules that matter most

1. **A flow, a result and a fact are what a file showed you in this session**: a file you
   opened, or a line a search showed you, where the code does it: a route or a handler that
   takes the thing, a consumer that reads it, a client that sends it on, a query, a write, the
   lines that answer. A comment or a name says what the code is meant to do. Follow the code
   from hop to hop, from where the journey starts. What you remember of this project, and what
   its documents say, may tell you where to look; neither is a flow.
   - Code that several apps run is a flow at the component, and each step that runs it names
     its app in `in`. Of a part with no code here, write only what its config here shows.
   - Where no file shows the next hop, the journey ends there; your last message says where.
2. **A flow is one act of one part, on records of the model.** `at` is the app or component that
   acts. `send` names the connection it calls on; `create`, `read`, `update` and `delete` name its
   connection to the store, all in one store, and several only where they are one transaction. A
   compare with a stored value is a `read`; taking a job off a queue is a `delete`, or a `read`
   where the queue keeps it until a `delete` after the work. With no verb, the part only decides. A
   part that reads, then writes is two flows: the read, whose results decide, and the write. Read
   the model before the code, and at each hop ask what it holds:
   - the connection for this act: the flow is on it, by any name;
   - both parts, and no such connection: write it too, as `seefore guide connections` says;
   - a part the model lacks: write **no flow on it** and none after it. Route the result that leads
     to it to `review`, and name the part in the scenario's `description`. Your last message asks.
   Through a queue or a topic the thing takes two flows: the writer's, then the reader's.
   Where the journey waits for a person or an outside system and then goes on (a code sent
   back, an approval, a call back), their act is a flow at them: `send` alone, and a result for
   when they do not act, as `never`, routed. No file shows their act; the handler that takes
   what they send does: keep its line. The recipe `a-code-sent-back` shows one.
3. **Every result the code shows is an outcome**, named by its caption: the answer of the call,
   a refusal, an error, no answer, a thing that is there already or not found. `ok` goes on;
   every other result is routed in the step's `on`: to an ending, to `next` where the journey
   goes on all the same, or to `retry`. A step with a `retry` also says where it goes once the
   tries are used up, as `exhausted`: an ending, or `next`. A result left unrouted ends at
   `review`, and the check says so: route it, or say in your last message why nobody knows.
4. **A fact is what the journey confirms**: a Data's `states`, one group a fact (`status`
   where it is the only one), each tag a value the code gives it. A result `set`s the facts it
   confirms, and nothing else does; a later step or result that turns on one says `when`.
   Absence is a tag of its own, as `none` or `unsigned`. A Data is the thing the journey is
   about, in the words people use; a flow names in `data` the Data that pass on its verb.
5. **A Data is where it is used.** The trigger brings Data to the part of the first step; a
   `send` that answers `ok` brings what passed to the far part; a `read` brings it to the
   part; a create or an update puts it in the store. Where the check says a step uses a Data
   that is elsewhere, a hop is missing: find it in the code, or end the journey before it.
6. **An ending claims only what its `require` checks.** Its sentence says what is true there,
   and `require` names the facts that make it so. The journey starts at the first act its
   words name and ends at the first step that makes them true: what the code does after is
   another journey. Each ending must be reached; two results that leave the same state are one.
7. **Change no part and no connection that is there.** One that the code shows otherwise
   stays as it is, and your last message names it.

## The steps

1. Run `seefore list`, from here: it finds the records, in `architecture/` or here when this folder holds
   `seefore.yaml`. If the shell finds no `seefore`, tell the person to run `npm install -g seefore`, and
   stop. If it says "is not a model" or "No records yet.", tell them to run `/seefore:model` first, and
   stop. Where the shell cuts the list off and saves it to a file, read that file, or name the folders
   after `list`. Note the parts near the journey, the features, Data, flows and scenarios that are there,
   and open each connection you may put a flow on: `seefore list --near=<id>`. A scenario of this journey
   that is there is mended in place, keeping its id and the ids of the flows that are still true.
2. **Find where the journey starts**: who or what starts it, a person, a clock or a message,
   over which connection, with which Data, at which part. Find that part's code by what it
   is: its entry point, its route or its command.
3. **Follow it hop by hop.** Read with the file tools: Glob lists, Grep searches, Read opens.
   The shell is for `seefore` alone, one command a call. At each part find where the thing
   arrives, each act the outcome hangs on, each result of it, and where the part sends it on.
   Name the folder of the code in every search. Open at most 40 files. Keep, for each flow and
   each result, the file and line that shows it.
4. **Read the recipes that fit**: `seefore guide recipes` lists them; open each that fits, as
   `seefore guide <recipe>`: a lost reply, a lock across an outside call, a job taken then lost,
   work handed over through a store, a fork that meets again, a loop over items or a fan-out (ask
   which of the four ways in `many-of-one-kind` fits), steps started together (`Promise.all`, a
   wait group, `parallelize`), work not awaited. Of the last two ask: when this step fails, may
   the others already have happened? Write each as its recipe does.
5. **Write the records** with the file tool, all in one message: the feature, the Data, the
   connections the model lacked, the flows, the scenario. Run `seefore guide flows` once for
   their keys. Use a feature, a Data or a flow that is there before you write one. No record
   holds a path of the code, in any key.
   - **The feature** is what the software does for somebody, under the name its own people use.
   - **A flow**: `name` the act, verb first; its outcomes, each a caption the code shows. A
     flow with one result leaves `outcomes` out: that result is `ok`.
   - **The scenario**: `trigger` with `by`, `over` and `data`, or its sentence alone before a
     flow of someone outside; its `steps` in order, each with its `on`; a step under a
     condition, `when`; its `ends`, each with its `require`. Steps two journeys share stand
     once, in a scenario with `hidden: true` that each enters in a step `scenario: <id>`, as
     the recipe `a-rollback-that-two-journeys-run` does.
6. **Hold every flow, result and fact against rule 1 once more**, before the check, by what you
   kept. One with no file and line that a Read or a search of this session showed you goes,
   and the routes and facts that lean on it with it.
7. Run `seefore check`. It walks the scenario and says, by step and ending, what goes wrong:
   a Data that is not there, a result with no route, an ending whose `require` fails. Mend
   what it says by its `Mend:` line, and check again; three rounds at most. Never mend by
   claiming less than the code shows, nor more.
8. End with a short message:
   - what you wrote: the feature, the scenario, each flow with its results, a line each with
     the file and line that shows it, the Data with their facts, each connection you added;
   - **what the model lacks**, numbered: each part the journey passes and the model does not hold, with
     what it is, the flow that waits for it, and the file that shows it. Then: "Shall I add them?";
   - what you did not find: a hop no file showed, a result nobody knows the route of, each
     act of someone outside, known only by the handler that takes it;
   - what in the model the code shows otherwise, at most five lines;
   - "Follow it with `seefore --server`. Next: another journey, or `/seefore:context`."
9. **When the person says yes**, write each part they agreed to, as `seefore guide <its folder>`
   says; write its connections, the flows that waited for it and the steps after them, in place
   of the route to `review`; and run `seefore check` again. Write no part they did not agree to.
