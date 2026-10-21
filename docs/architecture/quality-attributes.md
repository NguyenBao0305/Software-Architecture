# Đặc tính kiến trúc và nguyên tắc thiết kế

**Phụ trách: TV3.** Việc cần làm: giải thích hệ thống cần tốt ở những mặt nào, đánh giá bằng cách nào, ghi quyết định và cách áp dụng SOLID.

Cơ sở: [requirements.md](../requirements.md). Đây là tiêu chí và kế hoạch đánh giá; M1 chưa có kết quả kiểm thử để khẳng định đã đạt.

TV1 ngày 19/10/2026 đã chốt A-01..A-05 và bổ sung NFR-05..NFR-09. TV3 dùng đầy đủ bảng NFR/kịch bản AC tại đó để hoàn thiện phần này: đo kiosk qua Agent/DB cục bộ/API cổng; commit công theo SCAN_ACCEPTED; offline với lease còn hạn; QR 24 giờ; HR có receipt/watermark; sáu nhóm vai trò với người duyệt độc lập. Bảng QA dưới đây chưa thay thế toàn bộ tiêu chí TV1.

## 1. Đặc tính quan trọng của TMC

| Mặt cần quan tâm | Vì sao quan trọng? |
| --- | --- |
| Hiệu năng | Nhân viên cần qua cổng kịp thời, kiosk phản hồi trong giới hạn đề |
| Tin cậy và tính đúng dữ liệu | Bản ghi chấm công phục vụ báo cáo/đối soát, cần tránh mất hoặc ghi trùng |
| Phân quyền và kiểm toán | Người dùng chỉ làm/xem việc được cấp quyền; hành động cần truy vết |
| Bảo vệ dữ liệu cá nhân | QR, báo cáo, log và bản sao dữ liệu có thể chứa thông tin nhạy cảm |
| Tích hợp và thời hạn | Dữ liệu phải được HR/Payroll tiếp nhận và sẵn sàng trước hạn |
| Dễ thay đổi | Adapter và mô-đun rõ giúp xử lý yêu cầu mới/API thay đổi; đây là mục tiêu nhóm đề xuất |

## 2. Tiêu chí đánh giá

| Mã | Tình huống | Hệ thống cần làm gì? | Cách đánh giá |
| --- | --- | --- | --- |
| QA-01 | Quét QR giờ đổi ca | Phản hồi đúng tại kiosk | NFR-01: không quá 2 giây với khoảng 800 giao dịch/30 phút/mỗi nhà máy; xác định điểm đầu/cuối đo và xét lượt quét dồn |
| QA-02 | Ghi giao dịch và gửi lại cùng yêu cầu | Ghi bền vững, xử lý yêu cầu lặp | NFR-02: không mất bản ghi trong vận hành bình thường; nhóm đề xuất thêm kiểm tra không ghi trùng cùng request_id |
| QA-03 | Người dùng thao tác trong/ngoài quyền | Cho phép đúng vai trò/phạm vi; ghi nhật ký | NFR-03: kiểm quyền ở backend; kiểm tra việc xem/sửa dữ liệu và dấu vết hành động |
| QA-04 | Hiển thị, truyền hoặc lưu thông tin cá nhân | Bảo vệ thông tin, giới hạn truy cập/lưu giữ | NFR-04: xác định quy định áp dụng; kiểm dữ liệu trong QR, API, DB, log và backup |
| QA-05 | Gửi dữ liệu sang HR | Theo dõi tiếp nhận, lỗi và gửi lại | INT-02: dữ liệu sẵn sàng ở HR trước 12:00 ngày đầu tháng; có bằng chứng phía HR |

Yêu cầu 2 giây áp dụng cho kiosk trong điều kiện đề cho; đo backend riêng hoặc báo p95 chưa tự thay thế yêu cầu đó. Quy tắc ghi nhận sự kiện theo A-02 phải rõ trước khi đánh giá dữ liệu.

### Mẫu kịch bản chất lượng QA-01

Một kịch bản có sáu phần:

| Thành phần | Ví dụ cho TMC |
| --- | --- |
| Nguồn kích thích | Nhân viên |
| Kích thích | Quét QR tại kiosk |
| Môi trường | Giờ đổi ca, tải đề đã cho |
| Đối tượng | Đường xử lý từ kiosk qua mạng/backend/DB và phần API cổng thuộc phép đo |
| Phản hồi | Kiểm tra và trả trạng thái phù hợp |
| Thước đo | Không quá 2 giây theo điểm đo đã thống nhất |

