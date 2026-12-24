# Leafy Admin

Web quản trị Leafy: React + TypeScript + Vite, React Router, Material UI, Firebase Web SDK modular. Phạm vi theo [ADMIN_SPEC.md](ADMIN_SPEC.md): Thống kê, Quản lý tài khoản, Quản lý loài cây (`species`), Quản lý bệnh cây (`diseases`). Mã nguồn tách Boundary – Control – Entity: `src/pages`, `src/controllers`, `src/entities` (repository Firestore), `src/services`, `shared/` (schema Zod, thông báo – dùng chung web và Functions).

> **Web làm việc trên dữ liệu thật.** Không còn chế độ mock, Emulator hay dữ liệu seed. `npm run dev` và `npm run build` dùng project production `leafyapp-cf95a`: thêm/sửa/xóa loài cây và bệnh cây **ghi thẳng vào Firestore** mà app Android đang dùng.

## Cài đặt và chạy

Node 22.12+ hoặc 24.

```powershell
npm ci
```

```powershell
npm --prefix functions ci
```

Tạo `.env.production.local` (không commit) theo `.env.production.example`: lấy cấu hình Web app `admin-web-leafy` trong Firebase Console (hoặc `npx firebase apps:sdkconfig WEB --project leafyapp-cf95a`) và đặt `VITE_CONFIRM_PRODUCTION=leafyapp-cf95a`. Thiếu xác nhận này web không chạy.

```powershell
npm run dev
```

Đăng nhập bằng tài khoản Firebase Auth có custom claim `admin: true`; tài khoản khác bị đăng xuất ngay. Nhãn **PRODUCTION** và dòng cảnh báo luôn hiện ở đầu trang.

## Những gì ghi được lên dữ liệu thật

| Thao tác | Cách ghi | Trạng thái |
| --- | --- | --- |
| Thêm/sửa loài cây, bệnh cây | Web SDK trực tiếp + transaction (Rules production cho admin ghi) | Bật. Sửa chỉ cập nhật các trường của form; trường mở rộng của Android (careGuide, plans…) giữ nguyên. ID bệnh = `aiLabel`, không đổi sau khi tạo. |
| Xóa loài cây | Web SDK trực tiếp | Bật. Chặn khi còn cây người dùng, khi bệnh còn tham chiếu, hoặc khi loài có bộ ảnh Android. |
| Xóa bệnh cây | Web SDK trực tiếp | Bật. Không sửa các lượt chẩn đoán cũ. |
| Ảnh danh mục | Tải lên Storage `species/admin_*`, `diseases/admin_*` | Bật (phụ thuộc Storage Rules production). Bộ ảnh Android chỉ đọc; chỉ dọn ảnh do admin tải. |
| Khóa/mở khóa tài khoản, giờ đăng nhập từ Auth | Cloud Functions (`setAccountStatus`, `getUserAuthInfo`) | **Tắt** tới khi Functions được triển khai và đặt `VITE_ENABLE_FUNCTIONS=true`. Rules production không cho web ghi `lockHistory`, và vô hiệu hóa Auth cần Admin SDK. |
| Xóa vĩnh viễn thiết bị IoT | Cloud Function `deleteIotDevice` | **Tắt** tới khi function được triển khai và đặt `VITE_ENABLE_FUNCTIONS=true`. Chỉ thiết bị RETIRED hoặc PREPARATION_FAILED, không còn chủ; xóa cả lịch sử cảm biến/tưới, giữ `iotAdminAudit`, `iotDeviceOperations`. Không xóa thiết bị trên ThingsBoard. |
| Thống kê thiết bị IoT | Đọc `devices`, `iotShadows` | **Tắt** (`VITE_ENABLE_IOT=false`) tới khi cấu trúc IoT chốt. |

Giới hạn: kiểm tra trùng tên/mã nhãn loài là truy vấn trước khi ghi, không phải ràng buộc nguyên tử; hai admin tạo cùng lúc vẫn có thể trùng. Xóa loài kiểm tra rồi xóa không nguyên tử.

## Môi trường

- `npm run dev`, `npm run build`: mode `production` (cần `.env.production.local` + `VITE_CONFIRM_PRODUCTION`).
- `npm run dev:firebase`, `npm run build:dev`: mode `development` cho một project Firebase dev riêng (nếu sau này có), cấu hình `.env.development.local`; dev không được trỏ vào production.
- VITE_* là dữ liệu công khai. Không đặt credentials/service account/khóa riêng vào frontend hoặc repo.

## Cấp quyền admin

Custom claim `admin: true` chỉ cấp được bằng Admin SDK. Script `functions/scripts/grant-admin.cjs` cố ý chặn production; quyền admin trên `leafyapp-cf95a` do người quản lý project cấp. Đăng nhập lại sau khi được cấp.

## Android debug / release (chỉ hướng dẫn)

