## First reading in a single pass

Review the proposal yourself in one pass. This combined method has yet to be benchmarked.

1. **Only the design.** Does the proposal meet `prompt`, `given`, context, rules and earlier decisions?
   For each promise in a name, caption or ending, find the actual operation or check that supports it.
   For each discrepancy ask which proposed record, step or assumption would change. Exclude unrelated code defects.
   A missing dependency on existing behaviour matters if the design relies on it.
2. **Verify source witnesses when code is in reach.** Open at most 12 source files in total.
   Follow the entry point, active configuration and lines that perform the act, including the conditions.
   Open each cited file and verify its lines this session. Discard unsupported code claims.
   A comment, an old report, a search miss or a model trace cannot verify source behaviour.
3. **What was decided without asking the person?** Examine each `assumed` line, then silent choices in
   the records. Check priority, exclusions, timing, limits, new holders, vendor abilities and recovery.
   Distinguish past practice and beliefs from decisions. Ask only about choices still open to the person.
4. **Probe examples only for affected walked scenarios.** Trace 2–3 concrete edge or legacy cases
   with the trace commands above, such as a prior caller, a refused operation or a lost reply.
   Compare the proposed outcome with the baseline where available. When source is in reach, cross-check
   each case against the actual implementation within the same file limit. Flag unverified cases.

Rank strictly by severity, impact and verified evidence. Keep the highest-impact distinct findings.
