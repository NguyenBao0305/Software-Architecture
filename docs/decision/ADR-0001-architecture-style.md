# ADR-0001: Tổ chức backend theo modular monolith

| Thuộc tính | Giá trị |
| --- | --- |
| Trạng thái | **Proposed** |
| Người quản lý ADR | TV3 |
| Người đề xuất cấu trúc | TV2, phối hợp TV5 |
| Ngày soạn | 2026-10-14 |
| Ngày chấp thuận | TODO: điền sau khi nhóm duyệt |
| Người rà soát | TV1, TV2, TV4, TV5 |
| Yêu cầu liên quan | FR-01..FR-05, INT-01, INT-02, NFR-01..NFR-04 |

Đây là ADR mẫu đã có nội dung phù hợp bối cảnh, không phải một quyết định được tự động chấp thuận. Cấu trúc tham khảo [Michael Nygard](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions).

## Bối cảnh

TMC có hai nhà máy, cần kiểm soát ra vào bằng QR và ghi sự kiện chấm công. Hệ thống tích hợp API turnstile và HR/Payroll hiện có. Kiosk cần phản hồi trong không quá 2 giây với tải đề cho; dữ liệu chấm công cần được ghi tin cậy, phân quyền và kiểm toán. Dữ liệu phải có mặt ở HR để đối soát trước hạn hằng tháng.

Nhóm 5 người làm M1 thiết kế và M2 triển khai; yêu cầu có thể bổ sung. Đề chưa cung cấp yêu cầu triển khai độc lập từng miền, năng lực hạ tầng, số trạm hoặc mục tiêu offline/HA. Lỗi API ngoài có thể tạo trạng thái chưa biết dù backend và DB cùng ứng dụng.

## Các lựa chọn đã cân nhắc

1. Monolith phân lớp đơn giản: thuận tiện cho bản nhỏ nhưng cần thêm ranh giới để tránh nghiệp vụ phụ thuộc chéo.
2. Modular monolith: giữ codebase backend và giao dịch DB nội bộ, phân chia miền nghiệp vụ qua interface.
3. Microservices: cho phép độc lập triển khai theo miền nhưng cần quản lý mạng, hợp đồng, dữ liệu phân tán và vận hành nhiều dịch vụ.

So sánh chi tiết nằm trong [style-and-rationale](../architecture/style-and-rationale.md). Không suy ra kết quả hiệu năng từ kiểu kiến trúc.

## Quyết định được đề xuất

Chúng tôi đề xuất tổ chức backend TMC theo modular monolith. Mỗi mô-đun có trách nhiệm và giao diện được xác định; các adapter gọi hệ thống ngoài được tách khỏi nghiệp vụ cốt lõi. API xử lý yêu cầu online; worker xử lý xuất dữ liệu HR và công việc nền trong cùng codebase kiến trúc.

Các mô-đun gồm Identity & Access, QR Credential, Gate Station, Access Control, Attendance, Reporting, Audit, HR Integration và Administration. API/worker có thể là tiến trình khác nhau; chúng không được xem là các microservice miền độc lập chỉ vì được chạy riêng.

Đường phản hồi kiosk không chờ HR. Thông tin xử lý và công việc gửi đi phải được lưu bền vững theo thiết kế được nhóm chọn. Loại DB, giải pháp QR, outbox, chính sách offline, số instance và hợp đồng API là những quyết định cần cụ thể hóa riêng; ADR này không tự phê duyệt chúng.

## Lý do

Phương án tạo ranh giới làm việc cho nhóm, thuận lợi cho giao dịch nội bộ và cho phép cô lập các thay đổi của API thiết bị/HR. Những yêu cầu hiện có chưa bắt buộc triển khai độc lập từng miền. Các điểm có thể cần phân tán được đưa thành câu hỏi/điều kiện xem xét lại.

## Hệ quả

**Lợi ích dự kiến:** ít đơn vị miền phải vận hành hơn microservices; dễ truy vết luồng nội bộ; ranh giới module có thể hỗ trợ thay đổi và kiểm thử adapter.

**Chi phí và giới hạn:** cần thực thi kỷ luật interface/dependency; module không được tùy ý ghi dữ liệu module khác. Backend/DB chung có thể ảnh hưởng nhiều chức năng khi gặp lỗi; báo cáo/job có thể cạnh tranh tài nguyên kiosk.

**Điều không được suy ra:** transaction DB không bao phủ lời gọi turnstile hoặc HR; thiết kế cần theo dõi trạng thái chưa biết và đối soát. Lựa chọn này chưa chứng minh đạt NFR-01/NFR-02; các mục tiêu phải được đánh giá khi triển khai.

## Giả định và điều kiện xem xét lại

- A-01: topology trung tâm chỉ phù hợp nếu đường kết nối đáp ứng điều kiện online. Nếu turnstile chỉ truy cập trong LAN hoặc cần offline, thêm topology edge/connector có lý do.
- A-02: thời điểm tạo AttendanceEvent phải được chốt; cấu trúc mô-đun không giải quyết thay cho quy tắc này.
- Tải thực tế, yêu cầu triển khai độc lập hoặc sự cố cạnh tranh tài nguyên có thể dẫn đến tách tiến trình/miền sau khi có bằng chứng.

## Đánh giá dự kiến

- Walkthrough UC-05/UC-08 và các cửa sổ timeout/lỗi DB/lỗi ACK.
- Rà soát dependency, dữ liệu, quyền và deployment trên các góc nhìn.
- M2: kiểm tra latency kiosk trên tải phù hợp, kiểm tra sự kiện bền vững/không trùng và dữ liệu HR sẵn sàng trước hạn.

## Điều kiện chấp thuận

- [ ] Nhóm đã so sánh lựa chọn và chấp nhận các đánh đổi.
- [ ] TV2/TV5 xác nhận sơ đồ và trách nhiệm module có thể triển khai.
- [ ] TV3 xác nhận quyết định hỗ trợ các QA và ghi giới hạn còn mở.
- [ ] Có ngày duyệt và cập nhật trạng thái `Accepted`; không chỉ đổi nhãn khi chưa thảo luận.

Khi thay đổi quyết định đã chấp thuận, tạo ADR mới, đánh dấu ADR cũ `Superseded by ADR-xxxx` và giữ lịch sử. Nếu nhóm chọn phương án khác trước khi duyệt, cập nhật bản Proposed này và tài liệu liên quan.
