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

## Bổ sung: lưu danh sách trong phiên và sửa điều hướng

`IotPickerCache.kt` lưu danh sách, tên cây và phạm vi vườn trong bộ nhớ của tiến trình, tách theo UID/phạm vi. `AuthRepository.kt` xóa cache khi đăng xuất hoặc xóa tài khoản thành công. Khi mở lại màn tưới, hiển thị cache trước và đọc dữ liệu mới ở nền; timestamp thiết bị không bị làm mới giả. Khi Android kết thúc tiến trình, lần mở sau vẫn cần tải lần đầu. Có 4 test cache trong `IotPickerCacheTest.kt`.

`IotActivity.kt`: bỏ chữ “Tự cập nhật trạng thái”, “Đang cập nhật nền” và dòng cập nhật ban đầu của chi tiết. Thông báo rỗng không chiếm chỗ. Nút trở về trên toolbar và Back hệ thống dùng chung điều hướng: chi tiết → danh sách → màn trước. Với luồng mở riêng từ cây, Back vẫn trả về màn cây. Chọn đầu tưới dùng dữ liệu đã có để dựng chi tiết ngay; nút tưới vẫn phụ thuộc trạng thái mới hợp lệ.

Home (`res/layout/layout_home_tools.xml`, `res/values/strings.xml`, `res/values/iot.xml`): tiêu đề “Chăm sóc cây” đậm, tương phản rõ; thẻ “Tưới cây” nền xanh nhạt, biểu tượng giọt nước, mô tả và chevron đặt trước các công cụ. Việt hóa tên 4 công cụ; “Tính lượng nước” phân biệt với điều khiển bơm.

Xác minh bản bổ sung: Gradle `testProductionDebugUnitTest` và `assembleProductionDebug` thành công; 25 test, 0 lỗi. Cài APK lên điện thoại USB và kiểm tra thực tế Home → danh sách → chi tiết đầu tưới 1. Toolbar Back trả danh sách; mở lại chi tiết rồi Back hệ thống cũng trả danh sách; Back ở danh sách trả Home. Mở lại từ Home và chụp ngay: danh sách đã xuất hiện trong animation chuyển Activity, không có màn loading. Đã xem ảnh Home và xác nhận thẻ/tiêu đề mới hiển thị đúng. Bằng chứng UI hierarchy: `toolbar-back.xml`, `system-back.xml`, `back-home.xml`; ảnh `reopen-immediate.png` trong thư mục riêng `.iot-com10-private/ui-review` (không commit). Không gửi lệnh bơm trong kiểm thử này; chưa kiểm thử điều hướng trong lúc có thao tác tưới/gắn cây đang chờ xử lý.
