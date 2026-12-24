import { beforeEach, describe, expect, it, vi } from 'vitest';

type Data = Record<string, unknown>;
const state = vi.hoisted(() => ({ docs: new Map<string, Data>(), rtdb: [] as Data[], failRecursive: false }));

vi.mock('firebase-functions', () => ({ logger: { warn: vi.fn(), error: vi.fn() } }));
vi.mock('firebase-functions/v2/https', () => ({
  HttpsError: class extends Error {
    constructor(public code: string, message: string, public details?: unknown) { super(message); }
  },
  onCall: (_options: unknown, handler: unknown) => handler,
}));
vi.mock('firebase-admin/database', () => ({ getDatabase: () => ({ ref: () => ({ update: async (d: Data) => { state.rtdb.push(d); } }) }) }));
vi.mock('firebase-admin/firestore', () => {
  const DELETE = Symbol('delete');
  const merge = (path: string, data: Data) =>
    state.docs.set(path, Object.fromEntries(Object.entries({ ...state.docs.get(path), ...data }).filter(([, v]) => v !== DELETE)));
  const under = (path: string) => [...state.docs.keys()].filter((p) => p === path || p.startsWith(`${path}/`));
  const snapshot = (path: string) => {
    const d = state.docs.get(path);
    return { ref: docRef(path), exists: d !== undefined, data: () => d, get: (k: string) => d?.[k] };
  };
  const query = (name: string, field: string, value: unknown, max = Infinity) => ({
    limit: (n: number) => query(name, field, value, n),
    get: async () => {
      const docs = [...state.docs].filter(([p, d]) => p.split('/').slice(0, -1).join('/') === name && d[field] === value)
        .slice(0, max).map(([p]) => snapshot(p));
      return { docs, empty: !docs.length, size: docs.length };
    },
  });
  const collection = (name: string) => ({
    path: name,
    doc: (id = `auto-${state.docs.size}`) => docRef(`${name}/${id}`),
    where: (field: string, _op: string, value: unknown) => query(name, field, value),
    listDocuments: async () => under(name).filter((p) => p.split('/').length === name.split('/').length + 1).map(docRef),
  });
  type Ref = { id: string; path: string } & Record<string, unknown>;
  const docRef = (path: string): Ref => ({
    id: path.split('/').at(-1)!, path,
    collection: (name: string) => collection(`${path}/${name}`),
    listCollections: async () => [...new Set(under(path).filter((p) => p !== path).map((p) => p.slice(path.length + 1).split('/')[0]))]
      .map((name) => collection(`${path}/${name}`)),
    update: async (d: Data) => merge(path, d),
    delete: async () => { state.docs.delete(path); },
  });
  return {
    FieldValue: { delete: () => DELETE },
    getFirestore: () => ({
      collection,
      batch: () => {
        const paths: string[] = [];
        return { delete: (r: Ref) => paths.push(r.path), commit: async () => paths.forEach((p) => state.docs.delete(p)) };
      },
      recursiveDelete: async (target: { path: string }) => {
        if (state.failRecursive) throw new Error('firestore down');
        under(target.path).forEach((p) => state.docs.delete(p));
      },
      runTransaction: (fn: (tx: unknown) => Promise<void>) => fn({
        get: async (r: Ref) => snapshot(r.path),
        update: (r: Ref, d: Data) => merge(r.path, d),
        create: (r: Ref, d: Data) => state.docs.set(r.path, d),
      }),
    }),
  };
});

import { deleteIotDevice } from './iotDevices';

const call = deleteIotDevice as unknown as (r: { auth?: { uid: string; token: Data }; data: unknown }) => Promise<unknown>;
const auth = { uid: 'admin-1', token: { admin: true } };
const remove = (id: string) => call({ auth, data: { id } });
const audits = () => [...state.docs].filter(([p]) => p.startsWith('iotAdminAudit/')).map(([, d]) => d);

