// Kinds: the word and the icon of each kind of record, and the tile of a kind.
import { AppWindow, Boxes, Braces, Compass, Cpu, Database, FolderGit2, Group, Link2, ListChecks, Network, PencilRuler, Puzzle, Route, Table2, UserRound, Workflow } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { IconTile } from './tiles.tsx';

/** What each kind of thing is called on its box and in its row, and its icon. */
export const KIND: Record<string, { word: string; icon: LucideIcon }> = {
  people: { word: 'Person', icon: UserRound },
  systems: { word: 'System', icon: Network },
  groups: { word: 'Group', icon: Group },
  apps: { word: 'App', icon: AppWindow },
  stores: { word: 'Store', icon: Database },
  components: { word: 'Component', icon: Boxes },
  resources: { word: 'Resource', icon: Table2 },
};

/** The words and icons of the records that are not things; their tiles are neutral. */
export const OTHER: Record<string, { word: string; icon: LucideIcon }> = {
  connections: { word: 'Connection', icon: Link2 },
  technologies: { word: 'Technology', icon: Cpu },
  repositories: { word: 'Repository', icon: FolderGit2 },
  data: { word: 'Data', icon: Braces },
  flows: { word: 'Flow', icon: Workflow },
  features: { word: 'Feature', icon: Puzzle },
  scenarios: { word: 'Scenario', icon: Route },
  rules: { word: 'Rule', icon: ListChecks },
  context: { word: 'Context', icon: Compass },
  changes: { word: 'Change', icon: PencilRuler },
};

/** The icon of a kind of record. */
export const iconOf = (kind: string): LucideIcon => KIND[kind]?.icon ?? OTHER[kind]?.icon ?? Boxes;

/** The word of a kind of record: "App", "Flow". */
export const wordOf = (kind: string): string => KIND[kind]?.word ?? OTHER[kind]?.word ?? kind;

/** The type of a thing in words: "System", or "Store · database" when the record names its own kind. */
export function typeWords(kind: string, type?: unknown): string {
  const word = wordOf(kind);
  return typeof type === 'string' ? `${word} · ${type}` : word;
}

/** The folders whose records have a colour of their own: the things, but a resource, which has none. */
const COLOURED: readonly string[] = ['people', 'systems', 'apps', 'stores', 'components'];

/** The tile of a record's kind, in its colour; neutral for a record that is no thing. */
export function KindTile({ kind, size }: { kind: string; size?: 'sm' }) {
  return <IconTile icon={iconOf(kind)} kind={COLOURED.includes(kind) ? kind : undefined} size={size} />;
}
