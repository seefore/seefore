<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/logo-light.svg">
    <img alt="seefore." src="docs/logo-dark.svg" width="240">
  </picture>
</p>

<p align="center">
  <strong>C4 software architecture as plain YAML in Git</strong> —<br>
  checked by walking every journey, explored in a local UI, and optionally maintained with agent skills.
</p>

<p align="center">
  <a href="https://seefore.dev/demo/"><strong>Try the live demo</strong></a> ·
  <a href="https://seefore.dev">Website</a> ·
  <a href="#quickstart">Quickstart</a> ·
  <a href="examples/README.md">Example models</a>
</p>

<p align="center">
  <a href="https://seefore.dev/demo/">
    <img alt="The architecture of City rides as seefore draws it: a rider and a driver, six apps, three stores and three outside services, with the connections between them." src="docs/architecture.webp" width="880">
  </a>
</p>

<p align="center">
  <sub>The diagram shows City Rides. <a href="https://seefore.dev/demo/">Explore Studio Pro in the live demo</a> — nothing to install.</sub>
</p>

## Why seefore

Architecture diagrams usually rot in wikis, and prose RFCs miss edge cases. **seefore** keeps your system's architecture right next to your code as small, diffable YAML files — and checks them like a compiler checks types.

- **Versioned with your code:** One YAML file per record in `architecture/`. Architectural changes are reviewed as normal Git diffs.
- **Checks behavior, not just boxes:** `seefore check` symbolically walks every scenario outcome and enforces team rules — catching unhandled failures, orphaned locks, missing data handoffs, and forbidden boundaries.
- **Interactive local UI:** Browse C4 zoom levels (`Systems`, `Containers`, `Components`), step through scenarios result by result, inspect rules, and preview proposed changes at `127.0.0.1:4400`.
- **Optional agent skills** build models from source files, trace journeys, record team constraints, and draft and review design changes with explicit assumptions.

## See what the check catches

In the ride-hailing example (`examples/city-rides`), the team has a rule for card holds. **When a ride ends, Billing must record what happened to the hold or mark the charge or release for another try.**

Suppose the Payment service never answers a request to release the hold. If cancellation ends without marking the release for another try, `seefore check` flags that path.

<p align="center">
  <img alt="Cancel a ride, step by step. The Payment service never confirms the release. Billing still shows the fare as held after cancellation, which breaks the rule." src="docs/cancel-a-ride.webp" width="880">
</p>

```text
scenarios/scenario-cancel-a-ride.yaml:66:5: error: A journey of `scenario-cancel-a-ride` that ends at `hold-left` breaks the rule `rule-no-hold-left`, “No journey ends with the card still held, unless the ride is matched or started, or a later try is to charge or release it.”
  Mend: Mend the journey, or list `scenario-cancel-a-ride` in `debt` for now. This covers all its endings.
```

<details>
<summary>See the YAML behind this check</summary>

The team rule (`rules/rule-no-hold-left.yaml`):

```yaml
kind: end
name: No journey ends with the card still held, unless the ride is matched or started, or a later try is to charge or release it.
description: A hold that nobody charges or releases keeps the rider's money back for days. When a charge or release gets no answer, Billing marks it for another try. An expired hold keeps nothing back.
must:
  - data-hold:
      status:
        - unset
        - charged
        - released
        - release-due
        - charge-due
        - refused
        - expired
  - data-ride:
      status:
        - matched
        - started
```

In `scenarios/scenario-cancel-a-ride.yaml`, change the release step to stop at `hold-left` when the tries run out.

```yaml
  - flow: flow-release-hold
    on:
      expired: next
      no-answer: retry
      exhausted: hold-left
```

Add this ending under `ends`.

```yaml
  hold-left:
    name: The ride is cancelled. Billing still shows the fare as held.
```

The check also warns that the step after it, `flow-release-later`, is now entered by no journey. The open late-fee proposal would overwrite your edits to `steps` and `ends` (`change-behind`) and remove the new `hold-left` ending (`change-ending`). It would continue after the last failed attempt to release the hold (`change-journey`).

</details>

## How it fits your workflow

