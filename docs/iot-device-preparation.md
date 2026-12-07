# Chuẩn bị thiết bị IoT từ admin web

## Cập nhật deploy production — 06/12/2026

Người dùng đã cho phép deploy API mới và tạo thiết bị thử trên production. API tại `https://leafy-iot-api-zhywoeym7a-as.a.run.app` đã nhận bản onboarding mới; admin chạy local `http://127.0.0.1:5173/iot` bằng `npm run dev` (Vite mode production, Firebase leafyapp-cf95a). Không dùng `npm run dev:firebase` cho cấu hình này. Web vẫn hiển thị nhãn PRODUCTION vì dữ liệu là dữ liệu thật.

Chỉ mở `LEAFY_ADMIN_ONBOARDING_ENABLED=true` kèm project xác nhận `LEAFY_ADMIN_ONBOARDING_PROJECT_ID=leafyapp-cf95a`. `LEAFY_ADMIN_MUTATIONS_ENABLED=false` vẫn giữ nguyên; đổi tên/dừng node qua admin chưa mở trên production. Frontend dùng `VITE_IOT_ONBOARDING_PROJECT_ID` khớp project để hiện đúng nút; backend vẫn là nơi kiểm tra quyền.

CORS cho `http://127.0.0.1:5173` và `http://localhost:5173`. Cloud Build `3b953169-b953-4888-8f95-84b1b2944e4d` thành công. Chỉ cập nhật API, không deploy lại worker/AI/chat hoặc Firebase Rules.

Kiểm tra live: health 200; API prepare đã xuất hiện; CORS preflight 200; prepare chưa đăng nhập 401. Kiểm tra có xác thực admin: tạo `esp32_admin_smoke_20261206` trả 200, retry trả 200 cùng ID; ThingsBoard ID `ddc86310-f124-11f1-bdc8-3b9a6d1ab772`; lifecycle UNCLAIMED, hai node DISABLED, ownerId null; cấp mã 200 với no-store; đổi tên bị chặn 403. Thiết bị thử chưa nối ESP32 và chưa được nhận quyền sở hữu. Không coi đây là kiểm thử phần cứng hoặc toàn bộ luồng Android.

88 kiểm thử backend đạt, TypeScript/lint/build production đạt trước deploy. Bản cấu hình trước deploy và image được lưu tại `D:/Leafy-backups/iot-cloud-deploy`; revision trước là `leafy-iot-api-00002-jl4` để phục hồi traffic khi cần. Các phần bên dưới mô tả bản local trước deploy; giới hạn production đã được cập nhật riêng ở mục này.

## Phạm vi bản triển khai 06/12/2026

Đã thêm giao diện và backend cho thiết bị mới. Chưa deploy backend hoặc web lên production trong đợt này. Không thay đổi thiết bị COM8/COM10 hay quyền sở hữu hiện tại.

Admin → Quản lý thiết bị IoT → Chuẩn bị ESP32 mới → chọn cấu hình phần cứng → tạo → nạp firmware → cập nhật trạng thái → cấp mã → người dùng nhập trong Leafy.

Hai cấu hình được hỗ trợ đúng hợp đồng hiện tại:

- `BARE_BOARD`: hai node DISABLED, capabilities rỗng, pins null; không giả lập số đo hoặc bơm.
- `DUAL_RELAY`: node_1 soil34/relay25, node_2 soil35/relay26, DHT11 chung GPIO14; cấu hình tưới ban đầu enabled=false.

Chưa hỗ trợ số node tùy ý, nhập Wi-Fi từ app, nạp firmware tự động, QR/scanner, chuyển chủ, hoặc nhận một ThingsBoard device có sẵn. Mã ghép nối dạng văn bản là phương án sử dụng trong bản này. Token firmware vẫn lấy riêng trong ThingsBoard, không trả token về admin web.

## Dữ liệu và tương thích

`devices/{id}` có từ lúc bắt đầu chuẩn bị. Trường `lifecycle`:

- PREPARING: đã giữ ID trong Firebase, đang tạo ThingsBoard/routing.
- PREPARATION_FAILED: cần thử lại cùng ID và thông tin ban đầu.
- UNCLAIMED: đã có mapping/nodes, chưa có chủ; ownerId=null, scopeId=UNCLAIMED.
- CLAIMED: người dùng đã nhận; ownerId/scope/scopeId được ghi trong transaction.

