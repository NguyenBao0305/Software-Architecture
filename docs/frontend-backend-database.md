# Thiết kế frontend, backend, dữ liệu và tích hợp

**Phụ trách:** TV5. **Rà soát:** TV2, TV4. **Trạng thái:** Proposed - thiết kế khởi đầu để nhóm hoàn thiện.

**Đầu vào:** [requirements](requirements.md), [use cases](use-cases.md), [style-and-rationale](architecture/style-and-rationale.md), [quality-attributes](architecture/quality-attributes.md). Các lựa chọn dưới đây chưa được đề chỉ định.

M1 cần nêu trách nhiệm, ranh giới, giao tiếp, dữ liệu và lý do. Không cần viết code, chốt từng class hoặc mọi cột SQL. Công nghệ được chọn phải phục vụ yêu cầu; chưa lựa chọn thì ghi TODO thay vì liệt kê nhiều stack như đã triển khai.

## 1. Frontend và phần mềm trạm

### 1.1 Đơn vị ứng dụng đề xuất

| Thành phần | Trách nhiệm | Người dùng | Giới hạn |
| --- | --- | --- | --- |
| Web Portal responsive | Xem QR; màn hình quản lý, báo cáo và giám sát theo quyền | Nhân viên và các nhóm được phân quyền | Một phương án kênh truy cập, chưa bắt buộc phải làm cả native app và email |
| Gate Station Client | Nhận đầu vào máy quét, tạo request, gọi backend, hiển thị kết quả và tình trạng trạm | Nhân viên tại cổng, bảo vệ trong phạm vi | Phần mềm trạm khác ứng dụng hiển thị QR trên smartphone; không chứa quyền quản trị toàn hệ thống |

Đề cho biết nhân viên có smartphone dùng ứng dụng/web/email của công ty để hiển thị QR. TV5 phải nêu nhóm xây dựng/tích hợp kênh nào. Responsive portal là đề xuất đủ để minh họa một kênh; việc phải hỗ trợ mọi kênh cần xác nhận.

### 1.2 Màn hình và trạng thái đề xuất

| Màn hình | Nội dung quan trọng | Use case |
| --- | --- | --- |
| Xác thực | Trạng thái phiên, lỗi xác thực, quyền truy cập | UC-01 |
| QR của tôi | QR theo chính sách, trạng thái hiệu lực/thu hồi/hết hạn | UC-03 |
| Kiosk | Đang đọc/đang xử lý, được chấp nhận/từ chối/UNKNOWN, hỗ trợ khi lỗi; tránh lộ PII không cần thiết | UC-05 |
| Quản lý người dùng/quyền | Thông tin tham chiếu cần thiết và phạm vi quyền | UC-02 |
| Quản lý trạm | Nhà máy/cổng/chiều/cấu hình và trạng thái | UC-04 |
| Báo cáo | Kỳ, nhà máy và phạm vi; thể hiện giao dịch chưa xác định | UC-06 |
| Trạng thái xuất HR | Lô/kỳ, đã nhận/chưa nhận/lỗi, thao tác gửi lại được cấp quyền | UC-08 |
| Audit và quản trị | Dấu vết/cấu hình/giám sát theo scope | UC-07, UC-09 |

Kiosk cần phân biệt kết quả lệnh cổng với kết quả ghi chấm công theo A-02. Không hiển thị "đã chấm công thành công" chỉ dựa trên HTTP 202 hay ACK mở cổng nếu chưa đủ điều kiện ghi.

Mockup là hỗ trợ, không phải yêu cầu riêng được đề nêu. Nếu làm, ưu tiên QR của tôi, kiosk, báo cáo và trạng thái gửi HR; mô tả trường dữ liệu, trạng thái lỗi và quyền. Không đưa chi tiết SDK/DB vào giao diện người dùng.

## 2. Backend modular monolith - mô-đun đề xuất

