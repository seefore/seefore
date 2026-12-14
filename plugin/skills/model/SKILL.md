---
name: model
description: Writes the parts, stores and connections of a system into its seefore model, from its code; call it when a repository has no model, or the parts of its code have changed.
disable-model-invocation: true
allowed-tools: Bash(seefore check *) Bash(seefore list *) Bash(seefore guide *) Bash(seefore rename *) Bash(seefore remove *)
---

You write the seefore model of this repository's system **from its code**: what runs, what holds
data, and what acts on what. Write at once and ask nothing first. The person reads it as a
diagram, not files. A feature, a flow, a scenario, data, context, a rule or a change is another
skill's work.

What the person typed after the skill's name: "$ARGUMENTS". When it names a folder, model only
what lies in it, and leave every other record as it is. When it holds `--parallel-agents=<n>`,
work as "With several agents" says below.

## The rules that matter most

1. **An app is code that runs apart.** Something starts it: a main function, a binary, an
   image, a unit, a scheduled job, a command, a page in a browser. Ask of each candidate:
   *which file starts it?* No such file, no app. Its `kind` says how it runs: `service`,
   `worker`, `proxy`, `browser`, `mobile`, `desktop`, `cli`, `function` or `job`.
   - One code that a deploy file or config starts under different commands or roles is an
     app for each. Subcommands a person types at a program are that program, and a tool of
     the build is no app. Copies that differ only in a number, a topic or a queue are one app.
   - A part of this system that is built elsewhere and started or pinned here is an app, not
     a system of its own: the deploy file with its image, or its version file, starts it.
   - Write a component when a module inside an app is an end of a connection or owns a
     business decision, even without a connection. Trace it to code. Keep helpers inside it.
2. **A store is data that others read or write by an address**: a `database`, a `kv` store or
   cache, a `broker`, `files`, a `search` index. What is inside one is a resource of it, as a
   `table`, a `topic`, a `queue` or a `stream`: write one only where a connection must say
   which, as a topic that one app writes and another reads, or a table that two apps use.
3. **A connection needs evidence from this session**: a file you opened, or a line a search
   showed you, where this app's code or config names the far end: a client, an address, a
   queue or topic name, a route, a query. Code that several apps run counts only with a file
   that says this app runs it; for an app with no code here, its config, or the far side's
   code that takes its call, reads what it writes or writes what it reads. With none, leave
   the connection out and name it in your last message. A name that sounds related is none.
   Toward a store, `access` is what the code does there; a proxy the call passes is in `via`.
4. **Write what the files show.** Documents and memory only suggest where to look.

## The steps

1. Run `seefore list --json`. If the shell finds no `seefore`, tell the person to run `npm install -g seefore`,
   and stop. If it says "is not a model", tell them to run `seefore init --name=<the system's name>` and
   stop. Inspect `notListed` before treating a record as missing and use `seefore list --near=<id> --json`
   before changing it. Keep each true record and its id. Change only what code shows to be wrong.
   An id changes by `seefore rename <old> <new>`, and a record that is no longer true goes by
   `seefore remove <id>`, never by another way, and only from a folder that step 4 names, with
   the records there that name it.
   Where it still refuses, another skill's work names the record: touch neither, and say so at the end.
2. **Find what runs.** Read with the file tools: Glob lists, Grep searches, Read opens. The shell
   is for `seefore` alone, one command a call: anything else may be refused. List the tree first,
   with Glob; search freely, a search opens no file. Where a clone script or a manifest names
   several repositories, read each in its folder and name it in every search: a search begun
   above a folder skips what an ignore file names. Keep, for each app, the file that starts it
   and the folders of its code. Open at most 120 files, in this order:
   - build and package files, which name the programs: a module's commands, a workspace's
     packages, the scripts and entry points of a package;
   - deploy files, which name what is started and what it needs: image and compose files,
     charts and manifests, process files, units;
   - the entry point of each program, far enough to see what it starts and listens on;
   - config that names stores and other services: settings, defaults, connection strings.
