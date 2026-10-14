# Use Case và hành vi hệ thống

**Phụ trách:** TV4. **Rà soát:** TV1, TV5. **Trạng thái:** Draft - danh mục và đặc tả mẫu; cần chốt quy tắc nghiệp vụ.

**Cơ sở:** [requirements.md](requirements.md). Yêu cầu chi tiết dưới đây là `ĐỀ XUẤT` khi đề chỉ nêu nhóm chức năng. TV4 quản lý hành vi; TV2 quản lý góc nhìn kiến trúc tổng thể.

## 1. Cách viết use case

Một use case mô tả mục tiêu của tác nhân và tương tác với hệ thống. Ghi tác nhân chính/phụ, kích hoạt, tiền điều kiện, luồng thành công, nhánh thay thế/lỗi và hậu điều kiện. Use case không phải danh sách endpoint hoặc thao tác bấm nút.

Actor là vai trò tương tác với hệ thống. Nhân viên, giám sát, HR, bảo vệ, quản trị và ban điều hành là sáu nhóm đã được đề nêu. HR/Payroll và Turnstile Control System là supporting actors kỹ thuật. Kiosk là thành phần kỹ thuật trong thiết kế cơ sở; nếu mô hình ranh giới khác, giải thích rõ.

Lịch gửi HR là trigger theo thời gian. Không nhất thiết vẽ scheduler nội bộ thành actor ngoài ranh giới hệ thống.

## 2. Danh mục use case đề xuất

| ID | Mục tiêu | Tác nhân chính | Tác nhân/hệ thống hỗ trợ | Yêu cầu |
| --- | --- | --- | --- | --- |
| UC-01 | Xác thực người dùng | Người dùng cần truy cập portal | Nguồn xác thực nếu dùng hệ thống sẵn có | FR-01, NFR-03 |
| UC-02 | Quản lý tài khoản/tham chiếu nhân viên và quyền | Người được phân quyền HR/quản trị; cần xác nhận | Nguồn mã nhân viên theo A-04 | FR-01, NFR-03 |
| UC-03 | Cấp, hiển thị và thu hồi QR | Nhân viên xem QR; người được phép cấp/thu hồi | Kênh hiển thị đã chọn | FR-01, NFR-04 |
| UC-04 | Quản lý cấu hình trạm cổng | Quản trị viên | Trạm cổng, turnstile | FR-02, INT-01 |
| UC-05 | Ra/vào bằng QR và ghi nhận chấm công | Nhân viên | Kiosk, turnstile; bảo vệ khi có lỗi | FR-03, INT-01, NFR-01, NFR-02 |
| UC-06 | Xem báo cáo chấm công | HR, giám sát, ban điều hành theo phạm vi | Reporting | FR-04, NFR-03 |
| UC-07 | Tra cứu dấu vết kiểm toán | Người được cấp quyền kiểm toán | Audit | FR-04, NFR-03, NFR-04 |
| UC-08 | Gửi dữ liệu chấm công để HR đối soát | HR cho thao tác thủ công; trigger lịch cho chạy tự động | HR/Payroll API | INT-02, NFR-02 |
| UC-09 | Quản trị cấu hình và giám sát hệ thống | Quản trị viên; bảo vệ theo phạm vi trạm | Trạm, các tích hợp | FR-05, NFR-03 |

Quyền chính xác là đề xuất A-05, không được suy ra chỉ từ tên actor. Nếu nhóm tách UC-03 thành cấp/xem/thu hồi hoặc UC-09 thành các mục tiêu nhỏ, cập nhật mã và bảng truy vết.

## 3. Sơ đồ Use Case - nguồn mẫu PlantUML

Đây là bản đồ mục tiêu ban đầu. PlantUML trong Markdown là mã nguồn; GitHub không mặc định render block `plantuml`. TV4 có thể dùng công cụ phù hợp để xuất hình và giữ nguồn theo [hướng dẫn sơ đồ](diagrams/README.md).

```plantuml
@startuml
left to right direction
actor "Nhân viên" as Employee
actor "Giám sát sản xuất" as Supervisor
actor "Nhân sự" as HRStaff
actor "Bảo vệ" as Guard
actor "Quản trị hệ thống" as Admin
actor "Ban điều hành" as Executive
actor "HR/Payroll System" as HRSystem
actor "Turnstile Control System" as Turnstile

rectangle "TMC Attendance & Access Control" {
  usecase "UC-01\nXác thực" as UC01
  usecase "UC-02\nQuản lý tài khoản/quyền" as UC02
  usecase "UC-03\nQuản lý và hiển thị QR" as UC03
  usecase "UC-04\nQuản lý trạm cổng" as UC04
  usecase "UC-05\nRa/vào và ghi chấm công" as UC05
  usecase "UC-06\nXem báo cáo" as UC06
  usecase "UC-07\nTra cứu kiểm toán" as UC07
  usecase "UC-08\nGửi dữ liệu cho HR" as UC08
  usecase "UC-09\nCấu hình và giám sát" as UC09
}
Employee -- UC01
Employee -- UC03
Employee -- UC05
Supervisor -- UC06
HRStaff -- UC02
HRStaff -- UC03
HRStaff -- UC06
HRStaff -- UC08
Admin -- UC02
Admin -- UC04
Admin -- UC07
Admin -- UC09
Guard -- UC05
Guard -- UC09
Executive -- UC06
HRSystem -- UC08
Turnstile -- UC04
Turnstile -- UC05
@enduml
```