| Mô-đun | Trách nhiệm | Dữ liệu sở hữu dự kiến | Giao diện chính |
| --- | --- | --- | --- |
| Identity & Access | Xác thực, role + scope, kiểm quyền người dùng/thiết bị | UserAccount, Role/Permission/RoleAssignment | AuthorizationPort, identity lookup |
| QR Credential | Cấp/xác thực/thu hồi theo chính sách | QRCredential | CredentialValidationPort |
| Gate Station | Nhà máy, trạm, cấu hình chiều/cổng, trạng thái | Factory, GateStation | StationConfigurationPort |
| Access Control | Điều phối UC-05, quản lý attempt và lệnh cổng | AccessAttempt | AccessRequestService, TurnstileGateway |
| Attendance | Quy tắc ghi nhận, sự kiện chấm công và truy vấn được kiểm soát | AttendanceEvent; điều chỉnh nếu chọn | AttendanceWritePort, AttendanceQueryPort |
| Reporting | Báo cáo theo kỳ/phạm vi từ dữ liệu được phép đọc | Read model nếu có quyết định tạo | ReportQueryService |
| Audit | Ghi và truy vấn dấu vết theo quyền | AuditEntry | AuditWriter, AuditQueryPort |
| HR Integration | Tập dữ liệu/lô gửi, mapping HR, kết quả nhận và retry | ExportBatch, ExportItem, công việc gửi | ExportService, HRGateway |
| Administration | Use case quản trị thông qua interface của module sở hữu | Cấu hình được chỉ rõ; không sở hữu thay mọi bảng | Admin application services |

Module là đơn vị logic, không tự là microservice. Worker HR thực thi các application service của HR Integration trong cùng codebase. Reporting dùng AttendanceQueryPort hoặc read model được xác định, không tùy ý vượt scope bằng truy vấn DB riêng.

### 2.1 Phân lớp và hướng phụ thuộc

| Lớp | Trách nhiệm |
| --- | --- |
| Presentation/API | Nhận request, xác thực đầu vào, ánh xạ response và gọi use case |
| Application | Điều phối use case, kiểm quyền/scoping, transaction boundary và port |
| Domain | Quy tắc nghiệp vụ, định nghĩa trạng thái và bất biến |
| Infrastructure | Repository, adapter turnstile/HR, triển khai xác thực/lưu trữ/log |

Application dùng Domain và các port. Infrastructure triển khai port; Domain không phụ thuộc driver DB/HTTP SDK vendor. Điểm khởi tạo ứng dụng có thể wiring các implementation. Hướng phụ thuộc mã nguồn khác hướng lời gọi runtime; sơ đồ phải nêu đang biểu diễn loại nào.

TODO: TV5 cùng TV3 chỉ rõ 3-5 interface quan trọng và semantic contract, không cần vẽ class diagram toàn hệ thống.

## 3. Giao diện backend nội bộ - gợi ý

Đây là endpoint minh họa của hệ thống do nhóm xây dựng, không phải API thật đã biết của HR/turnstile. Có thể chọn cách khác và cập nhật use case/diagram.

| Giao diện đề xuất | Mục đích | Quyền/quy tắc cần có |
| --- | --- | --- |
| `GET /api/me/qr` | Hiển thị credential của mình | Danh tính nhân viên, QR policy; tránh cache ngoài ý muốn |
| `POST /api/qr-credentials` và hành động thu hồi | Cấp/thu hồi credential | Role/scope đã duyệt; audit |
| `PUT /api/gate-stations/{id}` | Cập nhật cấu hình trạm | Quyền quản trị trạm và audit |
| `POST /api/access-attempts` | Xử lý lượt quét | Xác thực thiết bị; station scope; request ID ổn định; QR và policy |
| `GET /api/access-attempts/{id}` | Xem tiến trình/kết quả | Thiết bị/người hỗ trợ đúng scope; không cho tra cứu mọi nhân viên |
| `GET /api/attendance-events` | Tra cứu sự kiện | Role + data scope; bộ lọc/pagination |
| `GET /api/reports/monthly` | Báo cáo kỳ | Scope, thời gian báo cáo theo A-03 |
| `POST /api/hr-export-batches` | Khởi tạo hoặc yêu cầu xuất lô | Quyền xuất, kỳ/phiên bản, tránh tạo trùng |
| `GET /api/hr-export-batches/{id}` | Trạng thái tiếp nhận | Quyền đọc lô, partial success nếu có |
| `GET /api/audit-entries` | Tra cứu audit | Quyền kiểm toán và scope hạn chế |

