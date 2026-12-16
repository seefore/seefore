# 06 — Delivering Data
> Status: `trial` | Out of scope: request queues, parallel instances, inferred initial store contents

## Shape

The walk in [02-run](02-run.md) and its replay use the same delivery rules. A connection grants permission. Only an operation or trigger moves Data.

```yaml
# A request with an immediate or deferred response
name: Request a report
at: app-client
send: {connection-reports: [data-query]}
outcomes:
  ok: {name: Report received, reply: [data-report]}
  ok-accepted: {name: Report requested, reply: later}
  ok-refused: {name: Access denied}
  timeout: {name: No answer}
```

```yaml
# A separate flow on the accepted path after the API obtains the report
name: Stream the report
at: app-api
reply: {connection-reports: [data-report]}
outcomes:
  ok: {name: Complete}
  truncated: {name: Interrupted}
```

| Transition | Effect |
| --- | --- |
| Start | Bring only explicit trigger Data. Start with empty sets of pending calls (connection, sending host) and failed deliveries (receiving part, Data). Include both sets in configuration and move identities. They are separate from locations. |
| Enter or leave a scenario | Carry both sets through calls and returns. Discard them at the end of the root journey. |
| Skip or `exhausted` | Make no new attempt. A deleted or skipped step cannot establish a miss. |
| Enter a flow | Check step inputs and outcome guards. A previously unseen local input can begin here unless a miss blocks it. Exclude read results, response bodies and outcome-only assignments from first use. Preserve outside send semantics. |
| Send | Judge the outbound payload at entry. On `ok` or `ok-*`, deliver it to the far part. Only `reply: later` opens a call for the active host. |
| Inline response | The far part supplies the selected list, producing previously unseen Data there. Deliver only that list to the caller. A missing body identifies the responder and chosen outcome. The outbound request can still have arrived. Judge reply rules after the chosen `set`. |
| Explicit reply | The receiving app answers on the same connection. Require the payload there and judge the attempted transmission at entry. Other local guards follow the ordinary first-use rule. Consume the matching call even if interrupted. Only success delivers to the recorded sender. An empty list closes the call without a body. |
| Store | Resolve the exact list for each verb and connection. Commit together on success, deleting before writing. A successful read supplies the declared Data. Rollback supplies nothing. |
| Miss | For a read or explicit reply use its list. For a send use the union of its immediate reply lists. Mark each undelivered item the receiver lacks. Preserve existing copies. Never infer a payload from a pending call, a later step or connection permissions. |
| Recover | Each delivery clears only the corresponding miss. A read's outcome guard can inspect its own store input even on retry. Its step guard still requires local access. |
| Apply `set` | Check only the chosen assignments after delivery. A failed attempt gives no access to remote Data. Keep inaccessible facts unchanged, apply valid local observations and judge actual changes against the preceding facts. A failure observation never supplies its missing payload. Use a separate Data record for observations needed later. |
| Produce after a miss | Only for Data nowhere yet, allow a later initializing `set` without prior use or a successful `create`. A bare `update`, failed write or unchosen assignment cannot initialize. A creation alone cannot prove receipt. |

## Rules (EARS)

| ID | Sev | Rule | Fix |
| --- | --- | --- | --- |
| `flow-verb` | error | A verb **MUST** map one or more connection ids to lists. A send or reply **MUST** stand alone with one connection. A reply **MUST** act at the receiving app on a non-store request from an app, component or outside system. | Keep one request, one reply or one store transaction per flow. |
| `flow-data` | error | Each operation **MUST** list distinct existing Data allowed by its connection. A flow **MUST NOT** have top-level `data`. | Put the list on each connection. Use `[]` for no body. |
| `flow-outcomes` | error | An outcome `reply` **MUST** be `later` or a permitted list on a successful send by an app, component or outside system. | Omit for no response. |
| `trigger-form` | error | A trigger **MUST NOT** ask for a reply. | Use an explicit send. |
| `run-no-call` | error | **IF** an explicit reply has no pending call, **REJECT** at this step. | Open a call before replying. |
| `run-open-call` | error | **IF** a pending pair is opened twice or a reply has several possible senders, **REJECT** at this step. | Finish the first call before reusing the connection. |
| `run-absent` | error | **IF** a consumer needs missing Data, the responder lacks the body or a chosen assignment needs inaccessible Data, **REJECT** there. | Deliver or initialize it before use. |
| `change-operation` | warn | **IF** a proposal or comparison removes, narrows or redirects a response, including a lost permission on one outcome, **WARN**. | Review the change. |

## Golden Cases

| Input | Expected |
| --- | --- |
| Widen the outbox contract alongside a snapshot update | Unchanged payloads and locations. Only a capability prohibition can start breaking. |
| Read misses, then retry with a read outcome guard | Success restores access. Consumption after exhaustion raises `run-absent`. |
| Test a failed lookup on its own Data record, then on the missing body | Pass, then `run-absent`. |
| Create a fresh item after a miss, then try a bare update instead | Pass, then `run-absent`. A failed creation leaves the miss. |
| End the root with an open call, close it with an empty reply, or reach `review` instead | `INFO: run-unanswered` only for the open call at a declared ending of an uncut walk. A cut root keeps call evidence in traces. |
| Open inside a child, then reply at the parent | Only the sending host receives the response. A second reply raises `run-no-call`. |
| Open twice, or answer while two hosts have pending calls | `run-open-call`. |
| Interrupt an unauthorized stream | The place rule breaks. No new location. |
| Guard notification writes on eligibility, then roll back | Only eligible commits enqueue a notification. |
| Remove an inline payload, `later` or an explicit reply, or redirect the caller | `change-operation` in both comparisons. |
| Create before a later read or skip a read before creation | Pass. No miss was recorded. |
| Refuse without a body, then use the same connection again | A new request passes. Replying again without one raises `run-no-call`. |
| Download twice with a phase reset after analysis | Two successes allow both analyses. After a second timeout the old body remains but a phase check rejects reuse. |
| Time out or refuse when only the API holds a file, and set its status at the client | `run-absent`. Preserve the file status and record a separate local observation. |
| Answer with an empty body guarded by an unseen local fact | Pass. Adding an unavailable body raises `run-absent`. |
| Send a request for a file held only by the caller or a third app | The request arrives. The selected reply raises `run-absent` at the responder. Replay shows both results. |
| Send an unavailable request body and select a success outcome | `run-absent`. No response arrives and no pending call opens. |
| Declare an unused reply to an internal system | `flow-verb`. An external system can receive a reply. |
| Outside system and person each send a request | Either can send. Only the system can receive a response. |
| Forbid a response by verb on a flow outside every scenario | Break only for a declared response with the prohibited Data. |