| Step | With the CLI alone | With optional skills (Claude plugin names shown) |
| :--- | :--- | :--- |
| **1. Model parts** | Write YAML in `architecture/` (`seefore guide` shows each shape) | `/seefore:model` reads your code and builds the C4 model |
| **2. Trace journeys** | Add flows, scenarios, and rules; verify with `seefore check` | `/seefore:flows` traces journeys directly from source files |
| **3. Capture constraints** | Record `must` / `prefer` decisions in `context/` | `/seefore:context` interviews you for unwritten limits |
| **4. Propose & review** | Draft a change file, inspect its diff in `seefore --server`, run `seefore apply` | `/seefore:change`, `/seefore:review` (4 lenses), `/seefore:answer` |

## Quickstart

Requires **Node.js 24+**.

### 1. Install and open the example model

```sh
npm install -g seefore
```

Use the City Rides example from the same release as the installed CLI.

```sh
version=$(seefore --version)
git clone --branch "v${version#seefore }" https://github.com/seefore/seefore.git
cd seefore
seefore check --workdir=examples/city-rides
seefore --server --workdir=examples/city-rides
```

Open `http://127.0.0.1:4400` to explore the example.

In a checkout of `main`, run `npm ci` and `npm run dev` to open [Studio Pro](examples/README.md#studio-pro), the default demo. Try **The same Pay request arrives twice** to see how Billing avoids a second charge.

For the [City Rides walkthrough](examples/README.md#walk-a-journey-in-four-stages), run `npm run dev -- --workdir=examples/city-rides`. In **Finish the ride and pay**, switch between 14 steps in **Full** and four stages in **Overview**. Both views keep your place.

To run seefore from the clone instead of the package: `npm install && npm run build && npm link`.

### 2. Start a model in your own repository

```sh
seefore init --name="My system"
```

This creates only `architecture/seefore.yaml`. To choose a different folder, pass it after `init`. For example, `seefore init models/shop --name="Corner shop"` creates `models/shop/seefore.yaml`.

Run `seefore guide` for record shapes and recipes, or use the optional model skill below. After adding records, check and view the model.

```sh
seefore check
seefore --server
```

If you chose `models/shop`, add `--workdir=models/shop` to both commands.

### 3. Install agent skills (optional)

The skills run the command `seefore`, so install it first (step 1). They check for `trace`, `check --change` and a valid Format 3 model before editing. If your CLI lacks those commands, upgrade with `npm install -g seefore@latest` or link a current checkout. You can also use `seefore guide <topic>` without installing any skills.

**Codex, Cursor, Antigravity or Claude Code** · Run this in your project and select your agent.

```sh
npx skills add seefore/seefore
```

The six skills are `seefore-model`, `seefore-flows`, `seefore-context`, `seefore-change`, `seefore-review` and `seefore-answer`. For example, use `$seefore-model services/orders --workdir=models/shop` in Codex. This limits source inspection to `services/orders` and writes model records in `models/shop`. Include the same `--workdir` on later requests for a custom model.

Invoke each skill explicitly. Codex, Cursor and Claude Code have explicit-invocation settings. On Antigravity the instruction to wait for an explicit request is best effort. An explicit whole-model review in either distribution is read-only. It samples up to three paths and reports gaps in the session, even with no proposal. The universal proposal reviewer runs a single pass, checks available source files and probes affected scenario walks. A trace checks only the YAML model.

To update just these skills, run

```sh
npx skills update seefore-model seefore-flows seefore-context seefore-change seefore-review seefore-answer
```

**Claude Code plugin** · For the four isolated review readers, enter these commands in Claude Code.

```text
/plugin marketplace add seefore/seefore
/plugin install seefore@seefore
```

Use `/seefore:model`, `/seefore:flows` and the other names in the workflow table. For a proposal, `/seefore:review` starts four independent readers by default. Only one reader sees source code. The single-pass reviewer has yet to be benchmarked against this mode.

To update the plugin, run these commands in your shell and restart Claude Code.

```sh
claude plugin marketplace update seefore
claude plugin update seefore@seefore
```

Run `seefore --help` for all commands (`init`, `check`, `trace`, `list`, `guide`, `apply`, `rename`, `remove`, `--server`).

### Recovering an interrupted write

`apply`, `rename` and `remove` lock one model from reading through publication. A second writer reports the host, PID and model lock. Editors do not take this lock. On Ctrl-C or a termination signal the writer finishes its pending edit and releases the lock before exiting. After a crash, verify on that host that the writer has stopped before removing `.seefore-write.lock` and any leftover `.seefore-*.tmp` files. Never decide from the age of the lock alone.

A rename chain publishes the last move first. During a swap Seefore keeps the originals beside the records as `.seefore-<token>-<filename>.bak`. If a swap stops, **keep these backups**. Compare each original with its named file and the intended swap before restoring or finishing it. A clean check alone cannot tell whether values were lost. Remove the backups only after verifying the contents.

Each file is published whole. A failed operation can leave some edits in place. Inspect the diff and run `seefore check`. If a rename only updated references, repeat it. If both filenames exist, reconcile them first. An apply marks its proposal applied last. Check for partial edits before retrying.

## Checking a model in CI

`seefore check` exits with 1 on errors or when any journey in the base model ends at `review`. A payment refusal with a declared ending can pass. A timeout with no route fails because the next step is unknown. A new unfinished path fails the selected preview and blocks apply.

To fail on warnings too and save the report even when the check fails, run

```sh
seefore check --fail-on=warning --json > seefore-report.json
```

While drafting, use `seefore check --allow-review` to allow unfinished journeys. The report stays the same. Errors and warnings selected by `--fail-on=warning` still fail the check.

`seefore check --json` includes the base result and a `laid` array with one preview for each open change the checker could lay over the base. Each preview starts from the same model. Match it by `change` to inspect `walks`, `rulings`, `review`, `addedScenarios` and `removedScenarios`.

| Where to look | What it tells you |
| --- | --- |
| `walks[id]` | Ending counts, reasons for review and broken rules. `journeys` sums the endings including `review`. `configs` counts distinct configurations explored against `limit`. |
| `tooLarge[id]` | The walk exceeded the size limit. `truncated` is true and `journeys` is null. Zero configurations means the starting cases or expanded steps already exceeded the limit. |
| `notWalked[id]` | The records whose errors blocked the walk. |

If the model or reference cannot be read, `check --json` returns an `error` object with `file` and `message` and exits 1. The same applies to `trace --json` and `list --json` for model read failures.

Plain text gives the size of every walk against the 10,000-configuration limit. `recordCounts` splits the records read into model records, changes and reviews. A selected preview counts projected records. `reviewPolicy` says whether unfinished journeys fail this check. The size notice alone leaves the exit status unchanged. Exceeding the limit is an error.

Each open change is compared with the current model. To catch edits made directly to the model files, give the check an earlier model folder containing `seefore.yaml`. The path is relative to the directory you run the command from.

```sh
seefore check --workdir=architecture --against=../previous/architecture --fail-on=warning
```

The comparison reports lost starts, guards, failure exits, ending checks, operations, assignments and outcomes. It also flags new request Data, changed rule selectors or demands and added debt. It matches starts by their actual combinations of tags and matches trigger inputs independently of order. Removing a guarded step or a step with a failure exit also warns. Records match by ID. Renaming `scenario-pay` to `scenario-charge` removes `scenario-pay` and adds `scenario-charge`, so the removal can fail strict checks. Keep the migration baseline and use a separate reviewed checkpoint for later comparisons. The two folders contribute their base records only. Current open changes still get their own checks. Comparison warnings invite review. Missing or stale base marks block apply.

Check diagnostics from a walk include a replay command. In JSON, `problems[].examples` retains selectors by root and starting case. With `trace --ending` the chosen path is a sample. Its JSON `samples` lists the saved paths for this selection. Equivalent configurations are explored once and equal ending reasons and final facts count once. Extra examples can preserve a distinct rule break even if the ending count stays the same.

Use `seefore check --scenario=scenario-pay --json` for observations from one visible root. Its `focus.rules` gives local counts, breaks and matched debt. `focus.complete` means this root was fully explored. A blocked or cut walk can still leave global rules waiting. Static rules and exit status always cover the whole model. A misplaced YAML file, even inside a known folder such as `flows/old/`, can withhold shape, way and static place and state checks. The file might declare a connection or flow. Move it to the correct location or outside the model and check again.

### Migrating an earlier model to format 3

Run `seefore guide flows` and start with [a lookup that finds nothing](recipes/a-lookup-that-finds-nothing.md). Renaming `ok-empty` to `empty` stops delivery even if the step still routes it to `next`.

1. Run the pinned older CLI on the original. Save its check report and leave that folder unchanged. Work in a separate copy.
2. With one operation and explicit data, bind that payload to its connection. For example, `send: {connection-bank: [data-order]}`. Inspect multi-verb flows and missing payloads by hand. Use `[]` only for a known empty body.
3. List trigger inputs and trace both directions. A bank approval can reach its ending while the buyer input and reply are missing. Check that the caller actually receives the answer.
4. Check every renamed outcome and its `on` routes. Audit reply direction, `by` lists missing `reply`, skipped calls and unused responses. Recheck blocked roots after each repair.
5. Save the first readable format 3 copy. Compare endings, coverage, debt and representative deliveries with the pinned report. Use `--against` only between format 3 folders and keep a separate reviewed checkpoint for later edits.

## Inspecting a journey

Use `seefore trace` to see one path through a visible scenario. It prints the starting facts, each step and choice, changes to facts, payloads, replies and rule checks. The last two lines give a link to open in the local viewer and a `show:` line to paste into a review point.

Copy the whole link, including any `#case=` fragment. Long journeys keep their choices in the fragment so the browser can replay them without sending a large request to the server.

Try a ride that has already started, then inspect the charge proposed by the open late-fee change. Both commands leave the files untouched.

```sh
seefore trace scenario-cancel-a-ride --workdir=examples/city-rides --ending=too-late
seefore trace scenario-cancel-a-ride --workdir=examples/city-rides \
  --change=change-late-cancel-fee --via=flow-charge-fee --ending=cancelled-with-fee --json
```

All selectors must match the same journey. Without selectors you get the first saved example. If the saved examples miss a match, the command searches the walk. It prefers a complete journey and can show a prefix when the requested step or break has no way to an ending.

| Option | What to look for |
| --- | --- |
| `--ending=<id>` | An ending of the outer scenario. Use `--ending=review` to find unfinished work. |
| `--via=<id>` | An entered step, flow or called scenario. Use an expanded step ID such as `first-ship/flow-pack` to distinguish calls. Skips never match. |
| `--rule=<id>` | An unwaived break of a place, state or end rule. Shape and way rules have no journey evidence. |
| `--case=<n> --took=<choices>` | Replay exactly these outcomes from case `n`, counting from 1. For example, `--case=2 --took=ok.started` replays the first example. Use `--took=` to see the first choice. Other selectors must hold on this replay. |

`--via` accepts a short step ID inside a call when it is unique. For a repeated call, select the full path.

In `starting-in-the-middle`, `seefore trace scenario-refund-an-order --case=2 --took= --json` selects the second start. Replay it with `--case=2 --took=`. The user-facing `show.case` is 2 and the zero-based `start.init` is 1. A choice's `leads.step` indexes the expanded scenario from zero, including skips and calls. Find the next matching `step` in the replay's `steps` array and read its `at` for the viewer position. Retries can repeat an index. Multiple entries can share one position.

With `--json`, copy `.show` into a Review v2 point. It includes the model side (`before` for the base, `after` for the selected change), scenario, case, outcomes in `took`, cursor `at` and any ending. The cursor points to the first requested rule break, otherwise the first requested entry, otherwise the last position. The late-fee trace focuses on position 8 and keeps all 13 outcomes through the ending at 14.

Finding a counterexample or a `review` ending succeeds. Use `check` for the CI verdict. An unsuccessful query exits with 1. A valid query returns `no-match` or `unavailable` on stdout with a reason. Invalid arguments, selectors and replay choices produce an error on stderr, even with `--json`.

A matched `debt` exception is reported separately. Flow debt covers all matching uses. End-rule debt covers every ending of a scenario. A way exception excludes every route through the named connection. The report retains known matches while other walks are blocked. Proposal previews flag newly observed sites. `--against` compares declarations only.

## Reviewing a proposed change

Preview a single change without writing any files. For example, from a checkout of this repository, run

```sh
seefore check --workdir=examples/city-rides --change=change-late-cancel-fee
```

The cancellation scenario now has 17 journeys, including one ending at `cancelled-with-fee`. The new `rule-fee-only-when-late` holds. Text shows every walk size, each scenario’s endings or blockers, and every rule’s verdict.

Use the bare change ID from `seefore list changes`. Add `--json` to get the selected preview at the top level, even when the projected model fails. Its diagnostics and exit status cover the proposed model and the selected change’s own checks. For proposed edits the diagnostic points to the change file and gives the projected record separately. Comparison-only evidence from a forced walk is labeled in the base report and adds no coverage to the selected preview. The selected `records` count excludes changes and reviews. The base count includes both. Use `--against` separately to compare base folders.

An update replaces a whole key. To detect newer work that a proposal could overwrite, run `seefore list changes --json` after drafting it. Check the original records and copy the proposal's `currentBase` into its [`base` map](spec/types/change.md), quoting the marks. Each updated key gets one mark and each removed record gets one. Additions need none.

If `seefore check` reports `change-behind`, compare the named edit with today's record before refreshing that mark. For example, keep a newly added item when extending a list. Both `seefore apply --dry-run <id>` and `seefore apply <id>` refuse stale or missing marks on effective edits. If an original is malformed or its ID is ambiguous, repair it before applying. Unmarked drafts remain readable.

Run `seefore list changes` to see who needs to act. A [review](spec/types/review.md) separates defects to fix, questions for a person and advisory notes. In the [City Rides review](examples/city-rides/reviews/review-late-cancel-fee.yaml), replay a declined fee or inspect the connection between Billing and Card holds. Each example uses the baseline **Before** or the proposal **After**.

Run `seefore guide review` for the YAML fields. Each comment records `by` (author, reviewer or person) and `say`. Convert older string comments and confirm any unclear authorship. Record policy decisions in the change's `given` and read the amended proposal again. Review findings and errors on a review file are advisory for `seefore apply`.

## Sharing a model as one file

```sh
seefore export -o architecture.html
```

The file is the viewer with the model inside it. It opens from a double click, with no server and no network, in a browser with JavaScript on. A policy in the page keeps it from loading or sending anything. It is a snapshot: the foot of its navigation says when it was made, by which version and from which commit, and whether the model had edits that the commit lacks. To capture later edits, run the command again with `--force`: it writes into the file that is there, so who may read that file stays as it was.

**Sharing the file shares the model.** The file holds the text of `seefore.yaml` and of every file in the folders of the model, with the words of comments taken out. That includes a file that is no record, such as `apps/credentials.yaml`, and the command names each such file as a warning. Any other YAML file under the model folder goes in by its path alone. Add `--no-changes` to leave out `changes/` and `reviews/`.

The output name must end in `.html` or `.htm`. Left out, it is the model folder's name with `.html`, in the current folder. A file that is already there is kept unless you add `--force`. Problems do not stop an export: the page shows them and the command exits with 0 once the file is written, so run `seefore check` first where a build must fail.

## Good to know

- **Local-only and read-only server:** `seefore --server` binds strictly to `127.0.0.1`, validates the `Host` header, only serves `GET`/`HEAD`, and makes zero outbound network calls.
- **Model format** · `seefore init` creates `format: 3`. Each operation lists the Data it carries on each connection. A trigger brings only its listed inputs. A response travels back on an outcome or a later reply. See `seefore guide flows`, the [download example](recipes/follow-a-download.md) and [delivery rules](spec/06-delivery.md).
- **Older models** · Rewrite operations, trigger inputs and responses before changing the marker. The reader rejects earlier formats. Each folder has one [JSON Schema](schema/).
- **Review costs** · A first reading with the Claude plugin starts four Opus readers by default. To use one, specify its name, for example `/seefore:review change-late-cancel-fee plain`.

## Learn more

- **[seefore.dev](https://seefore.dev)** — overview, workflow walkthrough, and [live interactive demo](https://seefore.dev/demo/)
- **[`examples/`](examples/README.md)** — Studio Pro and City Rides
- **[`recipes/`](recipes/README.md)** — common architecture patterns (locks across outside calls, lost replies, queues, transactions), and what seefore leaves out on purpose
- **[`spec/`](spec/00-overview.md)** — complete format specification and deterministic checker rules

## License

Licensed under the **Apache License, version 2.0** — see [`LICENSE`](LICENSE). Third-party notices (including the bundled ELK layout engine and fonts) are listed in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
