# Kiểu kiến trúc và lý do lựa chọn

**Phụ trách:** TV2. **Rà soát:** TV3, TV5. **Trạng thái:** Proposed - chưa phải lựa chọn đã được nhóm duyệt.

**Đầu vào:** [requirements](../requirements.md), [use cases](../use-cases.md), [đặc tính kiến trúc](quality-attributes.md). Quyết định cuối được ghi trong [ADR-0001](../decision/ADR-0001-architecture-style.md).

## 1. Những yếu tố dẫn dắt kiến trúc

- NFR-01: đường phản hồi kiosk phải ngắn, đo được trên tải khoảng 800 giao dịch/30 phút/mỗi nhà máy.
- NFR-02: cần ghi nhận bền vững và xử lý yêu cầu/lời gọi lặp an toàn.
- NFR-03/NFR-04: kiểm quyền ở backend, giới hạn phạm vi dữ liệu, audit và bảo vệ dữ liệu cá nhân.
- INT-01: tích hợp thiết bị qua API ngoài, có nguy cơ timeout/kết quả chưa biết.
- INT-02: gửi dữ liệu HR đúng hạn và có bằng chứng nhận; HR lỗi không nên chặn kiosk.
- Nhóm có 5 người; M1/M2 có phạm vi tăng dần. Năng lực/hạ tầng vận hành thực tế của công ty chưa được cung cấp.

Tải trung bình được tính: `800 / (30 × 60) ≈ 0,444 giao dịch/giây/nhà máy`; hai nhà máy khoảng `0,889 giao dịch/giây` nếu cùng hoạt động ở mức đó. Đây chỉ là trung bình trên cửa sổ 30 phút, không phải tải đỉnh tức thời hay bằng chứng kiến trúc đã đạt 2 giây. Số trạm, burst và độ trễ turnstile cần được xác định.

## 2. Phân biệt các chiều lựa chọn

Modular monolith/microservices nói về tổ chức và triển khai các phần hệ thống. Layered nói về phân chia trách nhiệm theo lớp. Ports and Adapters nói về ranh giới phụ thuộc giữa nghiệp vụ và hạ tầng. Event-driven nói về giao tiếp bằng sự kiện. Chúng có thể kết hợp, không phải bốn phương án loại trừ nhau.

Do đó so sánh dưới đây xét **ba cách tổ chức backend**; sau đó chọn cách phân lớp và giao tiếp phù hợp trong phương án đó.

## 3. So sánh các phương án

| Tiêu chí | Backend monolith phân lớp đơn giản | Backend modular monolith | Microservices theo miền nghiệp vụ |
| --- | --- | --- | --- |
| Tổ chức | Một ứng dụng, các lớp UI/application/data | Một codebase backend chia mô-đun với interface và trách nhiệm rõ | Các dịch vụ theo miền, giao diện mạng và vòng triển khai riêng |
| Tính đúng dữ liệu | Dễ dùng transaction nội bộ nhưng dễ để nghiệp vụ dính nhau | Transaction nội bộ thuận lợi; quyền sở hữu dữ liệu/module phải rõ | Giao dịch qua dịch vụ cần phối hợp và nhất quán phân tán |
| Đường kiosk | Có thể ngắn; phụ thuộc thiết kế và API thiết bị | Có thể ngắn; tránh gọi HR trên đường này | Thêm network hop nếu chia quá nhỏ; vẫn có thể đáp ứng khi thiết kế phù hợp |
| Bảo trì | Ban đầu đơn giản; giới hạn mô-đun có thể yếu | Chia phần cho 5 người; cần giữ quy tắc phụ thuộc | Chia triển khai độc lập nhưng tăng contract, observability và xử lý lỗi |
| Vận hành | Ít thành phần vận hành | API và worker cùng codebase, DB chung có chủ đích | Nhiều dịch vụ, triển khai/giám sát/DB/secret cần quản lý |
| Mở rộng | Mở rộng toàn backend | Mở rộng API/worker theo tiến trình nếu cần; miền nghiệp vụ chưa độc lập | Mở rộng dịch vụ riêng nếu có nhu cầu và ranh giới phù hợp |
| Nhược điểm quan trọng | Dễ thành cấu trúc phụ thuộc chéo khó thay đổi | Dễ mất ranh giới nếu module đọc/ghi dữ liệu của nhau tùy ý | Chi phí phân tán lớn hơn; chưa có yêu cầu buộc chọn trong đề |

Đánh giá định tính, không phải số đo benchmark. Nếu dùng ma trận chấm điểm, TV2 phải nêu tiêu chí/trọng số do nhóm chọn và không gọi điểm chủ quan là kết quả kiểm thử.

## 4. Phương án khởi đầu được đề xuất

Đề xuất backend theo **modular monolith**, phân tách lớp và áp dụng Ports and Adapters tại tích hợp turnstile/HR. Có một entry point API cho tác vụ online và worker xử lý gửi HR/đối soát. Worker và API dùng chung codebase/module và dữ liệu có chủ đích; hai tiến trình runtime không tự làm hệ thống trở thành microservices.

