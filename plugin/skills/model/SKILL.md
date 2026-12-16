---
name: model
description: Run ONLY when the user explicitly asks Seefore to model the parts, stores and connections of a system from source code.
disable-model-invocation: true
metadata:
  internal: "true"
allowed-tools: Bash(seefore --help) Bash(seefore check *) Bash(seefore list *) Bash(seefore guide *) Bash(seefore rename *) Bash(seefore remove *)
---

Only act on an explicit request for this Seefore skill. On unrelated prompts leave every model untouched, including root `seefore.yaml`, `architecture/` and custom folders like `models/shop/`.

## Before any edits

1. Run `seefore --help`. If the shell finds no `seefore`, tell the person to run `npm install -g seefore`, and stop. Look for `trace` there and `--change=` in `seefore check --help`.
   If either is absent, the CLI is too old. Recommend `npm install -g seefore@latest` or linking a current checkout. Stop without editing.
2. Resolve `<target>` once. Honor explicit `--workdir` or an explicit model directory even if its marker is missing. Otherwise start at cwd and look for
   `seefore.yaml` then `architecture/seefore.yaml` at each level up through the repository root. Use the first match's folder, else cwd.
   Keep source scope separate. Exclude only the model location from the request. Keep the same working directory and quote paths.
3. Run `seefore check --workdir=<target> --json`. Inspect `problems` on exit 0 or 1. Never infer emptiness from a list alone.
   - On stderr `is not a model: it has no seefore.yaml`, recommend `seefore init --name=<name>` for `architecture/` by default.
     Recommend `seefore init <target> --name=<name>` only for an explicit model path. Stop without writing.
   - On any other non-JSON failure, relay stderr and stop without writing.
   - For any `error` on `seefore.yaml` (including `marker-missing`, `unknown-key` and `marker-format`), relay its `message` and `fix` verbatim and stop without writing.
     Older models (1 or 2) need migration to Format 3. See the checklist in `seefore guide flows`. Newer models (4+) need a CLI upgrade. Leave a malformed marker unchanged.

Use Glob, Grep and Read for inspection. Never run project builds, test suites or unrelated commands.
Edit YAML directly only in the folders specified below inside `<target>/`. All record paths are relative to that folder.
Run Seefore commands one at a time (check, list, guide). Use `seefore guide` without `--workdir`. Pin model commands and follow-ups to `--workdir=<target>`.
Limit mutating commands to rename and remove as specified below. Writes are sequential. On a non-zero exit, never retry automatically. Run `seefore check --workdir=<target>`, inspect affected files, report any partial writes and stop.

Model the running parts, stores and connections from code. After preflight start without asking.
A feature, a flow, a scenario, data, context, a rule or a change is another skill's work.

Use "$ARGUMENTS". Treat a bare folder as the model only if it holds `seefore.yaml`.
With no source scope, model the whole repository. A source folder like `services/orders`
limits all source inspection and edits to records for that scope. It never replaces `<target>`.

## What belongs in the model

1. **An app runs separately.** Find the file starting it (entry point, binary, image, unit, scheduled job,
   command or browser page). Use `seefore guide model` for the record shapes and kinds.
   - Write separate apps for different roles started by deployment or config. Keep subcommands and
     numbered, topic or queue replicas together. Exclude build tools.
   - Count a part built elsewhere as an app here when its image or version is pinned and started here.
   - Write a component when a module ends a connection or owns a business decision, even without a connection.
     Trace it to code. Keep helpers inside it.
2. **A store holds data at an address.** Add a resource such as a table, topic, queue or stream
   only where a connection needs to distinguish it, e.g. a topic shared across apps.
3. **A connection needs evidence from this session.** Find a client, address, queue, route or query
   naming the far end. For shared code verify this app runs it. For absent code use its config or
   the receiving or sending side. Leave unsupported connections out and report them.
   Toward a store `access` says what the code does. Include any proxy in `via`.
4. **Write what the files show.** Documents and memory only suggest where to look.

## The steps

1. Run `seefore list --workdir=<target> --json`. Inspect `notListed` before treating a record as missing.
   Use `seefore list --near=<id> --workdir=<target> --json` before changing it. Keep each true record and its id.
   Limit direct edits to the folders in step 4. For a coordinated rename or removal inspect `--dry-run` first.
   Keep every affected file in scope. An id changes by `seefore rename <old> <new> --workdir=<target>`, and a record that is no
   longer true goes by `seefore remove <id> --workdir=<target>`, never by another way, and only from a folder that step 4 names,
   with the records there that name it. If another skill's work names it, leave both alone and report it.
