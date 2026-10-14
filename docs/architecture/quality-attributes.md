# Đặc tính kiến trúc, quyết định và nguyên tắc thiết kế

**Phụ trách:** TV3. **Rà soát:** TV1, TV2. **Trạng thái:** Draft - kịch bản chất lượng và nguyên tắc áp dụng; chưa có kết quả kiểm thử.

**Cơ sở:** [requirements](../requirements.md), [use cases](../use-cases.md), [kiểu kiến trúc](style-and-rationale.md). Yêu cầu gốc được giữ nguyên; thước đo bổ sung là đề xuất.

## 1. Cách xác định đặc tính kiến trúc

Đặc tính kiến trúc là những tính chất quan trọng chi phối cấu trúc và đánh đổi của hệ thống. Không chỉ liệt kê "nhanh, bảo mật, dễ mở rộng"; cần mô tả tình huống, phản hồi và cách đo.

Trong TMC, ưu tiên phân tích hiệu năng kiosk, tính đúng/tin cậy của dữ liệu, bảo mật/phân quyền, bảo vệ dữ liệu cá nhân và tích hợp HR đúng hạn. Khả năng thay đổi, kiểm thử, triển khai/vận hành là đặc tính nhóm có thể đề xuất để đáp ứng SOLID và yêu cầu tăng dần.

