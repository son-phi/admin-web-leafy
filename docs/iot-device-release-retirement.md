# Gỡ thiết bị và ngừng sử dụng — 07/12/2026

## Luồng người dùng

App: **Tưới cây → bấm tên thiết bị / Quản lý → Gỡ khỏi vườn**. Tên ESP32 là hàng quản lý riêng có nền xanh nhạt, số đầu tưới và nút Quản lý; không cần mở đầu tưới. Đã bỏ mục gỡ thiết bị khỏi menu đầu tưới. Hộp thoại ghi rõ tên và mã thiết bị, thao tác áp dụng cho toàn bộ board.

Theo yêu cầu cập nhật ngày 07/12/2026, **ESP32 offline mặc định được gỡ ngay trên server, không cần phản hồi ESP32 hoặc xác nhận ngắt nguồn**. Offline được xác định từ heartbeat server: không có protocol v1/heartbeat hợp lệ trong 45 giây hoặc trạng thái offline. API hoàn tất bỏ quyền sở hữu/liên kết và thu hồi RTDB mà không gọi RPC đồng bộ; worker giữ vai trò dự phòng bền vững. Yêu cầu gỡ trước đó đang WAITING_STOP cũng được hoàn tất nếu thiết bị offline. `releaseMode=OFFLINE` ghi rõ không có bằng chứng bơm đã dừng.

Nếu ESP32 còn online, luồng vẫn gửi STOP + CONFIG và chờ các node xác nhận đã dừng/khóa. Thiết bị offline được đặt `requiresReleaseSync=true`: vẫn có thể cấp mã nhưng chưa nhận lại quyền sở hữu cho đến khi ESP32 kết nối, nhận STOP + cấu hình khóa mới và gửi trạng thái mới xác nhận. Worker tự gửi lại các lệnh khóa sau HELLO/telemetry mới, giới hạn mỗi 30 giây, kể cả các lệnh cũ đã hết lượt retry. Không tự bật tưới. Gỡ khỏi vườn không thể dừng một bơm đang mất mạng; giao diện không tuyên bố ngược lại.

Rời màn hình hoặc đóng app không hủy thao tác server. Lỗi mạng giữa app/backend không được coi là thành công; ESP32 offline không ngăn gỡ trên server. Có thể mở lại menu để kiểm tra/thử lại cùng yêu cầu; các lệnh START không được tự gửi lại. Thiết bị trở về UNCLAIMED và admin có thể cấp mã mới. Cấu hình sau tháo vẫn khóa; không tự bật tưới khi ghép lại.

Admin: **Quản lý IoT → Chi tiết → Ngừng sử dụng thiết bị**. Nhập lý do, mã thiết bị và xác nhận đã ngắt nguồn bơm/cô lập board. Backend chuyển RETIRING để chặn điều khiển và webhook, thu hồi quyền RTDB, thay credential thiết bị ThingsBoard bằng giá trị ngẫu nhiên về mặt mật mã do server sinh và không cung cấp cho frontend, kiểm tra lại kết quả, rồi chuyển RETIRED. Không xóa entity ThingsBoard hoặc lịch sử Firestore. Không có nút khôi phục; không thể chuẩn bị/cấp mã lại cho ID đã retired.

Board mất mạng có thể vẫn chạy Auto từ cấu hình trong NVS: ngừng sử dụng trên cloud không thay thế ngắt điện tại thiết bị. Vì thế xác nhận ngắt nguồn là điều kiện bắt buộc, không báo giả rằng backend đã nhận được STOP. Nếu ThingsBoard lỗi, trạng thái vẫn RETIRING và chặn Leafy; không báo hoàn tất. Người quản trị có thể kiểm tra và thử lại. Khi đã có một yêu cầu gỡ/ngừng sử dụng đang chạy, không khởi tạo luồng khác cho cùng thiết bị.

## Dữ liệu và phân quyền

