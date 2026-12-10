# Tưới theo lịch chăm sóc

Ngày cập nhật: 08/12/2026. Trạng thái: backend đã deploy và bật trên production `leafyapp-cf95a`; chưa nghiệm thu chu kỳ tưới theo lịch trên bơm thật.

## Triển khai production ngày 08/12/2026

Người dùng cho phép bổ sung index, deploy và bật worker trên `leafyapp-cf95a`.

- Index collection group `careSchedules`: `autoWatering ASC`, `active ASC`, `nextDueAt ASC`; index `CICAgJjmiJEK` đã READY. Chỉ thêm index này, không xóa/thay các index khác.
- Cloud Build `7c061cf3-031d-4f73-95d9-ba9384c71b59`: SUCCESS.
- Image digest: `sha256:602e186cae4de1a8be38d68b5079abf042c666114862209053eeb94e3c561dd3`.
- API `leafy-iot-api-00006-48j`: Ready, 100% traffic.
- Worker `leafy-iot-worker-00005-m59`: Ready, bật `LEAFY_SCHEDULED_WATERING_ENABLED=true`; giữ worker một instance như cấu hình trước.
- Đã đọc Rules live: chủ cây có quyền đọc/ghi các subcollection lịch/nhật ký của mình; các collection thực thi nội bộ không mở cho client. Không deploy thay Rules. Quyền ghi rộng ở subcollection là chính sách hiện hữu, chưa phải cơ chế bảo vệ từng trường kết quả khỏi client tự sửa.
- Smoke API có xác thực: health/scopes/danh sách admin trả 200; đọc operation không tồn tại trả NOT_FOUND đúng dự kiến. Không gửi lệnh điều khiển hoặc tạo lịch thử.
- Query lịch thật thành công. Worker đã xử lý một lịch có sẵn quá hạn thành `SKIPPED/MISSED`, không tưới bù; không tạo careLog thành công cho lượt bỏ lỡ.
- Có một cảnh báo `FailedPrecondition` ban đầu trong lúc index vừa được tạo; sau đó query thành công và worker đã xử lý lịch. Kiểm tra cuối: không có WARNING/ERROR mới trong cửa sổ 60 giây, không có lịch đến hạn còn chờ trong truy vấn tối đa 100 bản ghi. Đây là kiểm tra ngắn sau deploy, không phải thử chạy bền.
- `LEAFY_FCM_ENABLED=false` được giữ nguyên: kết quả có trong công việc trên app, chưa bật thông báo đẩy FCM. Không tuyên bố đã nghiệm thu push.
- Backup cấu hình trước/sau và nguồn allowlist: `D:/Leafy-backups/iot-cloud-deploy/care-watering-20261208` (ngoài repository, có dữ liệu cấu hình riêng tư).

Nếu cần tạm ngừng scheduler: đặt `LEAFY_SCHEDULED_WATERING_ENABLED=false` trên worker. Việc này chặn lượt mới và kiểm tra trước gửi sẽ hủy START theo lịch còn chờ; không đồng nghĩa dừng bơm đã chạy. Không rollback worker về bản cũ khi chưa đối soát các command đang thực thi.

## Rà soát local trước khi triển khai ngày 08/12/2026

- Xác minh mã thực tế đã có cả backend và Android, khác với câu trả lời trước đó cho rằng mới thiết kế. Chưa có bằng chứng chức năng đã bật trên cloud.
- Sửa hạn lệnh RPC gửi ESP32 trùng với hạn trong command: một lịch xử lý gần cuối cửa sổ 60 giây không còn mang deadline dài hơn sang firmware.
- Đối soát lượt đang chờ trước khi truy vấn lịch mới: lỗi truy vấn/index lịch mới không ngăn cập nhật kết quả lệnh đã gửi.
- Thêm thông báo tiếng Việt cho lệnh quá hạn và cấu hình chưa đồng bộ/đã thay đổi.
- Chạy lại toàn bộ backend: **124 tests đạt**, gồm **23 trường hợp lịch tưới**. Có một cảnh báo deprecation Starlette/httpx.
- Android: `:app:testProductionDebugUnitTest :app:assembleProductionDebug` thành công (4 phút 27 giây). Có các cảnh báo API deprecated hiện hữu. APK đã sẵn sàng, chưa cài/nghiệm thu lần này do không có điện thoại ADB.
- Đã đóng gói 25 file mã nguồn cho cloud bằng allowlist; không kèm `.env` hoặc thông tin xác thực. Gói tại `D:/admin-web/artifacts/iot-scheduled-watering-source.tar.gz`.
- Chưa deploy, chưa tạo lịch production và chưa kích hoạt bơm thử. Đang chờ xác nhận ngoại lệ production theo AGENTS.md. Điện thoại không xuất hiện trong `adb devices` ở lần kiểm tra này.

