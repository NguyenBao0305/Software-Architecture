# Use Case và các luồng xử lý

**Phụ trách: TV4.** Việc cần làm: mô tả người dùng làm gì, hệ thống xử lý thế nào và các trường hợp lỗi; vẽ sơ đồ để giải thích.

Cơ sở: [requirements.md](requirements.md), phiên bản TV1 ngày 19/10/2026. Luồng chính đã đồng bộ quyết định A-01..A-05; TV4 tiếp tục đặc tả chi tiết theo quy tắc này.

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
| UC-10 | Đề nghị, xác minh và phê duyệt điều chỉnh công | Nhân viên, giám sát, HR_Operator, HR_Approver độc lập | FR-06 |
| UC-11 | Nhận quét có điều kiện khi mất WAN và đồng bộ lại | Kiosk, Gate Agent, backend trung tâm; bảo vệ hỗ trợ | FR-07, INT-04 |

Use case là mục tiêu của tác nhân, không phải danh sách màn hình hay endpoint. HR/Payroll và turnstile là hệ thống ngoài; lịch chạy nội bộ là cách kích hoạt UC-08.

## 2. Mẫu đặc tả mỗi use case

Ghi ngắn gọn: **mục tiêu; tác nhân; điều kiện bắt đầu; sự kiện kích hoạt; luồng chính; luồng lỗi; kết quả sau xử lý; yêu cầu liên quan**.

### Ví dụ UC-05: Ra/vào bằng QR

**Điều kiện bắt đầu:** trạm được đăng ký, xác thực được chiều vào/ra, kết nối LAN tới Gate Agent, chính sách/QR còn hạn và DB cục bộ ghi được. **Kích hoạt:** đầu đọc tại cổng đọc QR do nhân viên hiển thị trên điện thoại.

Luồng đề xuất:

1. Kiosk lưu `request_id` trước lần gửi đầu, gửi QR tới Gate Agent của nhà máy.
2. Agent kiểm trạm, chữ ký/thời hạn QR, phiên bản quyền và yêu cầu lặp.
3. Commit `AccessAttempt`, `AttendanceEvent` nguồn `SCAN_ACCEPTED`, audit, `GateCommand` và `SyncOutbox` trong cùng transaction cục bộ. Đây là thời điểm ghi công theo **A-02**.
4. Sau commit, gọi API turnstile trong thời hạn lệnh; lưu trạng thái cổng riêng. Timeout là `UNKNOWN`.
5. Kiosk phản hồi trong 2 giây với trạng thái công/cổng riêng; đã ghi công nhưng cổng lỗi phải báo cần bảo vệ hỗ trợ, giữ ngoại lệ.
6. Agent đồng bộ nền tới trung tâm; worker trung tâm gửi HR. Không phát lại lệnh mở trong luồng đồng bộ lịch sử.

**Kết quả thành công:** sự kiện đã lưu bền vững tại nhà máy. Quét hợp lệ là đại diện nghiệp vụ cho vào/ra theo A-02; không khẳng định người đã qua cổng. Đồng bộ trung tâm có thể chưa hoàn tất.

| Tình huống | Cách xử lý cần mô tả |
| --- | --- |
| QR sai, hết hạn hoặc không có quyền | Từ chối, báo trạng thái; không tự mở cổng |
| Gửi lại cùng yêu cầu | Dùng cùng request_id, trả kết quả đã biết; tránh tạo thêm bản ghi hoặc lặp lệnh đã hoàn tất |
| API cổng timeout | Lưu "chưa rõ kết quả"; chỉ gửi lại khi API hỗ trợ hoặc đã xác định có thể gửi lại an toàn |
| DB cục bộ không commit được trước lệnh mở | Không báo đã ghi, không gửi lệnh mở thông thường; bảo vệ hỗ trợ theo quy trình mục 8 TV1 |
| Mất WAN | Tiếp tục tại Agent nếu QR/chính sách còn hạn, LAN/DB/thời gian hợp lệ; hiển thị offline và đồng bộ sau |
| Đã mở nhưng mất phản hồi | Giữ công đã commit và trạng thái cổng UNKNOWN; tra cứu/hỗ trợ, không mở lại mù quáng |
| Lease hết hạn hoặc LAN/DB cục bộ lỗi | Dừng tự nhận quét; bảo vệ hỗ trợ, không báo đã ghi khi chưa commit |

Thời điểm kiosk phản hồi và thời điểm xác nhận người qua cổng có thể khác nhau. Nhóm cần chốt cách đo yêu cầu 2 giây. Việc gửi HR chạy riêng, không bắt kiosk chờ HR.

### Ví dụ UC-08: Gửi dữ liệu sang HR

**Điều kiện bắt đầu:** có dữ liệu chấm công, mã nhân viên khớp HR và định dạng API đã xác định. **Kích hoạt:** lịch chạy hoặc HR có quyền yêu cầu gửi.

1. Tạo lô gửi kỳ tháng theo giờ Việt Nam, revision và mã lô/checksum ổn định; kiểm tra watermark của các Agent.
2. Tác vụ nền gửi dữ liệu qua API HR/Payroll.
3. Lưu receipt và kết quả từng dòng; phân biệt đã gửi, PROCESSING, PARTIAL và READY. Agent còn thiếu dữ liệu không được chốt đủ kỳ.
4. Theo dõi phần lỗi/chưa nhận, gửi lại an toàn hoặc đối soát khi cần.

**Kết quả cần đạt:** dữ liệu sẵn sàng ở HR để đối soát **trước 12:00 ngày đầu tháng**. Cần mô tả lỗi API, mất phản hồi sau khi HR đã nhận và trường hợp chỉ nhận một phần lô. Chốt lịch gửi/cảnh báo đủ sớm để xử lý trước hạn.

## 3. Sequence mẫu cho phần điều khiển cổng

Ví dụ sau minh họa yêu cầu hợp lệ theo A-02 đã chốt. TV4 bổ sung nhánh từ chối, yêu cầu lặp, hết lease và trạng thái UNKNOWN theo TV1.

```mermaid
sequenceDiagram
    actor Employee as Nhân viên
    participant Kiosk
    participant API as Gate Agent
    participant DB as DB cục bộ
    participant Gate as Turnstile API
    Employee->>Kiosk: Quét QR
    Kiosk->>API: QR, trạm và request_id
    API->>API: Kiểm tra QR, trạm và quyền
    API->>DB: Commit AccessAttempt, AttendanceEvent, audit, GateCommand, outbox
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
    Note over API,DB: Công đã ghi trước lệnh cổng; đồng bộ trung tâm chạy nền
```

## 4. Việc TV4 cần hoàn thiện

- Đặc tả UC-01..UC-11; ưu tiên UC-05, UC-08, UC-10 và UC-11 theo TV1.
- Vẽ Use Case tổng quan với đủ tác nhân và hệ thống ngoài.
- Vẽ Sequence cho quét QR và gửi HR; thể hiện các lỗi chính.
- Vẽ Activity cho một quy trình quan trọng; State Machine cho QR hoặc giao dịch nếu cần giải thích vòng đời.

Xem [hướng dẫn sơ đồ](diagrams/README.md). Tất cả sơ đồ dùng cùng tên thành phần và quy tắc với [thiết kế hệ thống](frontend-backend-database.md).
