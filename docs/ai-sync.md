# Đồng bộ loài cây với máy chủ AI Vision (enroll loài mới)

Mã nguồn: `functions/src/aiSync.ts`. Không sửa form và giao diện web admin.

## Luồng

1. Admin thêm loài (form như cũ) và tải ảnh vào **bộ ảnh loài** (`species/{id}/images`, tối thiểu 15 ảnh theo `MIN_SPECIES_IMAGES`).
2. Cứ 10 phút, `syncSpeciesAiScheduled` duyệt danh mục `species`:
   - `aiLabel` thuộc 40 loài model đã huấn luyện → ghi `aiSync.status = "model"`, không enroll.
   - Loài mới, bộ ảnh hoặc `aiLabel` thay đổi → tải `display.webp` của tối đa 25 ảnh (theo `sortOrder`) →
     `POST {AI_SERVER_URL}/species/enroll` (`label = aiLabel`, `replace = true`, kèm `X-Admin-Key`).
   - Đổi `aiLabel` → xóa nguyên mẫu nhãn cũ trước khi enroll nhãn mới.
   - Còn dưới 3 ảnh → xóa nguyên mẫu, `status = "insufficient"`.
3. Xóa loài → `onSpeciesDeletedAi` gọi `DELETE /species/prototypes/{aiLabel}`.
4. Gọi tay ngay (không chờ 10 phút): callable `runSpeciesAiSync` với `{ "speciesId": "...", "force": true }` (admin).

Kết quả ghi vào tài liệu loài (app và form không dùng trường này):

```json
"aiSync": {
  "status": "ready",
  "label": "Birds Nest Fern (Asplenium nidus)",
  "signature": "3f9c…",
  "images": 20,
  "shots": 40,
  "cohesion": 0.869,
  "warnings": [],
  "syncedAt": "<timestamp>"
}
```

| `status` | Ý nghĩa |
|---|---|
| `model` | Model đã nhận diện sẵn, không cần ảnh mẫu |
| `ready` | Đã enroll; app nhận diện được |
| `insufficient` | Dưới 3 ảnh |
| `invalid_label` | `aiLabel` sai định dạng server chấp nhận |
| `failed` | Lỗi; xem `error`. Lỗi mạng/401/403/5xx tự thử lại ở lần chạy sau |

## Cấu hình

Máy chủ AI phải chạy với khóa admin (để nhận request từ xa qua ngrok):

```powershell
$env:LEAFY_ADMIN_KEY = "<khoa-admin>"; .venv\Scripts\python main.py --ngrok <domain>
```

Cloud Functions:

```powershell
firebase functions:secrets:set AI_ADMIN_KEY          # nhập đúng LEAFY_ADMIN_KEY
```

`functions/.env.<projectId>` (đã nằm trong .gitignore):

```
AI_SERVER_URL=https://<domain>.ngrok-free.dev
AI_API_KEY=            # = LEAFY_API_KEY nếu server bật, bỏ trống nếu không
```

Emulator: đặt `AI_ADMIN_KEY=...` trong `functions/.secret.local`. Scheduler không tự chạy trong emulator, dùng `runSpeciesAiSync`.

`AI_SERVER_URL` rỗng → đồng bộ tắt (không lỗi). Cần gói Blaze (gọi mạng ra ngoài + Cloud Scheduler).
Enroll mất khoảng 15–20 giây mỗi ảnh trên CPU; mỗi lần chạy xử lý tối đa khoảng 20 phút, phần còn lại để lần sau.