### Cách dùng sau khi cloud được bật

1. Gắn cây làm cây chuẩn của đầu tưới REAL trong vườn cá nhân.
2. Trong thiết lập đầu tưới, chọn **Cho phép tưới**, **Tự bấm tưới**, đặt thời lượng mặc định và đợi thiết bị xác nhận cấu hình. Chế độ AUTO theo cảm biến là cơ chế khác, không dùng đồng thời với lịch này.
3. Trong Công việc hoặc lịch chăm sóc của cây, tạo công việc tưới nước, chọn giờ/chu kỳ và bật **Tự tưới bằng thiết bị theo lịch**.
4. Worker cloud xử lý cả khi app đóng. Online và đủ điều kiện mới gửi lệnh; offline/quá hạn bỏ lượt, không tưới bù.
5. Phản hồi FINISHED thành công tạo một careLog và hiển thị **Đã tự động tưới**, đánh dấu công việc hoàn thành theo nhật ký. Lỗi hoặc chưa có phản hồi không được đánh dấu xong.

Thông báo đẩy còn phụ thuộc cờ FCM, token và quyền thông báo; trạng thái trong app được cập nhật từ Firestore. Không coi thông báo đẩy là đã nghiệm thu chỉ vì kiểm thử local đạt.

## Kết quả triển khai local

- Backend: `D:/Backend-Iot/app/care_watering.py` xử lý lịch, `app/worker.py` gọi mỗi 10 giây khi bật `LEAFY_SCHEDULED_WATERING_ENABLED=true`. Mặc định cờ này tắt.
- `app/store.py` query collection group chỉ các lịch đang bật tự tưới, đang hoạt động và đến hạn; tối đa 100 lịch mỗi lượt. Không quét toàn bộ người dùng/thiết bị trên Firestore.
- Một lượt được định danh theo đường dẫn lịch và thời điểm đến hạn trong `iotCareRuns`. `iotCareSlots` ngăn hai lịch cùng đầu tưới/cùng phút kích hoạt hai lượt. Transaction tạo lượt, chuyển hạn và tạo lệnh đồng thời.
- Chỉ cây chuẩn cá nhân V2 và đầu tưới REAL được tự tưới. Cây chưa liên kết hoặc cây theo dõi phụ nhận kết quả chưa tưới. Không thay đổi liên kết cây hiện có.
- Lịch cũ không có `autoWatering=true` giữ nguyên. Không cần backfill bật tự tưới, không thay đổi dữ liệu cũ.
- Cửa sổ thực thi là 60 giây kể từ hạn. Thiết bị phải có trạng thái mới trong 45 giây tại lúc kiểm tra và ngay trước gửi RPC. Đây là kiểm tra tại lúc worker xử lý, không phải cam kết biết chính xác kết nối ở từng mili giây.
- Thành công chỉ được ghi sau FINISHED của ESP32; ACCEPTED không đủ. Care log dùng thời điểm hoàn thành của thiết bị nếu có, không dùng thời điểm nhận phản hồi trễ.
- Android: thêm tùy chọn trong form Công việc và form lịch ở hồ sơ cây; lưu múi giờ. Hiển thị kết quả ở công việc/hồ sơ cây. Form có thể cuộn; tùy chọn trong Công việc chỉ hiện cho tưới nước của cây cá nhân V2.
- Chặn đánh dấu hoàn thành thủ công trong lúc QUEUED/RUNNING, kể cả khi dữ liệu trên giao diện chưa cập nhật (transaction đọc lại lịch).
- FCM đưa kết quả vào outbox; gửi push vẫn phụ thuộc `LEAFY_FCM_ENABLED`, token hợp lệ và quyền thông báo trên điện thoại. Trạng thái trên màn hình không phụ thuộc push. Không bật FCM hoặc thay cờ cloud trong tác vụ này.

