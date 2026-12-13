/** A direct parent may be a boundary. Its owner is always an app or a system.
 * Leave a broken boundary unresolved so its dependants do not guess a host. */
export function ownerOf(parent: string, groupIn: (id: string) => unknown): string | undefined {
  if (!parent.startsWith('group-')) return parent;
  const owner = groupIn(parent);
  return typeof owner === 'string' ? owner : undefined;
}

/** One placement per host. Retain the order and duplicates for component-in. */
export function componentHosts(parents: readonly string[], groupIn: (id: string) => unknown): string[] | undefined {
  const hosts: string[] = [];
  for (const parent of parents) {
    const host = ownerOf(parent, groupIn);
    if (host === undefined) return undefined;
    hosts.push(host);
  }
  return hosts;
}
