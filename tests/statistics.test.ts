import { describe, expect, it } from 'vitest';
import { createAccountController } from '../src/controllers/AccountController';
import { createStatisticController } from '../src/controllers/StatisticController';
import { resolveRange } from '../src/utils/dateRange';
import { buckets } from '../src/utils/groupByPeriod';

const NOW = new Date(2026, 10, 26, 15, 30); // 26/11/2026 15:30 giờ địa phương

describe('date ranges and buckets (bước 4)', () => {
  it('builds 7/30 daily buckets ending today and 12 monthly buckets ending this month', () => {
    const week = buckets(resolveRange('7d', NOW));
    expect(week.map((b) => b.label)).toEqual(['20/11', '21/11', '22/11', '23/11', '24/11', '25/11', '26/11']);
    expect(buckets(resolveRange('30d', NOW))).toHaveLength(30);
    const year = buckets(resolveRange('12m', NOW));
    expect(year).toHaveLength(12);
    expect([year[0].label, year[11].label]).toEqual(['12/2025', '11/2026']);
    expect(year[11].end).toEqual(new Date(2026, 11, 1));
  });

  it('groups custom ranges by day up to 62 days, by month beyond, clipping the edge months', () => {
    const short = resolveRange('custom', NOW, '2026-09-26', '2026-11-26');
    expect(short.granularity).toBe('day');
    expect(buckets(short)).toHaveLength(62);
    const long = resolveRange('custom', NOW, '2026-03-15', '2026-11-26');
    expect(long.granularity).toBe('month');
    const b = buckets(long);
    expect(b[0]).toMatchObject({ label: '03/2026', start: new Date(2026, 2, 15) });
    expect(b.at(-1)).toMatchObject({ label: '11/2026', end: new Date(2026, 10, 27) });
  });

  it('rejects invalid custom ranges with INVALID_RANGE (4a)', () => {
    for (const [from, to] of [['', '2026-11-01'], ['2026-11-10', '2026-11-01'], ['2026-11-01', '2026-11-27'], ['2026-02-30', '2026-03-01']]) {
      expect(() => resolveRange('custom', NOW, from, to)).toThrow('Khoảng thời gian không hợp lệ');
    }
  });
});

// Bộ đếm giả (không phải dữ liệu mock của web): ghi lại lời gọi để kiểm tra controller truy vấn gì.
function fakes() {
  const calls: string[] = [];
  const track = <T extends object>(name: string, impl: T): T =>
    new Proxy(impl, { get: (t, k) => { calls.push(`${name}.${String(k)}`); return Reflect.get(t, k); } });
  const userStat = track('user', {
    countUsers: async () => 5, countNewUsers: async () => 1,
    countUserByPeriod: async (list: unknown[]) => list.map((_, i) => (i === 0 ? 2 : 0)),
    countUsersByStatus: async () => ({ active: 4, locked: 1 }),
  });
  const plantStat = track('plant', {
    countPlants: async () => 38, countPlantByPeriod: async (list: unknown[]) => list.map(() => 1),
    countPlantBySpecies: async (s: { id: string; commonName: string }[]) => s.map((x, i) => ({ id: x.id, name: x.commonName, count: 6 - i })),
  });
  const deviceStat = track('device', {
    countDevicesAndOnline: async () => ({ total: 1, online: 0 }), countDeviceByPeriod: async (l: unknown[]) => l.map(() => 0),
    countWateringByTrigger: async (l: unknown[]) => ({ auto: l.map(() => 0), manual: l.map(() => 0) }), getDisconnectedDevices: async () => [],
  });
  const species = track('species', {
    getAllSpecies: async () => ({ items: [], cursor: null, more: false }), getSpeciesById: async () => null, countSpecies: async () => 6,
    countPlantsBySpecies: async () => 0, getImages: async () => [],
    getSpeciesList: async () => Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, commonName: `Loài ${i}` })),
  });
  return { calls, userStat, plantStat, deviceStat, species };
}

