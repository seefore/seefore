/**
 * The folders of a model, in the order of `spec/01-base.md`, with the word each id of
 * the folder begins with and what one record of it is called. A change and a review are no
 * records of the model: a change proposes records, and a review reads a change.
 */
export const FOLDERS = [
  { folder: 'features', prefix: 'feature', noun: 'a feature' },
  { folder: 'systems', prefix: 'system', noun: 'a system' },
  { folder: 'people', prefix: 'person', noun: 'a person' },
  { folder: 'groups', prefix: 'group', noun: 'a group' },
  { folder: 'apps', prefix: 'app', noun: 'an app' },
  { folder: 'components', prefix: 'component', noun: 'a component' },
  { folder: 'stores', prefix: 'store', noun: 'a store' },
  { folder: 'resources', prefix: 'resource', noun: 'a resource' },
  { folder: 'connections', prefix: 'connection', noun: 'a connection' },
  { folder: 'technologies', prefix: 'tech', noun: 'a technology' },
  { folder: 'data', prefix: 'data', noun: 'a Data' },
  { folder: 'flows', prefix: 'flow', noun: 'a flow' },
  { folder: 'scenarios', prefix: 'scenario', noun: 'a scenario' },
  { folder: 'rules', prefix: 'rule', noun: 'a rule' },
  { folder: 'context', prefix: 'context', noun: 'a context line' },
  { folder: 'repositories', prefix: 'repo', noun: 'a repository' },
  { folder: 'changes', prefix: 'change', noun: 'a change' },
  { folder: 'reviews', prefix: 'review', noun: 'a review' },
] as const;

export type Folder = (typeof FOLDERS)[number]['folder'];

/** The folders by name. */
export const FOLDER_NAMES: readonly string[] = FOLDERS.map((each) => each.folder);

/** The word an id of a folder begins with, as `apps` to `app`. */
export const PREFIX: Readonly<Record<string, string>> = Object.fromEntries(FOLDERS.map((each) => [each.folder, each.prefix]));

/** What one record of a folder is called, with its article: "an app". */
export const NOUN: Readonly<Record<string, string>> = Object.fromEntries(FOLDERS.map((each) => [each.folder, each.noun]));

/** The folder whose word an id begins with, as `app-gateway` to `apps`; none for an id with no folder's word. */
export function folderOfId(id: string): string | undefined {
  return FOLDERS.find((each) => id.startsWith(`${each.prefix}-`) && id.length > each.prefix.length + 1)?.folder;
}

/** Whether a folder holds records of the model: all but the changes and the reviews. */
export const ofModel = (folder: string): boolean => folder !== 'changes' && folder !== 'reviews';

/** The form of a record's id in its folder: its folder's word, then lowercase words of letters and digits. */
export function idFits(folder: string, id: string): boolean {
  const prefix = PREFIX[folder];
  return prefix !== undefined && id.length <= 80 && new RegExp(`^${prefix}-[a-z0-9]+(?:-[a-z0-9]+)*$`).test(id);
}

/** The verbs of a flow: a send, a reply in format 3, or store verbs that commit together. Here, apart from the shapes, so that the page can read them. */
export const STORE_VERBS = ['create', 'read', 'update', 'delete'] as const;
export const LEGACY_VERBS = ['send', ...STORE_VERBS] as const;
export const VERBS = ['send', 'reply', ...STORE_VERBS] as const;

export type Format = 2 | 3;

/** Connection references are keys in format 3 and values in format 2. */
export function connectionsOf(operation: unknown): string[] {
  return typeof operation === 'string' ? [operation] : Array.isArray(operation) ? operation.filter((id): id is string => typeof id === 'string') : operation && typeof operation === 'object' ? Object.keys(operation) : [];
}
