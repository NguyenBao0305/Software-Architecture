# Use Case và các luồng xử lý

**Phụ trách: TV4.** Việc cần làm: mô tả người dùng làm gì, hệ thống xử lý thế nào và các trường hợp lỗi; vẽ sơ đồ để giải thích.

Cơ sở: [requirements.md](requirements.md). Danh mục và luồng dưới đây là **đề xuất chi tiết** từ các nhóm chức năng của đề.

## 1. Danh mục use case

| Mã | Mục tiêu | Người dùng/hệ thống tham gia | Yêu cầu |
| --- | --- | --- | --- |
| UC-01 | Đăng nhập/xác thực | Người dùng portal | FR-01, NFR-03 |
| UC-02 | Quản lý tài khoản, thông tin nhân viên cần thiết và quyền | HR/quản trị theo quyền được cấp | FR-01, NFR-03 |
| UC-03 | Cấp, xem và thu hồi QR | Nhân viên xem QR; HR/quản trị cấp hoặc thu hồi nếu có quyền | FR-01, NFR-04 |
| UC-04 | Quản lý trạm cổng | Quản trị viên, hệ thống cổng | FR-02, INT-01 |
| UC-05 | Ra/vào bằng QR và ghi chấm công | Nhân viên, kiosk, turnstile; bảo vệ hỗ trợ khi lỗi | FR-03, INT-01 |
| UC-06 | Xem báo cáo chấm công | HR, giám sát, ban điều hành theo phạm vi | FR-04, NFR-03 |
| UC-07 | Xem nhật ký kiểm toán | Người được cấp quyền kiểm toán | FR-04, NFR-03 |
| UC-08 | Gửi dữ liệu chấm công sang HR | HR, lịch chạy tự động, HR/Payroll API | INT-02 |
| UC-09 | Cấu hình và giám sát hệ thống | Quản trị viên; bảo vệ xem trạng thái trạm theo quyền | FR-05 |

Use case là mục tiêu của tác nhân, không phải danh sách màn hình hay endpoint. HR/Payroll và turnstile là hệ thống ngoài; lịch chạy nội bộ là cách kích hoạt UC-08.

## 2. Mẫu đặc tả mỗi use case

Ghi ngắn gọn: **mục tiêu; tác nhân; điều kiện bắt đầu; sự kiện kích hoạt; luồng chính; luồng lỗi; kết quả sau xử lý; yêu cầu liên quan**.

### Ví dụ UC-05: Ra/vào bằng QR

**Điều kiện bắt đầu:** trạm được đăng ký, xác định được chiều vào/ra và có kết nối trong phương án online. **Kích hoạt:** nhân viên quét QR.

Luồng đề xuất:

1. Kiosk đọc QR, tạo mã yêu cầu (`request_id`) và gửi backend.
2. Backend kiểm tra trạm, QR và quyền ra vào.
3. Lưu lượt quét/yêu cầu (`AccessAttempt`) trước khi gửi lệnh mở cổng.
4. Gọi API turnstile và lưu kết quả lệnh.
5. Ghi sự kiện chấm công (`AttendanceEvent`) khi đạt điều kiện đã chọn ở **A-02**.
6. Hiển thị trạng thái phù hợp tại kiosk; dữ liệu chấm công được dùng cho báo cáo và UC-08.

**Kết quả thành công:** yêu cầu và sự kiện được truy vết, dữ liệu đã được ghi theo quy tắc của nhóm. API nhận lệnh mở cổng chưa tự chứng minh nhân viên đã đi qua; A-02 cần giải thích rõ nguồn xác nhận.

| Tình huống | Cách xử lý cần mô tả |
| --- | --- |
| QR sai, hết hạn hoặc không có quyền | Từ chối, báo trạng thái; không tự mở cổng |
| Gửi lại cùng yêu cầu | Dùng cùng request_id, trả kết quả đã biết; tránh tạo thêm bản ghi hoặc lặp lệnh đã hoàn tất |
| API cổng timeout | Lưu "chưa rõ kết quả"; chỉ gửi lại khi API hỗ trợ hoặc đã xác định có thể gửi lại an toàn |
| DB không ghi được trước lệnh mở | Bản cơ sở báo lỗi; xử lý thủ công/offline cần quy trình riêng |
| Mất mạng hoặc đã mở nhưng chưa ghi được kết quả | Giữ dữ liệu đã lưu để xử lý tiếp; không báo chấm công thành công khi chưa xác nhận |

Thời điểm kiosk phản hồi và thời điểm xác nhận người qua cổng có thể khác nhau. Nhóm cần chốt cách đo yêu cầu 2 giây. Việc gửi HR chạy riêng, không bắt kiosk chờ HR.

### Ví dụ UC-08: Gửi dữ liệu sang HR

**Điều kiện bắt đầu:** có dữ liệu chấm công, mã nhân viên khớp HR và định dạng API đã xác định. **Kích hoạt:** lịch chạy hoặc HR có quyền yêu cầu gửi.

1. Tạo lô gửi với kỳ dữ liệu và mã lô ổn định.
2. Tác vụ nền gửi dữ liệu qua API HR/Payroll.
3. Lưu kết quả phía HR; phân biệt đã gửi với HR đã nhận và dữ liệu đã sẵn sàng.
4. Theo dõi phần lỗi/chưa nhận, gửi lại an toàn hoặc đối soát khi cần.

**Kết quả cần đạt:** dữ liệu sẵn sàng ở HR để đối soát **trước 12:00 ngày đầu tháng**. Cần mô tả lỗi API, mất phản hồi sau khi HR đã nhận và trường hợp chỉ nhận một phần lô. Chốt lịch gửi/cảnh báo đủ sớm để xử lý trước hạn.

## 3. Sequence mẫu cho phần điều khiển cổng

Ví dụ sau chỉ minh họa yêu cầu hợp lệ. TV4 bổ sung nhánh QR bị từ chối, yêu cầu lặp và bước ghi chấm công sau khi nhóm chọn A-02.

```mermaid
sequenceDiagram
    actor Employee as Nhân viên
    participant Kiosk
    participant API as Backend
    participant DB as Database
    participant Gate as Turnstile API
    Employee->>Kiosk: Quét QR
    Kiosk->>API: QR, trạm và request_id
    API->>API: Kiểm tra QR, trạm và quyền
    API->>DB: Lưu AccessAttempt
    DB-->>API: Đã lưu
    API->>Gate: Yêu cầu mở cổng
    alt Có kết quả lệnh
        Gate-->>API: Kết quả điều khiển
        API->>DB: Lưu kết quả
        API-->>Kiosk: Trạng thái xử lý
    else Timeout
        API->>DB: Lưu trạng thái chưa rõ
        API-->>Kiosk: Cần hỗ trợ
    end
    Note over API,DB: Ghi AttendanceEvent theo A-02
```

## 4. Việc TV4 cần hoàn thiện

- Đặc tả các use case trong bảng; ưu tiên làm rõ UC-05 và UC-08.
- Vẽ Use Case tổng quan với đủ tác nhân và hệ thống ngoài.
- Vẽ Sequence cho quét QR và gửi HR; thể hiện các lỗi chính.
- Vẽ Activity cho một quy trình quan trọng; State Machine cho QR hoặc giao dịch nếu cần giải thích vòng đời.

Xem [hướng dẫn sơ đồ](diagrams/README.md). Tất cả sơ đồ dùng cùng tên thành phần và quy tắc với [thiết kế hệ thống](frontend-backend-database.md).