describe('statistic controller', () => {
  it('builds the overview and series with zero-filled buckets, top 5 species', async () => {
    const f = fakes();
    const stats = createStatisticController(f.userStat, f.plantStat, f.deviceStat, f.species, { iot: false });
    expect(await stats.getOverview(NOW)).toEqual({ users: 5, newUsersThisMonth: 1, plants: 38, devices: null, online: null });
    const users = await stats.getStatistic('users', resolveRange('7d', NOW), NOW);
    expect(users).toMatchObject({ type: 'users', active: 4, locked: 1, empty: false });
    expect(users.type === 'users' && users.series.map((s) => s.newUsers)).toEqual([2, 0, 0, 0, 0, 0, 0]);
    const plants = await stats.getStatistic('plants', resolveRange('12m', NOW), NOW);
    expect(plants.type === 'plants' && plants.top5.map((s) => s.count)).toEqual([6, 5, 4, 3, 2]);
  });

  it('never touches IoT data when IoT is disabled (overview, device tab)', async () => {
    const f = fakes();
    const stats = createStatisticController(f.userStat, f.plantStat, f.deviceStat, f.species, { iot: false });
    await stats.getOverview(NOW);
    await expect(stats.getStatistic('devices', resolveRange('7d', NOW), NOW)).rejects.toThrow('Thống kê thiết bị IoT chưa được kích hoạt');
    expect(f.calls.filter((c) => c.startsWith('device.'))).toEqual([]);
    const withIot = createStatisticController(f.userStat, f.plantStat, f.deviceStat, f.species, { iot: true });
    expect(await withIot.getOverview(NOW)).toMatchObject({ devices: 1, online: 0 });
  });

  it('flags an empty range (6a) and maps failures to LOAD_FAILED (5a)', async () => {
    const f = fakes();
    const zero = { ...f.userStat, countUserByPeriod: async (l: unknown[]) => l.map(() => 0) };
    expect((await createStatisticController(zero, f.plantStat, f.deviceStat, f.species, { iot: false }).getStatistic('users', resolveRange('7d', NOW), NOW)).empty).toBe(true);
    const broken = { ...f.userStat, countUserByPeriod: async () => { throw new Error('offline'); } };
    await expect(createStatisticController(broken, f.plantStat, f.deviceStat, f.species, { iot: false }).getStatistic('users', resolveRange('7d', NOW), NOW))
      .rejects.toThrow('Không thể tải dữ liệu, vui lòng thử lại');
  });
});

describe('account controller without Cloud Functions', () => {
  it('blocks locking with a clear message and skips device counts when IoT is off', async () => {
    const usage: (boolean | undefined)[] = [];
    const user = { id: 'u1', fullName: 'A', email: 'a@x.test', avatarUrl: '', role: 'user', status: 'active' as const, createdAt: null, lastLoginAt: null };
    const users = {
      getAllUser: async () => ({ items: [user], cursor: null, more: false }), getUserDetail: async () => user,
      countPlantsByUser: async () => 2,
      countUsage: async (_uid: string, includeDevices?: boolean) => { usage.push(includeDevices); return { plants: 2, devices: includeDevices ? 1 : null, diagnoses: 0 }; },
    };
    const callables = {
      saveSpecies: async () => ({ id: 'x' }), saveDisease: async () => ({ id: 'x' }), deleteSpecies: async () => undefined, deleteDisease: async () => undefined,
      setAccountStatus: async () => { throw new Error('should not be called'); },
      getUserAuthInfo: async () => { throw new Error('functions missing'); },
      deleteIotDevice: async () => ({ id: 'x' }),
      speciesImages: async () => ({ imageId: 'x', imageCount: 0 }),
    };
    const accounts = createAccountController(users, { getLockHistory: async () => [] }, callables, { iot: false, functions: false });
    expect(accounts.precheck(user, 'admin')).toBe('Chức năng này cần Cloud Functions, chưa được triển khai cho project này');
    const detail = await accounts.getAccountDetail('u1');
    expect(detail.usage.devices).toBeNull();
    expect(detail.lastLogin).toBeNull(); // không có Functions → không có giờ đăng nhập từ Auth, không lỗi trang
    expect(usage).toEqual([false]);
    const withFunctions = createAccountController(users, { getLockHistory: async () => [] }, callables, { iot: false, functions: true });
    expect(withFunctions.precheck(user, 'admin')).toBeNull();
    expect(withFunctions.precheck(user, 'u1')).toBe('Không thể khóa tài khoản đang đăng nhập');
  });
});
