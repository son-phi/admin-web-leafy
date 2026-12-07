from pathlib import Path
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

ROOT = Path(__file__).parent
doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Inches(8.5), Inches(11)
sec.top_margin = sec.bottom_margin = sec.left_margin = sec.right_margin = Inches(1)
for name in ['Normal', 'Title', 'Heading 1', 'Heading 2', 'Caption']:
    style = doc.styles[name]
    style.font.name = 'Times New Roman'
    style.font.color.rgb = RGBColor(0, 0, 0)
    style.font.size = Pt(12 if name == 'Normal' else 18 if name == 'Title' else 15 if name == 'Heading 1' else 13)
    style.paragraph_format.space_after = Pt(6)
    style.paragraph_format.line_spacing = 1.1
    fonts = style.element.get_or_add_rPr().get_or_add_rFonts()
    for k in list(fonts.attrib):
        if 'Theme' in k: del fonts.attrib[k]
    fonts.set(qn('w:eastAsia'), 'Times New Roman')
for border in doc.styles['Title'].element.xpath('./w:pPr/w:pBdr/w:bottom'):
    border.set(qn('w:val'), 'nil')
footer = sec.footer.paragraphs[0]
footer.alignment = 1
f = OxmlElement('w:fldSimple'); f.set(qn('w:instr'), 'PAGE'); footer._p.append(f)

def p(text): doc.add_paragraph(text)
def h(text): doc.add_heading(text, 2)
def page(title):
    if len(doc.paragraphs) > 1: doc.add_page_break()
    doc.add_heading(title, 1)
def table(headers, rows):
    t = doc.add_table(rows=1, cols=len(headers)); t.style = 'Table Grid'
    t.autofit = False
    t.columns[0].width = Inches(1.45)
    t.columns[1].width = Inches(5.05)
    for cell, text in zip(t.rows[0].cells, headers):
        cell.text = text
        shade = OxmlElement('w:shd'); shade.set(qn('w:fill'), 'EAEAEA'); cell._tc.get_or_add_tcPr().append(shade)
        for r in cell.paragraphs[0].runs: r.bold = True
    repeat = OxmlElement('w:tblHeader'); t.rows[0]._tr.get_or_add_trPr().append(repeat)
    for row in rows:
        cells = t.add_row().cells
        for cell, text in zip(cells, row):
            cell.text = text
            for para in cell.paragraphs:
                para.paragraph_format.space_after = Pt(4)
                for r in para.runs: r.font.size = Pt(11)
    for row in t.rows:
        row.cells[0].width = Inches(1.45)
        row.cells[1].width = Inches(5.05)
    doc.add_paragraph()

doc.add_heading('Leafy: nghiệp vụ IoT và AI', 0)
p('Bản đánh giá và thiết kế đích để triển khai dev — 03/12/2026')
p('Khuyến nghị giữ kiến trúc IoT hiện có, bổ sung lớp quản trị và lịch sử liên kết; không ép Firestore thành các bảng SQL trong sơ đồ. Triển khai dev, kiểm thử đầu cuối rồi mới xem xét production. Tài liệu này phân biệt hiện trạng đã đọc được với thay đổi đề xuất; không phải biên bản xác nhận đã migration hoặc deploy.')
h('Phạm vi đã chốt với chủ sản phẩm')
p('Cho phép sửa D:\\admin-web, D:\\Backend-Iot, D:\\backend-leafy và D:\\androidstudio. Dev riêng trước; production chỉ sau nghiệm thu. Không thêm thực thể Chậu. Một node có thể theo dõi nhiều cây; một cây tối đa một node đang hoạt động. Vườn chung giữ tương thích, chưa mở rộng nghiệp vụ.')
h('Bằng chứng và giới hạn')
table(['Nguồn', 'Kết luận có thể sử dụng'], [
('S1: Firestore khảo sát 02/12', '47 loài, 6 bệnh, 38 cây cá nhân; IoT có device/node/shadow và lịch tưới dùng thời gian milliseconds. Không phải snapshot hiện tại 03/12.'),
('S2: Backend IoT, mã local', 'Có API, worker, inbox/outbox, kiểm quyền, linkVersion và linkSnapshots. Chưa có bằng chứng phiên bản local trùng bản đang chạy.'),
('S3: Backend AI, mã local', 'Có nhận diện cây/bệnh; API key tùy chọn, tải trọng số local và khóa suy luận tuần tự. Chưa xác minh tài nguyên máy deploy.'),
('S4: Android và admin local', 'Android gọi API IoT v1 bằng Firebase ID token. Admin mới có thống kê IoT với cờ bật/tắt, chưa có màn hình quản lý thiết bị đầy đủ.')])
p('Đầu ra cần nghiệm thu: DOCX nghiệp vụ; hợp đồng dữ liệu/API có phiên bản; migration có dry-run, rollback; admin quản lý thiết bị; backend IoT/AI chạy dev; báo cáo kiểm thử. Project dev đã chốt: admin-leafyapp. Chưa có nơi hosting backend.')

