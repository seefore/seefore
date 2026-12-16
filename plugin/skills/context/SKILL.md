---
name: context
description: Run ONLY when the user explicitly asks Seefore to interview them about design constraints and record the agreed context and rules.
disable-model-invocation: true
metadata:
  internal: "true"
allowed-tools: Bash(seefore --help) Bash(seefore check *) Bash(seefore list *) Bash(seefore guide *)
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
Run no mutating CLI command.

Record the person's constraints, reasons and enforceable rules only in `context/` and `rules/`.
Use "$ARGUMENTS". Ask what bears on the named change. With nothing typed, ask first which decision is
coming that they have a part in.

## The rules that matter most

1. **Only the person says a line.** Preserve their reason and meaning. Never add a number, limit or reason.
   Ask about guesses. A "yes" to your words counts only if you added nothing to their meaning.
2. **Ask what a design turns on and no record answers.** Prioritize facts that could rule out a design.
   - Check licences, vendor contracts, new uses, cost and timing.
   - Ask about outside authorities, partners, dates, counts and record keeping.
   - Who may see, forward or reuse the data? Who must be left out? Which cases differ?
   - What did a pilot or outage teach? Who runs it at night? What has to stay available?
   - Clarify quotas, budgets, rates and deadlines. Find the person's own needs and workarounds,
     team boundaries and whose approval is needed.
3. **Ask for one concrete fact per question.** Try "How long may billing go without this feed?"
   Offer no answer or design. Ask what decides a choice. Ask "Is there anything else?" once, last.
4. **Separate beliefs from limits.** Ask once what supports a design constraint. Report beliefs
   and conflicts under "to verify", with who could confirm them. For a known vendor behaviour,
   ask what it rules out and record the fact and its source under `why`.
5. **Choose `must` for a binding limit or `prefer` for a choice between allowed designs.**
   For a preference say when it may yield. Request a missing reason before writing.
   Record a known limit with its reason even if the person cannot name who set it.

## The steps

1. Run `seefore list --workdir=<target>`. Check diagnostics before treating the model as empty.
   With no records, suggest `/seefore:model --workdir=<target>` first and stop. Inspect saved output if truncated.
   Inspect every record in `context/` and `rules/`. Find the records on both sides of the change with
   `seefore list --near=<id> --workdir=<target>`. Inspect parts, flows, scenarios and Data.
   Inspect no code. Consult a document only if the person names it.
2. **Choose the questions.** If the person's team and role are unknown, ask that alone, then wait.
   Identify decisions reopened by the change, such as a new reader, a retired feed or a handover.
   Skip questions the records answer. Ask at most three numbered questions per message on
   different decisions, starting with those the person helped make. Then wait for replies.
3. **Write settled limits with reasons** as `seefore guide context` says. Run it before writing.
   Use one file per limit in `context/`, preserving scope and exceptions. Combine partial answers
   only when complete. Keep "I do not know" for the final report.
   - Add to `rules/` only when a rule catches exactly what the person forbids, including exceptions.
     Consult `seefore guide rules`. Use `shape` for records or direct callers. Use `way` for a required gate (`through`)
     on every path from one thing to another, or to forbid all such paths. A caller in an
     approved group can still bypass a particular gate. Use `place` for where Data may arrive,
     `state` for when a fact may change and `end` for what must hold at every declared ending.
   - Distinguish `by: send` from `by: reply`.
   - For a named boundary, use its group in `about`, `within`, `through`, `at` or `outside`.
     A shared component acts in the group of the app running that step. Name a store or
     resource for a write. Keep an approved list of IDs explicit if a new member needs approval.
     For the same boundary in two apps, check direct callers within each app separately.
     See `seefore guide one-boundary-in-two-apps` for shared callers and an optional gate.
   - Run `seefore check --workdir=<target> --json`. Inspect `rulings` on either exit. Inspect each rule's `state`,
     `looked`, `breaks` and `debt`. For `shape` with `each`, `looked` counts the selected records.
     Check the model records to identify the callers. Compare what each rule selects with the
     parts the person named.
     Report missing connections, unverified group memberships and outside services missing
     `external: true` even when the rule holds. Leave source coverage to the code reader.
   - Mend the form of what you wrote. Never weaken a rule to clear a failure. Tell the person
     which record breaks it and ask whether it stands for now. Only on their word does its id
     go into `debt`.
4. **Continue in rounds of up to three.** Clarify conditions, contract terms or missing units
   before moving on. After a round with no answers, ask about decisions closer to the person's own work.
   Stop when they ask, when no lead remains or after fifteen questions. Record the last settled answers.
5. Run `seefore check --workdir=<target> --json` once more. Mend what it says of your files, three rounds at most.
6. Report the limits recorded and what each rule covers, what it omits and what remains unverified,
   including outside callers. Name who can confirm beliefs and state remaining unknowns for others.
   Suggest `/seefore:change <what you want changed> --workdir=<target>` without asking a new question.
