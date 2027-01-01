/** The rows still to write: repeated ids removed, then cut to the room left for the visit. */
export function eventsToInsert<T extends { id: string }>(
  rows: T[],
  storedIds: ReadonlySet<string>,
  storedCount: number,
  limit: number,
): T[] {
  const fresh = new Map<string, T>();
  for (const row of rows) {
    if (!storedIds.has(row.id)) fresh.set(row.id, row);
  }
  return [...fresh.values()].slice(0, Math.max(0, limit - storedCount));
}