page('1. Chênh lệch giữa sơ đồ và hiện trạng')
table(['Hạng mục', 'Đánh giá và thay đổi đề xuất'], [
('Devices / Nodes', 'Giữ ownerId, scope, scopeId, createdAtMs; node có desiredConfig, appliedConfigVersion, capabilities và hardwareMode. Thêm các thuộc tính này vào mô hình vật lý. Không đổi ID ThingsBoard hoặc chân GPIO qua migration dữ liệu.'),
('Cây – node', 'Sơ đồ có Plantsid đơn; backend cũng đang dùng một plantRef. Cần quan hệ liên kết có thời hạn để hỗ trợ nhiều cây/node và một node/cây đang hoạt động.'),
('SensorData', 'Giữ soilMoisturePct, temperatureC, airHumidityPct, lightLux và cờ valid. Bổ sung ngữ cảnh liên kết/phiên bản cho mẫu mới. Không suy diễn cây sở hữu mẫu cũ khi thiếu bằng chứng.'),
('WateringLogs', 'Đã có plantRef và linkVersion; reason = AUTO/MANUAL trong 21 bản ghi đã đọc ngày 02/12. Giữ startedAtMs/durationMs và phân biệt durationMs với elapsedMs.'),
('Alerts', 'Cảnh báo vận hành có mở/đóng và dedupeKey; khác thông báo người dùng có trạng thái đã đọc. Thiết kế hai loại, không dùng read để biểu thị lỗi thiết bị đã hết.'),
('Species_Diseases', 'Sơ đồ vừa có bảng nối vừa có affectedSpeciesIds. Chọn affectedSpeciesIds làm nguồn quan hệ hiện tại; bảng nối chỉ là biểu diễn logic, không tạo bản sao phải đồng bộ.'),
('Kiểu dữ liệu', 'threshold/customThreshold/treatmentSnapshot là map hoặc null; topCandidates/fcmTokens/affectedSpeciesIds là array; active là boolean. Nội dung chat không giới hạn máy móc 255 ký tự.')])
p('Các collection kỹ thuật inbox/outbox, khóa chống trùng, shadow, mapping ThingsBoard và snapshots là thành phần vận hành cần giữ. Chúng không phải dữ liệu thừa vì không xuất hiện trên ERD nghiệp vụ. Nguồn: S1, S2; chi tiết đường dẫn ở mục 6.')

page('2. Luồng người dùng và trạng thái dễ hiểu')
p('Lối vào chính đã chốt: Trang chủ → Tưới cây → danh sách node → Tưới ngay/Dừng. Không yêu cầu tìm cây trước. Thẻ node cho biết thiết bị, cây chuẩn, các cây cùng theo dõi và tuổi dữ liệu. Giữ lối vào từ chi tiết cây; công cụ tính nước tham khảo chuyển vào menu tưới.')
table(['Luồng', 'Luồng chính và ngoại lệ'], [
('Nhận thiết bị', 'Người dùng đăng nhập, nhập/quét mã ghép nối, chọn phạm vi, xem tên thiết bị. Backend kiểm mã còn hiệu lực và chưa bị nhận. Mã sai trả hướng dẫn nhập lại, không tiết lộ chủ sở hữu. Node mới luôn tắt.'),
('Gắn cây', 'Chọn node và danh sách cây cùng phạm vi. Chỉ hiện cây chưa gắn node khác. Hiển thị rõ mọi cây dùng chung cảm biến và lịch tưới. Backend kiểm quyền, phiên bản và khóa liên kết trong transaction.'),
('Bật tự động', 'Chọn cấu hình tưới dùng chung cho node, xem ngưỡng và thời lượng tối đa, xác nhận. Backend gửi cấu hình; giao diện hiển thị “Đang đồng bộ”. Chỉ ghi nhận sẵn sàng sau ACK đúng phiên bản.'),
('Tưới thủ công', 'Nhập thời lượng trong giới hạn, gửi lệnh với khóa chống trùng. Hiển thị “Đã gửi”, “Thiết bị đã nhận”, “Đang tưới”, “Đã hoàn tất”. Timeout hiển thị “Chưa xác định”, không tự gửi lại START bằng khóa mới.'),
('Dừng', 'Nút Dừng luôn dễ tìm khi có lệnh đang chạy hoặc chưa xác định. Không thông báo đã dừng khi mới xếp hàng. Thiết bị vẫn phải tự giới hạn thời gian bơm khi mất mạng.'),
('Đổi cây/node', 'Dừng, xác nhận bơm OFF, tắt và đồng bộ cấu hình, đóng liên kết cũ rồi mở liên kết mới. Node offline không được báo chuyển thành công. Lịch sử cũ giữ snapshot, không gán sang cây mới.')])
h('Quy tắc cấu hình chung cần nghiệm thu')
p('Đã chốt: người dùng chọn một cây làm chuẩn; node tưới theo cấu hình cây chuẩn. Các cây còn lại cùng theo dõi và cùng nhận nước, không tự thay ngưỡng. Giao diện phải hiển thị tên cây chuẩn trước khi bật Auto. Khi đổi cây chuẩn, thực hiện dừng và tháo nhóm cũ rồi thiết lập lại; không tự lấy trung bình ngưỡng các loài.')
p('Giao diện dùng “Mất kết nối”, “Dữ liệu cũ”, “Đang đồng bộ”, “Cần kiểm tra cảm biến”, “Chưa xác định kết quả”. Không hiển thị giá trị null thành 0 hoặc trạng thái mô phỏng như thiết bị thật.')

