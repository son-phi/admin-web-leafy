// Tra tên hiển thị cho trang IoT: chủ sở hữu (users/{uid}) và cây gắn với node. Chỉ đọc.
import { doc, getDoc, type Firestore } from 'firebase/firestore';

export type PlantRef = { userPlantId: string; scope?: string; scopeId?: string; plantCollection?: string };
/** `name` = null: không có hồ sơ/cây, chưa đặt tên hoặc không đọc được; giao diện hiển thị ID thay thế. */
export type OwnerName = { name: string | null; email: string };

export interface IotNameRepository {
  getOwnerNames(uids: string[]): Promise<Record<string, OwnerName>>;
  /** Khóa kết quả là `plantKey(ref)`. */
  getPlantNames(refs: PlantRef[], ownerId: string | null): Promise<Record<string, string | null>>;
}

type Read = (path: string) => Promise<Record<string, unknown> | null>;
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export const plantKey = (ref: PlantRef) => [ref.scope, ref.scopeId, ref.plantCollection, ref.userPlantId].map((v) => v ?? '').join('|');

/** Theo hợp đồng PlantRef: thiếu plantCollection nghĩa là LEGACY; cây vườn chung nằm ở gardens/{id}/plants. */
export function plantPath(ref: PlantRef, ownerId: string | null): string | null {
  const scopeId = ref.scopeId || (ref.scope === 'GARDEN' ? null : ownerId);
  if (!scopeId || !ref.userPlantId) return null;
  if (ref.scope === 'GARDEN') return `gardens/${scopeId}/plants/${ref.userPlantId}`;
  return `users/${scopeId}/${ref.plantCollection === 'V2' ? 'plants' : 'user_plants'}/${ref.userPlantId}`;
}

export function createIotNameRepository(read: Read): IotNameRepository {
  // Lỗi đọc một tên không được làm hỏng danh sách thiết bị.
  const safeRead: Read = (path) => read(path).catch(() => null);
  return {
    async getOwnerNames(uids) {
      return Object.fromEntries(await Promise.all([...new Set(uids)].map(async (uid) => {
        const user = await safeRead(`users/${uid}`);
        const email = text(user?.email);
        return [uid, { name: text(user?.fullName) || email || null, email }] as const;
      })));
    },
    async getPlantNames(refs, ownerId) {
      return Object.fromEntries(await Promise.all(refs.map(async (ref) => {
        const path = plantPath(ref, ownerId);
        const plant = path ? await safeRead(path) : null;
        // Cây V2 dùng `name`; cây cũ và cây vườn chung dùng `nickname`.
        return [plantKey(ref), text(plant?.name) || text(plant?.nickname) || null] as const;
      })));
    },
  };
}

export const createFirebaseIotNameRepository = (db: Firestore) =>
  createIotNameRepository(async (path) => (await getDoc(doc(db, path))).data() ?? null);
