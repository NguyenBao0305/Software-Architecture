# Bối cảnh, phạm vi và yêu cầu

**Phụ trách:** TV1. **Rà soát:** TV3, TV4. **Trạng thái:** Draft - bối cảnh/yêu cầu gốc đã điền; quy tắc chi tiết cần nhóm thống nhất.

**Nguồn:** [Đề M1](../SA_CC_hk261_Assignment_M1.pdf), trang 1-3. Quy ước `ĐỀ`, `ĐỀ XUẤT`, `GIẢ ĐỊNH` được giải thích trong [README](../README.md).

## 1. Mục tiêu

`ĐỀ - trang 1`: thiết kế kiến trúc và triển khai hệ thống chấm công/kiểm soát ra vào bằng QR cho doanh nghiệp sản xuất, tuân thủ SOLID, đáp ứng yêu cầu chức năng/phi chức năng và cung cấp tài liệu nhiều góc nhìn.

M1 thực hiện phân tích yêu cầu và thiết kế. M2 hoàn thiện thiết kế, triển khai và kiểm thử; yêu cầu các giai đoạn sẽ được công bố bổ sung.

## 2. Bối cảnh đã biết

| Nội dung | Thông tin từ đề |
| --- | --- |
| Doanh nghiệp | Công ty Cổ phần Sản xuất TMC |
| Nhà máy | Bình Dương khoảng 800 nhân viên; Long An khoảng 600 nhân viên |
| Nhận diện | QR để nhận diện nhân viên và check-in/check-out |
| Thiết bị | Máy quét QR tại cổng; bộ điều khiển turnstile mở khóa cổng |
| Dữ liệu nghiệp vụ | Mỗi sự kiện vào hoặc ra được ghi thành một giao dịch chấm công |
| Hệ thống ngoài | HR/Payroll hiện có; hệ thống điều khiển turnstile hiện có |
| Kênh hiển thị QR | Nhân viên có smartphone truy cập được ứng dụng di động, web portal hoặc email của công ty |
| Báo cáo | Hỗ trợ báo cáo chấm công hằng tháng |

Các thông tin trên thuộc trang 1. Đề không quy định số kiosk, loại máy quét, công nghệ frontend/backend/database, API cụ thể hay nơi đặt máy chủ.

## 3. Stakeholders và mối quan tâm

Sáu nhóm người dùng thuộc `ĐỀ - trang 1`; mối quan tâm dưới đây là phân tích `ĐỀ XUẤT`.

| Nhóm | Mối quan tâm dự kiến | Góc nhìn hữu ích |
| --- | --- | --- |
| Nhân viên | QR dễ sử dụng, phản hồi ra vào rõ ràng, dữ liệu cá nhân được bảo vệ | Use case, frontend, runtime |
| Giám sát sản xuất | Theo dõi chấm công trong phạm vi phụ trách | Use case, phân quyền, báo cáo |
| Nhân sự | Dữ liệu đủ để báo cáo/đối soát, gửi đúng hạn cho HR/Payroll | Dữ liệu, runtime tích hợp, chất lượng |
| Bảo vệ | Biết kết quả ra vào và lỗi tại trạm, hỗ trợ xử lý sự cố | Runtime, giao diện kiosk, triển khai |
| Quản trị hệ thống | Cấu hình, phân quyền, giám sát và truy vết | Thành phần, bảo mật, triển khai |
| Ban điều hành | Báo cáo và giám sát ở mức được cấp quyền | Báo cáo, bối cảnh, bảo mật |

HR/Payroll và Turnstile Control System là hệ thống ngoài, không phải các mô-đun nhóm cần viết lại. Gate Station/Kiosk là phần tham gia kỹ thuật của luồng quét; vị trí của phần mềm kiosk trong ranh giới phát triển cần được nhóm xác định.

## 4. Phạm vi

### 4.1 Trong phạm vi theo đề

- Quản lý người dùng và QR.
- Quản lý trạm cổng.
- Ghi nhận giao dịch chấm công vào/ra.
- Báo cáo, kiểm toán và quản trị hệ thống.
- Điều khiển cổng qua API turnstile hiện có.
- Gửi dữ liệu chấm công cho HR/Payroll qua API.

### 4.2 Ngoài phạm vi theo đề

`ĐỀ - trang 2`: quản lý khách đến thăm; tính lương. Hệ thống cung cấp dữ liệu chấm công, không xử lý tiền lương.

### 4.3 Phần có thể đề xuất, không tự coi là bắt buộc

