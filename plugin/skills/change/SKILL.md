---
name: change
description: Run ONLY when the user explicitly asks Seefore to draft a design change with its assumptions and proposed record edits.
disable-model-invocation: true
metadata:
  internal: "true"
allowed-tools: Bash(seefore --help) Bash(seefore check *) Bash(seefore list *) Bash(seefore guide *) Bash(seefore trace *)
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
Run Seefore commands one at a time (check, list, guide, trace). Use `seefore guide` without `--workdir`. Pin model commands and follow-ups to `--workdir=<target>`.
Run no mutating CLI command.

Draft one design change from "$ARGUMENTS". With no prompt, ask what they want changed and stop.
Write only `changes/<id>.yaml`. The person decides after review.

## The rules that matter most

1. **What is written binds the draft.** Respect each `must`, use `prefer` to choose between allowed designs
   and check all rules. Where the prompt conflicts with a `must`, name it and ask before designing.
2. **Sketch the design and find what it depends on.** Ask first about the person's own work. What will they
   read, mark or send, when, and what happens if it is wrong? Look for missing facts about outside capabilities,
   new audiences, timing and failure handling. Ask what limits use, who must never be reached and who checks
   what at the point of release. Take a safe fallback when one is clear. Ask about design choices last.
3. **Ask only what would change records and only the person knows.** Ask up to three numbered questions once,
   one fact each, then wait. Skip what the records or prompt answer. Offer no answer for facts.
   For a real choice, explain the alternatives and your recommendation. State what you took under `assumed`
   below the questions so the person can correct it. Always ask about priority, order and limits among people.
   With no real question, ask none.
4. **Only the person supplies `prompt` and `given`.** Preserve their words and distinguish decisions, beliefs
   and past practice. Only an explicit choice decides. For unknowns or delegated decisions leave `given` alone.
   Choose a design that works without the unconfirmed fact. State the choice and what would change it in `assumed`.
   Hold back and count uncertain external releases. Show the asker their own results with doubts stated.
   Invent no new approval duties. Keep stated preferences with a fallback. Name the real decision maker if given.
   Claim no vendor ability without evidence.
5. **Cover the whole need.** Include affected parts, connections, flows, scenarios, Data and features.
   Add lasting context only for a new limit the person supplied with a reason. Keep their exact basis in `why`.
   With no reason leave it in `given`. Add any needed part in this proposal alone.

## The steps

1. Run `seefore list --workdir=<target>`. Check preflight errors before treating a record as missing.
   For an empty model suggest `/seefore:model --workdir=<target>` and stop. Inspect saved output if truncated.
2. Inspect every record of `context/` and `rules/` and run `seefore list changes --workdir=<target>`.
   Mention any other open proposal affecting the same records in your final message.
3. Find the parts named in the prompt with `seefore list --near=<id> --workdir=<target>`.
   Inspect both ends of each affected connection, the parts, their flows, the scenarios that run those flows,
   those that enter such a scenario, and the Data they move.
4. **Sketch, look, then ask.** Use "The code in reach" below. Ask nothing the code answered.
   If you have questions, wait for the person. Otherwise continue.
5. **Write `changes/<id>.yaml`** as `seefore guide change` says. The id is `change-` and a few words of what it does,
   as in `change-copies-for-accounts`.
   - Write `prompt`, `given` and `assumed` first. Choose `name` after the edits.
   - Include choices of parts, formats, technologies, numbers and unconfirmed dependencies in `assumed`.
   - For `add` supply whole records. Get the keys from `seefore guide <folder>` for each folder you add to.
   - For `update` supply only the keys that change, each in full, including any revised list of steps.
     Follow `seefore guide flows` for each new flow, step or result.
   - For `remove` update or remove every reference in the same proposal.
   - Describe the resulting system in present tense. Keep uncertainties and plans outside those records.
   - After drafting an update or removal, run `seefore list changes --workdir=<target> --json`. Find this
     change by ID. Reread the originals and reconcile any newer work with your draft.
     Resolve `change-unmarked` before apply. For a new draft check the originals and copy its `currentBase` into `base`, quoting each mark. Additions
     alone need no marks. If the candidate is missing, check the records and report gaps.
   - When amending, keep marks for untouched edits. On `change-behind`, reread the
     named record and reconcile the edit before refreshing its mark from `currentBase`.
     Add marks for new edits and drop obsolete ones. Never refresh the whole map to
     silence a warning. Omit `base` when no updates or removals remain.
6. Run `seefore check --workdir=<target> --json` for conflicts and `seefore check --change=<id> --workdir=<target> --json` for the selected preview.
   On either exit inspect diagnostics, `walks` and `rulings` including missed paths and debt. For a changed journey
   probe its visible caller with `seefore trace <scenario> --change=<id> --workdir=<target> --json`.
   This checks the model alone. Mend only the proposal, three rounds at most. Report conflicting edits.
   Rethink a rule violation or ask the person. Never weaken a rule to pass.
7. Run `seefore list --change=<id> --workdir=<target>` and check the marked lines (`+` adds, `~` updates, `-` removes).
   Remove unintended edits. Verify each assumption against the draft. Explain any choice dropped.
8. Summarize the id, additions, updates and removals. Name the rules and context that decided the design
   and what each ruled out. List assumptions, unknowns, who could resolve them and what they held back.
   Suggest `/seefore:review <id> --workdir=<target>` without asking further questions.

## The code in reach

- **What is in reach**. For each touched app (or its component) check `repository` with `seefore list --near=<id> --workdir=<target>`.
  By default use the repository containing `<target>`. List its root once. Build files, deploy files or source
  folders indicate available code. Exclude unrelated projects and nested repositories. Documents alone are no code.
  For any other repository in `seefore list repositories --workdir=<target>` use only a folder the person supplied in this session.
  Never look for it. Report missing access by repository id.
- **Verify facts that would change the draft.** Does a part do this already? Identify each sender, reader
  and writer. Check payloads, active settings, deployment defaults, actual store operations and their results.
  Compare the records you rely on with the implementation. Check again if an answer changes the design.
  Across both looks, verify up to six facts in at most twenty files. Record remaining uncertainty in `assumed`.
- **Name the folder in every search.** Verify the lines doing the work and the conditions they run under.
  Comments, names, documents, the model and memory are insufficient.
- **Record evidence in `assumed`.**
  - Begin verified observations with "From source:" and give the part ids, symbols in backticks and what
    would change the conclusion. Use at most four lines. Avoid absolute claims. Attribute the action to
    a part only after following its entry point, consumer, command or route to that code.
  - Report a miss as "I searched the code of `<the repository's id>` for `a` and `b` and found no …".
    Choose a design that works either way.
  - If the code was unavailable, name the repository. Ask the person only if the design depends on it.
- **When the code contradicts the model**, use the observed behaviour for design. Leave unrelated corrections
  to `/seefore:model --workdir=<target>`. If the person and the code differ, record both and report the discrepancy.
- **In your final message** cite the source file and line for each verified fact. No file, folder or line of
  the code stands in the change. Mention unrelated code defects only briefly in the report.
