# Thiết kế frontend, backend và database

**Phụ trách: TV5.** Việc cần làm: nêu các thành phần, trách nhiệm, dữ liệu và cách giao tiếp; chọn công nghệ có lý do. Nội dung dưới đây là **đề xuất** cho [kiến trúc modular monolith](architecture/style-and-rationale.md).

M1 thiết kế ở mức đủ để nhóm hiểu và triển khai tiếp. Công nghệ chưa chốt thì ghi `TODO`; chưa cần viết code hoặc thiết kế mọi cột SQL.

## 1. Frontend và kiosk

| Thành phần | Nội dung cần thiết kế |
| --- | --- |
| Portal trên smartphone | Đăng nhập, hiển thị QR và trạng thái mã |
| Portal quản lý | Người dùng/quyền, trạm cổng, báo cáo, trạng thái gửi HR, nhật ký và cấu hình theo quyền |
| Phần mềm kiosk | Nhận dữ liệu máy quét, gửi yêu cầu, hiển thị đang xử lý/thành công/từ chối/chưa rõ kết quả |

Portal nhân viên và quản lý có thể là cùng một web app hiển thị theo quyền. Đề nêu ứng dụng/web/email làm kênh hiển thị QR; nhóm chọn kênh xây dựng/tích hợp và ghi rõ phạm vi. Có thể đề xuất web responsive, không mặc định phải làm cả ba kênh.

Mockup nếu làm nên thể hiện: QR của nhân viên, kiosk, báo cáo tháng và trạng thái gửi HR, gồm các trạng thái lỗi. Kiosk chỉ báo đã ghi chấm công khi đủ điều kiện theo A-02 trong [requirements.md](requirements.md).

## 2. Backend

| Mô-đun | Trách nhiệm |
| --- | --- |
| Identity & Access | Xác thực, vai trò và phạm vi dữ liệu |
| QR Credential | Cấp, kiểm tra, thu hồi QR theo chính sách |
| Gate Station | Quản lý nhà máy/trạm, cấu hình cổng và chiều vào-ra |
| Access Control | Điều phối lượt quét, kiểm quyền ra vào, lưu yêu cầu và gọi cổng |
| Attendance | Ghi và truy vấn sự kiện chấm công |
| Reporting | Báo cáo theo kỳ và phạm vi quyền |
| Audit | Nhật ký hoạt động để kiểm toán |
| HR Integration | Tạo lô, gửi API HR, lưu kết quả và xử lý gửi lại |
| Administration | Cấu hình/giám sát qua các mô-đun liên quan |

Các mô-đun cùng codebase, không phải mỗi mô-đun là một server. Worker là tiến trình chạy tác vụ nền, chủ yếu gửi HR; kiosk không chờ tác vụ này.

Trong mỗi mô-đun, có thể chia lớp: **API** nhận/trả yêu cầu; **Application** điều phối use case; **Domain** chứa quy tắc nghiệp vụ; **Infrastructure** thực hiện DB và API ngoài. Nghiệp vụ dùng giao diện chung, adapter thực hiện giao diện đó để hỗ trợ SOLID.

## 3. Database và dữ liệu chính

Đề xuất DB quan hệ để hỗ trợ transaction và khóa duy nhất. Nhóm chọn PostgreSQL, SQL Server hoặc phương án phù hợp, giải thích theo nhu cầu dữ liệu và năng lực triển khai.

| Dữ liệu | Thông tin chính |
| --- | --- |
| EmployeeRef / UserAccount | Mã nhân viên khớp HR, thông tin cần thiết, tài khoản và trạng thái |
| Role / RoleAssignment | Vai trò, quyền và phạm vi được cấp |
| Factory / GateStation | Nhà máy, trạm/cổng, cấu hình chiều và trạng thái |
| QRCredential | Mã tham chiếu QR, chủ sở hữu, trạng thái/thời hạn theo chính sách |
| AccessAttempt | Lượt quét/yêu cầu: request_id, trạm, thời điểm, nhân viên nếu nhận diện được, kết quả xử lý |
| AttendanceEvent | Sự kiện chấm công: nhân viên, IN/OUT, thời gian, trạm và nguồn xác nhận theo A-02 |
| ExportBatch / ExportItem | Lô/kỳ/phiên bản dữ liệu gửi HR và kết quả từng phần |
| Công việc gửi nền | Nội dung/tham chiếu cần gửi, trạng thái, lần thử và xác nhận |
| AuditEntry | Ai làm gì, trên dữ liệu nào, khi nào và kết quả |

### ERD khái niệm mẫu