Ghi nhận offline khi nhà máy mất mạng, chỉnh sửa giao dịch có phê duyệt, QR thay đổi theo thời gian, thông báo vi phạm, anti-passback, dashboard thời gian thực. Nếu chọn bổ sung, ghi yêu cầu, lý do, tác động và phạm vi thực hiện. Không tự đưa nhận diện khuôn mặt/GPS vào giải pháp.

## 5. Danh mục yêu cầu gốc

### 5.1 Chức năng và tích hợp

| ID | Loại/nguồn | Yêu cầu |
| --- | --- | --- |
| FR-01 | ĐỀ, trang 2 | Quản lý người dùng và QR |
| FR-02 | ĐỀ, trang 2 | Quản lý trạm cổng |
| FR-03 | ĐỀ, trang 1-2 | Ghi nhận mỗi sự kiện vào/ra thành giao dịch chấm công |
| FR-04 | ĐỀ, trang 1-2 | Báo cáo, bao gồm báo cáo chấm công hằng tháng, và kiểm toán |
| FR-05 | ĐỀ, trang 2 | Quản trị hệ thống |
| INT-01 | ĐỀ, trang 1 | Tích hợp API turnstile hiện có để điều khiển mở/đóng cổng |
| INT-02 | ĐỀ, trang 1 | Truyền dữ liệu chấm công cho HR/Payroll qua API; dữ liệu sẵn sàng để đối soát trước 12:00 ngày đầu mỗi tháng |

### 5.2 Phi chức năng

| ID | Nguồn | Yêu cầu và giới hạn cách hiểu |
| --- | --- | --- |
| NFR-01 | ĐỀ, trang 2 | Kiosk phản hồi không quá 2 giây trong tải hiện tại: khoảng 800 giao dịch ra vào/30 phút/mỗi nhà máy tại giờ đổi ca. Điểm bắt đầu/kết thúc đo và phân bố lượt quét còn cần xác định |
| NFR-02 | ĐỀ, trang 2 | Không mất bản ghi chấm công trong vận hành bình thường. Đề chưa định nghĩa đầy đủ "bình thường", RPO/RTO hay vận hành offline |
| NFR-03 | ĐỀ, trang 2 | RBAC với nhật ký kiểm toán đầy đủ. Ma trận quyền và phạm vi dữ liệu chưa được cung cấp |
| NFR-04 | ĐỀ, trang 2 | Bảo vệ dữ liệu cá nhân theo quy định về quyền riêng tư áp dụng. Chưa xác định bộ quy định, thời hạn lưu trữ và quy trình xử lý dữ liệu |

Giới hạn SOLID và mô tả nhiều góc nhìn là yêu cầu thiết kế/tài liệu của bài, không phải chức năng dành cho người dùng.

## 6. Chi tiết hóa yêu cầu - đề xuất để nhóm duyệt

| ID | Xuất phát từ | Nội dung đề xuất | Bằng chứng nghiệm thu dự kiến |
| --- | --- | --- | --- |
| D-01 | FR-01, NFR-03 | Xác thực người dùng và kiểm tra quyền/phạm vi ở backend | Người không có quyền bị từ chối dù gọi API trực tiếp |
| D-02 | FR-01, NFR-04 | Cấp, hiển thị, thu hồi QR; chính sách hết hạn được ghi rõ | QR bị thu hồi/hết hạn không được chấp nhận theo chính sách |
| D-03 | FR-02 | Đăng ký trạm với nhà máy, cổng, cấu hình chiều quét và trạng thái | Trạm có định danh; cấu hình có audit; chiều không lấy tùy ý từ người dùng |
| D-04 | FR-03, INT-01 | Kiểm tra QR và quyền ra vào trước khi yêu cầu mở cổng | Yêu cầu không hợp lệ không tạo lệnh mở cổng tự động |
| D-05 | FR-03, NFR-02 | Có định danh giao dịch ổn định và ghi bền vững; xử lý gửi lại cùng yêu cầu mà không ghi trùng | Hai lần gửi cùng khóa và nội dung tạo tối đa một sự kiện chấm công tương ứng |
| D-06 | INT-02, NFR-02 | Theo dõi lô gửi HR, xác nhận nhận dữ liệu, lỗi và thử lại an toàn | HR có dữ liệu trước hạn; lô lỗi được phát hiện và không bị đánh dấu đã nhận sai |
| D-07 | FR-04, NFR-03 | Báo cáo theo thời gian/nhà máy/phạm vi quyền; lưu audit hoạt động nhạy cảm | Người dùng chỉ truy vấn được dữ liệu thuộc phạm vi được cấp |
| D-08 | FR-03, FR-04 | Giữ giao dịch gốc; nếu cho phép điều chỉnh thì dùng bản điều chỉnh có lý do và audit | Truy vết được dữ liệu gốc và người thực hiện; phần điều chỉnh có thể để ngoài M1 |
| D-09 | FR-05 | Quản lý vai trò, tham số và thông tin giám sát tích hợp | Thay đổi cấu hình có kiểm quyền/audit; lô HR chưa gửi được nhìn thấy |