page('3. Chức năng quản trị IoT trên web')
p('Admin là người hỗ trợ và vận hành, không mặc nhiên trở thành chủ mọi cây. Backend phải xác minh Firebase ID token và claim admin=true. Hàm scope_access hiện có chỉ kiểm chủ/phạm vi; tham số admin trong service mang nghĩa quyền quản lý vườn, không phải custom claim toàn hệ thống (S2).')
table(['Màn hình / thao tác', 'Yêu cầu và kiểm soát'], [
('Danh sách thiết bị', 'Phân trang phía server; tên, ID, chủ sở hữu, phạm vi, online/offline, lần nhận dữ liệu, thật/mô phỏng. Trạng thái thiếu dữ liệu hiển thị không xác định.'),
('Chi tiết thiết bị', 'Danh sách node, cây liên kết, cấu hình mong muốn/đã áp dụng, tuổi dữ liệu, cảnh báo đang mở, lệnh gần nhất. Không trả credential ThingsBoard hoặc Wi-Fi về trình duyệt.'),
('Đổi tên và hỗ trợ', 'Kiểm phiên bản trước khi sửa. Backend ghi actor UID, lý do, thời gian server, trước/sau. Lỗi quyền hoặc dữ liệu mới hơn phải thông báo rõ.'),
('Dừng / cấu hình', 'Đi qua API điều khiển hiện có và hàng đợi worker. Không ghi RTDB trực tiếp. Không cho admin bấm chạy bơm từ danh sách; thao tác có tác động cần chi tiết thiết bị và xác nhận.'),
('Cấp / thu hồi thiết bị', 'Cần quy trình mã ghép nối, chủ sở hữu, vô hiệu hóa, hủy lease và xóa quyền cũ. Không đổi ownerId đơn lẻ rồi bỏ qua node đang chạy.'),
('Lịch sử và kiểm tra lỗi', 'Lọc theo node và khoảng thời gian; phân trang. Phân biệt lệnh được nhận với bơm thực sự chạy. Cho xem dead-letter; không cho replay START cũ.')])
h('Tiêu chí trải nghiệm')
p('Mỗi thao tác cho thấy điều kiện chưa đạt và hành động tiếp theo. Người dùng không phải biết linkVersion hay commandId để thao tác; các mã này chỉ nằm trong phần hỗ trợ. Khi API lỗi, giữ dữ liệu đã xem và đánh dấu cũ; không thay bằng số 0. Không tự cấp quyền admin từ frontend.')

