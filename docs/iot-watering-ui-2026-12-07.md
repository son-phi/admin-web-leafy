# Màn hình tưới cây — 07/12/2026

Nguyên nhân nhấp nháy: nhánh danh sách của `IotActivity.startScreen()` gọi lại startScreen sau 8 giây. Hàm này xóa choices/nodes/views và đưa màn hình về loading trước mỗi lần gọi API.

Đã tách lần tải đầu với tải nền. Refresh giữ danh sách cũ; chỉ thay dữ liệu sau khi cả thiết bị, node và tên cây tải thành công. Khi lỗi mạng nền, giữ dữ liệu cũ, thông báo và thử lại. Dữ liệu cảm biến vẫn dùng timestamp thật và giới hạn freshness 45 giây; không biến dữ liệu cũ thành online. Lỗi quyền/đăng nhập xóa danh sách. Chờ tác vụ người dùng kết thúc trước khi tiếp tục polling. Nội dung danh sách không đổi thì không dựng lại thẻ.

Giao diện nhóm đầu tưới theo thiết bị; thẻ tổng quan và nút thêm thiết bị; nhãn trạng thái ngắn; phân biệt DISABLED với mất kết nối; tên hỏng có nhiều dấu hỏi dùng tên dự phòng kèm hậu tố ID, không sửa tên trong database. Chọn node từ màn hình chung mở chi tiết thay vì ép chọn cây ngay; thêm nút chọn cây ở chi tiết node chưa gắn cây. Node DISABLED giải thích phần cứng thay vì hiện nút tưới.

Nguồn thay đổi:
- `D:/androidstudio/app/src/main/java/com/example/leafyapp/ui/iot/IotActivity.kt`
- `D:/androidstudio/app/src/main/java/com/example/leafyapp/data/iot/IotPickerStatus.kt`
- `D:/androidstudio/app/src/test/java/com/example/leafyapp/data/iot/IotPickerStatusTest.kt`

Xác minh: Gradle testProductionDebugUnitTest và assembleProductionDebug thành công, 21 test không lỗi (3 test trình bày trạng thái mới). Đã cài APK production debug lên điện thoại USB. Quan sát bằng UI hierarchy 8 mẫu trong 40 giây: cả 8 mẫu có 2 tiêu đề node đang trong vùng hiển thị và không có thông báo loading. Đã xem ảnh danh sách và kiểm tra nhóm board trống sau cuộn. Điện thoại ngắt USB trước khi hoàn tất xác minh chi tiết; không tính thao tác chi tiết là đã nghiệm thu. Không gửi lệnh tưới, không chỉnh dữ liệu/deploy cloud.

APK: `D:/androidstudio/app/build/outputs/apk/production/debug/app-production-debug.apk`.
