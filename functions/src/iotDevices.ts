// Xóa hẳn thiết bị IoT khỏi Firestore và Realtime Database. Cần Admin SDK: Rules không cho client ghi `devices`.
import { getDatabase } from 'firebase-admin/database';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { onCall } from 'firebase-functions/v2/https';
import { DeleteInput } from '../../shared/catalog.js';
import { canDeleteDevice } from '../../shared/iot.js';
import { OPTIONS as BASE_OPTIONS, fail, guard, parseOrFail } from './common.js';

const OPTIONS = { ...BASE_OPTIONS, invoker: 'public', memory: '512MiB', timeoutSeconds: 540 } as const;
const BATCH = 400;

/** Dữ liệu kỹ thuật của backend IoT có trường `deviceId`. Giữ iotAdminAudit và iotDeviceOperations làm dấu vết. */
const LINKED = ['iotThingsboardDevices', 'iotEnrollments', 'iotPlantLinks', 'iotOutbox', 'iotInbox'] as const;

async function deleteLinked(db: Firestore, collection: string, deviceId: string) {
  for (;;) {
    const snap = await db.collection(collection).where('deviceId', '==', deviceId).limit(BATCH).get();
    if (snap.empty) return;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    if (snap.size < BATCH) return;
  }
}

/** Lệnh tưới theo lịch chưa kết thúc sẽ mất tài liệu lệnh: chốt "chưa xác nhận" để worker không dò mãi. */
async function settleCareRuns(db: Firestore, deviceId: string) {
  const snap = await db.collection('iotCareRuns').where('deviceId', '==', deviceId).get();
  await Promise.all(snap.docs
    .filter((d) => ['QUEUED', 'RUNNING'].includes(String(d.get('state'))))
    .map((d) => d.ref.update({ state: 'UNKNOWN', reason: 'DEVICE_DELETED', updatedAtMs: Date.now() })));
}

/**
 * Thứ tự: đánh dấu trong transaction → dọn dữ liệu liên quan → dọn collection con → xóa `devices/{id}` cuối cùng.
 * Lỗi giữa chừng thì thiết bị vẫn còn trong danh sách ở trạng thái RETIRED, gọi lại để dọn tiếp.
 */
export const deleteIotDevice = onCall(OPTIONS, async (request) => {
  const adminId = guard(request, { allowProduction: true });
  const { id } = parseOrFail(DeleteInput.safeParse(request.data));
  const db = getFirestore();
  const ref = db.collection('devices').doc(id);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) fail('not-found', 'NOT_FOUND');
    const device = snap.data() ?? {};
    if (!canDeleteDevice(device)) fail('failed-precondition', 'IOT_DEVICE_NOT_RETIRED');
    if (device.deletionStartedAtMs) return; // gọi lại sau lần xóa dở dang
    const now = Date.now();
    // RETIRED làm backend IoT từ chối chuẩn bị lại, ghép nối và nhận dữ liệu trong lúc xóa.
    tx.update(ref, { lifecycle: 'RETIRED', deletionStartedAtMs: now, pairingCodeHash: FieldValue.delete() });
    tx.create(db.collection('iotAdminAudit').doc(), {
      actorUid: adminId, action: 'DELETE_DEVICE', deviceId: id, name: device.name ?? '',
      thingsboardDeviceId: device.thingsboardDeviceId ?? null, createdAtMs: now,
    });
  });

  try {
    await getDatabase().ref().update({ [`iot/v1/deviceAccess/${id}`]: null, [`iot/v1/devices/${id}`]: null });
    await settleCareRuns(db, id);
    await Promise.all(LINKED.map((name) => deleteLinked(db, name, id)));
    const nodes = await ref.collection('nodes').listDocuments();
    await Promise.all([
      ...nodes.map((n) => db.collection('iotSampleWatermarks').doc(`${id}_${n.id}`).delete()),
      db.collection('iotShadows').doc(id).delete(),
      db.collection('iotWorkerLocks').doc(id).delete(),
    ]);
    for (const child of await ref.listCollections()) await db.recursiveDelete(child);
    await ref.delete();
  } catch (error) {
    logger.error('Xóa thiết bị IoT chưa hoàn tất', { deviceId: id, error: String(error) });
    return fail('internal', 'IOT_DELETE_INCOMPLETE');
  }
  // Worker quét định kỳ có thể vừa ghi thêm cảnh báo trước khi `devices/{id}` biến mất.
  await db.recursiveDelete(ref).catch((error) => logger.warn('Chưa dọn hết dữ liệu con', { deviceId: id, error: String(error) }));
  return { id };
});
