/** Recognize a heading by its key, even if its title or siblings are invalid. */
export const isStage = (item: unknown): item is { stage: unknown } =>
  typeof item === 'object' && item !== null && Object.hasOwn(item, 'stage');

/** A heading belongs to its scenario. Its opening position distinguishes repeated titles. */
export type Stage = { at: number; title: string };

/** A flow or call at its raw YAML position and its consecutive position among executable steps. */
export type FileStep = { step: Record<string, unknown>; at: number; index: number; stage?: Stage };

/** Read before expanding calls or testing conditions, so a skipped step can still open a stage. */
export function fileSteps(items: unknown): FileStep[] {
  const steps: FileStep[] = [];
  if (!Array.isArray(items)) return steps;
  let stage: Stage | undefined;
  items.forEach((item: unknown, at) => {
    if (isStage(item)) {
      stage = typeof item.stage === 'string' ? { at, title: item.stage } : undefined;
      return;
    }
    const step = typeof item === 'string' ? { flow: item } : typeof item === 'object' && item !== null && !Array.isArray(item) ? (item as Record<string, unknown>) : {};
    steps.push({ step, at, index: steps.length, ...(stage !== undefined ? { stage } : {}) });
  });
  return steps;
}