Các mô-đun đề xuất: Identity & Access; QR Credential; Gate Station; Access Control; Attendance; Reporting; Audit; HR Integration; Administration. TV5 xác định trách nhiệm, interface và quyền sở hữu dữ liệu. Đây là mô-đun logic, không phải từng service phải triển khai riêng.

Hướng giao tiếp:

1. Kiosk/portal gọi backend qua giao diện có xác thực và phân quyền phù hợp.
2. Luồng kiosk kiểm tra QR/quyền, ghi AccessAttempt, gọi Turnstile Adapter và theo dõi kết quả.
3. Attendance ghi sự kiện theo A-02. Báo cáo truy vấn dữ liệu qua mô-đun sở hữu hoặc giao diện đọc có quy định.
4. Công việc xuất HR được lưu bền vững. Worker gửi theo hợp đồng HR và ghi kết quả; không giữ kiosk chờ HR.
5. Nhóm cân nhắc bảng outbox/work item trong DB cho công việc gửi dữ liệu. Nếu chọn outbox, dữ liệu nghiệp vụ và việc cần gửi được ghi trong cùng transaction DB.

Không bắt buộc thêm Kafka/RabbitMQ. Một worker đọc bảng công việc bền vững có thể là phương án đủ cho bản cơ sở. Broker ngoài chỉ được thêm khi có lý do về giao tiếp, tải hoặc vận hành; ghi ADR tương ứng.

## 5. Vì sao phương án phù hợp để cân nhắc

Các chức năng có thể chia mô-đun cho nhóm; luồng ra vào và chấm công giữ các thao tác DB gần nhau; tích hợp được cô lập sau adapter; HR có cơ chế xử lý riêng. Đề không yêu cầu các dịch vụ có vòng triển khai độc lập.

Thiết kế vẫn phải giải quyết lỗi giữa API turnstile và DB. Monolith không làm lời gọi hệ thống ngoài trở thành transaction nguyên tử. Outbox giảm nguy cơ bỏ sót việc gửi; không bảo đảm HR xử lý đúng một lần nếu HR không có cơ chế phù hợp.

Hai nhà máy cần được mô hình hóa trong dữ liệu và triển khai. Có hai địa điểm vật lý không tự đòi hỏi hai hệ backend hay microservices. Kết nối và yêu cầu offline ở A-01/Q-05 mới quyết định có cần edge service/cache/queue tại nhà máy.

## 6. Đánh đổi, rủi ro và điều kiện xem xét lại

| Vấn đề | Tác động | Hướng xử lý hoặc điều kiện đổi kiến trúc |
| --- | --- | --- |
| Backend/DB trung tâm gặp sự cố | Ảnh hưởng cả hai nhà máy trong bản online | Chốt chính sách vận hành; xem xét HA/edge sau khi có mục tiêu phục hồi |
| Báo cáo/export cạnh tranh tài nguyên kiosk | Có thể ảnh hưởng latency | Index, pagination, giới hạn truy vấn/job, đo tải kết hợp; tách tài nguyên khi có bằng chứng |
| Phụ thuộc chéo giữa module | Làm mất lợi ích modular monolith | Interface rõ; quy tắc dependency; review và kiểm tra cấu trúc khi triển khai |
| API thiết bị chỉ truy cập trong LAN | Backend trung tâm không gọi trực tiếp được | Thiết kế connector tại nhà máy và đường mạng theo Q-03/A-01 |
| API HR không hỗ trợ dedup/tra cứu | Khó gửi lại an toàn khi ACK mất | Thỏa thuận hợp đồng, dùng bảng đối soát; không cam kết exactly-once end-to-end |
| Tải/năng lực/nhóm vận hành thay đổi đáng kể | Có thể cần scale/tách tiến trình/miền | Dùng số đo và yêu cầu độc lập triển khai để đánh giá tách service |

## 7. TV2 cần hoàn thiện

1. Cùng nhóm xác nhận lựa chọn và khả năng triển khai trong M2.
2. Bổ sung lựa chọn có cơ sở nếu nhóm dùng giải pháp khác; cập nhật tất cả sơ đồ, module và ADR theo cùng phương án.
3. Phân biệt dữ liệu từ đề, giả định năng lực và số liệu kiểm tra thực tế.
4. Cùng TV3 ghi lại đánh đổi về latency, tin cậy, bảo mật, bảo trì và khả năng vận hành.
5. Cùng TV5 chốt nơi đặt worker/DB và cách kết nối turnstile tại từng nhà máy.

**Hoàn thành khi:** có ít nhất các phương án đủ để giải thích lựa chọn, tiêu chí gắn FR/INT/NFR, lý do và hệ quả; ADR được duyệt; cấu trúc logic/vật lý khớp lựa chọn. Số phương án không phải tiêu chí chấm điểm được đề quy định.
