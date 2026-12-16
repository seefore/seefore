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

{{inspect}} Never run project builds, test suites or unrelated commands.
Edit YAML directly only in the folders specified below inside `<target>/`. All record paths are relative to that folder.
Run Seefore commands one at a time ({{verbs}}). Use `seefore guide` without `--workdir`. Pin model commands and follow-ups to `--workdir=<target>`.
{{mutations}}