Kịch bản chất lượng dùng sáu phần: nguồn kích thích, kích thích, môi trường, đối tượng chịu tác động, phản hồi và thước đo. Cơ sở phương pháp: [SEI - Quality Attribute Scenarios](https://resources.sei.cmu.edu/asset_files/TechnicalReport/2022_005_001_875746.pdf). Đây là phân tích thiết kế; không tuyên bố đã thực hiện QAW/ATAM đầy đủ.

## 2. Kịch bản chất lượng

### QA-01: Hiệu năng kiosk

**Nguồn:** NFR-01. **Tính chất:** Performance. **Liên quan:** UC-05, V-02/V-03/V-04.

| Phần | Nội dung |
| --- | --- |
| Nguồn kích thích | Nhân viên qua kiosk tại một trong hai nhà máy |
| Kích thích | Quét QR và phát sinh yêu cầu xử lý ra/vào |
| Môi trường | Giờ đổi ca; khoảng 800 giao dịch/30 phút/mỗi nhà máy, các tác vụ khác đang hoạt động phù hợp thiết kế |
| Đối tượng | Toàn đường phản hồi kiosk, gồm phần mềm trạm, mạng, backend, DB và phần API cổng nằm trong phạm vi đo |
| Phản hồi | Trả trạng thái đúng cho kiosk, không bỏ qua kiểm quyền/ghi bền vững để đạt thời gian |
| Thước đo | Không quá 2 giây theo đề. TODO Q-01: chốt điểm đầu/cuối và môi trường; đo end-to-end và lưu phân bố latency/lỗi |

Chưa được thay yêu cầu thành "backend dưới 2 giây" hoặc "p95 dưới 2 giây". Percentile có thể báo thêm nhưng không tự thay thế giới hạn đề. Tải trung bình không thay cho kịch bản burst; số kiosk và mức đồng thời là Q-02.

**Tactic đề xuất:** giữ HR ngoài luồng kiosk; truy vấn/index phù hợp; timeout tổng có ngân sách theo điểm đo; giới hạn tác vụ báo cáo/export; đo latency từng bước. Các ngân sách ms, số instance và concurrency là TODO dựa trên số đo, không bịa thành kết quả.

**Kế hoạch M2:** đo từ điểm đầu tới điểm cuối đã thống nhất; tải mỗi nhà máy và hai nhà máy cùng hoạt động; có burst/truy vấn báo cáo theo giả định được ghi; thu cả tỷ lệ lỗi, không chỉ latency thành công.

### QA-02: Ghi dữ liệu bền vững và xử lý lặp

**Nguồn:** NFR-02; D-05 là chi tiết hóa đề xuất. **Tính chất:** Reliability/Data integrity. **Liên quan:** UC-05, UC-08.

| Phần | Nội dung |
| --- | --- |
| Nguồn kích thích | Kiosk hoặc worker xử lý lại cùng đơn vị công việc |
| Kích thích | Một sự kiện hợp lệ cần ghi hoặc cùng request được gửi lại |
| Môi trường | Vận hành bình thường theo Q-10; gửi lại cùng yêu cầu là kịch bản độ tin cậy bổ sung |
| Đối tượng | AccessAttempt, AttendanceEvent, database và công việc xuất HR |
| Phản hồi | Ghi bền vững theo A-02; lưu khóa ổn định; xử lý lặp không tạo thêm sự kiện cho cùng đơn vị công việc |
| Thước đo | Theo đề: không mất bản ghi trong vận hành bình thường. Đề xuất: mọi sự kiện đã được xác nhận ghi có bản ghi đã commit; cùng khóa/nội dung tạo tối đa một sự kiện tương ứng |

Phải xác định nguồn sự kiện và thời điểm hệ thống xác nhận ghi. So sánh số lượt đã mở lệnh cổng với số nhân viên đã đi qua là không đủ khi A-02 chưa được chốt.

**Tactic đề xuất:** transaction DB; unique constraint cho khóa xử lý; giữ trạng thái tiến trình; ghi dữ liệu và công việc xuất cùng transaction khi chọn outbox; đối soát các trạng thái còn dở dang. Không dùng hàng đợi chỉ ở RAM để làm bằng chứng ghi bền vững.

DB transaction không bao phủ API thiết bị/HR. Outbox không tự tạo exactly-once end-to-end; downstream cần hỗ trợ khóa ổn định hoặc tra cứu/đối soát. Cơ sở: [Transactional Outbox](https://learn.microsoft.com/en-us/azure/architecture/databases/guide/transactional-out-box-cosmos), [Idempotent Consumer](https://learn.microsoft.com/en-us/azure/architecture/patterns/idempotent-consumer).

**Kế hoạch M2:** đối chiếu dữ liệu nguồn đã xác nhận; gửi lặp tuần tự/đồng thời; kiểm tra lỗi trước/sau commit và sau ACK; các thử nghiệm sự cố ngoài vận hành bình thường được ghi là đánh giá bổ sung. Backup định kỳ chưa chứng minh không mất mọi dữ liệu khi có thảm họa; RPO/RTO là TODO.

### QA-03: Phân quyền và audit

**Nguồn:** NFR-03. **Tính chất:** Security/Auditability. **Liên quan:** UC-01, UC-02, UC-06, UC-07, UC-09.

| Phần | Nội dung |
| --- | --- |
| Nguồn kích thích | Người dùng hoặc trạm có/không có quyền |
| Kích thích | Gọi API xem báo cáo, đổi quyền/cấu hình hoặc xử lý ra/vào |
| Môi trường | Phiên người dùng và danh tính thiết bị; có cả yêu cầu vượt quyền/phạm vi |
| Đối tượng | Backend policy enforcement, dữ liệu và audit |
| Phản hồi | Kiểm role + scope phía backend, từ chối hành động không được phép; ghi dấu vết theo danh mục hành động kiểm toán |
| Thước đo | Đề xuất: mọi thao tác trong danh mục kiểm toán đã thống nhất có actor, action, target/scope, thời gian, outcome và correlation ID; yêu cầu vượt quyền không đọc/sửa dữ liệu trái phép |

**Tactic đề xuất:** ma trận quyền và scope rõ; enforcement tại API/application, kiểm scope khi truy vấn; danh tính kiosk riêng; audit các thay đổi quyền, QR, station, xuất HR, truy cập nhạy cảm và kết quả ra/vào. Giới hạn dữ liệu cá nhân trong log; không log token QR nguyên văn.

Ẩn nút trên frontend không thực thi quyền. Quản trị kỹ thuật không tự được quyền xem mọi dữ liệu cá nhân. Audit chỉ cho phép thêm theo luồng ứng dụng và giới hạn sửa/xóa; điều đó chưa đủ để khẳng định chống sửa đổi tuyệt đối khi quản trị DB còn toàn quyền.

**Kế hoạch M2:** ma trận actor-action-scope; gọi API trực tiếp; truy vấn dữ liệu nhà máy/nhân viên ngoài scope; kiểm audit cả hành động thành công và bị từ chối theo danh mục.

### QA-04: Bảo vệ dữ liệu cá nhân

**Nguồn:** NFR-04. **Tính chất:** Privacy/Security. **Liên quan:** V-05, V-06.

| Phần | Nội dung |
| --- | --- |
| Nguồn kích thích | Người dùng, thiết bị hoặc tiến trình xử lý dữ liệu |
| Kích thích | Hiển thị QR, đọc báo cáo, gửi HR, ghi log hoặc lưu backup |
| Môi trường | Vận hành và lưu trữ dữ liệu; có truy cập không được phép |
| Đối tượng | QR, API, DB, audit/log và bản sao dữ liệu |
| Phản hồi | Chỉ dùng/hiển thị dữ liệu cần thiết, kiểm quyền, bảo vệ truyền/lưu và áp dụng chính sách lưu giữ đã được duyệt |
| Thước đo | TODO Q-09: xác định quy định và retention. Đề xuất kỹ thuật: không đưa PII trực tiếp vào QR; không ghi credential/token/bí mật nguyên văn vào log; truy cập sai quyền bị từ chối |

QR không chứa PII vẫn có thể là credential nhạy cảm. Chữ ký xác nhận nguồn/tính toàn vẹn, không ngăn người khác chụp và sử dụng QR còn hiệu lực. Expiry/rotation/nonce là các lựa chọn giảm rủi ro, cần đánh giá tương tác với gửi lại và lỗi cổng.

**Tactic đề xuất:** TLS cho đường truyền thích hợp; quản lý secret/key; tối thiểu hóa EmployeeRef; phạm vi đọc dữ liệu; mã hóa lưu trữ/backup theo nền tảng chọn; retention và kiểm soát bản sao. Không tự tuyên bố tuân thủ một luật cụ thể khi chưa xác định quy định áp dụng.

### QA-05: Tích hợp HR và thời hạn dữ liệu

**Nguồn:** INT-02. **Tính chất:** Interoperability/Timeliness. **Liên quan:** UC-08, V-03/V-04.

| Phần | Nội dung |
| --- | --- |
| Nguồn kích thích | Lịch gửi hoặc HR được phép khởi động lô |
| Kích thích | Gửi dữ liệu chấm công của kỳ cần đối soát |
| Môi trường | Trước hạn ngày đầu tháng; xét API tạm lỗi hoặc có partial success |
| Đối tượng | ExportBatch, worker, HR adapter và API HR |
| Phản hồi | Gửi dữ liệu theo contract, lưu kết quả tiếp nhận, thử lại an toàn/đối soát và cảnh báo phần chưa hoàn tất |
| Thước đo | Dữ liệu phải sẵn sàng tại HR để đối soát trước 12:00 ngày đầu tháng. A-03/Q-06 xác định múi giờ, kỳ và bằng chứng phía HR |

HTTP 202 hoặc kết quả "đã nhận để xử lý" có thể chưa chứng minh dữ liệu đã sẵn sàng để đối soát. Cần contract status/receipt rõ. Đề không yêu cầu việc đối soát phải xong trước hạn.

**Tactic đề xuất:** công việc lưu bền vững, định danh lô/sự kiện, retry/backoff có giới hạn, theo dõi ACK/partial success, khóa tránh scheduler trùng, lịch/cảnh báo đủ sớm. Tần suất gửi, cutoff và ngưỡng cảnh báo cần chốt; không gán số tùy ý thành yêu cầu đề.

### QA-06: Lỗi điều khiển cổng với kết quả chưa biết

**Nguồn:** đề xuất phân tích rủi ro cho INT-01/NFR-02, không phải SLA sự cố đã được đề nêu.

| Phần | Nội dung |
| --- | --- |
| Nguồn kích thích | Lời gọi API turnstile |
| Kích thích | Timeout hoặc mất phản hồi sau khi lệnh có thể đã thực hiện |
| Môi trường | Sự cố mạng/controller ngoài luồng bình thường |
| Đối tượng | AccessAttempt, Turnstile Adapter, kiosk và dữ liệu chấm công |
| Phản hồi | Giữ trạng thái UNKNOWN; tra cứu/callback/đối soát nếu thiết bị hỗ trợ; báo người có trách nhiệm; không lặp lệnh mù quáng |
| Thước đo | Đề xuất: không báo thành công khi kết quả chưa biết; trạng thái được truy vết và có đường xử lý. Thời hạn xử lý sự cố là TODO |

Chính sách ra/vào khi sự cố, vận hành thủ công và điều khiển khẩn cấp theo quy trình của công ty/hệ thống turnstile cần xác nhận. Bộ tài liệu chưa quy định tự mở/tự khóa mọi cổng khi mất mạng.

### QA-07: Khả năng thay đổi adapter

**Nguồn:** đề xuất hỗ trợ SOLID và yêu cầu tăng dần.

| Phần | Nội dung |
| --- | --- |
| Nguồn kích thích | Nhóm phát triển |
| Kích thích | Thay API HR hoặc nhà cung cấp controller |
| Môi trường | Lúc thiết kế/phát triển phiên bản mới |
| Đối tượng | Interface/adapter tích hợp và mô-đun nghiệp vụ |
| Phản hồi | Thay implementation adapter và mapping cần thiết; giữ nghiệp vụ cốt lõi khi semantic contract không đổi |
| Thước đo | Đề xuất: thay adapter không buộc frontend/domain phụ thuộc SDK nhà cung cấp; contract được kiểm tra. Nếu semantic đổi thì phải sửa nghiệp vụ tương ứng |

Không cam kết "chỉ sửa đúng một file" hoặc "không sửa nghiệp vụ trong mọi trường hợp".

## 3. Các quyết định cần quản lý

| ADR | Nội dung | Tình trạng | Người cung cấp đầu vào |
| --- | --- | --- | --- |
| [ADR-0001](../decision/ADR-0001-architecture-style.md) | Cách tổ chức backend | Có bản Proposed | TV2 + TV5 |
| ADR-0002 | Nguồn xác nhận sự kiện chấm công / A-02 | Đề nghị tạo khi chọn quy tắc; chưa có file | TV1 + TV4 + TV5 |
| ADR-0003 | Chính sách credential QR | Đề nghị tạo nếu quyết định ảnh hưởng bảo mật/luồng; chưa có file | TV3 + TV5 |
| ADR-0004 | Cơ chế gửi HR bền vững và xử lý lặp | Đề nghị tạo; chưa có file | TV3 + TV5 |
| ADR-0005 | Topology/kết nối nhà máy và chính sách offline | Đề nghị tạo nếu nhóm chốt; chưa có file | TV2 + TV3 |
| ADR-0006 | Công nghệ/mô hình lưu trữ chính | Đề nghị tạo khi có lựa chọn; chưa có file | TV5 |

Mỗi ADR giải thích một quyết định đáng kể: Context, Alternatives, Decision, Status, Consequences; bổ sung yêu cầu và điều kiện xem xét lại. Số lượng ADR cụ thể không được đề quy định. Chọn các quyết định thật sự ảnh hưởng cấu trúc, interface, chất lượng hoặc vận hành.

## 4. Nguyên tắc thiết kế áp dụng cho TMC

### 4.1 SOLID

| Nguyên tắc | Cách hiểu | Cách áp dụng dự kiến |
| --- | --- | --- |
| Single Responsibility | Thành phần có trách nhiệm gắn với một lý do thay đổi chính | QR Credential quản lý credential; Attendance quản lý sự kiện; HR adapter mapping API; không gom vào một service khổng lồ |
| Open/Closed | Có điểm mở rộng phù hợp để bổ sung biến thể mà ít sửa phần ổn định | TurnstileGateway/HRGateway cho phép thêm adapter; chính sách QR/ra vào tách khỏi giao tiếp thiết bị |
| Liskov Substitution | Implementation thay thế phải giữ contract và hành vi kỳ vọng | Adapter phải phân biệt success/rejected/unknown theo contract; không biến timeout thành success để "khớp interface" |
| Interface Segregation | Bên dùng chỉ phụ thuộc interface cần thiết | AttendanceQueryPort, AttendanceWritePort, TurnstileGateway, HRGateway có trách nhiệm vừa đủ |
| Dependency Inversion | Chính sách nghiệp vụ phụ thuộc abstraction; hạ tầng triển khai abstraction | Access Control dùng port; adapter HTTP/DB triển khai; domain không import SDK vendor hoặc driver DB |

Dependency Injection là cách wiring implementation, không đồng nghĩa toàn bộ Dependency Inversion. SOLID cần được chứng minh bằng trách nhiệm/interface/dependency dự kiến; không chỉ chép định nghĩa.

### 4.2 Nguyên tắc bổ trợ

| Nguyên tắc | Quy tắc cụ thể trong thiết kế đề xuất |
| --- | --- |
| Separation of concerns | Phân biệt UI, điều phối use case, quy tắc nghiệp vụ và hạ tầng |
| Least privilege | Cấp action và data scope đủ dùng; kiểm quyền ở backend; kiosk có danh tính riêng |
| Explicit ownership | Module sở hữu dữ liệu; module khác dùng interface hoặc read model được quy định |
| Durable acknowledgment | Chỉ nói đã ghi khi commit tương ứng đã thành công; phân biệt lệnh cổng và AttendanceEvent |
| Idempotency | Khóa ổn định, unique constraint/ghi nguyên tử; xét hành động ngoài DB và nội dung khác dùng chung khóa |
| Time consistency | Phân biệt thời gian thiết bị/nhận/ghi; quy ước thời gian tuyệt đối và múi giờ báo cáo theo A-03 |
| Observability | Trace/correlation ID, metric latency/lỗi/trạng thái công việc; audit có danh mục và hạn chế dữ liệu nhạy cảm |

## 5. Đánh đổi cần trình bày

- Kiểm tra và ghi bền vững thêm thời gian nhưng hỗ trợ an toàn/quyền và dữ liệu đúng; phải đo toàn luồng.
- Backend trung tâm thuận tiện quản trị và dữ liệu chung nhưng phụ thuộc kết nối nhà máy; edge/offline thêm vấn đề đồng bộ, quyền bị thu hồi và trạng thái thiết bị.
- Credential ngắn hạn giảm cửa sổ sao chép nhưng cần clock/refresh và xử lý khi điện thoại mất mạng; QR tĩnh dễ dùng nhưng có rủi ro sử dụng lại.
- Gửi HR bất đồng bộ tách latency khỏi kiosk nhưng dữ liệu HR có độ trễ; cần lịch, nhận biết lỗi và bằng chứng hoàn thành trước hạn.

## 6. Điều kiện hoàn thành cho TV3

- [ ] QA-01..QA-05 giữ đúng yêu cầu gốc và có thước đo/câu hỏi rõ.
- [ ] QA-06/QA-07 và các thước đo thêm được ghi là đề xuất.
- [ ] ADR khớp lựa chọn và trạng thái duyệt thực tế.
- [ ] SOLID gắn với module/interface cụ thể của TV5.
- [ ] Đánh đổi và rủi ro có trong báo cáo; chưa đo thì không ghi đã đạt.
- [ ] TV1 rà yêu cầu; TV2 rà tính nhất quán với cấu trúc/triển khai.
