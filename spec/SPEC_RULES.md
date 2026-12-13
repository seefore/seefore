# Spec Rules (Meta-Contract for `spec/`)

Read before creating or editing any file in `spec/`.

## 1. Hard Constraints
- **Living truth only:** Edit topic files in place. Never create PR/stage delta files (e.g., `C5b.md`).
- **Line cap:** ≤ 100 lines per spec file (≤ 70 for `types/*.md`). If a file overflows, simplify the design.
- **One file per type:** Each record type lives in `types/<kind>.md` (shape + its own rules + Golden Cases). Cross-record rules live in `01-base.md` or dedicated rule specs.
- **Zero essays:** Use annotated YAML shapes, EARS 1-line rule tables, and Golden Case tables.
- **Start tiny:** Add fields and files only when evaluated. Keep open questions/forks in an issue, never inside `spec/`.

## 2. Required Sections
These sections apply to contract topics. Keep `00-overview.md` as the index.

1. **Header (1 line):** `> Status: draft | trial | locked | Out of scope: ...`
2. **`## Shape`** — For a record, show annotated YAML with required and optional fields, types and the `id` pattern. For behaviour, show the inputs, steps and results in a table or example.
3. **`## Rules (EARS)`** — Table: `ID | Sev | Rule (MUST / WHEN / WHERE / IF) | Fix`. 100% deterministic and value-free.
4. **`## Golden Cases`** — Compact `Input | Expected` matrix (maps 1-to-1 to unit tests).

## 3. Lifecycle
| Status | Meaning | Promotion Gate |
| :--- | :--- | :--- |
| `draft` | Candidate design | Reviewed by human |
| `trial` | Held by the tests and the recipes of this repository | Passes its Golden Cases |
| `locked` | Stable contract | Synced with `src/` schemas & CI tests |

## 4. Forbidden
- Prose paragraphs where a YAML shape or table works.
- Open forks, research notes, or milestones inside `spec/` (put them in an issue).
- Uncheckable / LLM-only rules (move to `context/` or `Out of scope`).
- Concrete runtime values in state specs (symbolic tags only).

## 5. Reviewing a change

| What changes | How to verify it |
| --- | --- |
| A rule or its meaning | Pair the changed Golden Case with the closest case that should keep its old result. Locate both in `test/spec-*.test.ts`. Check the specific diagnostic, fact, location or verdict that distinguishes them. |
| A record's shape | Check the reader, `seefore guide` and the generated schema. Run `npm run schema` when the schema changes. Keep cross-record checks in the checker. |
| A walk | Follow the same start and choices through the checker and interactive replay. Equal ending counts can hide different effects. |
