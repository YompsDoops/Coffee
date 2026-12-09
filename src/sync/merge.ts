import { SYNCED_TABLES, type Snapshot } from '../db/schema';

type Row = { id: string; updatedAt: number };

/** Per table, per id: higher updatedAt wins; tie keeps local. */
export function mergeSnapshots(local: Snapshot, remote: Snapshot | null): Snapshot {
  if (!remote) return local;
  const out: Snapshot = { ...local, exportedAt: Math.max(local.exportedAt, remote.exportedAt) };
  for (const t of SYNCED_TABLES) {
    const byId = new Map<string, Row>((local[t] as Row[]).map((r) => [r.id, r]));
    for (const r of remote[t] as Row[]) {
      const l = byId.get(r.id);
      if (!l || r.updatedAt > l.updatedAt) byId.set(r.id, r);
    }
    (out[t] as Row[]) = [...byId.values()];
  }
  return out;
}

const canon = (v: unknown): string =>
  JSON.stringify(v, (_k, val) =>
    val && typeof val === 'object' && !Array.isArray(val)
      ? Object.fromEntries(Object.entries(val).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : val);

/** True when both snapshots hold identical records; ignores exportedAt and row order. */
export function sameContent(a: Snapshot, b: Snapshot): boolean {
  if (a.schemaVersion !== b.schemaVersion) return false;
  for (const t of SYNCED_TABLES) {
    const x = a[t] as Row[];
    const y = b[t] as Row[];
    if (x.length !== y.length) return false;
    const ym = new Map(y.map((r) => [r.id, canon(r)]));
    for (const r of x) if (ym.get(r.id) !== canon(r)) return false;
  }
  return true;
}
