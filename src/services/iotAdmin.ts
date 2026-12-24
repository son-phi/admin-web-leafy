import type { PlantRef } from '../entities/IotNameRepository';
import { environment } from './environment';

export type IotDevice = { id: string; name: string; ownerId: string | null; scope: string; hardwareModel: string; createdAtMs: number;
  lifecycle?: 'PREPARING' | 'PREPARATION_FAILED' | 'UNCLAIMED' | 'CLAIMED' | 'RETIRING' | 'RETIRED'; deviceOperationId?: string; hardwareProfile?: 'BARE_BOARD' | 'DUAL_RELAY'; pairingExpiresAtMs?: number };
export type DeviceOperation = { operationId: string; deviceId: string; kind: 'RELEASE' | 'RETIRE'; state: 'WAITING_STOP' | 'REVOKING' | 'RETRY_REQUIRED' | 'COMPLETED'; reasonCode?: string; reason?: string };
export type IotNode = { nodeId: string; hardwareMode: string; plantRef: PlantRef | null;
  linkVersion: number; appliedConfigVersion: number; desiredConfig: { version: number; enabled: boolean; wateringMode: string } };
export type IotDetail = { device: IotDevice; status: { online: boolean; lastSeenAtMs: number } | null; nodes: IotNode[]; nodesTruncated: boolean; thingsboardDeviceId?: string };
export type IotCommand = { commandId: string; state: string; reason: string | null };
const base = (import.meta.env.VITE_IOT_ADMIN_URL || '').replace(/\/$/, '');
export const iotAdminConfigured = !!base;
export const iotAdminWritable = environment.kind === 'dev' && environment.projectId === 'admin-leafyapp';
export const iotLifecycleWritable = !!environment.projectId && import.meta.env.VITE_IOT_LIFECYCLE_PROJECT_ID === environment.projectId;
export const iotOnboardingWritable = iotAdminWritable || (environment.projectId === 'leafyapp-cf95a' && import.meta.env.VITE_IOT_ONBOARDING_PROJECT_ID === environment.projectId);

async function request<T>(path: string, method = 'GET', body?: unknown, key?: string): Promise<T> {
  if (!base) throw new Error('Chưa cấu hình địa chỉ backend IoT dev.');
  const url = new URL(base);
  if (url.protocol !== 'https:' && !(environment.kind !== 'production' && ['localhost', '127.0.0.1'].includes(url.hostname))) {
    throw new Error('Backend IoT phải dùng HTTPS.');
  }
  const onboarding = method === 'POST' && (path === '/devices/prepare' || /^\/devices\/[A-Za-z0-9_-]+\/pairing-code$/.test(path));
  const lifecycle = method === 'POST' && /^\/devices\/[A-Za-z0-9_-]+\/retire$/.test(path);
  if (method !== 'GET' && !(lifecycle ? iotLifecycleWritable : onboarding ? iotOnboardingWritable : iotAdminWritable)) throw new Error('Chức năng này chưa được mở cho môi trường hiện tại.');
  const { auth } = await import('./firebase');
  const user = auth.currentUser;
  if (!user) throw new Error('Vui lòng đăng nhập lại.');
  const token = await user.getIdToken();
  const response = await fetch(base + '/api/iot/admin/v1' + path, {
    method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(key ? { 'Idempotency-Key': key } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000),
  });
  const data = await response.json();
  if (!response.ok) {
    const code = data.error?.code;
    const messages: Record<string, string> = {
      LIFECYCLE_NOT_ENABLED: 'Backend chưa bật chức năng gỡ/ngừng sử dụng cho môi trường này.',
      DEVICE_OPERATION_PENDING: 'Thiết bị đang có yêu cầu gỡ hoặc ngừng sử dụng. Hãy kiểm tra kết quả trước.',
      DEVICE_UNAVAILABLE: 'Thiết bị đã ngừng sử dụng hoặc đang được xử lý.',
      PREPARATION_FAILED: 'Chưa hoàn tất chuẩn bị thiết bị. Kiểm tra kết nối ThingsBoard và cấu hình tuyến webhook của backend, sau đó thử lại cùng thiết bị.',
      PREPARATION_BUSY: 'Một thiết bị đang được chuẩn bị. Vui lòng thử lại sau.',
      DEVICE_EXISTS: 'Mã thiết bị đã được dùng với thông tin khác. Hãy mở thiết bị hiện có.',
      DEVICE_ALREADY_OWNED: 'Thiết bị đã có chủ hoặc chưa chuẩn bị xong; không thể cấp mã.',
      ADMIN_REQUIRED: 'Tài khoản chưa có quyền quản trị IoT.', ADMIN_READ_ONLY: 'Backend đang chỉ cho phép xem.',
      DEV_PROJECT_REQUIRED: 'Backend chưa trỏ đúng project dev.', VERSION_CONFLICT: 'Dữ liệu đã đổi. Hãy tải lại trước khi sửa.',
      UNAUTHENTICATED: 'Phiên đăng nhập không hợp lệ. Hãy đăng nhập lại.', NOT_FOUND: 'Không tìm thấy thiết bị hoặc node.',
    };
    throw new Error(messages[code] || 'Backend chưa thực hiện được yêu cầu. Hãy tải lại trạng thái trước khi thử lại.');
  }
  return data as T;
}

export const iotAdmin = {
  retire: (id: string, reason: string, key: string) => request<DeviceOperation>(`/devices/${encodeURIComponent(id)}/retire`, 'POST', { reason, hardwareDisconnected: true }, key),
  operation: (id: string, operation: string) => request<DeviceOperation>(`/devices/${encodeURIComponent(id)}/operations/${encodeURIComponent(operation)}`),
  prepare: (deviceId: string, name: string, profile: 'BARE_BOARD' | 'DUAL_RELAY') => request<{ deviceId: string; state: string }>('/devices/prepare', 'POST', { deviceId, name, profile }),
  issueCode: (id: string) => request<{ code: string; expiresAtMs: number }>(`/devices/${encodeURIComponent(id)}/pairing-code`, 'POST'),
  list: (cursor?: string) => request<{ items: IotDevice[]; nextCursor: string | null }>('/devices?limit=20' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : '')),
  detail: (id: string) => request<IotDetail>('/devices/' + encodeURIComponent(id)),
  rename: (device: IotDevice, name: string, reason: string) => request<IotDevice>('/devices/' + encodeURIComponent(device.id) + '/name', 'PUT', { name, expectedName: device.name, reason }),
  stop: (id: string, node: string, reason: string, key: string) => request<IotCommand>(`/devices/${encodeURIComponent(id)}/nodes/${encodeURIComponent(node)}/stop`, 'POST', { reason }, key),
  command: (id: string, command: string) => request<IotCommand>(`/devices/${encodeURIComponent(id)}/commands/${encodeURIComponent(command)}`),
};
