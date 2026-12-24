/**
 * Chỉ xóa hẳn thiết bị đã thu hồi kết nối (RETIRED) hoặc chưa từng chuẩn bị xong (PREPARATION_FAILED).
 * Thiết bị thiếu `lifecycle` được hiểu là CLAIMED (docs/iot-device-preparation.md).
 */
export function canDeleteDevice(d: { lifecycle?: unknown; ownerId?: unknown; deviceOperationId?: unknown }): boolean {
  return (d.lifecycle === 'RETIRED' || d.lifecycle === 'PREPARATION_FAILED') && !d.ownerId && !d.deviceOperationId;
}
