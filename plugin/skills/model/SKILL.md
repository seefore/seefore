---
name: model
description: Run ONLY when the user explicitly asks Seefore to model the parts, stores and connections of a system from source code.
disable-model-invocation: true
metadata:
  internal: "true"
allowed-tools: Bash(seefore --help) Bash(seefore check *) Bash(seefore list *) Bash(seefore guide *) Bash(seefore rename *) Bash(seefore remove *)
---

Only act on an explicit request for this Seefore skill. Otherwise leave root `seefore.yaml`, `architecture/` and custom models like `models/shop/` untouched.

1. Run `seefore --help`. If the shell finds no `seefore`, tell the person to run `npm install -g seefore`, and stop.
   Look for `trace` there and `--change=` in `seefore check --help`. If missing, suggest `npm install -g seefore@latest`. Stop without editing.
2. Resolve `<target>` once. Honor explicit `--workdir` or model paths even when absent. Otherwise from cwd check
   `seefore.yaml` then `architecture/seefore.yaml` up to the repository root. Use the first match's folder, else cwd.
   Keep source scope separate. Exclude only the model location. Stay in the same directory and quote paths.
3. Run `seefore check --workdir=<target> --json`. Inspect `problems` on exit 0 or 1. A list alone cannot prove emptiness.
   - For a folder confirmed absent from its parent or `is not a model: it has no seefore.yaml`,
     suggest `seefore init --name=<name>` for `architecture/` by default.
     Suggest `seefore init <target> --name=<name>` only for an explicit model path. Stop without writing. Never initialize automatically.
   - For other read failures including permission errors, relay stderr or the JSON `error.message` and stop without writing.
   - For any `error` on `seefore.yaml` (`marker-missing`, `unknown-key`, `marker-format`), relay `message` and `fix` verbatim and stop without writing.
     Older models need migration to Format 3 (`seefore guide flows`), newer ones a CLI upgrade. Leave a malformed marker unchanged.

Use Glob, Grep and Read for inspection. Never run project builds, test suites or unrelated commands.
Edit YAML directly only in the folders specified below inside `<target>/`. All record paths are relative to that folder.
Run Seefore commands one at a time (check, list, guide). Use `seefore guide` without `--workdir`. Pin model commands and follow-ups to `--workdir=<target>`.
Limit mutating commands to rename and remove as specified below. Writes are sequential. On a non-zero exit, never retry automatically. Run `seefore check --workdir=<target>`, inspect affected files, report any partial writes and stop.

Model the running parts, stores and connections from code. After preflight start without asking.
Other skills own ordinary edits to features, flows, scenarios, Data, context, rules and changes.

Use "$ARGUMENTS". Treat a bare folder as the model only if it holds `seefore.yaml`.
With no source scope, model the whole repository. A source folder like `services/orders`
limits all source inspection and edits to records for that scope. It never replaces `<target>`.

## What belongs in the model
1. **An app runs separately.** Find the file starting it (entry point, binary, image, unit, scheduled job,
   command or browser page). Use `seefore guide model` for the record shapes and kinds.
   - Write separate apps for different roles started by deployment or config. Keep subcommands and
     numbered, topic or queue replicas together. Exclude build tools.
   - Count a part built elsewhere when its pinned image or version starts here. Keep an owned client without local code
     if handlers or configuration establish its identity and role. Cite that evidence and mark its internals unverified.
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
   Limit direct edits and removals to step 4 folders. Use `seefore remove <id> --workdir=<target>` only after a dry run with `--dry-run`.
   Never delete records by hand or with another command. If another skill's work names a removal, leave both alone and report it.
   For a stale ID, including a rule, flow, scenario, Data or feature, use `seefore rename <old> <new> --workdir=<target> --dry-run`.
   Rename only with authorization covering every affected file. If any file is outside scope, report and stop.
   Run `seefore rename <old> <new> --workdir=<target>` once, then verify every rewrite and check the model.
2. **Find what runs.** List the tree first. For a manifest naming several repositories search each
   in-scope folder explicitly. Keep the starter file and code folders for each app. Open at most 120 files in this order.
   Inspect manifests and build files, then deployments, entry points and listeners, then settings and addresses.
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
6. Verify each starter or the client evidence in rule 1. Reclassify unsupported apps only with evidence, else follow step 1.
   After corrections recheck with `seefore check --workdir=<target>`.
7. Report counts by folder, each app and its starter, and up to five lines on choices.
   List unsupported claims, omitted findings, reasons and unopened folders. Suggest `--parallel-agents=4` for large trees.
   Offer `seefore --server --workdir=<target>` and `/seefore:flows <a journey> --workdir=<target>`.

## With several agents
Only when the person typed `--parallel-agents=<n>` and separate agents are available. Otherwise work alone.
1. Parent does steps 1, 2 and 4 except connections. Run `seefore check --workdir=<target>` and fix parsing first.
2. Assign up to <n> disjoint batches by app or folder, one agent each, with the same scope and permissions.
   Give each its source folders, app IDs and resolved model. Use Glob, Grep and Read for inspection. Run one command at a time.
   Agents use only `seefore list --workdir=<target> --json` (check `notListed`) and `seefore guide connections`.
   Follow step 3. Report modules that own business decisions even without connections.
   Add only evidenced connections from assigned actors to listed parts in `<target>/connections/`.
   For a shared app report only. Never edit existing files or run checks. Return IDs, files, symbols, effects,
   missing parts, incoming connections and unread folders.
3. Parent reconciles duplicates, adds each missing component, store, resource and system once,
   then completes incoming and missing connections. Then do steps 5 to 7.