2. **Find what runs.** List the tree first. For a manifest naming several repositories search each
   in-scope folder explicitly. Keep the starter file and code folders for each app. Open at most 120 files in this order.
   - package and build files for program names, scripts and entry points,
   - deployment files, images, charts, manifests and process definitions for what starts,
   - program entry points to see what they start and listen on,
   - settings, defaults and connection strings naming stores and services.
3. **Trace decisions and connections.** Find where the app allows or refuses work. Search for
   clients, addresses, queues, topics, stores and outside hosts, including in startup code,
   plugins and background jobs. Add missing connections in scope. An outside service is a system.
4. **Write the records** directly as the guide shows. A connection permits any Data by default. Use `data: []` to permit none.
   Keep code paths out. Write repositories, systems, technologies, people, apps, stores, resources, components, connections.
   Write each `groups/` record after its system or app and before its members. Use only a boundary
   the code supports. Each member names it in `in`, once per host app. A group never acts.
   - Add another repository only from a file naming it, such as a manifest. Image names alone are insufficient.
     Name it on each app whose code it holds.
   - The system is what its users see as one. Only another maker's system is `external: true`.
   - A connection's id is `connection-`, who acts, what it does, on what.
   - Include user roles shown by an entry point such as a page, command or API.
5. **Check the evidence.** Report each new connection and decision by id, file, symbol, observed
   behaviour and source revision. Say when the revision is unknown.
   Run `seefore check --workdir=<target>`. Mend from evidence and recheck up to three times. For `part-alone` search
   again. Keep a component that owns a decision. Never invent a connection to clear the notice.
   For a changed edge follow `namedBy` through flows and hidden scenarios to all callers.
   Check verbs and payloads, including newly accepted Data. Look for exits beyond the named gate or group.
   Report unverified callers, wrong edges and missing parts by id, source and the correction needed.
6. **Hold every app against rule 1 once more.** Name the file that starts each. An app with
   none becomes a component only if it meets rule 1. Otherwise remove it as in step 1 and recheck.
7. Report counts by folder, each app and its starter, and up to five lines on choices.
   List unsupported claims, omitted findings, reasons and unopened folders. Suggest `--parallel-agents=4` for large trees.
   Offer `seefore --server --workdir=<target>` and `/seefore:flows <a journey> --workdir=<target>`.

## With several agents

Only when the person typed `--parallel-agents=<n>` and separate agents are available. Otherwise work alone.
1. **The frame.** Do steps 1, 2 and 4, and write every record but connections. Then run
   `seefore check --workdir=<target>` and fix parsing errors before agents rely on the list.
2. **The parts.** Cut the apps whose code is in this tree into at most <n> batches,
   neighbours together. Cut a very large app by its folders. Start one agent per batch, together.
   Use the same resolved model, source scope and permissions. Fill in the task for each agent.
   > After the parent preflight, add connections in `<target>/connections/` for apps `<ids>` in `<source folders>` only.
   > Use Glob, Grep and Read for inspection. Run one command at a time, only `seefore list --workdir=<target> --json` (include `notListed`)
   > and `seefore guide connections`. Search code, deploy files and config for clients, addresses,
   > queues, topics, stores and outside hosts, including in startup code, plugins and background jobs.
   > Report modules that own business decisions even without connections. In `<target>/connections/`
   > add one file per new connection `from` your app or component `to` a listed part. Name it `connection-`,
   > actor, action and target. Give `access` for stores and resources. A file or search hit must show the far end.
   > If either end is missing, report it and the intended connection. Write no other record,
   > change none and run no check.
   > Report each new connection as `<id>: <file>, <symbol>, <behaviour>`, each missing part or decision module as
   > `MISSING <component, store, resource or system>: <part>; <app id> <use>; <file>`,
   > each incoming connection as `INTO <app or store> from <who>: <what>; <file>`
   > and each unread folder as `UNREAD: <folder>`.
   For a shared app have agents report connections without writing any files.
3. **The join.** Reuse existing ids. Add each missing component, store, resource and system
   once, then the connections to them, the incoming connections and those of people or apps
   with no code here. Resolve duplicates as in step 1. Then do steps 5 to 7.
