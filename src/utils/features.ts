// Cờ bật/tắt tính năng theo môi trường build (giá trị VITE_* công khai, không phải bí mật).

/**
 * Dữ liệu IoT (devices, iotShadows, wateringLogs) chưa chốt cấu trúc: mặc định web quản trị KHÔNG truy vấn.
 * Bật lại bằng `VITE_ENABLE_IOT=true` khi nhóm IoT hoàn tất và đã đối chiếu schema.
 */
export const IOT_ENABLED = import.meta.env.VITE_ENABLE_IOT === 'true';

/**
 * Cloud Functions (khóa/mở khóa tài khoản, đọc thông tin Authentication) đã được triển khai cho project đang dùng.
 * Mặc định tắt: các nút này báo "cần Cloud Functions" thay vì gọi hàm chưa tồn tại.
 */
export const FUNCTIONS_ENABLED = import.meta.env.VITE_ENABLE_FUNCTIONS === 'true';