page('4. Thiết kế dữ liệu và migration')
p('Đề xuất migration bổ sung có schemaVersion, giữ v1 trong giai đoạn chuyển tiếp. Không đổi toàn bộ tên trường/time unit đang được firmware, API và Android sử dụng.')
table(['Bước', 'Kết quả phải kiểm chứng'], [
('M0 – Kiểm kê dev', 'Xác định project, credentials, phiên bản API/firmware, các đường dẫn cây LEGACY/V2. Chỉ dùng dữ liệu giả hoặc đã loại thông tin cá nhân; không sao chép nguyên production sang dev.'),
('M1 – Dry-run', 'Liệt kê node, plantRef, khóa iotPlantLinks và linkSnapshots; báo tham chiếu hỏng/khóa trùng. Không tự sửa dữ liệu mơ hồ. Sinh manifest phiên bản và số lượng dự kiến.'),
('M2 – Bổ sung liên kết', 'Dự kiến devices/{d}/nodes/{n}/assignments/{id}: plantRefs, startedAtMs, endedAtMs, linkVersion, changedBy, reason. Giữ khóa unique iotPlantLinks theo đường dẫn cây cho từng cây trong nhóm.'),
('M3 – Tương thích', 'API v1 vẫn trả plantRef cũ; API mới trả plantRefs và currentAssignmentId. Không giả v1 hỗ trợ nhiều cây. Chỉ mở liên kết nhiều cây khi client mới và backend cùng hỗ trợ.'),
('M4 – Lịch sử', 'Mẫu/log mới tham chiếu assignment hoặc snapshot. Bản ghi cũ chỉ nối khi linkVersion/snapshot chứng minh được; còn lại đánh dấu chưa xác định. Không sửa mốc lịch sử bằng thời điểm migration.'),
('M5 – Apply/rollback dev', 'Transaction kiểm phiên bản, chạy lại không nhân đôi; lưu precondition và before/after. Rollback chỉ hoàn tác bản ghi chưa bị thay đổi sau migration, không ghi đè sự kiện mới hoặc replay lệnh bơm.')])
p('Đối với node một cây, có thể giữ plantRef làm trường tương thích. Với nhiều cây, cần chốt quy tắc phản hồi client v1 thay vì chọn một cây tùy ý. Lịch sử tưới là một sự kiện vật lý, không nhân số lượt theo số cây; màn hình từng cây có thể cùng tham chiếu sự kiện đó.')

page('5. Backend AI và phương án triển khai dev')
p('Giữ API IoT và AI tách dịch vụ. IoT API xử lý request; worker là tiến trình riêng chạy bền. AI tải model một lần khi khởi động, có readiness riêng sau khi nạp đủ artifact. Một health HTTP 200 không chứng minh model, thiết bị hay worker hoạt động.')
table(['Thành phần', 'Việc phải hoàn thiện'], [
('AI xác thực', 'Thay khóa chung đặt trong app bằng Firebase ID token và giới hạn theo người dùng. Service gọi AI nội bộ có credential riêng. Không public endpoint suy luận không xác thực khi thiếu biến môi trường.'),
('AI tài nguyên', 'Đóng gói model, label map, phiên bản và checksum. Chốt CPU/RAM qua benchmark thực; khóa suy luận hiện tuần tự nên cần queue/giới hạn concurrency và timeout phù hợp. Không cam kết độ trễ khi chưa đo.'),
('AI dữ liệu vào', 'Giới hạn upload và pixel sau giải mã; chống URL nội bộ/redirect không an toàn; không log ảnh, token hoặc URL riêng. Kết quả phải mang modelVersion và phân biệt không nhận diện/khỏe mạnh/lỗi dịch vụ.'),
('AI và nghiệp vụ', 'AI đề xuất nhận diện/chẩn đoán; người dùng xác nhận lưu. Chẩn đoán không tự kích hoạt tưới, thuốc hoặc thay ngưỡng thiết bị. ChatSessions/Messages không được coi đã có backend chat chỉ vì có trong ERD.'),
('IoT deploy', 'HTTPS API, worker cùng project/contract/secret, CORS cho web admin, ThingsBoard Rule Chain và webhook xác thực. Secret lấy từ môi trường triển khai, không đóng vào image hoặc VITE_*.'),
('Cô lập dev', 'Project, RTDB, Storage, Auth, URL backend và thiết bị ThingsBoard dev riêng. Android debug dùng dev, release giữ production. Không dùng thiết bị bơm production làm smoke test tự động.')])
p('Nơi hosting, billing, domain, tài nguyên model và thiết bị dev còn cần xác nhận. Chuẩn bị Docker/config không đồng nghĩa đã deploy. Không chọn dịch vụ cloud có chi phí hoặc thay DNS khi chưa chốt môi trường.')

