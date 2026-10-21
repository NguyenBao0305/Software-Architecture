# ADR-0001: Chọn modular monolith cho backend

**Phụ trách: TV3.** **Trạng thái: Đề xuất (Proposed).** Cập nhật: 2026-10-15.

ADR là bản ghi một quyết định kiến trúc quan trọng. Nhóm chốt lựa chọn rồi cập nhật trạng thái thành `Accepted` và ghi ngày chấp thuận.

## 1. Bối cảnh

TMC có hai nhà máy, dùng QR để kiểm soát ra vào và ghi chấm công. Hệ thống cần tích hợp turnstile và HR/Payroll, đáp ứng thời gian phản hồi, lưu dữ liệu tin cậy, phân quyền và kiểm toán.

Nhóm có 5 người. Đề chưa yêu cầu từng phần nghiệp vụ triển khai độc lập. TV1 đã chốt kết nối cổng qua Gate Agent từng nhà máy và hoạt động khi mất WAN có điều kiện; xem [requirements.md](../requirements.md), ngày 19/10/2026. ADR này vẫn là bản đề xuất kiểu kiến trúc trung tâm để TV3 hoàn thiện.

## 2. Các phương án

Monolith phân lớp, modular monolith và microservices. So sánh nằm trong [style-and-rationale.md](../architecture/style-and-rationale.md).

## 3. Quyết định đề xuất và lý do

Tổ chức backend trung tâm theo **modular monolith**, chia mô-đun nghiệp vụ có giao diện rõ. API quản trị/nhận đồng bộ; worker gửi HR trong cùng codebase. Gate Agent từng nhà máy xử lý lượt quét, commit công/outbox trong DB cục bộ rồi gọi turnstile trong LAN. Dùng adapter để tách nghiệp vụ khỏi API nhà cung cấp.

Lựa chọn này thuận tiện chia việc, dùng transaction DB nội bộ và vận hành với nhóm nhỏ. Luồng kiosk không chờ HR.

## 4. Hệ quả

- Thuận lợi: trách nhiệm rõ, ít dịch vụ cần quản lý, dễ thay adapter khi hợp đồng tích hợp tương đương.
- Chi phí: phải giữ ranh giới mô-đun; tài nguyên và DB chung có thể ảnh hưởng nhiều chức năng.
- Giới hạn: vẫn phải xử lý lỗi giữa DB và API ngoài; lựa chọn kiến trúc chưa chứng minh đạt hiệu năng hoặc không mất dữ liệu.

## 5. Khi nào xem xét lại?

Nếu tải hoặc giới hạn offline thay đổi lớn, API cổng/HR khác giả định hoặc cần triển khai độc lập, đánh giá lại cấu trúc. QR 24 giờ, ghi công theo SCAN_ACCEPTED và lease tối đa 4 giờ đã được TV1 chọn làm đầu vào; TV3 ghi thêm ADR cho các quyết định này. Loại DB cụ thể thuộc thiết kế TV5.

**TV3 cần bổ sung:** trạng thái/ngày chấp thuận và thay đổi theo quyết định thật của nhóm. Nếu thay một quyết định đã chấp thuận, tạo ADR mới và ghi ADR này đã được thay thế, giữ lại lý do cũ.
