import type { ModelRead, ModelRecord, Path, Problem } from './answer.ts';
import type { Course } from './course.ts';
import { folderOfId } from './folders.ts';
import { courseIn, follow } from './follow.ts';
import { enteredOf } from './reading.ts';
import type { ReviewShow } from './records.ts';
import { drawingOf, recordOf, thingsOf, withRows } from './view.ts';

type Failure = { problem: string; field: string; unavailable?: true };

const failure = (field: string, problem: string): Failure => ({ field, problem });

/** A malformed file can be absent from the preview even though the change keeps it. */
export function fileHasError(problems: readonly Problem[], id: string): boolean {
  const file = `${folderOfId(id)}/${id}.yaml`;
  return problems.some((p) => p.file === file && p.severity === 'error');
}

/** Validate the exact path on the chosen side, without the viewer's bookmark normalization. */
export function reviewTrace(model: ModelRead, show: Extract<ReviewShow, { kind: 'trace' }>) {
  const id = show.scenario;
  const scenario = model.records.find((r) => r.kind === 'scenarios' && r.id === id);
  if (!scenario && !fileHasError(model.problems, id)) return failure('scenario', `There is no scenario ${id} here.`);
  if (scenario?.fields.hidden) return failure('scenario', `${id} is hidden. Start at its caller.`);
  if (!model.walks?.[id] || model.notWalked?.[id]) {
    const blocked = model.notWalked?.[id]?.join(', ') ?? id;
    return { ...failure('scenario', `Walk unavailable. Check ${blocked}.`), unavailable: true };
  }
  const course = courseIn(model, id);
  return checkedTrace(course, show, follow(course, (show.case ?? 1) - 1, show.took));
}

/** Validate the position and ending on an exact replay, including one just
 * followed to choose the evidence position for the command. */
export function checkedTrace(course: Course, show: Extract<ReviewShow, { kind: 'trace' }>, path: Path) {
  const start = (show.case ?? 1) - 1;
  if (path.cannot) {
    const choice = path.cannot.index;
    if (choice !== undefined) return failure(`took[${choice}]`, `Choice ${choice + 1} (${show.took[choice]}) is unavailable on this path.`);
    if (path.cannot.why === 'no-case') return failure('case', `Case ${start + 1} is unavailable.`);
    return failure('scenario', `${show.scenario} cannot be replayed.`);
  }
  const entered = enteredOf(path);
  const last = entered.length + (path.end ? 1 : 0);
  if (show.at !== undefined && show.at > last) return failure('at', `Position ${show.at} is outside this journey (0–${last}).`);
  if (show.ending && show.ending !== path.end?.ending)
    return failure('ending', `The trace ${path.end ? 'ends at ' + path.end.ending : 'has no ending yet'}. It must reach ${show.ending}.`);
  return { course, path, entered, last, place: { start, taken: show.took, at: show.at } };
}

/** Resolve places before pruning. Resources stand at their stores. A group can be a frame
 * or a badge on its only visible member, just as on the architecture page. */
export function reviewDiagram(records: readonly ModelRecord[], focus: readonly string[], problems: readonly Problem[] = []) {
  const base = thingsOf(records);
  const selected = new Set(focus);
  const boxes = new Set<string>();
  const endpoints = new Set<string>();
  for (const [id, places] of base.places) {
    // Limit both ends before lifting arrows. Another placement of the same component
    // must not create an extra arrow at an ancestor drawn only for context.
    const scoped = places.filter((place) => selected.has(id) || place.chain.some((up) => selected.has(up)));
    if (!scoped.length) continue;
    endpoints.add(id);
    if (scoped.length < places.length) base.places.set(id, scoped);
    for (const place of scoped) {
      const owner = place.chain[0];
      if (!selected.has(id) && !(owner && selected.has(owner) && base.things.get(owner)?.kind === 'groups')) continue;
      if (base.things.has(id)) boxes.add(place.box);
      for (const parent of place.up) boxes.add(parent);
    }
  }
  const connects = (id: unknown) => typeof id === 'string' && endpoints.has(id);
  const connections = base.sorted.filter((r) => r.kind === 'connections' && connects(r.fields.from) && connects(r.fields.to));
  const view = drawingOf(base, [...boxes], connections);
  const visible = new Set(view.boxes.flatMap((box) => box.badge ? [recordOf(box), box.badge.id] : [recordOf(box)]));
  const hosts = new Map<string, string>();
  let blocked: Failure | undefined;
  for (const [index, id] of focus.entries()) {
    const store = records.find((r) => r.id === id && r.kind === 'resources')?.fields.in;
    if (typeof store === 'string' && visible.has(store)) hosts.set(id, store);
    else if (!visible.has(id)) {
      if (!fileHasError(problems, id) && base.places.get(id)?.length !== 0)
        return failure(`focus[${index}]`, `Cannot draw ${id} in this model.`);
      blocked ??= { ...failure(`focus[${index}]`, `Diagram unavailable. Check ${id} and its owner.`), unavailable: true };
    }
  }
  if (blocked) return blocked;
  // Change markers cover everything drawn, including a group shown only as a badge.
  for (const id of hosts.keys()) visible.add(id);
  for (const arrow of view.arrows) for (const id of [...arrow.connections, ...(arrow.back ?? [])]) visible.add(id);
  return { view: withRows(view, [...hosts.values()].map((store) => ({ store }))), hosts, visible };
}
