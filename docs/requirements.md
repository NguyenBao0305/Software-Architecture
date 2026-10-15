# Bối cảnh, phạm vi và yêu cầu

**Phụ trách: TV1.** Nguồn: [Đề M1](../SA_CC_hk261_Assignment_M1.pdf), trang 1-3.

**Việc cần làm:** mô tả hệ thống, giữ đúng yêu cầu đề và bổ sung các quy tắc còn thiếu để nhóm thiết kế.

## 1. Mục tiêu và bối cảnh

TMC cần hệ thống dùng QR để nhận diện nhân viên, kiểm soát vào/ra và lập báo cáo chấm công hằng tháng. Mỗi sự kiện vào/ra được ghi thành giao dịch chấm công. Hệ thống cần đáp ứng SOLID và có tài liệu kiến trúc nhiều góc nhìn.

Thông tin theo đề:

- Nhà máy Bình Dương khoảng **800 nhân viên**; Long An khoảng **600 nhân viên**.
- Nhân viên có smartphone truy cập ứng dụng, web hoặc email của công ty để hiển thị QR.
- Cổng có máy quét QR và bộ điều khiển cổng xoay (turnstile).
- HR/Payroll và hệ thống điều khiển turnstile đã có sẵn, cung cấp API để tích hợp.

## 2. Người dùng

Sáu nhóm người dùng được đề nêu; nhu cầu bên dưới là cách phân tích ban đầu:

| Nhóm | Nhu cầu dự kiến |
| --- | --- |
| Nhân viên | Hiển thị QR và ra/vào |
| Giám sát sản xuất | Theo dõi chấm công trong phạm vi phụ trách |
| Nhân sự (HR) | Báo cáo, gửi dữ liệu và đối soát |
| Bảo vệ | Theo dõi trạm cổng và hỗ trợ khi có lỗi |
| Quản trị hệ thống | Quản lý tài khoản, quyền và cấu hình |
| Ban điều hành | Xem báo cáo và giám sát |

Quyền cụ thể của từng nhóm cần được thống nhất, xem [thiết kế phân quyền](frontend-backend-database.md).

## 3. Phạm vi và yêu cầu chức năng

Các nhóm chức năng và tích hợp sau đều có trong đề:

| Mã | Yêu cầu |
| --- | --- |
| FR-01 | Quản lý người dùng và mã QR |
| FR-02 | Quản lý trạm cổng |
| FR-03 | Ghi nhận các sự kiện vào/ra thành giao dịch chấm công |
| FR-04 | Báo cáo, bao gồm báo cáo chấm công tháng, và kiểm toán |
| FR-05 | Quản trị hệ thống |
| INT-01 | Dùng API turnstile hiện có để điều khiển mở/đóng cổng |
| INT-02 | Gửi dữ liệu chấm công qua API HR/Payroll, sẵn sàng để đối soát **trước 12:00 ngày đầu mỗi tháng** |

**Ngoài phạm vi theo đề:** quản lý khách đến thăm và tính lương. Nhóm không cần viết lại HR/Payroll hay hệ thống điều khiển cổng.

Đề mới nêu nhóm chức năng. Các chi tiết như cấp/thu hồi QR, điều kiện ra vào hoặc quyền xuất báo cáo là phần nhóm cần đề xuất. Vận hành offline, chỉnh sửa chấm công và chống quét lại QR chỉ bổ sung khi nhóm chọn và giải thích phạm vi.

## 4. Yêu cầu phi chức năng

| Mã | Yêu cầu theo đề |
| --- | --- |
| NFR-01 | Kiosk phản hồi **không quá 2 giây** với tải khoảng **800 giao dịch/30 phút/mỗi nhà máy** trong giờ đổi ca |
| NFR-02 | Không mất bản ghi chấm công trong vận hành bình thường |
| NFR-03 | Phân quyền theo vai trò (RBAC) và ghi nhật ký kiểm toán đầy đủ |
| NFR-04 | Bảo vệ dữ liệu cá nhân theo các quy định về quyền riêng tư áp dụng |

TV3 cụ thể hóa cách đánh giá các yêu cầu này trong [quality-attributes.md](architecture/quality-attributes.md). Hạn INT-02 là dữ liệu có mặt để đối soát, không phải hoàn tất đối soát trước giờ đó.

## 5. Những điểm nhóm cần chốt

Đề chưa cung cấp các thông tin sau. Ghi lựa chọn/giả định và lý do trong báo cáo.

| Mã | Nội dung cần chốt |
| --- | --- |
| A-01 | Backend đặt ở đâu, có kết nối tới cổng của hai nhà máy không, xử lý mất mạng thế nào? Bản thiết kế mẫu dùng backend trung tâm và hoạt động online |
| A-02 | Khi nào ghi chấm công? Nếu có xác nhận người đã qua cổng thì dùng tín hiệu đó; nếu dùng lượt quét/lệnh mở thành công làm đại diện thì phải nêu rõ đây là quy ước và giới hạn |
| A-03 | Dùng múi giờ nào, kỳ dữ liệu gửi HR và thời điểm gửi/cảnh báo ra sao? Múi giờ Việt Nam là giả định cần xác nhận |
| A-04 | Lấy mã/trạng thái nhân viên từ đâu, dữ liệu và xác nhận tiếp nhận của HR có định dạng gì? |
| A-05 | Mỗi vai trò được làm gì và xem dữ liệu của ai? |

Cần xác định thêm: QR tĩnh hay có hạn; số lượng trạm/chiều vào-ra; điểm bắt đầu/kết thúc đo 2 giây; API cổng có xác nhận lượt qua, tra cứu trạng thái và xử lý lệnh gửi lại không; quy định lưu giữ dữ liệu cá nhân. Nếu chưa có thông tin, ghi rõ giả định.

## 6. Bảng liên kết yêu cầu với thiết kế

| Yêu cầu | Use case | Phần thiết kế chính |
| --- | --- | --- |
| FR-01 | UC-01, UC-02, UC-03 | Người dùng, phân quyền và QR |
| FR-02 | UC-04 | Trạm/cổng và cấu hình |
| FR-03, INT-01 | UC-05 | Kiểm soát ra vào, dữ liệu chấm công, API turnstile |
| FR-04 | UC-06, UC-07 | Báo cáo và nhật ký kiểm toán |
| FR-05 | UC-09 | Quản trị và giám sát |
| INT-02 | UC-08 | Gửi dữ liệu và theo dõi kết quả HR |
| NFR-01..NFR-04 | Các UC liên quan | Hiệu năng, dữ liệu, phân quyền và bảo vệ thông tin |

Danh mục use case nằm trong [use-cases.md](use-cases.md). TV1 cập nhật bảng khi nhóm đổi chức năng hoặc cách thiết kế.

## 7. Việc TV1 cần hoàn thiện

- Điền chi tiết các quy tắc nghiệp vụ mà đề mới nêu khái quát.
- Chốt hoặc ghi rõ giả định ở mục 5.
- Đảm bảo mỗi yêu cầu có use case và phần thiết kế tương ứng.
