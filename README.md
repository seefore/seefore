<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/logo-light.svg">
    <img alt="seefore." src="docs/logo-dark.svg" width="240">
  </picture>
</p>

<p align="center">
  <strong>C4 software architecture as plain YAML in Git</strong> —<br>
  checked by walking every journey, explored in a local UI, and optionally maintained with Claude Code skills.
</p>

<p align="center">
  <a href="https://seefore.dev/demo/"><strong>Try the live demo</strong></a> ·
  <a href="https://seefore.dev">Website</a> ·
  <a href="#quickstart">Quickstart</a> ·
  <a href="examples/README.md">Example model</a>
</p>

<p align="center">
  <a href="https://seefore.dev/demo/">
    <img alt="The architecture of City rides as seefore draws it: a rider and a driver, six apps, three stores and three outside services, with the connections between them." src="docs/architecture.webp" width="880">
  </a>
</p>

<p align="center">
  <sub>The <code>city-rides</code> example model. <a href="https://seefore.dev/demo/">Explore it live in your browser</a> — nothing to install.</sub>
</p>

## Why seefore

Architecture diagrams usually rot in wikis, and prose RFCs miss edge cases. **seefore** keeps your system's architecture right next to your code as small, diffable YAML files — and checks them like a compiler checks types.

- **Versioned with your code:** One YAML file per record in `architecture/`. Architectural changes are reviewed as normal Git diffs.
- **Checks behavior, not just boxes:** `seefore check` symbolically walks every scenario outcome and enforces team rules — catching unhandled failures, orphaned locks, missing data handoffs, and forbidden boundaries.
- **Interactive local UI:** Browse C4 zoom levels (`Systems`, `Containers`, `Components`), step through scenarios result by result, inspect rules, and preview proposed changes at `127.0.0.1:4400`.
- **Grounded AI workflows *(optional)*:** Six Claude Code skills build models from real source files, trace journeys, record team constraints, and draft & review design changes with explicit assumptions.

## See what the check catches

In the ride-hailing example (`examples/city-rides`), a team rule states: **no journey may end with the rider's card still held, unless a ride is active or a later try will charge or release it.**

If cancelling a ride stops once the payment service has failed to answer every try — instead of leaving the release to a later try — `seefore check` walks every branch and flags the exact failing path:

<p align="center">
  <img alt="The scenario Cancel a ride followed step by step: each step is lit on the diagram, the payment service answers none of the tries to release the hold, and the journey ends with the hold still on the card, which breaks a rule." src="docs/cancel-a-ride.webp" width="880">
</p>

```text
scenarios/scenario-cancel-a-ride.yaml:65:5: error: A journey of `scenario-cancel-a-ride` that ends at `hold-left` breaks the rule `rule-no-hold-left`, “No journey ends with the card still held, unless the ride is matched or started, or a later try is to charge or release it.”.
  Mend: Mend the journey, or list `scenario-cancel-a-ride` in `debt` for now.
```

<details>
<summary>See the YAML behind this check</summary>

The team rule (`rules/rule-no-hold-left.yaml`):

```yaml
kind: end
name: No journey ends with the card still held, unless the ride is matched or started, or a later try is to charge or release it.
description: A hold that nobody charges or releases keeps the rider's money back for days. A hold left to a later try is charged or released then, and one that has expired keeps nothing back.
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

The one-line change in `scenarios/scenario-cancel-a-ride.yaml` that stops once the tries are used up, instead of going on to leave the release to a later try:

```yaml
  - flow: flow-release-hold
    on:
      expired: next
      no-answer: retry
      exhausted: hold-left
```

The check also warns that the step after it, `flow-release-later`, is now entered by no journey.

</details>

## How it fits your workflow

| Step | With the CLI alone | With Claude Code skills *(optional)* |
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

The example model is in the repository:

```sh
git clone https://github.com/seefore/seefore.git && cd seefore
seefore check --workdir=examples/city-rides
seefore --server --workdir=examples/city-rides
```

Open `http://127.0.0.1:4400` to explore the example.

To run seefore from the clone instead of the package: `npm install && npm run build && npm link`.

### 2. Start a model in your own repository

```sh
seefore init --name="My system"
```

Add records to `architecture/` (run `seefore guide` for formats and recipes) — or use `/seefore:model` if you installed the Claude Code plugin below — then check and view:

```sh
seefore check
seefore --server
```

### 3. Optional: install the Claude Code plugin

The YAML format, `seefore check`, and the local UI work completely standalone without Claude Code. To add the six AI skills:

```text
/plugin marketplace add seefore/seefore
/plugin install seefore@seefore
```

The skills run the command `seefore`, so install it first (step 1). A skill that does not find it says so, and stops.

A newer version of the skills does not arrive by itself. To get it, then restart Claude Code:

```sh
claude plugin marketplace update seefore
claude plugin update seefore@seefore
```

Run `seefore --help` for all commands (`init`, `check`, `list`, `guide`, `apply`, `rename`, `remove`, `--server`).

## Good to know

- **Local-only and read-only server:** `seefore --server` binds strictly to `127.0.0.1`, validates the `Host` header, only serves `GET`/`HEAD`, and makes zero outbound network calls.
- **Format status:** Models currently use `format: 2` (`trial` status). Expect refinements before 1.0.
- **A review starts four readers:** `/seefore:review` launches four parallel review subagents on the Opus model so each reads the change with an independent lens.

## Learn more

- **[seefore.dev](https://seefore.dev)** — overview, workflow walkthrough, and [live interactive demo](https://seefore.dev/demo/)
- **[`examples/`](examples/README.md)** — the `city-rides` example model and what to look at inside it
- **[`recipes/`](recipes/README.md)** — common architecture patterns (locks across outside calls, lost replies, queues, transactions), and what seefore leaves out on purpose
- **[`spec/`](spec/00-overview.md)** — complete format specification and deterministic checker rules

## License

Licensed under the **Apache License, version 2.0** — see [`LICENSE`](LICENSE). Third-party notices (including the bundled ELK layout engine and fonts) are listed in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
