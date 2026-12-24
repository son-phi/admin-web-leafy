// Entity thống kê thiết bị IoT: getDeviceOverview / getDeviceStat.
// Production (đối chiếu 11/12/2026):
// - `devices/{id}`: createdAtMs, ownerId, name, lifecycle (… | RETIRED) – admin đọc được.
// - `devices/{id}/wateringLogs/{id}`: reason (AUTO | MANUAL), startedAtMs – admin đọc được.
// - Trạng thái kết nối nằm ở `iotShadows/{id}.status`, nhưng Rules production KHÔNG cho admin đọc,
//   nên lấy qua backend IoT (GET /devices/{id} → status.online, status.lastSeenAtMs).
// Không dùng truy vấn cần composite/collection-group index (production chưa có): số thiết bị nhỏ,
// đọc danh sách rồi đếm phía trình duyệt.
import { collection, getDocs, query, where, type Firestore } from 'firebase/firestore';
import { ONLINE_THRESHOLD_MS } from '../../../shared/catalog';
import { type Bucket } from '../../utils/groupByPeriod';

export const DISCONNECTED_MS = 24 * 3600_000;

export type DisconnectedDevice = { id: string; name: string; userId: string; lastSeen: Date };
export type DeviceStatus = { online: boolean; lastSeenAtMs: number } | null;

export interface DeviceStat {
  /** countDevicesAndOnline: tổng thiết bị đang sử dụng (bỏ RETIRED) và số đang trực tuyến (now − lastSeen ≤ 5 phút). */
  countDevicesAndOnline(now: Date): Promise<{ total: number; online: number }>;
  /** countDeviceByPeriod: số thiết bị đăng ký mới theo từng mốc. */
  countDeviceByPeriod(list: Bucket[]): Promise<number[]>;
  /** countWateringByTrigger: lượt tưới AUTO / MANUAL theo từng mốc. */
  countWateringByTrigger(list: Bucket[]): Promise<{ auto: number[]; manual: number[] }>;
  /** Thiết bị mất kết nối > 24 giờ (lâu nhất trước), tối đa `max`. */
  getDisconnectedDevices(now: Date, max: number): Promise<DisconnectedDevice[]>;
}

type DeviceRow = { id: string; name: string; ownerId: string; createdAtMs: number; retired: boolean };

/** Chỉ số mốc chứa `ms`, hoặc -1. */
export function bucketIndex(list: Bucket[], ms: number): number {
  return list.findIndex((b) => ms >= b.start.getTime() && ms < b.end.getTime());
}

export const isOnline = (status: DeviceStatus, now: Date) =>
  !!status && status.online && status.lastSeenAtMs <= now.getTime() && now.getTime() - status.lastSeenAtMs <= ONLINE_THRESHOLD_MS;

export function createFirebaseDeviceStat(db: Firestore, getStatus: (id: string) => Promise<DeviceStatus>): DeviceStat {
  async function devices(): Promise<DeviceRow[]> {
    const snap = await getDocs(collection(db, 'devices'));
    return snap.docs.map((d) => ({
      id: d.id,
      name: String(d.get('name') ?? d.id),
      ownerId: String(d.get('ownerId') ?? ''),
      createdAtMs: Number(d.get('createdAtMs') ?? 0),
      retired: d.get('lifecycle') === 'RETIRED',
    }));
  }
  /** Trạng thái các thiết bị đang sử dụng; lỗi từng thiết bị coi như chưa có dữ liệu. */
  async function statuses() {
    const active = (await devices()).filter((d) => !d.retired);
    return Promise.all(active.map(async (d) => ({ device: d, status: await getStatus(d.id).catch(() => null) })));
  }

  return {
    async countDevicesAndOnline(now) {
      const rows = await statuses();
      return { total: rows.length, online: rows.filter((r) => isOnline(r.status, now)).length };
    },
    async countDeviceByPeriod(list) {
      const counts = list.map(() => 0);
      for (const d of await devices()) {
        const i = bucketIndex(list, d.createdAtMs);
        if (i >= 0) counts[i]++;
      }
      return counts;
    },
    async countWateringByTrigger(list) {
      const auto = list.map(() => 0);
      const manual = list.map(() => 0);
      if (!list.length) return { auto, manual };
      const from = list[0].start.getTime();
      const to = list[list.length - 1].end.getTime();
      const logs = await Promise.all((await devices()).map((d) => getDocs(query(
        collection(db, 'devices', d.id, 'wateringLogs'), where('startedAtMs', '>=', from), where('startedAtMs', '<', to),
      ))));
      for (const doc of logs.flatMap((s) => s.docs)) {
        const i = bucketIndex(list, Number(doc.get('startedAtMs')));
        if (i < 0) continue;
        if (doc.get('reason') === 'AUTO') auto[i]++;
        else if (doc.get('reason') === 'MANUAL') manual[i]++;
      }
      return { auto, manual };
    },
    async getDisconnectedDevices(now, max) {
      return (await statuses())
        .filter((r) => r.status && r.status.lastSeenAtMs > 0 && now.getTime() - r.status.lastSeenAtMs > DISCONNECTED_MS)
        .sort((a, b) => a.status!.lastSeenAtMs - b.status!.lastSeenAtMs)
        .slice(0, max)
        .map((r) => ({ id: r.device.id, name: r.device.name, userId: r.device.ownerId, lastSeen: new Date(r.status!.lastSeenAtMs) }));
    },
  };
}