Payload kiosk đề xuất: `request_id`, QR credential/token, định danh trạm/reader và thời gian thiết bị nếu có. Định danh trạm phải được đối chiếu với danh tính kết nối; chiều IN/OUT được lấy từ cấu hình hoặc nguồn tin cậy. Thời gian thiết bị là dữ liệu cần kiểm tra, không được coi tự động là đồng hồ chuẩn.

Response phải phân biệt denied, processing, gate-result-unknown và trạng thái ghi chấm công. Có thể dùng correlation ID cho trace, nhưng khóa chống trùng phải định danh đúng đơn vị công việc; không dùng một correlation ID chung cho nhiều giao dịch làm khóa dedup.

TODO: cho mỗi giao diện quan trọng, ghi request/response, semantic status, quyền/scope, timeout, idempotency và phiên bản. Không cần định nghĩa mọi CRUD để chứng minh kiến trúc.

## 4. Hợp đồng hệ thống ngoài

### 4.1 TurnstileGateway

`ĐỀ`: có API điều khiển mở/đóng cổng. Đề chưa cung cấp URL, schema, protocol, cơ chế xác thực hoặc callback.

TV5 cần xác nhận: định danh controller/cổng; open/close semantics; ACK là nhận lệnh hay đã thực thi; command ID và khả năng idempotency; query trạng thái; xác nhận lượt người qua; timeout/error; phạm vi mạng. API success của phần điều khiển không được tự quy đổi thành AttendanceEvent khi A-02 chưa chọn.

Adapter chuẩn hóa kết quả theo contract đã chọn, gồm thành công rõ, từ chối rõ và chưa biết. Timeout có thể là chưa biết. Chỉ retry lệnh vật lý khi có cơ sở an toàn theo contract; controller ngoài không tham gia transaction DB.

### 4.2 HRGateway

`ĐỀ`: gửi dữ liệu chấm công qua API, sẵn sàng để đối soát trước hạn INT-02. Không có yêu cầu phải viết lại HR/Payroll hoặc tính lương.

TV5 cần xác nhận: employee mapping; raw event hay tổng hợp; trường thời gian/chiều/nhà máy; kỳ và phiên bản; batch limit; auth; partial success; idempotency/tra cứu kết quả; xác nhận dữ liệu đã sẵn sàng; correction nếu nằm trong phạm vi.

Nếu HR không hỗ trợ dedup, outbox phía TMC không tự bảo đảm ghi đúng một lần bên HR. Cần quy trình/status đối soát và ghi giới hạn trong thiết kế.

Khi không có thiết bị/API thật cho M2, có thể đề xuất simulator/adapter giả theo contract. Phải ghi rõ đó là môi trường mô phỏng, chưa chứng minh hành vi và hiệu năng tích hợp thực tế.

## 5. Database và mô hình dữ liệu

### 5.1 Lựa chọn lưu trữ

**ĐỀ XUẤT:** một DB quan hệ làm nguồn lưu trữ chính để hỗ trợ transaction, unique constraint và quan hệ dữ liệu. PostgreSQL là một ứng viên; chưa được chốt. SQL Server/MySQL hoặc phương án khác có thể phù hợp tùy năng lực và hạ tầng.

TODO: ghi lựa chọn cụ thể, lý do và giới hạn; nếu quyết định đáng kể, tạo ADR-0006. Không nói dùng DB quan hệ tự động đáp ứng không mất dữ liệu hoặc 2 giây; cấu hình durability, query và vận hành vẫn quan trọng.

### 5.2 Các thực thể đề xuất