### Chạy kiểm thử local, không chạm Firebase

Tại `D:/Backend-Iot`:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.lock.txt
.\.venv\Scripts\python.exe -m pytest tests/test_care_watering.py -q
.\.venv\Scripts\python.exe -m pytest -q
```

Fixture dùng SQLite tạm, `_env_file=None`, transport ThingsBoard giả lập. Không chạy worker với `.env` hiện tại để thử vì file đó có thể trỏ production. Kết quả cuối: 121 tests đạt, trong đó 20 tests về lịch tưới; Ruff kiểm tra các file backend liên quan đạt. Có một cảnh báo deprecation của Starlette/httpx, không làm thất bại kiểm thử.

Android: `:app:assembleDevDebug :app:assembleProductionDebug --no-configuration-cache --console=plain` đạt. APK dev: `D:/androidstudio/app/build/outputs/apk/dev/debug/app-dev-debug.apk`; APK production-debug: `D:/androidstudio/app/build/outputs/apk/production/debug/app-production-debug.apk`. Chưa cài APK mới lên điện thoại trong tác vụ này. Chưa nghiệm thu UI tương tác hoặc bơm thật. Flavor dev vẫn cần URL backend dev hợp lệ để thử end-to-end; build thành công không tự cấp backend dev.

Đã kiểm tra phản hồi FINISHED đến muộn sau UNKNOWN: kết quả được cập nhật ngay từ luồng ingest, giữ thời điểm hoàn thành và không phát lại START. Không cần quét các lượt UNKNOWN mãi trong mỗi chu kỳ scheduler.

### Trước khi triển khai cloud

1. Hợp nhất riêng index trong `D:/Backend-Iot/firebase/care-schedules.indexes.json` vào cấu hình index môi trường đích, giữ toàn bộ index hiện hữu. Đợi index READY trước bật lịch. File này không phải bản thay thế toàn bộ indexes/rules.
2. Deploy code worker rồi bật cờ scheduled watering ở đúng môi trường được duyệt. Lỗi query/index của scheduler được cách ly để không chặn STOP, RPC và ingest.
3. Kiểm chứng rules live. Bản rules khảo sát ngày 02/12 cho chủ cây ghi collection con nhưng không phải bằng chứng rules live hiện tại. `iotCareRuns`/`iotCareSlots` chỉ backend ghi; app đọc kết quả ở careSchedule/careLog.
4. Nghiệm thu Firestore thật/emulator, FCM và ESP32 với một lịch thử được người dùng chủ động bật. Chưa có nghiệm thu này trong kiểm thử local; build APK không đồng nghĩa chức năng đã chạy trên cloud.

## Yêu cầu đã chốt

- Lịch tưới chỉ kích hoạt khi thiết bị online tại thời điểm xử lý lịch.
- Offline: ghi nhận chưa tưới, thông báo người dùng; không giữ lệnh để tưới bù khi thiết bị online trở lại.
- Chỉ ghi “Đã tự động tưới” sau khi nhận kết quả hoàn thành từ ESP32. Gửi lệnh thành công không đồng nghĩa đã tưới.
- Backend xử lý lịch để vẫn hoạt động khi app đóng. App cấu hình và hiển thị kết quả.

## Mã nguồn đã xác minh

- `D:/androidstudio/app/src/main/java/com/example/leafyapp/data/model/PlantProfile.kt:53`: model `CareSchedule`, có `nextDueAt`.
- `D:/androidstudio/app/src/main/java/com/example/leafyapp/data/repository/PlantDetailRepository.kt:28`: đường dẫn cây cá nhân `users/{uid}/plants/{plantId}`; lịch trong `careSchedules`, nhật ký trong `careLogs`.
- Cùng repository, hàm `complete`: ghi nhật ký và chuyển hạn tiếp theo. Trước thay đổi, hàm `saveSchedule` lưu loại việc, thời điểm bắt đầu, chu kỳ, hạn tiếp theo và ghi chú, chưa có tùy chọn tự tưới; bản local mới bổ sung tùy chọn này.
- `D:/Backend-Iot/app/service.py:377`: `control` kiểm tra quyền, độ mới trạng thái thiết bị, liên kết cây, cấu hình đã áp dụng, khóa tưới, thời lượng và bơm đang bận. START hiện yêu cầu chế độ MANUAL.
- `D:/Backend-Iot/app/worker.py:486`: vòng lặp worker xử lý hàng đợi và sweep. Phần main được khảo sát chưa gọi bộ xử lý lịch chăm sóc.

Đây là bằng chứng từ mã local, không phải xác nhận phiên bản cloud hiện hành.

## Thiết kế triển khai

1. Android thêm tùy chọn “Tự tưới bằng thiết bị theo lịch”. Mặc định tắt đối với lịch cũ để không tự kích hoạt bơm sau cập nhật.
2. Lịch lưu `autoWatering`, múi giờ và trạng thái lần tự tưới gần nhất. Chọn thời lượng rõ ràng từ cấu hình đầu tưới; không suy ra lượng nước từ chu kỳ lịch.
3. Backend tạo một bản ghi thực thi riêng cho mỗi lịch và thời điểm đến hạn. Khóa chống trùng phải hoạt động khi nhiều worker cùng chạy hoặc worker khởi động lại.
4. Kiểm tra online và các điều kiện điều khiển trước khi tạo lệnh, kiểm tra lại ngay trước khi gửi. Lệnh có hạn sử dụng ngắn, không cho phép gửi bù sau offline.
5. Thành công: ghi một careLog có liên kết scheduleId và commandId. Offline/lỗi/chưa rõ kết quả: lưu kết quả riêng, không tạo nhật ký hoàn thành.
6. Lịch lặp tiếp tục theo giờ đã chọn. Lần bỏ lỡ không kéo lệch toàn bộ lịch theo thời điểm thiết bị kết nối lại.
7. Android hiển thị rõ: “Đã tự động tưới”, “Chưa tưới — thiết bị mất kết nối”, hoặc “Chưa xác nhận kết quả”.

## Các điểm cần chốt hoặc kiểm chứng

- Bản local áp dụng lịch của cây chuẩn; đây là giả định triển khai đã thông báo, chưa có lựa chọn mới từ người dùng cho lịch của cây theo dõi phụ.
- Dung sai đã triển khai: 60 giây; quá hạn ghi bỏ lỡ, không tưới bù. Không cam kết chính xác từng giây trên mạng di động/cloud.
- Cần kiểm thử thay đổi/xóa lịch và gỡ thiết bị khi lệnh đang chờ, phản hồi trễ, mất phản hồi, hai lịch trùng giờ và chế độ tưới theo cảm biến.
- Cần xác minh quyền Firestore cho các trường mới và bảo vệ kết quả do backend ghi, không chỉ kiểm tra giao diện.
- Người dùng đã cho phép sửa Android/backend và kiểm thử local cho tác vụ này. Chưa deploy hoặc ghi production.

## Nghiệm thu bắt buộc

- Online, đúng liên kết, cho phép tưới: chỉ một lệnh được gửi cho một lần lịch; chỉ đánh dấu hoàn thành sau kết quả thiết bị.
- Offline ở hạn tưới: không gửi START, hiển thị chưa tưới; online lại không tưới bù.
- Đóng app: backend vẫn xử lý đúng lịch.
- Khởi động lại/chạy nhiều worker: không tưới lặp hoặc ghi trùng lịch sử.
- Tạm dừng/xóa/sửa lịch, đổi liên kết cây hoặc gỡ thiết bị: lệnh đang chờ không chạy theo thông tin cũ.
- Lỗi/mất phản hồi: không tự gửi lại START và không báo hoàn thành sai.
- Kiểm thử local dùng thiết bị giả lập. Kiểm thử bơm thật cần người dùng ở cạnh thiết bị.