TV3 có thể viết QA-02..QA-05 theo mẫu này khi cần giải thích sâu hơn trong báo cáo.

## 3. Cách thiết kế để hỗ trợ các yêu cầu

- **Tốc độ:** giữ đường xử lý kiosk ngắn; HR chạy bằng tác vụ nền; truy vấn/index và số tác vụ đồng thời cần phù hợp tải.
- **Dữ liệu:** Agent commit lượt quét, công, audit, lệnh cổng và outbox trong transaction cục bộ rồi mới gửi lệnh cổng; dùng khóa duy nhất và mã yêu cầu ổn định. Chỉ báo đã ghi sau commit; giữ trạng thái cổng/đồng bộ riêng.
- **Gửi HR:** lưu công việc trước khi gửi; theo dõi xác nhận, lỗi và gửi lại. Nếu chọn outbox, ghi dữ liệu và việc cần gửi trong cùng transaction DB.
- **Quyền và audit:** kiểm vai trò/phạm vi ở backend; log hoạt động quan trọng với người thực hiện, thời gian, đối tượng và kết quả.
- **Thông tin cá nhân:** hạn chế dữ liệu trong QR/log; bảo vệ đường truyền, DB, backup và khóa truy cập. Nhóm cần chốt thời hạn lưu giữ/quy định áp dụng.

Lỗi timeout từ turnstile/HR có thể xảy ra sau khi phía ngoài đã thực hiện. Cần lưu trạng thái chưa biết, tra cứu/đối soát hoặc dùng cơ chế xử lý lặp của API trước khi gửi lại. Transaction DB và outbox không tự bảo đảm hành động bên ngoài xảy ra đúng một lần.

QR có chữ ký hoặc thời hạn giúp xác thực/giảm rủi ro, nhưng vẫn có thể bị chụp lại để dùng trong thời gian còn hiệu lực. Chính sách QR cần được giải thích cùng các giới hạn.

## 4. Áp dụng SOLID

| Nguyên tắc | Cách áp dụng cho TMC |
| --- | --- |
| **S - Một trách nhiệm chính** | Tách xử lý QR, chấm công và gửi HR theo trách nhiệm |
| **O - Dễ mở rộng phần phù hợp** | Có giao diện adapter để thêm cách tích hợp cổng/HR mà ít sửa phần nghiệp vụ ổn định |
| **L - Thay thế vẫn giữ đúng hành vi** | Adapter thay thế phải giữ cách hiểu kết quả thành công/từ chối/chưa biết; timeout không được biến thành thành công |
| **I - Giao diện vừa đủ dùng** | Tách giao diện đọc chấm công, ghi chấm công, điều khiển cổng và gửi HR |
| **D - Phụ thuộc vào giao diện** | Nghiệp vụ gọi giao diện chung; adapter DB/HTTP thực hiện; nghiệp vụ không gắn trực tiếp SDK nhà cung cấp |

TV3 liên hệ các nguyên tắc này với mô-đun/interface mà TV5 chọn. Bổ sung nguyên tắc phân quyền tối thiểu, tách trách nhiệm và dữ liệu có chủ sở hữu rõ.

## 5. Quyết định và đánh đổi

Ghi lựa chọn kiến trúc trong [ADR-0001](../decision/ADR-0001-architecture-style.md). Các quyết định quan trọng khác có thể ghi thêm ADR khi nhóm đã chọn: cách xác nhận chấm công, chính sách QR, gửi HR, DB hoặc phương án mất mạng.

Giải thích đánh đổi: ghi dữ liệu/kiểm quyền cần thời gian; quản trị/đồng bộ trung tâm phụ thuộc kết nối; gửi HR nền có độ trễ; QR 24 giờ có rủi ro bị chia sẻ. Offline và mục tiêu backup đã được TV1 chọn; mô tả phục hồi và giới hạn theo NFR-05/NFR-08, không coi đó là bảo đảm không mất mọi dữ liệu.

## 6. Việc TV3 cần hoàn thiện

- Chốt cách đo các tiêu chí, đặc biệt phản hồi kiosk và hạn HR.
- Giải thích lựa chọn hỗ trợ chất lượng ra sao và hạn chế còn lại.
- Hoàn thiện ADR theo quyết định thật và áp dụng SOLID cụ thể.
