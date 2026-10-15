# ADR-0001: Chọn modular monolith cho backend

**Phụ trách: TV3.** **Trạng thái: Đề xuất (Proposed).** Cập nhật: 2026-10-15.

ADR là bản ghi một quyết định kiến trúc quan trọng. Nhóm chốt lựa chọn rồi cập nhật trạng thái thành `Accepted` và ghi ngày chấp thuận.

## 1. Bối cảnh

TMC có hai nhà máy, dùng QR để kiểm soát ra vào và ghi chấm công. Hệ thống cần tích hợp turnstile và HR/Payroll, đáp ứng thời gian phản hồi, lưu dữ liệu tin cậy, phân quyền và kiểm toán.

Nhóm có 5 người. Đề chưa yêu cầu từng phần nghiệp vụ phải triển khai độc lập; kết nối tại nhà máy và nhu cầu hoạt động offline còn cần chốt.

## 2. Các phương án

Monolith phân lớp, modular monolith và microservices. So sánh nằm trong [style-and-rationale.md](../architecture/style-and-rationale.md).

## 3. Quyết định đề xuất và lý do

Tổ chức backend theo **modular monolith**, chia mô-đun nghiệp vụ có giao diện rõ. API xử lý yêu cầu online; worker xử lý gửi dữ liệu HR trong cùng codebase. Dùng adapter để tách nghiệp vụ khỏi API nhà cung cấp.

Lựa chọn này thuận tiện chia việc, dùng transaction DB nội bộ và vận hành với nhóm nhỏ. Luồng kiosk không chờ HR.

## 4. Hệ quả

- Thuận lợi: trách nhiệm rõ, ít dịch vụ cần quản lý, dễ thay adapter khi hợp đồng tích hợp tương đương.
- Chi phí: phải giữ ranh giới mô-đun; tài nguyên và DB chung có thể ảnh hưởng nhiều chức năng.
- Giới hạn: vẫn phải xử lý lỗi giữa DB và API ngoài; lựa chọn kiến trúc chưa chứng minh đạt hiệu năng hoặc không mất dữ liệu.

## 5. Khi nào xem xét lại?

Nếu cần vận hành offline, kết nối cổng khác giả định, tải thay đổi lớn hoặc phát sinh nhu cầu triển khai độc lập, nhóm đánh giá lại cấu trúc. Loại DB, chính sách QR và cách xác nhận lượt qua cổng là các lựa chọn cần chốt riêng.

**TV3 cần bổ sung:** trạng thái/ngày chấp thuận và thay đổi theo quyết định thật của nhóm. Nếu thay một quyết định đã chấp thuận, tạo ADR mới và ghi ADR này đã được thay thế, giữ lại lý do cũ.