page('6. Nghiệm thu và dấu vết nguồn')
table(['Mã', 'Kịch bản đạt'], [
('AC01', 'User thường không gọi được API admin; admin đọc/sửa đúng phạm vi được cấp; mọi thay đổi có actor và lý do.'),
('AC02', 'Hai request cạnh tranh gắn cùng cây: chỉ một thành công. Một node có nhiều cây không làm một cây có hai liên kết active.'),
('AC03', 'Đổi cây giữ lịch sử cũ; node offline hoặc bơm chưa OFF không chuyển thành công. Cấu hình cũ không được ghi đè cấu hình mới.'),
('AC04', 'START trùng khóa chỉ tạo một lệnh; ACK trễ hoặc mất mạng không làm UI báo tưới thành công. STOP và giới hạn tại firmware được thử trên thiết bị dev.'),
('AC05', 'Admin đếm một chu kỳ tưới một lần dù nhiều cây; sensor invalid/null không thành số 0; danh sách/lịch sử có phân trang.'),
('AC06', 'Migration dry-run không ghi; apply chạy lại không đổi kết quả; rollback phát hiện xung đột; không đụng credentials hoặc dữ liệu production.'),
('AC07', 'AI từ chối token sai/file lỗi/quá giới hạn; khởi động thiếu model không ready; lưu nhãn bệnh khớp diseases/{aiLabel}.'),
('AC08', 'Deploy dev: kiểm API, worker, webhook, Android, admin và AI bằng cùng bản release; ghi rõ phần dùng simulator và phần thiết bị thật.')])
h('Nguồn đã đọc')
for x in [
'S1. D:/admin-web/docs/firestore-production-schema-2026-12-02.json; ảnh ERD người dùng gửi ngày 03/12/2026.',
'S2. D:/Backend-Iot/app/main.py, service.py, integrations.py, store.py, worker.py, models.py, settings.py; README.md.',
'S3. D:/backend-leafy/main.py, disease_pipeline.py, README.md. Không đọc hoặc đưa secrets vào tài liệu.',
'S4. D:/androidstudio/docs/iot-phase1/design.md; app/src/main/java/com/example/leafyapp/data/iot/IotApi.kt; D:/admin-web/src/app/AppRouter.tsx và src/utils/features.ts.'
]: p(x)
p('Chưa nghiệm thu migration/deploy. Bản thiết kế không xác nhận các chức năng đã chạy trên thiết bị thật.')
page('7. Trạng thái triển khai dev ngày 03/12')
p('Đã tạo đăng ký Web App, Android App và Firestore default tại asia-southeast1 trong admin-leafyapp. Project chưa bật billing; chưa có RTDB hoặc nơi hosting. Không nâng gói trả phí và không thay dữ liệu production.')
table(['Phần', 'Trạng thái'], [
('Admin IoT', 'Đã bổ sung local: danh sách phân trang, chi tiết node, đổi tên có audit, STOP có idempotency và tra cứu kết quả. Chỉ cho phép thao tác trên dev; chưa kiểm thử qua server HTTPS.'),
('Liên kết nhiều cây', 'Đã bổ sung local: cây chuẩn giữ plantRef, cây theo dõi dùng companionPlantRefs; khóa unique theo đường dẫn cây; snapshot assignment theo linkVersion. Có cờ bật riêng, chưa bật production.'),
('Migration', 'Đã viết baseline additive, dry-run/apply/rollback và kiểm precondition. Không đoán startedAtMs cũ. Dev mới chưa có dữ liệu IoT để migration; production chưa áp dụng.'),
('AI', 'Đã thêm entrypoint dev và middleware Firebase token, kiểm claim admin cho quản lý ảnh mẫu. Test xác thực độc lập không thay cho benchmark suy luận model.'),
('Android', 'Đã bổ sung flavor dev tách project, token AI dev và menu cây cùng theo dõi. Trang chủ mở trực tiếp danh sách node tưới; vẫn giữ công cụ tính nước trong menu.'),
('Deploy', 'Có Dockerfile và compose chuẩn bị cho API/worker/AI. Chưa có host/domain/TLS, credential và ThingsBoard dev. Docker daemon local chưa chạy; chưa tuyên bố container đã build/deploy.')])
p('Cần nghiệm thu tiếp: kiểm build Android và UI, nối tài khoản Auth dev, cấp thiết bị dev/simulator, cấu hình RTDB, chạy end-to-end với ACK và sự kiện thật. Không kích hoạt production cho tới khi các tiêu chí AC đạt và có xác nhận triển khai.')
doc.save(ROOT / 'Leafy-IoT-AI-BA-review.docx')
print('DOCX created')
