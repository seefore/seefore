## First reading with isolated readers

Work in a fresh context. Start four isolated subagents together, each with its own context.
If the person specified one reader after the id, start that reader alone.

| Reader | Lens |
| --- | --- |
| `seefore:plain` | A careful architect who will have to live with the design. Only this reader sees source code |
| `seefore:assumed` | What was decided without the person, in `assumed` or silently in the records |
| `seefore:failure` | The steps of each scenario the change moves, and each result of their flows |
| `seefore:trust` | By whose leave the data is where the change sends it |

Send each the same task with the resolved paths and marked lines. Give no opinion or other reader's findings.
> Review `<id>` in the model `<target>`. The file is `<target>/changes/<id>.yaml`. It touches these records.
> `<marked lines>`

To `plain` alone add a line for each folder in reach ("The code in reach: `<folder>` holds `<repository>`")
and each missing one ("Not in reach: `<repository>`"). Give no code folders to the other three.
Wait for all requested readers in the foreground. If isolation is unavailable, report it and stop.
Never substitute repeated readings in a shared context.

### Weigh the findings

1. Check every claim against the precise sentence that supports it, blocks first. Reject an unsupported
   "only", "all" or "never", or a request for permission already granted in `given`.
2. `plain` supplies a file and lines under `witness` for any point based on code. Before you keep it,
   open that file, in a folder you handed to `plain`, and verify those lines. Without a verified witness,
   keep only what the records independently prove. Its `code` observations stay in the report.
3. Inspect `outside` for issues another reader also found, human decisions, or a specific unmet need,
   context line or rule. Check that record. Retain the person's choices even if only one reader raised them.
4. Join duplicates. Rank verified findings raised by three or more independent readers higher.
   Keep a lone question. No count establishes a fact or changes severity.
5. Group numbers chosen within an agreed limit into one note naming it. Without a limit, review
   priority, batch size and response time separately. Drop retention claims without a stated term.
6. Join stale descriptions and unwalked prose into a note. Block only where a promised result is impossible.
   To fit ten points drop grouped notes first, then other notes, then speculative harm. Preserve questions.

In the final report include counts from each reader, points kept and cut by rule, and a short account of
what `plain` found in code.
