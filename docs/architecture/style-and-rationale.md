# Kiểu kiến trúc và lý do chọn

**Phụ trách: TV2.** Việc cần làm: so sánh các phương án, chọn cách tổ chức hệ thống và giải thích lợi ích/đánh đổi.

Đầu vào: [yêu cầu](../requirements.md). Lựa chọn được ghi trong [ADR-0001](../decision/ADR-0001-architecture-style.md). Nội dung dưới đây là **đề xuất** để nhóm chốt.

## 1. Cần cân nhắc điều gì?

- Kiosk phản hồi không quá 2 giây ở tải đề cho.
- Ghi dữ liệu tin cậy, có phân quyền và nhật ký kiểm toán.
- Tích hợp hai hệ thống ngoài: turnstile và HR/Payroll.
- Nhóm 5 người có thể triển khai và tiếp tục phát triển ở M2.

## 2. So sánh phương án

| Tiêu chí | Monolith phân lớp đơn giản | Modular monolith | Microservices |
| --- | --- | --- | --- |
| Cách tổ chức | Một backend chia theo lớp giao diện/nghiệp vụ/dữ liệu | Một backend chia mô-đun nghiệp vụ có trách nhiệm rõ | Nhiều dịch vụ có thể triển khai độc lập |
| Phát triển | Dễ bắt đầu; cần tránh gom nhiều nghiệp vụ vào một chỗ | Dễ chia việc theo mô-đun; cần giữ ranh giới | Chia độc lập tốt nhưng nhiều API và cấu hình hơn |
| Dữ liệu | Thuận tiện dùng transaction DB nội bộ | Thuận tiện dùng transaction DB nội bộ | Phải xử lý phối hợp dữ liệu giữa các dịch vụ |
| Vận hành | Ít thành phần | API và tác vụ nền có thể chạy riêng trong cùng codebase | Nhiều dịch vụ cần triển khai, giám sát và xử lý lỗi mạng |
| Đánh đổi | Dễ phát sinh phụ thuộc chéo | Cần quy định rõ mô-đun nào sở hữu dữ liệu nào | Phức tạp hơn; đề chưa buộc các miền phải triển khai độc lập |

Phân lớp, mô-đun và cách giao tiếp có thể kết hợp. Ví dụ modular monolith vẫn có lớp API, nghiệp vụ và dữ liệu; tích hợp HR vẫn có thể chạy bất đồng bộ.

## 3. Phương án đề xuất cho TMC

Chọn **modular monolith**: backend chia thành các phần người dùng/QR, trạm cổng, ra vào, chấm công, báo cáo/kiểm toán và tích hợp HR. Trách nhiệm chi tiết nằm trong [thiết kế backend](../frontend-backend-database.md).

Lựa chọn này áp dụng cho **backend trung tâm**. Theo [TV1 ngày 19/10/2026](../requirements.md), có thêm Gate Agent/DB cục bộ tại từng nhà máy; Agent nhận quét, ghi công và gọi cổng trong LAN. Phân bổ tại biên không bắt buộc tách các mô-đun trung tâm thành microservice. TV2 hoàn thiện lý do cho tổ hợp này.

Áp dụng thêm hai cách tổ chức:

- **Ports and Adapters:** nghiệp vụ gọi qua giao diện chung; adapter thực hiện lời gọi API HR/turnstile. Khi đổi nhà cung cấp, có thể thay phần tích hợp và mapping tương ứng.
- **Tác vụ nền cho HR:** lưu công việc gửi dữ liệu rồi worker xử lý; kiosk không chờ HR phản hồi. API và worker có thể chạy thành hai tiến trình trong cùng codebase.

Lý do: phù hợp chia việc cho nhóm, thuận tiện quản lý dữ liệu chung và giảm số dịch vụ phải vận hành. Các yêu cầu hiện tại chưa chỉ ra nhu cầu bắt buộc dùng microservices.

## 4. Đánh đổi và giới hạn

- Backend/DB trung tâm lỗi làm gián đoạn quản trị/báo cáo và đồng bộ; Agent chỉ nhận quét tiếp khi đủ điều kiện offline. Hỏng Agent/LAN/DB cục bộ có thể dừng nhận quét ở nhà máy đó.
- Báo cáo hoặc gửi HR có thể cạnh tranh tài nguyên với kiosk; cần giới hạn tác vụ và đo tải khi triển khai.
- Transaction DB không bao phủ API cổng/HR. Cần lưu trạng thái, xử lý timeout và tránh ghi/gửi trùng.
- Tải 800 giao dịch/30 phút là một cửa sổ tải; vẫn phải xét lượt quét dồn và độ trễ thiết bị. Chọn kiến trúc chưa chứng minh đã đạt 2 giây.

## 5. Việc TV2 cần hoàn thiện

- Chốt phương án cùng nhóm; nếu chọn cách khác, sửa lý do và sơ đồ tương ứng.
- Giải thích lựa chọn giúp đáp ứng các yêu cầu nào và có hạn chế gì.
- Hoàn thiện [các góc nhìn kiến trúc](architecture-views.md) theo lựa chọn đó.
