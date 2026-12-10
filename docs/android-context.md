# Khảo sát Android — 23/11/2026

## Đối chiếu trực tiếp production — 02/12/2026

**Đã kết nối đọc thành công Firestore `(default)` của `leafyapp-cf95a` theo yêu cầu người dùng.** Phần này cập nhật kết luận cũ về lỗi 401 và trạng thái chưa kiểm kê cloud. Chỉ đọc dữ liệu/Rules; không ghi dữ liệu, migration hay deploy. Không sửa Android. Bản thống kê đã lược bỏ giá trị hồ sơ, token và document ID cá nhân: [firestore-production-schema-2026-12-02.json](./firestore-production-schema-2026-12-02.json). Rules tải từ release đang triển khai: [firestore-production-2026-12-02.rules](./firestore-production-2026-12-02.rules), release cập nhật 01/12/2026 10:27:45 UTC.

### Phạm vi đã xác minh

- Danh mục: toàn bộ 47 species, 6 diseases. Cả 6 ID bệnh bằng aiLabel; không trùng nhãn; affectedSpeciesIds đều tham chiếu loài tồn tại, không có speciesId đơn trong disease. Hai quyết định về ID bệnh và quan hệ nhiều–nhiều **đã phù hợp dữ liệu production**, không cần migration cho các bản ghi hiện tại.
- 5 hồ sơ users đều có role/status/createdAt; fcmTokens là array. Chưa kiểm tra Firebase Auth hoặc custom claims của từng tài khoản.
- Query plants mở rộng trả 52 bản ghi: 38 cây cá nhân dưới users/*/plants/* và 14 cây vườn dưới gardens/*/plants/*. Cả 38 cây cá nhân tham chiếu species tồn tại. 14 cây vườn dùng schema cũ; không coi chúng là cây cá nhân thiếu speciesId. Còn 1 bản ghi users/*/user_plants/* cũ. Giữ nguyên vườn theo yêu cầu.
- Đã đọc 18 careLogs, 11 diagnoses, 4 identifications, 1 device, 2 nodes và 3 alerts. careSchedules chỉ lấy 20 mẫu; sensorData và wateringLogs mỗi loại lấy 10 mẫu, vẫn còn dữ liệu phía sau. Không suy rộng các mẫu thành toàn bộ lịch sử.
- Không tìm thấy document lockHistory trong truy vấn; không kết luận chức năng/schema không tồn tại chỉ vì collection chưa có dữ liệu.

### Phần thiết kế cần cập nhật

| Hạng mục | Production đã xác minh | Điều chỉnh thiết kế đề xuất |
| --- | --- | --- |
| Kiểu dữ liệu | threshold map; fcmTokens/affectedSpeciesIds/topCandidates array; active/useSpeciesThresholds boolean; treatmentSnapshot map hoặc null | Thay varchar/tinyint tương ứng bằng map, array, boolean và khai báo nullable. customThreshold trong mẫu cây cá nhân đều null; cấu trúc map lấy từ model Android, chưa quan sát giá trị map thực trong tập này. |
| Bệnh–loài | affectedSpeciesIds array, không speciesId đơn | Bỏ Diseases.Speciesid; dùng quan hệ nhiều–nhiều. ID bệnh = aiLabel và bất biến. |
| Đường dẫn cây | users/{uid}/plants/{plantId}, lịch/chẩn đoán là subcollection; identifications nằm dưới users/{uid} | Ghi đường dẫn vật lý bên cạnh ERD nghiệp vụ; document ID không nhất thiết lặp thành field id. |
| Species | careGuide, careTemplates, treatmentCautions, diseaseOverrides; 29 loài có coverImage/coverImageId/imageCount/imageSchemaVersion | Bổ sung thuộc tính mở rộng và thiết kế ảnh nhiều bản; không xóa vì sơ đồ cũ thiếu. |
| Diseases | plans map, requiresPesticide boolean, safetyNote string | Bổ sung mô tả; bảo toàn khi admin chỉ sửa trường cơ bản. |
| Plants | healthStatus, lastCheckAt | Bổ sung vào sơ đồ. |
| CareSchedules/CareLogs | lịch có title/nextDueAt; một số có sourceDiagnosisId/occurrences; log có title | Bổ sung các trường và quan hệ lịch phát sinh từ chẩn đoán. |
| Diagnoses | diseaseId có thể null, aiLabel và treatmentSnapshot map/null | Không bắt buộc mọi chẩn đoán tham chiếu một bệnh; phân biệt kết quả khỏe mạnh theo hợp đồng Android. |

### Điểm lệch admin cần xử lý trước tích hợp

1. **Ảnh danh mục:** 18/47 species và 6/6 diseases có imageUrl null, không qua schema form hiện tại. 29 species còn lại qua schema trường cơ bản nhưng imagePath bị từ chối bởi isImagePath của admin. Đây là bất tương thích validator, không đủ cơ sở kết luận dữ liệu cloud hỏng. Đề xuất cho phép ảnh trống theo Android; hỗ trợ đường dẫn ảnh hiện hữu và mô hình coverImage/images, đồng thời chỉ cho dọn ảnh do luồng admin quản lý. Nguồn: `D:/admin-web/shared/catalog.ts`, `D:/admin-web/src/services/catalogFirestore.ts:27`.
2. **Thống kê thiết bị:** production có ownerId/createdAtMs, không userId/registeredAt; logs có reason/startedAtMs/durationMs, không trigger/startedAt/durationSec. `D:/admin-web/src/entities/stats/DeviceStat.ts` đang truy vấn tên cũ nên không đếm đúng những document quan sát được. Đề xuất sửa adapter/query admin, không đổi IoT database để chiều theo mock. Phải xác minh enum reason trước khi ánh xạ AUTO/MANUAL. Trạng thái lastSeenAtMs hiện thấy tại iotShadows.status; chưa đọc RTDB trong lần khảo sát này.
3. **Đồng bộ ngưỡng:** nodes hiện có plantRef/linkVersion/desiredConfig, không plantId phẳng. Query ở `D:/admin-web/functions/src/thresholdSync.ts:38` không khớp 2 node hiện có. Không triển khai luồng này lên production; cần đối chiếu backend IoT trước khi sửa, theo yêu cầu đang giữ nguyên IoT.
4. **Rules:** bản đang deploy cho admin claim ghi trực tiếp species/diseases, phù hợp lựa chọn cách 1 về cơ chế truy cập. Tuy nhiên allow write chỉ kiểm tra isAdmin, chưa khóa aiLabel hay kiểm tra ID/kiểu trường như Rules dev. Đề xuất chuẩn bị bản hợp nhất có validation và giữ quyền Android; không thay production bằng nguyên file dev. Việc đọc bằng OAuth quản trị không phải kiểm thử quyền Web SDK/Android.

### IoT: hiện trạng khác ERD, chưa thay đổi

- Devices dùng ownerId/scope/scopeId/createdAtMs/protocolVersion và thông tin ThingsBoard; nodes có một plantRef map hoặc null, linkVersion, desiredConfig, capabilities, hardwareMode.
- SensorData nằm ở devices/{deviceId}/sensorData/{id}, dùng soilMoisturePct/temperatureC/airHumidityPct/lightLux/capturedAtMs/receivedAtMs và cờ valid. 10 mẫu không có plantRef/linkVersion; chưa chứng minh lịch sử có thể gán về đúng cây sau đổi node.
- WateringLogs nằm ở devices/{deviceId}/wateringLogs/{id}, có plantRef và linkVersion trong cả 10 mẫu. Do đó production đã giữ ngữ cảnh gắn cây cho lịch sử tưới; không nên thiết kế lại mà bỏ qua cơ chế này.
- Alerts hiện là trạng thái cảnh báo thiết bị với type/severity/nodeId/dedupeKey/openedAtMs/resolvedAtMs. Không tương đương thông báo người dùng có message/read/metric trong ERD; cần phân biệt hai khái niệm khi cập nhật sơ đồ.
- Có các collection kỹ thuật iotPlantLinks/iotPlantSettings/iotShadows và inbox/outbox/idempotency… Không xem là dữ liệu thừa để xóa.
- Nghiệp vụ mong muốn một node theo dõi nhiều cây, mỗi cây tối đa một node chưa được chứng minh bởi dữ liệu hiện có (plantRef hiện là một map). Đề xuất assignments phía dưới vẫn là đề xuất chưa triển khai; cần mở rộng từ cơ chế linkVersion/plantRef và giữ lịch sử, không thêm thực thể Chậu. Chưa đổi đường dẫn IoT.

### Còn chưa xác minh

Chưa đọc toàn bộ telemetry/lịch tưới/lịch chăm sóc; chưa đối chiếu Rules Storage, nội dung ảnh, RTDB, backend/firmware đang deploy, Auth claims và lịch sử chuyển node toàn hệ thống. Lần gọi liệt kê indexes trả HTTP 400, nên không được kết luận indexes trống hay đầy đủ. Chỉ có khảo sát dữ liệu và đọc mã/Rules, không thử ghi production. Các thay đổi ở trên là danh sách để xem xét, chưa áp dụng vào production hoặc sửa nghiệp vụ admin trong lượt khảo sát này.

## Quyết định 02/12/2026 và đề xuất IoT chưa triển khai

Người dùng chốt: diseases/{aiLabel}, aiLabel không sửa sau tạo; bệnh–loài nhiều–nhiều qua affectedSpeciesIds; thêm/sửa danh mục trực tiếp từ web trên dev/emulator, kiểm tra bằng Rules; không thay IoT/vườn chung và không thêm thực thể Chậu.

Admin local đã bổ sung direct writer, schema/Rules kiểm tra ID bệnh và form khóa nhãn. Callable cũ vẫn có thể dùng nhưng cũng áp dụng ID bệnh mới. Xóa danh mục và quản lý Auth vẫn qua Functions. Không sửa Android, không ghi/migrate/deploy production. Quy tắc direct write có giới hạn được nêu tại đầu ADMIN_SPEC và README.

**IoT chỉ là phương án để duyệt:** một node phục vụ nhiều cây cùng khu vực đo; mỗi cây có tối đa một node đang gắn. Cây không gắn node vẫn tồn tại. Thay vì Chậu, thêm lịch sử phiên gắn dưới `devices/{deviceId}/nodes/{nodeId}/assignments/{assignmentId}` với `userId`, `plantIds` (snapshot), `startedAt`, `endedAt`, `changedBy`, `reason`. Khi tập cây thay đổi, đóng phiên cũ và mở phiên mới; không sửa đè plantIds của phiên lịch sử. Mỗi node có currentAssignmentId, mỗi cây có currentNode/currentAssignmentId để kiểm tra không gắn đồng thời hai node.

Đề xuất đường dẫn realtime (chưa áp dụng, cần đối chiếu firmware/backend): giữ gốc Android đang đọc `iot/v1/devices/{deviceId}`, dưới đó `nodes/{nodeId}/binding` chứa assignmentId, bindingVersion, plantIds; telemetry và lệnh tưới mang assignmentId/bindingVersion. Lịch sử Firestore có thể đặt dưới từng assignment: sensorData/{sampleId}, wateringLogs/{logId}. Không lưu toàn bộ lịch sử tăng vô hạn trong node document và không đổi nodeId theo cây.

Chuyển node do backend transaction kiểm tra quyền, node/plant active pointers, đóng phiên cũ và mở phiên mới; sau commit mới đồng bộ RTDB với version, retry idempotent, thiết bị xác nhận config mới. Firestore và RTDB không có transaction chung. Dữ liệu tới muộn vẫn gắn với assignmentId cũ; không suy cây bằng binding hiện tại. Định danh log/event dùng để chống gửi lặp. Nếu không có assignmentId hợp lệ thì đánh dấu chưa phân loại, không gán đoán vào cây mới.

Đây là phép đo chung của nhóm cây, không phải cảm biến riêng cho từng cây. Ngưỡng cho một node phải là cấu hình chung được chọn rõ; nếu các khoảng phù hợp của loài không giao nhau thì báo xung đột, không tự lấy trung bình hoặc để trigger ghi lần lượt ngưỡng của từng loài. Trigger hiện tại chưa được chỉnh cho mô hình nhiều cây. Lịch sử cây khi đó được tìm từ các phiên có plantIds chứa ID cây; tưới một lần cho cả nhóm chỉ tính một sự kiện vật lý.

## Cập nhật đối chiếu ERD — 01/12/2026

**Phần khảo sát ngày 23/11 bên dưới là lịch sử, không còn mô tả đầy đủ mã Android hiện tại.** Đã đọc lại mã nguồn và đối chiếu sơ đồ người dùng cung cấp. Người dùng chọn production `leafyapp-cf95a`; yêu cầu đọc Firestore REST bị HTTP 401, kể cả sau khi thử refresh phiên Firebase CLI. Chưa lấy được danh sách collection/document production. Không có thao tác ghi, migration hoặc deploy. Nội dung dưới đây là bằng chứng local, không phải kết quả kiểm kê cloud.

- `D:/androidstudio/app/src/main/java/com/example/leafyapp/data/model/Species.kt`: species mới có threshold map 8 trường, careGuide, careTemplates, treatmentCautions và diseaseOverrides.
- `D:/androidstudio/app/src/main/java/com/example/leafyapp/data/model/PlantProfile.kt`: cây cá nhân, CareSchedule, CareLog, Identification dùng Timestamp, boolean, map/array; có healthStatus/lastCheckAt, nextDueAt/sourceDiagnosisId/occurrences. Các thuộc tính gắn Exclude chỉ được suy ra, không phải field Firestore.
- `D:/androidstudio/app/src/main/java/com/example/leafyapp/data/model/DiseaseInfo.kt`: diseases có affectedSpeciesIds array, treatment* string nhiều dòng, plans map; diagnoses có treatmentSnapshot map, diseaseId nullable và aiLabel để phân biệt healthy.
- `D:/androidstudio/app/src/main/java/com/example/leafyapp/data/repository/PlantRepository.kt`: batch ghi users/{uid}/plants/{pid} và careSchedules; tải ảnh Storage.
- `D:/androidstudio/app/src/main/java/com/example/leafyapp/data/repository/DiagnosisRepository.kt:112`: đọc diseases.document(aiLabel). Trong khi `D:/admin-web/functions/src/index.ts:51` tạo document ID ngẫu nhiên khi thêm danh mục. Đây là xung đột hợp đồng có thể làm bệnh mới thêm từ admin không được Android tìm thấy; chưa chứng minh có bản ghi lỗi trên production.
- `D:/androidstudio/app/src/main/java/com/example/leafyapp/ui/profile/AuthRepository.kt`: ghi fullName/avatarUrl/email/lastLoginAt; không tự ghi role/status/createdAt. Không suy ra rằng tất cả user cloud đã có đủ field.
- `D:/androidstudio/app/src/main/java/com/example/leafyapp/data/iot/IotRealtime.kt:11`: đọc RTDB iot/v1/devices/{device}; admin `functions/src/thresholdSync.ts:56` ghi devices/{device}/nodes/{node}/config/thresholds. Cần đối chiếu backend IoT/ESP32 và cầu nối trước khi chốt đường dẫn.
- `D:/androidstudio/firebase/firestore.rules` và `storage.rules` hiện đã tồn tại. Rules local Android cho admin ghi danh mục trực tiếp, khác rules admin dev chỉ ghi qua callable. Chưa đọc được Rules đang deploy.
- `D:/androidstudio/firebase/SCHEMA.md` mô tả schema mới và tuyên bố đã migration một phần dữ liệu cũ; đây là tài liệu local, chưa xác minh trạng thái cloud. `firebase/DESIGN_REVIEW.md` chứa một số đề xuất khác model hiện tại (ví dụ treatment* array, CareRules riêng), không được coi tất cả là schema đã áp dụng.

Đề xuất để người dùng duyệt: chỉnh kiểu ERD varchar thành map/array/boolean đúng ngữ nghĩa; bỏ FK Diseases.Speciesid đơn nếu đã chọn affectedSpeciesIds nhiều loài; bổ sung quan hệ chẩn đoán → lịch điều trị và các field mở rộng thật sự được lưu; thống nhất ID bệnh, quyền nguồn Auth/claims, scope cây–node và đường dẫn RTDB. Chưa triển khai các thay đổi đề xuất.

> **Cập nhật 25/11/2026:** phạm vi và lược đồ web quản trị nay theo [ADMIN_SPEC.md](../ADMIN_SPEC.md) (lược đồ 2.4: `species`, `users.role/status`, `devices`…). Các “Quyết định triển khai admin” bên dưới (danh mục `plants`, `admin_audit`, không xóa danh mục) không còn áp dụng; phần khảo sát mã Android vẫn giữ làm bằng chứng hiện trạng.

## Phạm vi và bằng chứng

Đã đọc trực tiếp `D:\androidstudio`. Gốc Gradle: `D:\androidstudio`; `settings.gradle.kts` đặt tên `leafyApp`, include `:app`. Module: `D:\androidstudio\app`; `app/build.gradle.kts` khai báo namespace `com.example.leafyapp`, applicationId `leafyapp.dev` (tên này **không** chứng minh đây là môi trường dev).

Trong tài liệu dưới đây, `SRC` là `D:\androidstudio\app\src\main\java\com\example\leafyapp`. Không chỉnh sửa Android, không chạy build/migration/Git mutation tại đó. Bỏ qua build, .gradle, cache và .git. Không tìm thấy AGENTS.md/README, firebase.json, Firestore Rules/indexes hay mã Functions trong phần mã nguồn được khảo sát.

Chỉ lấy `project_info.project_id` từ `D:\androidstudio\app\google-services.json`: `leafyapp-cf95a`. Theo thông tin người dùng, coi project này là production và đưa vào danh sách chặn dev. Không sao chép API key hoặc nội dung cấu hình khác. Không đọc dữ liệu cloud.

## Đã xác minh từ mã nguồn

`app/build.gradle.kts` dùng Firestore, Auth, Analytics, FCM. Không thấy SDK/call Realtime Database, Storage hoặc callable Functions trong Kotlin được khảo sát. Điều này không chứng minh dịch vụ đó không tồn tại trên cloud. `SRC/FirebaseFirestore.kt` là class rỗng, không phải repository thực.

| Collection/path | Schema và nguồn |
| --- | --- |
| `plants/{id dạng chuỗi số}` | `SRC/data/model/plant.kt`: id:Int, name, scientificName, description, light, watering, soil, fertilizer, temperature, humidity, image:String; popularity:Int. `SRC/FirebaseMigrator.kt:17` ghi document theo plant.id.toString(). |
| `diseases/{id dạng chuỗi số}` | `SRC/data/model/disease.kt`: id:Int, diseaseName:String, reasons/solutions/plants:List<String>. `SRC/FirebaseMigrator.kt:26` ghi model theo ID số. plants là chuỗi tên, không phải danh sách document reference. |
| `gardens/{documentId}` | `SRC/data/model/Garden.kt`: id, name, inviteCode, ownerId:String; members:List<String>; createdAt:Long milliseconds. `SRC/ui/garden/GardenFragment.kt` tạo vườn; `GardenViewModel.kt` query và cập nhật thành viên. |
| `users/{uid}` | `SRC/ui/profile/AuthRepository.kt:192-202`: firstName,lastName,displayName,email,photoUrl:String; lastUpdated:Long milliseconds. Ghi merge. Không có trường admin/disabled xác minh ở Firestore. Hồ sơ có thể không tồn tại cho mọi tài khoản Auth. |
| `users/{uid}/user_plants`, `gardens/{id}/plants` | `SRC/data/repository/GardenRepository.kt:61-69`, `SRC/data/model/GardenEntities.kt`: UserPlant gồm id,userId,ownerId:String; plantId:Int (tham chiếu danh mục); nickname:String; imagePath:String?; dateAdded:Long; gardenId:String?. |
| `users/{uid}/care_tasks`, `gardens/{id}/tasks` | Repository:71-78; CareTask trong GardenEntities.kt: id,userPlantId,ownerId:String; plantName:String?; type enum WATER/FERTILIZER/ROTATE/MIST/CUT/OTHER; frequencyDays,timeHour,timeMinute:Int; startDate,nextDueDate:Long; isAutoReminder:Boolean; lastCompletedDate:Long?; gardenId:String?. userPlantId nối UserPlant.id. |
| `users/{uid}/task_history` | Repository:110,163; `SRC/data/model/TaskHistory.kt`: id,taskId:String; completedDate:Long. Lịch sử luôn nằm dưới user, kể cả task vườn chung. |
| `users/{uid}/disease_logs`, `gardens/{id}/disease_logs` | Repository:80-86,174-219; `SRC/data/model/DiseaseLog.kt`: id,plantId,diseaseName:String; timestamp:Long. plantId ở đây là ID cây người dùng (chuỗi), khác Plant.id số. |

## Truy vấn và nghiệp vụ

- `SRC/ui/home/HomeViewModel.kt:47-50`: plants orderBy popularity giảm dần, giới hạn trending; hàm fetch phía dưới tải danh mục. `SRC/ui/information/PlantFragment.kt:99` đọc plants bằng ID chuỗi số. `SRC/ui/search/SearchActivity.kt:111` tải danh mục và tìm phía client; admin không lặp lại cách tải toàn bộ này.
- `SRC/ui/information/DiseaseFragment.kt` dùng DatabaseHelper để lấy bệnh từ SQLite; tên comment Firebase không đủ để kết luận đọc Firestore. Danh mục diseases có writer migration được xác minh, nhưng sửa Firestore chưa chắc cập nhật màn hình bệnh Android hiện tại.
- `SRC/data/repository/GardenRepository.kt` nghe snapshot theo scope user/vườn, CRUD cây/task; ghép task.userPlantId với UserPlant.id; disease_logs whereEqualTo plantId. Delete hiện tại không chứng minh cascade an toàn.
- `SRC/ui/garden/GardenViewModel.kt:179-210`: gardens whereArrayContains members uid; join bằng inviteCode, arrayUnion; leave arrayRemove. `SRC/MainActivity.kt:104-118` subscribe topic user và garden. Không thấy backend xử lý gửi thông báo trong repo.
- `SRC/ui/splash/SplashActivity.kt:68-77` đăng nhập ẩn danh; `SRC/ui/profile/AuthRepository.kt` link Google/email vào anonymous hoặc đăng nhập tài khoản hiện hữu, cập nhật profile, đăng xuất và tự xóa Auth user. Không thấy custom claim admin trong app.

## Quyết định triển khai admin mới

- Thêm/sửa plants và diseases đúng field đã xác minh; ID số nguyên dương và URL HTTPS là validation mới của admin, không phải ràng buộc được chứng minh từ dữ liệu production. Không đổi ID khi sửa.
- Vườn và hồ sơ chỉ đọc; chưa can thiệp thành viên, quyền, dữ liệu cá nhân hoặc lịch chăm sóc. Không thêm trường soft-delete vì các query Android không lọc nó. Không cung cấp xóa danh mục để tránh đứt tham chiếu.
- `admin_audit` và claim `admin:true` là thiết kế **mới**, không phải schema có sẵn. Backend ghi actor UID, server time, action, target và before/after các trường danh mục trong transaction. Frontend không ghi trực tiếp.
- Phân trang cursor tối đa 10 + 1 bản ghi lookahead; tìm tiền tố có phân biệt hoa/thường/dấu. Không full-text. Dashboard dùng count aggregation. Lọc ảnh chỉ trên trang hiện tại, được ghi rõ trên UI.

## Còn thiếu / cần đối chiếu trước tích hợp

Chưa có project dev, cấu hình Web app dev, provider Auth bật trên cloud, region Functions, Rules/indexes production, custom claims thực tế, Functions/FCM backend, dữ liệu tài liệu thực và convention ID ngoài migrator. Chưa xác minh image có luôn là URL HTTPS hay resource name. Chưa xác minh dữ liệu cũ có đủ field.

`firebase/firestore.dev.rules` là baseline cô lập để thử admin, không thay thế Rules Android. Các write của Android và đọc subcollection chưa được mở; phải lấy Rules hiện có, hợp nhất và kiểm thử owner/member/join/leave trước tích hợp Android dev hoặc production. Không thể tuyên bố tương thích quyền hiện hành khi chưa có Rules gốc.

## Bổ sung khảo sát IoT ngày 2026-12-03

Thông tin cũ phía trên là khảo sát tại thời điểm ban đầu. Đã có cấu hình dev admin-leafyapp và đăng ký Web/Android app; chưa hoàn tất Auth dev, RTDB và hosting backend.

- Luồng Trang chủ: `D:/androidstudio/app/src/main/java/com/example/leafyapp/ui/home/HomeFragment.kt:69` mở `IotActivity` trực tiếp từ công cụ tưới.
- `D:/androidstudio/app/src/main/java/com/example/leafyapp/ui/iot/IotActivity.kt` tải danh sách node theo phạm vi; cây chuẩn dùng `plantRef`, cây cùng theo dõi dùng `companionPlantRefs`. Lối vào từ chi tiết cây vẫn giữ.
- `D:/Backend-Iot/app/plant_groups.py` giữ ngưỡng theo cây chuẩn, quản lý khóa liên kết và snapshot lịch sử. `app/admin_api.py` bổ sung quyền Firebase admin cho API quản trị; đây là mã mới local, chưa chứng minh đang chạy trên cloud.
- `D:/Backend-Iot/app/worker.py` gắn ngữ cảnh lịch sử theo linkVersion của sự kiện. Một chu kỳ tưới vẫn là một sự kiện vật lý cho nhóm cây.
- Chưa xác minh: hoạt động end-to-end trên thiết bị, model AI chạy tại host, RTDB dev, cấu hình ThingsBoard dev. Không thay đổi production trong công việc này.


## Bổ sung lịch tưới tự động — 07/12/2026

Đã đọc lại `PlantProfile.kt` (model CareSchedule) và `PlantDetailRepository.kt` trong Android: lịch cá nhân nằm tại `users/{uid}/plants/{plantId}/careSchedules`; nhật ký nằm tại `careLogs`. Sau khi người dùng cho phép sửa Android/backend, đã thêm `autoWatering`, `timeZone` khi lưu lịch, các trường `lastAutoStatus`, `lastAutoMessage`, `lastAutoAttemptAtMs` khi đọc kết quả. Backend bổ sung `app/care_watering.py`, dùng `Service.control` và kết quả lệnh qua ESP32. Chi tiết nguồn, kiểm thử và giới hạn nằm trong [iot-scheduled-watering.md](iot-scheduled-watering.md). Chỉ triển khai và kiểm thử local; chưa kiểm chứng/deploy chức năng mới trên cloud.

## Cập nhật luồng chuẩn bị IoT — 06/12/2026

Đã xác minh Android gửi `pairingCode`, `scope`, `scopeId` vào POST `/devices/register` tại `D:/androidstudio/app/src/main/java/com/example/leafyapp/ui/iot/IotActivity.kt:461`. Backend mở rộng mã ghép nối để nhận thiết bị đã có bản ghi UNCLAIMED, giữ response deviceId/name; không sửa Android. Chi tiết dữ liệu và giới hạn nghiệm thu trong [iot-device-preparation.md](iot-device-preparation.md). Chưa xác minh luồng admin mới với ThingsBoard dev thật hoặc Android thật; kiểm thử backend local không được tính là nghiệm thu cloud.