| Thực thể | Nội dung tối thiểu ở mức thiết kế | Ghi chú |
| --- | --- | --- |
| EmployeeRef | ID nội bộ/mã HR, thông tin nhận diện tối thiểu, trạng thái cần thiết | Nguồn quản lý và scope theo A-04; không lưu dữ liệu lương |
| UserAccount/RoleAssignment | Danh tính, vai trò và phạm vi được cấp | EmployeeRef và tài khoản người dùng không luôn là một khái niệm |
| Factory/GateStation | Nhà máy, trạm, controller/gate mapping, reader/direction, trạng thái cấu hình | Số trạm không được đề cung cấp |
| QRCredential | Credential ID/employee ref, trạng thái, thời hạn/key version nếu chính sách cần | Không lưu QR/token nguyên văn vào audit; hash/ref tùy thiết kế |
| AccessAttempt | Request ID, station, nhân viên nếu nhận diện được, chiều, các thời điểm, trạng thái lệnh | Nhân viên có thể chưa xác định với QR sai; trạng thái có UNKNOWN |
| AttendanceEvent | Event ID, employee ref, station, IN/OUT, thời điểm sự kiện, nguồn bằng chứng, attempt/source ref | Chỉ tạo theo A-02; lưu nguồn xác nhận, không dựa trên phỏng đoán |
| ExportBatch/ExportItem | Kỳ/phiên bản, tập dữ liệu gửi, trạng thái từng phần và kết quả HR | Phân biệt lô đã gửi và HR đã tiếp nhận/sẵn sàng |
| IntegrationWorkItem/OutboxMessage | Khóa công việc, payload/reference, trạng thái, lần thử, lịch thử, ACK | Chọn một cơ chế rõ; không gọi mọi bảng trạng thái là outbox |
| AuditEntry | Actor/action/target/scope/time/outcome/trace | Access audit, operational log và AttendanceEvent có mục đích khác nhau |

Một request hợp lệ mới được lưu thành AccessAttempt trước khi gọi cổng trong bản cơ sở. AttendanceEvent có thể xuất hiện sau đó; AccessAttempt và AttendanceEvent không cần có chung vòng đời.

### 5.3 ERD khái niệm ban đầu

Các quan hệ dưới đây là đề xuất cho một lượt có chiều xác định; chưa thay cho schema vật lý.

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

`ACCESS_ATTEMPT -> ATTENDANCE_EVENT` 0..1 là giả định một yêu cầu tương ứng tối đa một sự kiện có chiều xác định; nếu thiết bị phát nhiều observation hoặc nghiệp vụ khác, TV5 phải sửa quan hệ và khóa nguồn theo A-02. ExportItem có thể có nhiều lần/phiên bản xuất của cùng sự kiện theo contract, không suy ra HR được ghi trùng.

### 5.4 Bất biến, transaction và index

- Định danh sự kiện ổn định; khóa yêu cầu trạm đề xuất `(station_id, request_id)` duy nhất. Cùng khóa/nội dung trả lại kết quả; cùng khóa khác nội dung là conflict.
- AttendanceEvent có khóa nguồn/attempt phù hợp A-02 để tránh tạo lặp, kể cả yêu cầu cạnh tranh đồng thời. Kiểm tra tồn tại bằng code trước khi insert chưa đủ; dùng constraint/transaction phù hợp.
- Nếu dùng outbox: ghi AttendanceEvent và công việc xuất tương ứng trong cùng transaction DB. Nếu xuất theo lô, snapshot/membership của lô và công việc gửi cũng cần quy tắc nguyên tử rõ.
- Trạng thái lệnh cổng trước/sau lời gọi API được ghi riêng; không giữ transaction DB xuyên lời gọi mạng để tuyên bố nguyên tử với controller.
- Sự kiện gốc cần được truy vết; nếu có chỉnh sửa, giữ version/adjustment và audit theo phạm vi đã chọn.
- Index ứng viên: employee + event time; station + event time; trạng thái công việc + next attempt; khóa xử lý duy nhất. Index cuối dựa trên truy vấn, lưu lượng và chi phí ghi.
- Phân biệt `observed_at`, `received_at`, `recorded_at` nếu có; ghi nguồn/độ tin cậy của thời gian. Đề xuất lưu thời điểm tuyệt đối (ví dụ UTC), chuyển sang múi giờ nghiệp vụ đã xác nhận khi chọn ranh giới kỳ.