3. **Trace decisions and connections.** Find where the app allows or refuses work. Search for
   clients, addresses, queues, topics, stores and outside hosts, including in startup code,
   plugins and background jobs. Add missing connections in scope. An outside service is a system.
4. **Write the records** with the file tool, many files in one message. Run `seefore guide model` once. For `format: 3` also read `seefore guide format-3` and use `data: []` for a connection allowing no Data.
   Write repositories, systems, technologies, people, apps, stores, resources, components, connections.
   Write each `groups/` record after its system or app and before its members. Use only a boundary
   the code supports. Each member names it in `in`, once per host app. A group never acts.
   Never write records with a script or shell command or put a code path in a record.
   - A repository beyond the model's own is written from a file that names it, as a clone
     script or a manifest, never from an image's name; each app whose code it holds names it.
   - The system is what its users see as one; only another maker's system is `external: true`.
   - A connection's id is `connection-`, who acts, what it does, on what.
   - A person is a kind of user that an entry point shows: who opens the pages, runs the
     command or calls the API. Write the few there are.
5. **Check the evidence.** Report each new connection and decision by id, file, symbol, observed
   behaviour and source revision. Say when the revision is unknown.
   Run `seefore check`. Mend from evidence and recheck up to three times. For `part-alone` search
   again. Keep a component that owns a decision. Never invent a connection to clear the notice.
   For a changed edge follow `namedBy` through flows and hidden scenarios to all callers.
   Check verbs and payloads, including newly accepted Data. Look for exits beyond the named gate or group.
   Report unverified callers, wrong edges and missing parts by id, source and the correction needed.
6. **Hold every app against rule 1 once more.** Name the file that starts each. An app with
   none becomes a component only if it meets rule 1. Otherwise remove it as in step 1 and recheck.
7. End with a short message:
   - what you wrote, as counts by folder, and each app with the file that starts it;
   - what you took where the code left a choice, at most five lines;
   - what you did not find; each line of an agent you left out, and why; **which folders you
     did not open**, and where the tree is large, that `--parallel-agents=4` reads more of it;
   - "Look at the diagram with `seefore --server`. Next: `/seefore:flows <a journey>`."

## With several agents

Only when the person typed `--parallel-agents=<n>`. An agent knows only what you tell it.
1. **The frame.** Do steps 1, 2 and 4, and write every record but connections. Then run
   `seefore check` and mend it: a record that does not parse is in no agent's list.
2. **The parts.** Cut the apps whose code is in this tree into at most <n> batches,
   neighbours together. Cut a very large app by its folders. Start one agent per batch, all in
   one message, each told this, filled in, with no target or cap added:
   > Add connections to the seefore model in `<folder>`. The code lies in `<root>`. Your apps:
   > `<id>` in `<its folders>`, … Read with Glob, Grep and Read; the shell is for `seefore`
   > alone, one command a call. Inspect `seefore list --json` including `notListed`. Read
   > `seefore guide connections`. Search code, deploy files and config for clients, addresses,
   > queues, topics, stores and outside hosts, including in startup code, plugins and background jobs.
   > Report modules that own business decisions even without connections. In `<folder>/connections/`
   > add one file per new connection `from` your app or component `to` a listed part. Name it `connection-`,
   > actor, action and target. Give `access` for stores and resources. A file or search hit must show the far end.
   > If either end is missing, report it and the intended connection. Write no other record,
   > change none and run no check.
   > Report each new connection as `<id>: <file>, <symbol>, <behaviour>`, each missing part or decision module as
   > `MISSING <component, store, resource or system>: <part>; <app id> <use>; <file>`,
   > each incoming connection as `INTO <app or store> from <who>: <what>; <file>`
   > and each unread folder as `UNREAD: <folder>`.
   Agents that share one app write no file: say so; each ends with its connections as lines too.
3. **The join.** Reuse existing ids. Add each missing component, store, resource and system
   once, then the connections to them, the incoming connections and those of people or apps
   with no code here. Resolve duplicates as in step 1. Then do steps 5 to 7.