- `devices/{id}.deviceOperationId`: khóa thao tác thay đổi liên kết/cấu hình/tưới mới khi đang gỡ.
- `iotDeviceOperations/{operationId}`: actor, loại RELEASE/RETIRE, trạng thái, scope/owner cũ, thời điểm, lý do. Chỉ người khởi tạo hoặc admin đọc được kết quả. Khóa idempotency bảo vệ việc bấm lại/mất phản hồi.
- `iotOutbox/lifecycle_{operationId}`: worker xử lý độc lập app; khi chờ xác nhận dừng sẽ hẹn kiểm tra lại sau 5 giây. Lỗi tích hợp dùng retry/backoff hiện hữu, sau giới hạn cần thử lại.
- `devices/{id}/ownershipHistory/{operationId}` và `iotAdminAudit/{operationId}`: giữ dấu vết thao tác.
- Xóa các khóa liên kết cây trong `iotPlantLinks`, lưu snapshot liên kết trước/sau. Không xóa sensorData, wateringLogs, alerts hoặc commands.
- Thu hồi RTDB `iot/v1/deviceAccess/{id}` trước khi bỏ quyền sở hữu. API cấp lease kiểm tra quyền và trạng thái cả trước lẫn sau ghi lease.
- Sau nhận lại thiết bị đã gỡ, `ownershipStartedAtMs` giới hạn lịch sử node/lệnh mà chủ mới được đọc. Lịch sử theo cây vẫn đối chiếu scope trong snapshot, độc lập chủ mới của ESP32.

## API và nguồn

