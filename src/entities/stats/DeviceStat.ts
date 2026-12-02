// Entity thống kê thiết bị IoT: getDeviceOverview / getDeviceStat.
// Danh sách thiết bị: devices; trạng thái kết nối: iotShadows/{id}/status.
import {
  collection, collectionGroup, doc, getCountFromServer, getDoc, getDocs, limit, orderBy, query, where, type Firestore, type Query,
} from 'firebase/firestore';
import { ONLINE_THRESHOLD_MS } from '../../../shared/catalog';
import { countInBuckets, type Bucket } from '../../utils/groupByPeriod';
import type { MockStore } from '../mock/store';

export const DISCONNECTED_MS = 24 * 3600_000;

export type DisconnectedDevice = { id: string; name: string; userId: string; lastSeen: Date };

export interface DeviceStat {
  /** countDevicesAndOnline: tổng thiết bị đã đăng ký và số đang trực tuyến (now − lastSeen ≤ 5 phút). */
  countDevicesAndOnline(now: Date): Promise<{ total: number; online: number }>;
  /** countDeviceByPeriod: số thiết bị đăng ký mới theo từng mốc. */
  countDeviceByPeriod(list: Bucket[]): Promise<number[]>;
  /** countWateringByTrigger: lượt tưới AUTO / MANUAL theo từng mốc. */
  countWateringByTrigger(list: Bucket[]): Promise<{ auto: number[]; manual: number[] }>;
  /** Thiết bị mất kết nối > 24 giờ (lâu nhất trước), tối đa `max`. */
  getDisconnectedDevices(now: Date, max: number): Promise<DisconnectedDevice[]>;
}

// Production contract verified 02/12/2026: milliseconds, ownerId and Firestore shadows.
export function createFirebaseDeviceStat(db: Firestore): DeviceStat {
  const count = async (q: Query) => (await getCountFromServer(q)).data().count;
  const inBucket = (field: string, b: Bucket) => [where(field, '>=', b.start.getTime()), where(field, '<', b.end.getTime())];
  const shadows = collection(db, 'iotShadows');
  return {
    async countDevicesAndOnline(now) {
      const [total, online] = await Promise.all([
        count(collection(db, 'devices')),
        count(query(shadows, where('status.online', '==', true),
          where('status.lastSeenAtMs', '>=', now.getTime() - ONLINE_THRESHOLD_MS),
          where('status.lastSeenAtMs', '<=', now.getTime()))),
      ]);
      return { total, online };
    },
    countDeviceByPeriod: (list) => Promise.all(list.map((b) => count(query(collection(db, 'devices'), ...inBucket('createdAtMs', b))))),
    async countWateringByTrigger(list) {
      const logs = collectionGroup(db, 'wateringLogs');
      const byReason = (reason: string) => Promise.all(list.map((b) => count(query(logs, where('reason', '==', reason), ...inBucket('startedAtMs', b)))));
      const [auto, manual] = await Promise.all([byReason('AUTO'), byReason('MANUAL')]);
      return { auto, manual };
    },
    async getDisconnectedDevices(now, max) {
      const snap = await getDocs(query(shadows, where('status.lastSeenAtMs', '>', 0),
        where('status.lastSeenAtMs', '<', now.getTime() - DISCONNECTED_MS),
        orderBy('status.lastSeenAtMs'), limit(max)));
      const rows = await Promise.all(snap.docs.map(async (shadow) => {
        const device = await getDoc(doc(db, 'devices', shadow.id));
        if (!device.exists()) return null;
        return { id: device.id, name: String(device.get('name') ?? device.id),
          userId: String(device.get('ownerId') ?? ''), lastSeen: new Date(Number(shadow.get('status.lastSeenAtMs'))) };
      }));
      return rows.filter((row): row is DisconnectedDevice => row !== null);
    },
  };
}

export function createMockDeviceStat(store: MockStore, assertAdmin: () => void): DeviceStat {
  return {
    async countDevicesAndOnline(now) {
      assertAdmin();
      const devices = store.data.devices;
      return { total: devices.length, online: devices.filter((d) => now.getTime() - d.lastSeen <= ONLINE_THRESHOLD_MS).length };
    },
    async countDeviceByPeriod(list) { assertAdmin(); return countInBuckets(store.data.devices.map((d) => d.registeredAt), list); },
    async countWateringByTrigger(list) {
      assertAdmin();
      const times = (t: 'AUTO' | 'MANUAL') => store.data.wateringLogs.filter((w) => w.trigger === t).map((w) => w.startedAt);
      return { auto: countInBuckets(times('AUTO'), list), manual: countInBuckets(times('MANUAL'), list) };
    },
    async getDisconnectedDevices(now, max) {
      assertAdmin();
      return store.data.devices
        .filter((d) => now.getTime() - d.lastSeen > DISCONNECTED_MS)
        .sort((a, b) => a.lastSeen - b.lastSeen)
        .slice(0, max)
        .map((d) => ({ id: d.id, name: d.name, userId: d.userId, lastSeen: new Date(d.lastSeen) }));
    },
  };
}
