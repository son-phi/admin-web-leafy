import { describe, expect, it } from 'vitest';
import { createIotNameRepository, plantKey, plantPath } from '../src/entities/IotNameRepository';

const repo = (docs: Record<string, Record<string, unknown>>) => createIotNameRepository(async (path) => {
  if (path.includes('denied')) throw new Error('permission-denied');
  return docs[path] ?? null;
});

describe('tên hiển thị trên trang IoT', () => {
  it('chọn đúng đường dẫn cây theo phạm vi và collection', () => {
    expect(plantPath({ scope: 'PERSONAL', scopeId: 'u1', userPlantId: 'p1', plantCollection: 'V2' }, null)).toBe('users/u1/plants/p1');
    expect(plantPath({ scope: 'PERSONAL', scopeId: 'u1', userPlantId: 'p1' }, null)).toBe('users/u1/user_plants/p1');
    expect(plantPath({ scope: 'GARDEN', scopeId: 'g1', userPlantId: 'p1' }, 'u1')).toBe('gardens/g1/plants/p1');
    expect(plantPath({ userPlantId: 'p1', plantCollection: 'V2' }, 'u1')).toBe('users/u1/plants/p1');
    expect(plantPath({ scope: 'GARDEN', userPlantId: 'p1' }, 'u1')).toBeNull();
  });

  it('chủ sở hữu: họ tên, rồi email, rồi null khi thiếu hồ sơ hoặc bị từ chối', async () => {
    const names = await repo({ 'users/a': { fullName: ' An ', email: 'a@x.test' }, 'users/b': { fullName: '', email: 'b@x.test' } })
      .getOwnerNames(['a', 'b', 'missing', 'denied']);
    expect(names).toEqual({
      a: { name: 'An', email: 'a@x.test' }, b: { name: 'b@x.test', email: 'b@x.test' },
      missing: { name: null, email: '' }, denied: { name: null, email: '' },
    });
  });

  it('cây: đọc name (V2) và nickname (cũ, vườn chung)', async () => {
    const v2 = { scope: 'PERSONAL', scopeId: 'u', userPlantId: 'p', plantCollection: 'V2' };
    const old = { scope: 'PERSONAL', scopeId: 'u', userPlantId: 'p' };
    const garden = { scope: 'GARDEN', scopeId: 'g', userPlantId: 'p' };
    const gone = { ...v2, userPlantId: 'gone' };
    const names = await repo({ 'users/u/plants/p': { name: 'Lan ý' }, 'users/u/user_plants/p': { nickname: 'Trầu bà' }, 'gardens/g/plants/p': { nickname: 'Hồng' } })
      .getPlantNames([v2, old, garden, gone], 'u');
    expect([v2, old, garden, gone].map((r) => names[plantKey(r)])).toEqual(['Lan ý', 'Trầu bà', 'Hồng', null]);
  });
});