- POST `/api/iot/v1/devices/{id}/release`, body `{}`, Idempotency-Key UUID.
- GET `/api/iot/v1/devices/{id}/operations/{operationId}`.
- POST `/api/iot/admin/v1/devices/{id}/retire`, body `{reason, hardwareDisconnected: true}`, Idempotency-Key UUID; yêu cầu custom claim admin.
- GET `/api/iot/admin/v1/devices/{id}/operations/{operationId}`.
- Backend: `D:/Backend-Iot/app/device_lifecycle.py`, `main.py`, `admin_api.py`, `worker.py`, `service.py`, `integrations.py`, `enrollment.py`, `device_preparation.py`, `thingsboard_provisioning.py`.
- Android: `D:/androidstudio/app/src/main/java/com/example/leafyapp/ui/iot/IotActivity.kt`.
- Admin: `src/pages/iot/RetireDeviceDialog.tsx`, `src/pages/IotManagementView.tsx`, `src/services/iotAdmin.ts`.
- ThingsBoard adapter dùng GET `/api/device/{uuid}/credentials` và POST `/api/device/credentials`; tham khảo [API chính thức](https://github.com/thingsboard/thingsboard-python-client/blob/master/ce/docs/DeviceControllerApi.md). Không sử dụng thuộc tính `active=false` như cơ chế thu hồi xác thực.

## Triển khai

Đã được người dùng cho phép và triển khai production `leafyapp-cf95a` ngày 07/12/2026: worker trước, đợi Ready rồi triển khai API. Cả hai đã Ready, API mới nhận 100% traffic; flag lifecycle đã bật và khớp project. Không thực hiện gỡ/ngừng sử dụng thiết bị thật trong kiểm tra triển khai.

- Cloud Build: `0a4dfedd-86f6-4d90-810d-01c2a99dec13` (SUCCESS).
- Image digest: `sha256:a3b99bf6f14f6d9565dfe4a69c6aa214ab1b275d010337449cc2e4102154c7c9`.
- Worker: `leafy-iot-worker-00003-t5b`, Ready.
- API: `leafy-iot-api-00004-pk2`, Ready, 100% traffic.
- URL giữ nguyên: `https://leafy-iot-api-zhywoeym7a-as.a.run.app`.
- Read-only smoke: health, scopes và danh sách thiết bị admin trả 200 với xác thực hợp lệ; hai API đọc operation trả NOT_FOUND với ID kiểm tra không tồn tại; OpenAPI có đủ release/retire. Không gửi POST gỡ/ngừng sử dụng.
- Bật `VITE_IOT_LIFECYCLE_PROJECT_ID=leafyapp-cf95a` trong `.env.production.local` của admin chạy local; chưa deploy Firebase Hosting.
- Backup cấu hình trước/sau và nguồn allowlist tại `D:/Leafy-backups/iot-cloud-deploy/lifecycle-20261207` (ngoài repository). Bản trước: API `leafy-iot-api-00003-8lv`, worker `leafy-iot-worker-00002-fzk`. Nếu cần rollback khi đã có operation đang chờ, phải khóa nhận yêu cầu mới và xử lý operation trước; không bỏ worker mới giữa chừng.

Cấu hình ở backend cho lần triển khai này:

```dotenv
LEAFY_DEVICE_LIFECYCLE_ENABLED=true
LEAFY_DEVICE_LIFECYCLE_PROJECT_ID=<đúng Firebase project>
```

Admin web:

```dotenv
VITE_IOT_LIFECYCLE_PROJECT_ID=<cùng Firebase project>
```

Đặt sai project hoặc chưa bật flag sẽ bị chặn; không tự fallback production. Không cần đổi firmware hay xóa/migrate dữ liệu cũ. Các trường mới được tạo khi có thao tác. Không triển khai toàn bộ rules Firebase để dùng các API này.

Nghiệm thu môi trường triển khai cần một thiết bị thử nghiệm được chỉ định: gỡ khi online; thử mất mạng; đóng/mở app khi đang chờ; cấp mã mới và nhận lại bằng tài khoản khác; ngừng sử dụng board đã ngắt nguồn; xác minh credential cũ bị ThingsBoard từ chối. Test HTTP giả lập không thay thế xác minh MQTT trên ThingsBoard thực tế.

## Kiểm tra giao diện/local

### Bổ sung gỡ offline mặc định

- Backend: bộ test đầy đủ đạt 100 test; sau đó test tích hợp HELLO kích hoạt gửi lại cấu hình được bổ sung và bộ 12 test lifecycle đều đạt. Kiểm tra offline hoàn tất ngay tại API không gọi RPC, không giả mạo STOP thành công; vẫn chặn gỡ online nếu bơm còn chạy; giữ lịch sử và quyền; chặn ghép lại cho đến khi có trạng thái khóa mới.
- Android: build production debug thành công và cài lên điện thoại; cập nhật giải thích gỡ offline, kết quả OFFLINE và lỗi DEVICE_RESYNC_REQUIRED.
- Bản cloud offline: Cloud Build `fdcfacf0-d684-45aa-8d39-50bb05ac8856`, image `sha256:7aa8c15886494c888e73e403ef0379c5a9c13d427909e7fc44d03b46a6fd506a`. Backup riêng `D:/Leafy-backups/iot-cloud-deploy/offline-release-20261207`.
- Worker `leafy-iot-worker-00004-mth` và API `leafy-iot-api-00005-v7z` đều Ready; API nhận 100% traffic.
- Đã đọc lại thiết bị “Module tưới tầng 1 Demo”: yêu cầu gỡ có sẵn chuyển WAITING_STOP → COMPLETED, releaseMode=OFFLINE; thiết bị UNCLAIMED, ownerId rỗng, requiresReleaseSync=true. Worker tự xử lý yêu cầu gỡ đã được người dùng gửi trước đó; không tạo yêu cầu gỡ mới cho thiết bị khác. Đây là xác nhận gỡ khỏi vườn, không phải xác nhận relay/bơm vật lý đã dừng.

- Admin: `npm run build` thành công; `npm test -- --reporter=dot`: 52 test đạt. Chưa nghiệm thu modal admin trên trình duyệt với backend triển khai mới.
- Android: `testProductionDebugUnitTest` và `assembleProductionDebug` thành công; đã cài APK lên điện thoại USB, mở menu và hộp thoại Gỡ thiết bị để kiểm tra nội dung và bố cục. Đã đóng hộp thoại; không bấm xác nhận gỡ thiết bị thực.
- Backend: toàn bộ `pytest -q` đạt **97 test**. Test chuyên biệt cho toàn bộ node dừng/khóa, telemetry cũ, một node còn chạy, quyền truy cập, khóa production mặc định, idempotency, retry, lưu lịch sử, ghép lại chủ mới và không lộ lịch sử chủ cũ. HTTP adapter ThingsBoard kiểm tra thay credential có thể retry và không xóa entity.
- Cập nhật điều hướng cấp thiết bị: build `assembleProductionDebug` thành công, cài lên điện thoại USB. Đã bấm trực tiếp tên “Module tưới tầng 1 Demo” và xác minh hộp quản lý hiển thị đúng tên, mã ESP32 và 2 đầu tưới; thiết bị đang có yêu cầu gỡ nên nút là “Kiểm tra yêu cầu gỡ”. Đã đóng hộp thoại, không gửi yêu cầu gỡ mới. Bằng chứng riêng `device-options.xml` / `device-options-final.png` trong `.iot-com10-private/ui-review`.