Việc cấp quyền xem audit và quản lý tài khoản cần duyệt theo A-05. Sơ đồ không biểu diễn mọi mối quan hệ quyền; dùng ma trận quyền ở tài liệu thiết kế để chi tiết hóa. Không dùng `include`/`extend` chỉ để nối hai chức năng có liên quan; chỉ dùng khi đúng quan hệ hành vi UML.

## 4. Đặc tả mẫu UC-05: Ra/vào và ghi chấm công

| Mục | Nội dung đề xuất |
| --- | --- |
| Mục tiêu | Nhân viên được xử lý yêu cầu ra/vào và sự kiện hợp lệ được ghi nhận chấm công |
| Tác nhân chính | Nhân viên |
| Hỗ trợ | Kiosk/trạm, API turnstile; bảo vệ xử lý tình huống được phân quyền |
| Kích hoạt | Kiosk đọc được QR |
| Tiền điều kiện | Trạm đã đăng ký/xác thực; xác định được chiều IN/OUT; bản online có kết nối theo A-01 |
| Hậu điều kiện thành công | Lệnh cổng và dữ liệu được truy vết; AttendanceEvent được ghi theo A-02; chưa cần HR đồng bộ ngay |
| Bảo đảm tối thiểu | Không báo kết quả thành công giả; yêu cầu không hợp lệ không tự mở cổng; trạng thái chưa biết được lưu và báo phù hợp |
| Yêu cầu chất lượng | NFR-01, NFR-02, NFR-03, NFR-04 |

### 4.1 Luồng xử lý cơ sở

1. Kiosk đọc QR, tạo `request_id` cho yêu cầu và lấy station/direction từ cấu hình tin cậy.
2. Kiosk gửi yêu cầu tới backend qua kết nối được xác thực. Khi gửi lại cùng yêu cầu, giữ nguyên `request_id` và nội dung.
3. Backend kiểm tra trạm, QR và quyền ra vào theo chính sách được nhóm chọn. Backend xử lý yêu cầu lặp bằng khóa duy nhất; cùng khóa nhưng nội dung khác là xung đột.
4. Với yêu cầu hợp lệ, backend ghi AccessAttempt bền vững ở trạng thái đang xử lý trước khi gọi turnstile. Nếu chưa thể ghi bền vững, không tự động tiếp tục luồng mở cổng của phương án cơ sở.
5. Backend gọi adapter turnstile để gửi lệnh mở. Không giữ transaction DB mở xuyên suốt lời gọi mạng tới thiết bị.
6. Backend cập nhật kết quả lệnh. ACK/open-command-success là kết quả điều khiển, chưa phải bằng chứng người đã qua.
7. Attendance tạo sự kiện khi thỏa quy tắc A-02 đã được chốt. Nếu chưa đủ bằng chứng, giữ trạng thái chờ/UNKNOWN và có đường xử lý đối soát.
8. Kiosk hiển thị kết quả thích hợp. Việc phản hồi kiosk và xác nhận lượt đi qua có thể là hai thời điểm khác nhau; dùng Q-01 để xác định phạm vi đo 2 giây.
9. Sự kiện được đưa vào dữ liệu báo cáo và xử lý xuất HR theo UC-08. Không chờ HR trên đường phản hồi kiosk.

Mở và đóng cổng phải theo hợp đồng turnstile được xác nhận ở Q-03. Đề chưa nói controller tự đóng, yêu cầu thêm lệnh đóng hay phản hồi cảm biến; chưa đưa một cơ chế cụ thể thành yêu cầu bắt buộc.

### 4.2 Nhánh thay thế và lỗi

