import { describe, expect, it } from 'vitest';
import { bucketIndex, isOnline } from '../src/entities/stats/DeviceStat';

const NOW = new Date('2026-12-11T10:00:00Z');
const b = (s: string, e: string) => ({ label: s, start: new Date(s), end: new Date(e) });

describe('DeviceStat helpers', () => {
  it('bucketIndex: mốc nửa mở [start, end)', () => {
    const list = [b('2026-12-01', '2026-12-02'), b('2026-12-02', '2026-12-03')];
    expect(bucketIndex(list, new Date('2026-12-01T12:00:00Z').getTime())).toBe(0);
    expect(bucketIndex(list, new Date('2026-12-02').getTime())).toBe(1);
    expect(bucketIndex(list, new Date('2026-12-03').getTime())).toBe(-1);
  });
  it('isOnline: cần online=true và lastSeen trong 5 phút', () => {
    const t = NOW.getTime();
    expect(isOnline({ online: true, lastSeenAtMs: t - 60_000 }, NOW)).toBe(true);
    expect(isOnline({ online: true, lastSeenAtMs: t - 6 * 60_000 }, NOW)).toBe(false);
    expect(isOnline({ online: false, lastSeenAtMs: t }, NOW)).toBe(false);
    expect(isOnline(null, NOW)).toBe(false);
  });
});
