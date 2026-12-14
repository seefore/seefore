import type { ModelRead, ModelRecord } from './answer.ts';
import { courseIn, follow } from './follow.ts';
import { enteredOf } from './reading.ts';
import type { ReviewShow } from './records.ts';
import { drawingOf, recordOf, thingsOf, withRows } from './view.ts';

type Failure = { problem: string; field: string; unavailable?: true };

const failure = (field: string, problem: string): Failure => ({ field, problem });

/** Validate the exact path on the chosen side, without the viewer's bookmark normalization. */
export function reviewTrace(model: ModelRead, show: Extract<ReviewShow, { kind: 'trace' }>) {
  const id = show.scenario;
  const scenario = model.records.find((r) => r.kind === 'scenarios' && r.id === id);
  if (!scenario) return failure('scenario', `There is no scenario ${id} here.`);
  if (scenario.fields.hidden) return failure('scenario', `${id} is hidden. Start at its caller.`);
  if (!model.walks?.[id] || model.notWalked?.[id]) {
    const blocked = model.notWalked?.[id]?.join(', ') ?? id;
    return { ...failure('scenario', `Walk unavailable. Check ${blocked}.`), unavailable: true };
  }
  const course = courseIn(model, id);
  const start = (show.case ?? 1) - 1;
  const path = follow(course, start, show.took);
  if (path.cannot) {
    const choice = path.cannot.index;
    if (choice !== undefined) return failure(`took[${choice}]`, `Choice ${choice + 1} (${show.took[choice]}) is unavailable on this path.`);
    if (path.cannot.why === 'no-case') return failure('case', `Case ${start + 1} is unavailable.`);
    return failure('scenario', `${id} cannot be replayed.`);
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
export function reviewDiagram(records: readonly ModelRecord[], focus: readonly string[]) {
  const base = thingsOf(records);
  const selected = new Set(focus);
  const boxes = new Set<string>();
  for (const [id, places] of base.places) {
    for (const place of places) {
      const owner = place.chain[0];
      if (!selected.has(id) && !(owner && selected.has(owner) && base.things.get(owner)?.kind === 'groups')) continue;
      if (base.things.has(id)) boxes.add(place.box);
      for (const parent of place.up) boxes.add(parent);
    }
  }
  const connects = (id: unknown) => typeof id === 'string' && (base.places.get(id) ?? []).some((p) => selected.has(id) || p.chain.some((up) => selected.has(up)));
  const connections = base.sorted.filter((r) => r.kind === 'connections' && connects(r.fields.from) && connects(r.fields.to));
  const view = drawingOf(base, [...boxes], connections);
  const visible = new Set(view.boxes.flatMap((box) => [recordOf(box), box.badge?.id]));
  const hosts = new Map<string, string>();
  for (const [index, id] of focus.entries()) {
    const store = records.find((r) => r.id === id && r.kind === 'resources')?.fields.in;
    if (typeof store === 'string' && visible.has(store)) hosts.set(id, store);
    else if (!visible.has(id)) return failure(`focus[${index}]`, `Cannot draw ${id} in this model.`);
  }
  return { view: withRows(view, [...hosts.values()].map((store) => ({ store }))), hosts };
}