### 5.5 Bền vững, backup và retention

TV5/TV3 mô tả cấu hình lưu trữ bền vững, quyền DB, backup/restore, retention và bảo vệ bản sao. Chốt RPO/RTO nếu nhóm mở rộng phạm vi sự cố; đề hiện chỉ nói không mất bản ghi trong vận hành bình thường. Replica/backup không tự bảo đảm mọi cửa sổ mất dữ liệu đều bằng 0.

## 6. Ma trận quyền đề xuất A-05

| Vai trò | Hành động dự kiến | Scope và giới hạn cần xác nhận |
| --- | --- | --- |
| Nhân viên | Xem QR, có thể xem dữ liệu của mình nếu chọn | Bản thân; không xem QR/ngày công người khác |
| Giám sát | Xem báo cáo theo nhóm phụ trách | Nhóm/nhà máy được giao; không tự sửa giao dịch |
| HR | Báo cáo chấm công, lô HR; quản lý tham chiếu/QR nếu cấp quyền | Phạm vi nhân sự được giao; quyền điều chỉnh/audit phải xét riêng |
| Bảo vệ | Tình trạng trạm và kết quả ra/vào cần thiết | Trạm/nhà máy phụ trách; không mặc định xem toàn bộ tháng công |
| Quản trị hệ thống | Cấu hình, tài khoản/role, trạng thái vận hành | Quyền kỹ thuật và quyền dữ liệu cá nhân tách rõ |
| Ban điều hành | Báo cáo/giám sát được cấp quyền | Ưu tiên số liệu tổng hợp theo nhu cầu; dữ liệu chi tiết cần quyền riêng |

Kiosk dùng danh tính thiết bị với quyền gửi/tra cứu yêu cầu của trạm đó. Role/scope được kiểm phía backend và trong truy vấn dữ liệu, không chỉ frontend. Kiểm toán viên có thể là một quyền bổ sung cho vai trò đã có; đề không bắt buộc thêm actor mới.

## 7. Công nghệ và topology cần nhóm chốt

| Hạng mục | Hiện tại | Tiêu chí lựa chọn |
| --- | --- | --- |
| Frontend | Responsive portal là đề xuất; framework TODO | Năng lực nhóm, QR/kênh truy cập, khả năng hiển thị trên smartphone |
| Kiosk integration | Adapter máy quét/client TODO | Cách thiết bị đọc QR, protocol, latency và danh tính trạm |
| Backend framework | TODO; chọn một stack nhóm có thể thực hiện | Module/interface, API, transaction, job và kiểm quyền |
| Database | DB quan hệ đề xuất; sản phẩm TODO | Transaction/constraint, query báo cáo, durability, vận hành |
| Công việc HR | Worker + bảng công việc bền vững đề xuất | Contract HR, retry/dedup/đối soát; thêm broker chỉ khi có lý do |
| Nơi triển khai | Trung tâm/on-prem/cloud chưa được đề quy định | Kết nối tới API cổng tại nhà máy, quyền vận hành và mục tiêu sự cố |

Đề không quy định phải triển khai AWS hoặc một nền tảng cloud cụ thể. Lựa chọn hạ tầng cần được giải thích trong quyết định kiến trúc.

## 8. Điều kiện hoàn thành cho TV5

- [ ] Các ứng dụng/module có trách nhiệm và ranh giới rõ, khớp V-02.
- [ ] Frontend/kiosk có trạng thái lỗi, chưa biết và scope theo use case.
- [ ] Hợp đồng API chính có request/response, quyền, trạng thái và cơ chế gửi lại.
- [ ] API ngoài chưa biết được ghi TODO, không bịa khả năng controller/HR.
- [ ] Mô hình dữ liệu phân biệt attempt, event, audit và export; khóa/bất biến phù hợp A-02.
- [ ] Nguồn xác nhận, các thời điểm, chiều IN/OUT và employee mapping được giải thích.
- [ ] Quyết định công nghệ có lý do và trạng thái; không chứa chức năng tính lương.
- [ ] TV2 kiểm ranh giới/triển khai; TV4 kiểm luồng nghiệp vụ.
