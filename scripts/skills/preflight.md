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

{{inspect}} Never run project builds, test suites or unrelated commands.
Edit YAML directly only in the folders specified below inside `<target>/`. All record paths are relative to that folder.
Run Seefore commands one at a time ({{verbs}}). Use `seefore guide` without `--workdir`. Pin model commands and follow-ups to `--workdir=<target>`.
{{mutations}}