Sau khi chủ dự án chuẩn bị project dev: đăng ký đúng applicationId trong mỗi Firebase project; đặt google-services.json theo source set `app/src/debug/` và `app/src/release/`. Nếu chọn applicationIdSuffix cho debug, đăng ký app dev đúng suffix. Kiểm tra kết quả build và project ID từng variant. Bật provider, cấu hình SHA cho Google sign-in và kiểm tra FCM riêng ở dev. Không sửa Android trong công việc này.

## Deploy lên Firebase Hosting

`npm run deploy:hosting -- --project leafyapp-cf95a` build bản production rồi chạy `firebase deploy --only hosting`: chỉ đẩy web, không đụng Firestore/Storage/Functions. `firebase.json` không khai báo rules (rules production thuộc app Android) nên không thể ghi đè rules nhầm; `firestore.indexes.json` chỉ được deploy khi chạy riêng `--only firestore:indexes`. Thêm domain Hosting vào Auth → Authorized domains để đăng nhập được.

Link Hosting là trang quản trị **có quyền ghi dữ liệu thật** với tài khoản admin.

## Kiểm tra

```powershell
npm run typecheck
```

```powershell
npm run lint
```

```powershell
npm test
```

```powershell
npm run build
```

`npm test` là unit test (schema, môi trường, ảnh, thống kê, controller với bộ đếm giả, Functions với Admin SDK giả lập); không còn test tích hợp trên Emulator. Index: `firebase/firestore.indexes.json`; nếu Firestore báo thiếu index, lỗi kèm link tạo index.

Trước production: lấy Rules/indexes/Functions hiện hành, hợp nhất thay vì ghi đè; kiểm thử user ẩn danh/owner/member/non-member, join/leave, task và disease log; kiểm tra claim, ID, dữ liệu cũ, region, chi phí, phương án rollback. Kiểm thử Function từ client không đăng nhập, user thường, admin hợp lệ, input sai, xung đột và tính nguyên tử của transaction. Cần một đợt review riêng để cho phép backend production. Không deploy production trong nhiệm vụ này.

Cloud Functions triển khai cần Blaze; Firestore tính phí reads/writes/storage và aggregation theo index entries. Mock không dùng cloud. Xem tài liệu chính thức (đối chiếu 23/11/2026): [Functions](https://firebase.google.com/docs/functions/manage-functions), [Firestore pricing](https://firebase.google.com/docs/firestore/pricing), [aggregation](https://firebase.google.com/docs/firestore/query-data/aggregation-queries). Đặt budget alert khi tạo dev cloud; không giả định alert tự ngắt chi phí.

Kết quả kiểm tra thực tế: xem [docs/verification.md](docs/verification.md). Chưa có Rules production nên chưa thể xác nhận tương thích quyền Android.



## IoT/AI dev — 03/12/2026

Đợt tích hợp mới dùng admin-leafyapp; không thay production. Chạy `npm run dev:firebase -- --port 5175` để mở web với .env.development.local. Route /iot gọi VITE_IOT_ADMIN_URL; không gọi API IoT khi thiếu cấu hình và không fallback production. Backend riêng ở D:/Backend-Iot; danh sách, chi tiết, đổi tên và dừng node dùng Firebase token admin. Backend cần LEAFY_ADMIN_MUTATIONS_ENABLED=true và đúng project dev để ghi.

DOCX nghiệp vụ: docs/ba/Leafy-IoT-AI-BA-review.docx. Sơ đồ đích: docs/ba/iot-target.mmd. Gói triển khai chuẩn bị: deploy/compose.dev.yaml, các file *.env.example. Không commit file *.env hoặc credential. API và worker dùng cùng project/contract; ThingsBoard phải là thiết bị dev. Chưa có host/TLS; Docker daemon chưa chạy nên chưa kiểm chứng image build.

Firestore dev đã được tạo; kiểm kê không có nodes. Manifest migration dev rỗng nằm trong docs/ba. Công cụ backend tools/migrate_assignments_dev.py chỉ cho project admin-leafyapp; dry-run tạo manifest, --apply/--rollback dùng manifest và kiểm precondition. Không chạy trên production. File manifest thực có thể chứa tham chiếu người dùng nên để ngoài Git.

Android: variant devDebug dùng applicationId leafyapp.dev.sandbox và google-services.json dev riêng. Trang chủ Tưới cây mở danh sách node. Mỗi node giữ một cây chuẩn và danh sách cây theo dõi; cờ LEAFY_PLANT_GROUPS_ENABLED chỉ bật ở backend dev. Thay URL trong app/src/dev/res/values/iot.xml và truyền -PleafyDevAiUrl=https://HOST/ khi có host HTTPS. Domain .invalid hiện chặn việc vô tình gọi production. Production flavor giữ cấu hình dịch vụ cũ; không tự phát hành APK.

Còn thiếu để nghiệm thu end-to-end: RTDB dev, Auth dev, credential server dev, ThingsBoard dev/bridge, server/domain và artifacts AI đã kiểm checksum. Không nâng billing hoặc tạo tài khoản có mật khẩu thay người dùng.
