export function paginate<T>(items: readonly T[], options: { cursor?: number; limit?: number }): { items: T[]; nextCursor?: number; total: number } {
  const limit = Math.max(1, Math.min(options.limit ?? 20, 100));
  const cursor = Math.max(0, options.cursor ?? 0);
  const page = items.slice(cursor, cursor + limit);
  const next = cursor + page.length < items.length ? cursor + page.length : undefined;
  return next === undefined ? { items: page, total: items.length } : { items: page, nextCursor: next, total: items.length };
}