Đây là yêu cầu dẫn xuất, chưa phải cam kết nghiệp vụ cuối. Mọi điều kiện nghiệm thu chỉ là kế hoạch ở M1, không phải kết quả kiểm thử.

## 7. Thuật ngữ và quy tắc cần thống nhất

| Thuật ngữ | Định nghĩa dùng trong bộ tài liệu |
| --- | --- |
| EmployeeRef | Thông tin nhân viên tối thiểu cần để nhận diện, phân quyền và ánh xạ mã HR; nguồn quản lý nhân viên cần xác nhận |
| QRCredential | Thông tin chứng thực hiển thị qua QR; định dạng và vòng đời là lựa chọn thiết kế |
| GateStation | Trạm xử lý lượt quét, gắn với nhà máy/cổng và chiều ra vào được cấu hình |
| AccessAttempt | Một yêu cầu quét và tiến trình xử lý; có thể bị từ chối, thành công hoặc chưa biết kết quả |
| AttendanceEvent | Một sự kiện chấm công đã được ghi nhận theo A-02; có chiều IN/OUT, thời gian, nhân viên và trạm |
| ExportBatch | Tập dữ liệu chấm công gửi HR, có kỳ báo cáo, phiên bản và kết quả tiếp nhận |
| AuditEntry | Dấu vết hành động/kết quả để kiểm toán; không thay thế dữ liệu chấm công |

`ĐỀ XUẤT`: chiều IN/OUT phải gắn với trạm/thiết bị đã xác thực hoặc nguồn tin cậy khác. Không suy ra chiều chỉ bằng việc luân phiên lần quét của nhân viên nếu chưa có quy tắc nghiệp vụ.

`ĐỀ XUẤT`: một phản hồi "đã mở cổng" không chứng minh nhân viên đã qua cổng. Phải xác định A-02 trước khi hoàn thiện sequence, state machine và mô hình dữ liệu.

## 8. Giả định hiện tại

| ID | Giả định thiết kế | Tác động nếu sai | Trạng thái |
| --- | --- | --- | --- |
| A-01 | Bản cơ sở có backend trung tâm; kiosk và API turnstile có kết nối phục vụ luồng online | Cần phương án edge/offline nếu mạng không đủ tin cậy hoặc API cổng chỉ truy cập trong LAN | Chưa xác nhận |
| A-02 | TODO: chọn nguồn xác nhận sự kiện ra vào. Phương án a: thiết bị có phản hồi xác nhận người đã qua; phương án b: nhóm được chấp thuận dùng lượt quét được chấp nhận/lệnh mở thành công làm đại diện | Ảnh hưởng định nghĩa AttendanceEvent và mức độ đúng của dữ liệu. Phương án b có giới hạn rõ ràng về xác nhận thực tế | Chưa chọn; không mặc định b |
| A-03 | Kỳ báo cáo/hạn HR áp dụng múi giờ Việt Nam; lưu thời điểm tuyệt đối kèm thông tin nguồn | Sai ranh giới tháng hoặc xử lý ca qua đêm nếu HR dùng quy ước khác | Chưa xác nhận |
| A-04 | Dùng mã nhân viên tương thích HR; TMC không thay thế dữ liệu tiền lương/nhân sự hiện có | Phải bổ sung ánh xạ/provisioning nếu nguồn nhân viên hoặc API khác giả định | Chưa xác nhận |
| A-05 | Ma trận vai trò/phạm vi trong tài liệu thiết kế là đề xuất để xác nhận với người dùng | Có thể phải thay đổi quyền và phạm vi báo cáo | Chưa xác nhận |

## 9. Câu hỏi mở