describe('deleteIotDevice', () => {
  beforeEach(() => {
    vi.stubEnv('GCLOUD_PROJECT', 'demo-leafy-admin');
    state.docs.clear();
    state.rtdb = [];
    state.failRecursive = false;
    for (const id of ['d1', 'd2']) {
      state.docs.set(`devices/${id}`, { name: id, lifecycle: 'RETIRED', ownerId: null, thingsboardDeviceId: `tb-${id}` });
      state.docs.set(`devices/${id}/nodes/node_1`, {});
      state.docs.set(`devices/${id}/nodes/node_1/assignments/a`, {});
      state.docs.set(`devices/${id}/wateringLogs/w`, {});
      state.docs.set(`iotShadows/${id}`, {});
      state.docs.set(`iotSampleWatermarks/${id}_node_1`, {});
      state.docs.set(`iotCareRuns/run-${id}`, { deviceId: id, state: 'RUNNING' });
      state.docs.set(`iotDeviceOperations/op-${id}`, { deviceId: id });
      for (const c of ['iotThingsboardDevices', 'iotEnrollments', 'iotPlantLinks', 'iotOutbox', 'iotInbox']) state.docs.set(`${c}/${id}`, { deviceId: id });
    }
  });

  it('xóa thiết bị và dữ liệu liên quan, giữ thiết bị khác và nhật ký', async () => {
    const other = [...state.docs].filter(([p]) => p.includes('d2'));
    await expect(remove('d1')).resolves.toEqual({ id: 'd1' });
    expect([...state.docs.keys()].filter((p) => p.includes('d1')).sort()).toEqual(['iotCareRuns/run-d1', 'iotDeviceOperations/op-d1']);
    expect(state.docs.get('iotCareRuns/run-d1')).toMatchObject({ state: 'UNKNOWN' });
    expect([...state.docs].filter(([p]) => p.includes('d2'))).toEqual(other);
    expect(state.rtdb).toEqual([{ 'iot/v1/deviceAccess/d1': null, 'iot/v1/devices/d1': null }]);
    expect(audits()).toMatchObject([{ actorUid: 'admin-1', action: 'DELETE_DEVICE', deviceId: 'd1', thingsboardDeviceId: 'tb-d1' }]);
  });

  it('từ chối thiết bị còn dùng, còn chủ hoặc đang có yêu cầu khác', async () => {
    for (const patch of [{ lifecycle: 'CLAIMED' }, { lifecycle: undefined }, { lifecycle: 'UNCLAIMED' }, { lifecycle: 'RETIRING' }, { lifecycle: 'PREPARING' }, { ownerId: 'u1' }, { deviceOperationId: 'op' }]) {
      state.docs.set('devices/d1', { lifecycle: 'RETIRED', ownerId: null, ...patch });
      await expect(remove('d1')).rejects.toMatchObject({ details: { code: 'IOT_DEVICE_NOT_RETIRED' } });
    }
    expect(state.docs.has('devices/d1/wateringLogs/w')).toBe(true);
    expect(state.rtdb).toEqual([]);
  });

  it('cho xóa thiết bị chuẩn bị lỗi; ID không tồn tại hoặc sai định dạng bị từ chối', async () => {
    state.docs.set('devices/d1', { lifecycle: 'PREPARATION_FAILED', ownerId: null });
    await expect(remove('d1')).resolves.toEqual({ id: 'd1' });
    await expect(remove('missing')).rejects.toMatchObject({ details: { code: 'NOT_FOUND' } });
    await expect(remove('a/b')).rejects.toMatchObject({ details: { code: 'INVALID_INPUT' } });
  });

  it('lỗi giữa chừng: giữ thiết bị để thử lại, không ghi nhật ký hai lần', async () => {
    state.failRecursive = true;
    await expect(remove('d1')).rejects.toMatchObject({ details: { code: 'IOT_DELETE_INCOMPLETE' } });
    expect(state.docs.get('devices/d1')).toMatchObject({ lifecycle: 'RETIRED' });
    state.failRecursive = false;
    await expect(remove('d1')).resolves.toEqual({ id: 'd1' });
    expect(audits()).toHaveLength(1);
  });

  it('chỉ admin được gọi', async () => {
    await expect(call({ data: { id: 'd1' } })).rejects.toMatchObject({ code: 'unauthenticated' });
    await expect(call({ auth: { uid: 'u', token: {} }, data: { id: 'd1' } })).rejects.toMatchObject({ code: 'permission-denied' });
    expect(state.docs.has('devices/d1')).toBe(true);
  });
});
