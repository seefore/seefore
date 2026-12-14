import { z } from 'zod';
import { ID } from './id.ts';
import { FOLDERS, STORE_VERBS, ofModel } from './folders.ts';
import { MarkerSchema, SHAPES, keysOf } from './records.ts';

/** The words of the metadata that say which rule a field breaks, and how its fault is mended: the check's own, and no keyword of JSON Schema. */
const CHECK_ONLY = new Set(['rule', 'text', 'covers', 'own', 'keys', 'mend']);

/** A schema with the check's own words taken out, at every depth. */
function cleaned(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(cleaned);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !CHECK_ONLY.has(key)).map(([key, inner]) => [key, cleaned(inner)]));
}

/** The folders a change may name: every folder of the model. */
const CHANGED = FOLDERS.map((each) => each.folder).filter(ofModel);

/** A key of `add` or `update`, or an item of `remove`: the path of a record of a folder, as `apps/app-ledger`. */
const pathOf = (folder: string, prefix: string): string => `^${folder}/${prefix}-[a-z0-9]+(?:-[a-z0-9]+)*$`;

const schemaName = (folder: string) => `${folder}.schema.json`;

/**
 * The body of a change in JSON Schema. Under `add` a record is held by the schema of its folder,
 * which lies beside this one. Under `update` the keys are those of its folder, of a rule those of
 * any kind, since the kind is in the rule's own file; their values are free: the check holds them
 * on the record as it would be.
 */
function withBody(schema: { properties: Record<string, Record<string, unknown>> }): void {
  const add: Record<string, unknown> = {};
  const update: Record<string, unknown> = {};
  for (const { folder, prefix } of FOLDERS.filter((each) => CHANGED.includes(each.folder))) {
    add[pathOf(folder, prefix)] = { $ref: schemaName(folder) };
    update[pathOf(folder, prefix)] = { type: 'object', minProperties: 1, propertyNames: { enum: keysOf(folder) } };
  }
  const { add: adds, update: updates, remove } = schema.properties;
  schema.properties.add = { description: adds?.description, type: 'object', minProperties: 1, patternProperties: add, additionalProperties: false };
  schema.properties.update = { description: updates?.description, type: 'object', minProperties: 1, patternProperties: update, additionalProperties: false };
  schema.properties.remove = { ...remove, uniqueItems: true, items: { type: 'string', pattern: `^(?:${CHANGED.join('|')})/${ID.source.slice(1, -1)}$` } };
}

/**
 * The scenario in JSON Schema: one that is not hidden needs its `feature`, and a hidden one holds
 * no `feature`, `trigger`, `init` or headings. A heading stands alone. A step runs a flow or enters a scenario,
 * and one that enters a scenario names no `in`. The check says each of these in its own words.
 */
function withScenario(schema: { properties: Record<string, Record<string, unknown>> } & Record<string, unknown>): void {
  Object.assign(schema, {
    if: { required: ['hidden'] },
    then: {
      not: { anyOf: [{ required: ['feature'] }, { required: ['trigger'] }, { required: ['init'] }] },
      properties: { steps: { items: { not: { type: 'object', required: ['stage'] } } } },
    },
    else: { required: ['feature'] },
  });
  const forms = (schema.properties['steps']?.['items'] as { anyOf?: Record<string, unknown>[] } | undefined)?.anyOf ?? [];
  const step = forms.find((form) => form['type'] === 'object');
  if (step !== undefined) {
    step['if'] = { required: ['stage'] };
    step['then'] = { maxProperties: 1 };
    step['else'] = {
      oneOf: [
        { required: ['flow'], not: { required: ['scenario'] } },
        { required: ['scenario'], not: { anyOf: [{ required: ['flow'] }, { required: ['in'] }] } },
      ],
    };
  }
}

/**
 * The JSON Schema of each folder and of the marker, written from the `zod` shapes: a file name,
 * such as `apps.schema.json`, and its text. `npm run schema` writes them into `schema/`.
 */
export function schemas(): Record<string, string> {
  const files: Record<string, string> = {};
  const write = (name: string, shape: z.ZodType): void => {
    const schema = cleaned(z.toJSONSchema(shape, { target: 'draft-7', io: 'input', unrepresentable: 'any' })) as { properties: Record<string, Record<string, unknown>> };
    if (name === 'flows') {
      // A call or a response stands alone. Store verbs can share a transaction.
      const mixed = [['send', 'reply'], ...STORE_VERBS.flatMap((verb) => [['send', verb], ['reply', verb]])];
      Object.assign(schema, { not: { anyOf: mixed.map((required) => ({ required })) } });
    }
    if (name === 'reviews') {
      const point = schema.properties.points.additionalProperties as Record<string, unknown>;
      point.allOf = [
        { if: { properties: { severity: { enum: ['block', 'question'] } } }, then: { required: ['recommendation'] } },
        { if: { properties: { severity: { const: 'question' } } }, then: { properties: { status: { not: { const: 'closed' } } } } },
        { if: { required: ['status'], properties: { status: { not: { const: 'open' } } } }, then: { required: ['comments'] } },
        {
          if: { required: ['status'], anyOf: [
            { properties: { status: { const: 'reopened' } } },
            { properties: { status: { const: 'settled' }, severity: { not: { const: 'question' } } } },
          ] },
          then: { properties: { comments: { minItems: 2 } } },
        },
      ];
    }
    if (name === 'changes') withBody(schema);
    if (name === 'scenarios') withScenario(schema);
    files[schemaName(name)] = JSON.stringify(schema, null, 2) + '\n';
  };
  for (const { folder } of FOLDERS) write(folder, SHAPES[folder] as z.ZodType);
  write('seefore', MarkerSchema);
  return files;
}