| Mã | Tình huống | Hành vi đề xuất |
| --- | --- | --- |
| E1 | QR không hợp lệ/không được phép | Từ chối mở; báo lý do phù hợp; ghi audit không chứa token QR nguyên văn |
| E2 | Gửi lại cùng yêu cầu đã hoàn tất | Trả kết quả đã lưu; không tạo thêm AttendanceEvent hoặc lặp lệnh đã xác định thành công |
| E3 | Cùng khóa nhưng nội dung khác | Từ chối xung đột; ghi dấu vết điều tra |
| E4 | Cùng yêu cầu đang xử lý | Trả trạng thái đang xử lý hoặc kết quả tra cứu; không tạo xử lý song song không kiểm soát |
| E5 | API cổng từ chối rõ ràng | Lưu thất bại điều khiển, báo bảo vệ/kiosk; không ghi là lượt ra/vào thành công |
| E6 | API cổng timeout | Lưu UNKNOWN; timeout không chứng minh lệnh chưa thực hiện. Chỉ gửi lại nếu API hỗ trợ idempotency hoặc đã đối soát kết quả an toàn |
| E7 | Cổng nhận lệnh nhưng DB cập nhật kết quả lỗi | Giữ AccessAttempt đã lưu; đối soát trạng thái còn dở dang. Không khẳng định transaction DB đã bao trùm cả phần cứng |
| E8 | DB không ghi được trước lệnh cổng | Luồng cơ sở báo lỗi, chưa tự mở; xử lý thủ công/offline phải có quy trình riêng nếu nhóm chọn |
| E9 | Mất mạng kiosk-backend | Không báo đã ghi chấm công. Phương án offline cần yêu cầu bổ sung, lưu cục bộ bền vững, đồng bộ và chính sách quyền |
| E10 | Đã mở nhưng không có xác nhận qua cổng | Xử lý theo A-02; không tự ghi người đã qua khi chưa có quy ước/bằng chứng được chấp thuận |

Gửi lại do mạng và nhân viên chủ động quét lần mới là hai tình huống khác nhau. Chống trùng theo `request_id` không tự giải quyết anti-passback hoặc gian lận dùng QR sao chép; các quy tắc đó cần yêu cầu riêng.

### 4.3 Sequence cơ sở - phần điều khiển cổng

```mermaid
sequenceDiagram
    actor Employee as Nhân viên
    participant Kiosk as Gate Station
    participant API as Access Control / API
    participant DB as TMC Database
    participant Gate as Turnstile API
    Employee->>Kiosk: Hiển thị và quét QR
    Kiosk->>API: QR, station, request_id
    API->>API: Xác thực trạm, QR và quyền
    API->>DB: Ghi AccessAttempt có khóa duy nhất
    DB-->>API: Commit
    API->>Gate: Lệnh mở theo hợp đồng thiết bị
    alt Phản hồi lệnh rõ ràng
        Gate-->>API: Kết quả lệnh
        API->>DB: Lưu kết quả điều khiển
        API-->>Kiosk: Kết quả xử lý tại kiosk
    else Timeout / kết quả chưa biết
        API->>DB: Đánh dấu UNKNOWN
        API-->>Kiosk: Chưa xác định, cần hỗ trợ
    end
    Note over API,Gate: ACK mở cổng không xác nhận người đã qua
    Note over API,DB: AttendanceEvent chỉ ghi theo A-02 đã chọn
```

Đây là luồng minh họa cho yêu cầu hợp lệ mới; TV4 phải bổ sung nhánh QR bị từ chối, gửi lại và ghi nhận AttendanceEvent sau khi A-02 được chốt. Chỉ giữ tên thành phần khớp V-02/V-03.

## 5. Đặc tả mẫu UC-08: Gửi dữ liệu HR

| Mục | Nội dung đề xuất |
| --- | --- |
| Kích hoạt | Lịch chạy trước hạn; HR được phép khởi động/gửi lại lô |
| Tiền điều kiện | Có hợp đồng API HR, mã nhân viên ánh xạ được, kỳ dữ liệu và quy tắc A-03 được chốt |
| Hậu điều kiện thành công | Có bằng chứng dữ liệu đúng kỳ đã được HR tiếp nhận và sẵn sàng để đối soát trước hạn INT-02 |
| Bảo đảm tối thiểu | Không đánh dấu lô thành công khi chưa có xác nhận; lỗi và phần chưa gửi được theo dõi |

### 5.1 Luồng cơ sở

1. Scheduler/HR tạo hoặc chọn ExportBatch có định danh và phiên bản ổn định cho kỳ báo cáo.
2. Xác định tập dữ liệu theo hợp đồng HR; ghi rõ đó là sự kiện thô hay số liệu tổng hợp. Không tính tiền lương.
3. Worker đọc công việc đã lưu bền vững và gửi API HR. Nếu gửi theo sự kiện, giữ mã sự kiện ổn định; nếu gửi theo lô, giữ mã lô/phiên bản.
4. Worker xử lý kết quả theo từng lô/phần tử nếu HR có partial success. Chỉ đánh dấu đã tiếp nhận theo bằng chứng phía HR.
5. Nếu lỗi tạm thời, thử lại có giới hạn/backoff và khóa chống xử lý đồng thời. Nếu phản hồi mất sau khi HR đã nhận, tra cứu trạng thái hoặc dùng idempotency theo hợp đồng HR.
6. HR/người vận hành thấy tổng số dữ liệu đã nhận/chưa nhận; có cảnh báo đủ sớm để xử lý trước hạn. Tần suất lịch và thời điểm cảnh báo là TODO của nhóm.

