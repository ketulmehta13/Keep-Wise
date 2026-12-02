/**
 * Opaque keyset cursor over (createdAt desc, _id desc). Stable under inserts,
 * unlike offset pagination, so infinite scroll never shows duplicates.
 */
export function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.getTime()}:${id}`).toString('base64url');
}

export function decodeCursor(cursor: string): { createdAt: Date; id: string } | null {
  try {
    const [ms, id] = Buffer.from(cursor, 'base64url').toString('utf8').split(':');
    const time = Number(ms);
    if (!Number.isFinite(time) || !id || !/^[a-f\d]{24}$/i.test(id)) return null;
    return { createdAt: new Date(time), id };
  } catch {
    return null;
  }
}