Thiết bị cũ thiếu lifecycle được hiểu là CLAIMED. Không chạy migration hàng loạt. Mã ghép nối cũ vẫn đi qua luồng tạo thiết bị cũ; mã mới có `prepared=true` và chỉ gán chủ cho thiết bị đã chuẩn bị, không tạo lại nodes hay CONFIG jobs.

`iotEnrollments/{sha256(code)}` không lưu mã rõ. Cấp lại mã vô hiệu hóa mã trước; mã hết hạn sau 24 giờ; transaction bảo đảm chỉ một chủ. Gửi lại cùng mã đã nhận chỉ thành công với cùng tài khoản và scope còn quyền.

`iotSetupLocks/thingsboard` giới hạn một lần chuẩn bị đang chạy để tránh các API admin cùng sửa rule chain. Lease hết hạn sau 180 giây nếu tiến trình bị ngắt. ID thiết bị và thông tin form được giữ trong sessionStorage để retry; không lưu mã ghép nối/token ở đó. Mất phản hồi khi cấp mã thì cấp lại, không cố phục hồi mã rõ từ database.

## API

- POST `/api/iot/admin/v1/devices/prepare`: `{deviceId,name,profile}`. Dùng cùng deviceId khi retry. Trả `{deviceId,state}`.
- POST `/api/iot/admin/v1/devices/{id}/pairing-code`: trả `{code,expiresAtMs}`, `Cache-Control: no-store`.
- GET danh sách/chi tiết bổ sung lifecycle, hardwareProfile và hạn mã. ID ThingsBoard chỉ có ở chi tiết.
- Android giữ nguyên POST `/api/iot/v1/devices/register` với pairingCode/scope/scopeId; không cần sửa app.

Backend kiểm tra custom claim admin; thao tác ghi vẫn giới hạn local hoặc Firebase dev `admin-leafyapp` với `LEAFY_ADMIN_MUTATIONS_ENABLED=true`. Cấu hình production hiện tại vẫn chặn ghi admin. Không chỉ dựa vào nút bị vô hiệu hóa trên giao diện.

## ThingsBoard và phục hồi lỗi

Tên ThingsBoard được tạo xác định từ projectId và deviceId; additionalInfo giữ marker dự án/thiết bị. Retry tìm lại tên này và kiểm tra marker trước khi dùng. Không tự nhận một device cùng tên nhưng marker khác. Không tự xóa ThingsBoard device khi Firebase/routing lỗi: thử lại hoàn tất cùng ID.

Backend cần `LEAFY_THINGSBOARD_RULE_CHAIN_ID` của môi trường đích. Rule chain phải có node `Leafy v1 device and schema` với điều kiện allowlist UUID và schemaVersion=1 như hệ thống hiện tại. Bộ tích hợp chỉ thêm UUID mới, giữ các nhánh khác; từ chối script không nhận diện được. Đọc lại trước/sau cập nhật để phát hiện khác biệt.

Giới hạn: ThingsBoard không được cập nhật cùng transaction với Firestore. Kiểm tra đọc lại không phải compare-and-swap phía ThingsBoard; tránh sửa thủ công rule chain trong lúc có tác vụ chuẩn bị. Trước triển khai live cần nghiệm thu trên tenant dev riêng.

## Cấu hình và kiểm thử

Frontend dev: `VITE_IOT_ADMIN_URL` trỏ backend dev, Firebase project `admin-leafyapp`, chạy `npm run dev:firebase`. Backend: Firebase dev tương ứng, quyền admin, admin_mutations_enabled=true, CORS cho địa chỉ web; ThingsBoard credentials chỉ đặt ở backend và thuộc tenant dev. Không sao chép `.env` production sang dev.

Mode local của backend dùng ThingsBoard mô phỏng xác định, không gọi mạng. Các kiểm thử HTTP adapter dùng MockTransport, chưa xác nhận tạo thiết bị thật trong tenant dev.

Đã kiểm tra TypeScript, ESLint, 52 kiểm thử web/Functions và build development; 85 kiểm thử backend cùng hai kiểm thử HTTP adapter bổ sung đều đạt. Chưa kiểm thử trực quan qua trình duyệt có đăng nhập hoặc thao tác tạo thiết bị thật trên dev.

Nguồn: `D:/Backend-Iot/app/device_preparation.py`, `thingsboard_provisioning.py`, `enrollment.py`, `admin_api.py`; giao diện `src/pages/iot/DevicePreparationDialog.tsx`, `src/pages/IotManagementView.tsx`.
