# Hướng dẫn các sơ đồ

Đây là danh sách sơ đồ phù hợp để giải thích M1. Nhóm chọn mức chi tiết cần thiết; đề không bắt buộc riêng từng loại UML hoặc mockup.

## 1. Phân công và nơi lưu nội dung

| Sơ đồ | Người làm | Cần thể hiện | Tài liệu liên quan |
| --- | --- | --- | --- |
| Use Case | TV4 | Tác nhân, mục tiêu và ranh giới hệ thống | [use-cases.md](../use-cases.md) |
| Sequence | TV4 | Thứ tự tương tác khi quét QR và gửi HR, có lỗi chính | [use-cases.md](../use-cases.md) |
| Activity | TV4 | Các bước và nhánh xử lý của quy trình quan trọng | [use-cases.md](../use-cases.md) |
| State Machine | TV4 | Vòng đời QR hoặc giao dịch: trạng thái, sự kiện chuyển trạng thái | [use-cases.md](../use-cases.md) |
| Context / Container | TV2 | Hệ thống ngoài, các ứng dụng và giao tiếp | [architecture-views.md](../architecture/architecture-views.md) |
| Component nếu cần | TV2 | Trách nhiệm các phần trong backend | [architecture-views.md](../architecture/architecture-views.md) |
| Deployment | TV2 | Thiết bị/máy chủ, vị trí và kết nối hai nhà máy | [architecture-views.md](../architecture/architecture-views.md) |
| ERD | TV5 | Thực thể, quan hệ và khóa quan trọng | [frontend-backend-database.md](../frontend-backend-database.md) |
| Mockup nếu làm | TV5 | Giao diện QR, kiosk, báo cáo và xuất HR | [frontend-backend-database.md](../frontend-backend-database.md) |

## 2. Cách làm

- Các mẫu Mermaid đang nằm trong file Markdown liên quan. Giữ một nguồn cho mỗi hình, cập nhật hình xuất khi sửa nguồn.
- Nếu dùng draw.io/PlantUML, lưu `.drawio`/`.puml` trong thư mục này, kèm ảnh xuất để chèn báo cáo. PlantUML trong Markdown không mặc định hiển thị thành hình trên GitHub.
- Mỗi hình có tên, phạm vi, chú giải khi cần và đoạn giải thích ngắn. Dùng cùng tên thành phần giữa các tài liệu.
- Use Case nói về mục tiêu; Sequence nói về tương tác; Activity nói về quy trình; State Machine nói về một đối tượng đổi trạng thái. Nêu đúng ký pháp, không mặc định mọi flowchart là UML.

## 3. Nội dung quan trọng cần thể hiện

Quét QR hợp lệ/bị từ chối; gửi lại yêu cầu; API cổng không phản hồi; gửi HR thành công/lỗi. Thời điểm ghi chấm công theo A-02 phải rõ, vì xác nhận lệnh mở cổng chưa tự xác nhận nhân viên đã đi qua.

Nếu vẽ State Machine cho QR có hạn và thu hồi, có thể bắt đầu từ: **Đang hiệu lực → Hết hạn** hoặc **Đang hiệu lực → Bị thu hồi**. Ghi đây là chính sách nhóm đề xuất; QR cấp lại là một credential mới.