| ID | Câu hỏi | Người chủ trì | Tài liệu bị ảnh hưởng |
| --- | --- | --- | --- |
| Q-01 | Đo 2 giây từ lúc QR đọc xong đến thông báo kiosk hay đến mở khóa cổng? Có cho phép percentile không? | TV1 + TV3 | NFR-01, QA-01, runtime |
| Q-02 | Mỗi nhà máy có bao nhiêu trạm? Phân bố quét dồn trong giờ cao điểm? | TV1 + TV2 | Triển khai và tải |
| Q-03 | API turnstile có status/callback xác nhận lượt qua, query trạng thái lệnh và idempotency key không? Cách đóng cổng? | TV5 + TV4 | A-02, UC-05, INT-01 |
| Q-04 | QR tĩnh hay có hạn/đổi theo thời gian? Điều kiện ra vào theo nhà máy/ca là gì? | TV1 + TV4 | UC-03, UC-05, dữ liệu |
| Q-05 | Mất mạng được phép tiếp tục ra vào không? Phương án bảo vệ hỗ trợ thủ công? | TV2 + TV3 | A-01, NFR-02, triển khai |
| Q-06 | API HR nhận raw event hay tổng hợp? Có nhận lại cùng mã mà không ghi trùng? Có xác nhận và đối soát theo lô? | TV5 + TV1 | UC-08, dữ liệu và HR adapter |
| Q-07 | Ai cung cấp mã/tình trạng nhân viên? Có cần đồng bộ vào hay nhập cấu hình tham chiếu? | TV1 + TV5 | A-04, EmployeeRef |
| Q-08 | Quyền và phạm vi chính xác của từng vai trò? Ai được xem audit? | TV1 + TV3 | NFR-03, A-05 |
| Q-09 | Quy định dữ liệu cá nhân nào áp dụng; thời hạn lưu giữ, backup, xóa/hạn chế truy cập? | TV1 + TV3 | NFR-04 |
| Q-10 | Định nghĩa vận hành bình thường và mục tiêu phục hồi sau sự cố? | TV1 + TV3 | NFR-02, kịch bản lỗi |

Nếu chưa nhận được đáp án, ghi rõ giả định dùng trong báo cáo và giới hạn của giải pháp. Không ghi câu hỏi chưa trả lời thành yêu cầu đã xác nhận.

## 10. Bảng truy vết ban đầu

Đây là bản đồ thiết kế dự kiến. TV1 cập nhật sau mỗi quyết định quan trọng; cột kiểm tra là kế hoạch cho M2.

| Yêu cầu | Use case | Thành phần đề xuất | Tài liệu/kịch bản | Cách kiểm tra dự kiến |
| --- | --- | --- | --- | --- |
| FR-01 | UC-01, UC-02, UC-03 | Identity & Access, QR Credential | frontend-backend-database | Cấp/thu hồi QR, tài khoản/quyền đúng phạm vi |
| FR-02 | UC-04 | Gate Station | frontend-backend-database | Cấu hình gắn đúng trạm/nhà máy/chiều |
| FR-03 | UC-05 | Access Control, Attendance | V-03, QA-02 | Nhận diện đúng và ghi sự kiện theo A-02 |
| FR-04 | UC-06, UC-07 | Reporting, Audit | V-05, QA-03 | Báo cáo và audit theo phạm vi quyền |
| FR-05 | UC-09 | Administration | QA-03 | Cấu hình/giám sát có kiểm quyền |
| INT-01 | UC-05 | Turnstile Adapter | V-03, V-04, QA-06 | Lệnh mở/đóng, timeout và kết quả chưa biết |
| INT-02 | UC-08 | HR Integration, Worker | QA-05, V-03 | Dữ liệu có mặt ở HR trước hạn |
| NFR-01 | UC-05 | Kiosk, API, Access Control | QA-01 | Đo end-to-end trên tải đề cho, thêm phân bố burst |
| NFR-02 | UC-05, UC-08 | Attendance, Database, Worker | QA-02, QA-06 | Kiểm tra commit, gửi lại và các cửa sổ lỗi |
| NFR-03 | UC-01, UC-02, UC-06, UC-07, UC-09 | Identity & Access, Audit | QA-03, V-06 | Gọi API vượt quyền và kiểm tra audit |
| NFR-04 | Các UC xử lý dữ liệu cá nhân | Tất cả thành phần liên quan | QA-04, V-06 | Rà soát dữ liệu QR, API, log, quyền và lưu trữ |

## 11. Hướng dẫn hoàn thiện cho TV1

1. Giữ nguyên yêu cầu gốc và phân biệt đề xuất.
2. Cùng TV4 chốt các quy tắc nghiệp vụ có tác động đến use case.
3. Cùng TV3 chốt các thước đo và câu hỏi về chất lượng.
4. Cập nhật giả định/câu hỏi; không cần tự viết lại thiết kế của TV2/TV5.
5. Khi nghiệm thu tài liệu, dùng bảng truy vết để kiểm tra mọi yêu cầu có nơi được giải quyết.

**Hoàn thành khi:** có phạm vi rõ; đủ nhóm người dùng và tích hợp; mã yêu cầu ổn định; phần đề xuất/giả định được đánh dấu; không có chức năng tính lương/quản lý khách bị đưa vào phạm vi gốc; TV3 và TV4 đã rà soát.