Đề yêu cầu dữ liệu sẵn sàng để đối soát **trước 12:00 ngày đầu tháng**. Không đổi thành "scheduler bắt đầu lúc 12:00" hoặc "đối soát hoàn tất trước 12:00". Gửi đều trong tháng và chốt kỳ là một phương án; gửi lô tháng trước hạn là phương án khác.

### 5.2 Lỗi cần mô tả

- HR không phản hồi: giữ trạng thái chưa biết; không suy ra HR chưa nhận.
- HR từ chối mã nhân viên/payload: đưa phần lỗi vào danh sách xử lý, không lặp vô hạn cùng dữ liệu sai.
- Worker dừng sau khi gửi nhưng trước khi ghi ACK: xử lý idempotency/tra cứu kết quả trước khi gửi lại.
- Dữ liệu chấm công được điều chỉnh sau khi gửi: nếu nằm trong phạm vi, cần chính sách phiên bản/correction và audit.
- Lịch gửi hai lần: khóa hoặc unique constraint phải tránh tạo lô/xử lý trùng ngoài chủ đích.

## 6. Các use case còn lại cần hoàn thiện

| Use case | Những thông tin TV4 cần bổ sung cùng người liên quan |
| --- | --- |
| UC-01 | Nguồn xác thực, đăng xuất/hết phiên, lỗi đăng nhập; QR không tự thay thế xác thực portal |
| UC-02 | Ai quản lý tham chiếu nhân viên, vô hiệu hóa tài khoản/quyền; không viết lại HR/Payroll |
| UC-03 | Cách cấp/hiển thị/thu hồi, thời hạn, mất điện thoại; kênh được chọn và giới hạn chống sao chép |
| UC-04 | Đăng ký station, cấu hình chiều/cổng/API, thay đổi có audit và kiểm tra quyền |
| UC-06 | Bộ lọc, kỳ báo cáo, dữ liệu được xem theo vai trò; cách hiển thị giao dịch chưa xác định |
| UC-07 | Actor được phép, trường truy vết, giới hạn dữ liệu nhạy cảm; audit không mặc định cho mọi vai trò |
| UC-09 | Cấu hình nào được thay đổi, giám sát nào, xử lý trạng thái lỗi của station/HR |

Mỗi use case dùng mẫu: ID/mục tiêu; actor; trigger; tiền điều kiện; luồng thành công; nhánh lỗi; hậu điều kiện; quy tắc; FR/INT/NFR/D/A liên quan.

## 7. Activity và State Machine

TV4 chọn quy trình đáng giải thích, không cần vẽ cho mọi thao tác. Activity nên thể hiện quyết định/nhánh và trách nhiệm; State Machine thể hiện vòng đời của **một đối tượng**, các sự kiện làm đổi trạng thái và điều kiện chuyển.

Ví dụ vòng đời QRCredential là `ĐỀ XUẤT`, có thể dùng khi nhóm chọn QR có hạn/thu hồi:

```mermaid
stateDiagram-v2
    [*] --> Active: Cấp credential
    Active --> Expired: Đến expires_at
    Active --> Revoked: Thu hồi hợp lệ
    Expired --> [*]
    Revoked --> [*]
```

Cấp lại tạo credential mới. Sơ đồ này không yêu cầu thay đổi QR sau mỗi vài giây. Nếu nhóm vẽ vòng đời AccessAttempt/ExportBatch, phải có trạng thái chưa biết và đường xử lý phù hợp; giữ nguyên định nghĩa AttendanceEvent theo A-02.

## 8. Điều kiện hoàn thành cho TV4

- [ ] Có đủ mục tiêu cho các FR và INT; tác nhân và phạm vi thống nhất với TV1.
- [ ] UC-05 và UC-08 có đặc tả đủ luồng thành công/lỗi; các UC còn lại đủ tiền/hậu điều kiện.
- [ ] A-02, Q-01 và hợp đồng thiết bị chưa biết không bị viết thành khả năng có sẵn.
- [ ] Không đưa HR API vào đường phản hồi kiosk.
- [ ] Sequence không dùng transaction DB để tuyên bố nguyên tử với API ngoài.
- [ ] State Machine có tên đối tượng; Activity/Use Case dùng đúng ý nghĩa.
- [ ] TV5 kiểm tra tên mô-đun/dữ liệu/API; TV1 kiểm tra truy vết.
