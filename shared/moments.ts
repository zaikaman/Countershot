interface Moment {
  sourceVersionId: string;
  selectedMs: number;
  updatedAt: string;
}

// A moment belongs to one immutable version of the original. Friends' cuts
// have different clocks, and their trim, question and reply time can differ.
export function momentKey(w: Moment) {
  return w.sourceVersionId + ':' + w.selectedMs;
}

export function groupMoments<T extends Moment>(wishes: readonly T[]) {
  const groups = new Map<string, T[]>();
  for (const wish of [...wishes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
    const key = momentKey(wish);
    const list = groups.get(key);
    if (list) list.push(wish);
    else groups.set(key, [wish]);
  }
  return groups;
}