```mermaid
erDiagram
    FACTORY ||--o{ GATE_STATION : contains
    EMPLOYEE_REF ||--o{ QR_CREDENTIAL : has
    EMPLOYEE_REF o|--o{ ACCESS_ATTEMPT : may_identify
    GATE_STATION ||--o{ ACCESS_ATTEMPT : receives
    ACCESS_ATTEMPT ||--o| ATTENDANCE_EVENT : may_confirm
    EMPLOYEE_REF ||--o{ ATTENDANCE_EVENT : belongs_to
    EXPORT_BATCH ||--o{ EXPORT_ITEM : includes
    ATTENDANCE_EVENT ||--o{ EXPORT_ITEM : represented_by
```

Quan hệ mẫu giả định một yêu cầu có tối đa một sự kiện chấm công theo chiều đã xác định; sửa nếu quy tắc A-02 khác. Một sự kiện có thể có nhiều lần/phiên bản xuất; cần quy tắc tránh HR ghi trùng.

Các quy tắc cần thiết kế:

- Dùng khóa duy nhất, ví dụ `(station_id, request_id)`, để cùng yêu cầu gửi lại không tạo thêm giao dịch; kiểm cả trường hợp đồng thời hoặc cùng khóa khác nội dung.
- Lưu AccessAttempt trước lệnh cổng; ghi AttendanceEvent theo nguồn xác nhận đã thống nhất. Transaction DB không bao phủ API cổng.
- Nếu dùng outbox, ghi dữ liệu và công việc gửi cùng transaction; phía HR vẫn cần cơ chế xử lý lặp/đối soát.
- Phân biệt thời gian thiết bị, thời gian nhận và thời gian ghi; chốt múi giờ/kỳ báo cáo. Giữ dữ liệu gốc và audit nếu cho phép điều chỉnh.
- Nêu index cho truy vấn theo nhân viên/trạm/thời gian và công việc chưa gửi; mô tả backup, quyền dữ liệu và thời hạn lưu giữ.

## 4. API và tích hợp

### API nội bộ gợi ý

| Giao diện mẫu | Mục đích |
| --- | --- |
| `GET /api/me/qr` | Lấy QR của mình |
| `POST /api/access-attempts` | Gửi lượt quét với QR, trạm và request_id |
| `GET /api/access-attempts/{id}` | Xem trạng thái yêu cầu |
| `PUT /api/gate-stations/{id}` | Cập nhật cấu hình trạm |
| `GET /api/reports/monthly` | Xem báo cáo theo kỳ/phạm vi |
| `POST /api/hr-export-batches` | Tạo lô gửi HR |
| `GET /api/hr-export-batches/{id}` | Xem kết quả tiếp nhận |
| `GET /api/audit-entries` | Xem nhật ký theo quyền |

Đây là tên endpoint đề xuất. TV5 bổ sung đầu vào, đầu ra, quyền và lỗi của các API chính; xác định thêm API tài khoản/QR/cấu hình theo use case. Danh tính trạm và chiều vào-ra phải lấy từ nguồn đáng tin cậy, không chỉ tin dữ liệu tùy ý gửi từ client.

### API hệ thống ngoài

- **Turnstile:** cần biết lệnh mở/đóng, ý nghĩa phản hồi, cách xác thực/kết nối, trạng thái lệnh và xác nhận người qua nếu có. Timeout là "chưa rõ kết quả"; chỉ gửi lại khi có cơ chế an toàn.
- **HR/Payroll:** cần biết mã nhân viên, dữ liệu thô hay tổng hợp, kỳ/phiên bản, định dạng, xác nhận đã sẵn sàng và cách xử lý gửi lại/lô nhận một phần.

Đề chưa cung cấp hợp đồng API thật. Nếu M2 dùng mô phỏng, ghi rõ giới hạn của mô phỏng.

## 5. Phân quyền đề xuất

| Vai trò | Quyền/phạm vi dự kiến |
| --- | --- |
| Nhân viên | QR của mình; dữ liệu của mình nếu nhóm bổ sung |
| Giám sát | Báo cáo nhóm/nhà máy phụ trách |
| HR | Dữ liệu chấm công và xuất HR trong phạm vi được giao |
| Bảo vệ | Trạm và thông tin ra/vào cần thiết tại nơi phụ trách |
| Quản trị | Tài khoản/quyền/cấu hình; quyền xem dữ liệu cá nhân xét riêng |
| Ban điều hành | Báo cáo và giám sát theo quyền được cấp |

Kiosk có danh tính thiết bị riêng. Backend kiểm cả hành động và phạm vi dữ liệu; giao diện ẩn nút chỉ hỗ trợ trải nghiệm. Log/audit cần tránh ghi token QR hoặc dữ liệu cá nhân không cần thiết. Chính sách cụ thể thuộc A-05.

## 6. Việc TV5 cần hoàn thiện

- Chốt công nghệ frontend/backend/database và giải thích lý do.
- Hoàn thiện mô-đun, ERD, quyền và giao diện API chính.
- Nêu cách xử lý lỗi/gửi lại, kết nối cổng và HR; làm mockup nếu cần.
- Giữ nội dung khớp [use case](use-cases.md) và [các góc nhìn kiến trúc](architecture/architecture-views.md).
