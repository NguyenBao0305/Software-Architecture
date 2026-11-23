# TV1 - Bối cảnh, phạm vi và yêu cầu hệ thống TMC

**Tài liệu lưu trữ M1:** giữ cơ sở yêu cầu chi tiết của TV1. Thiết kế tích hợp xem [báo cáo Phase 1 của nhóm](../Report_Phase1_KTPM%20%281%29.pdf); các thay đổi cho giai đoạn sau xem [hướng dẫn M2](m2/HUONG-DAN-M2.md).

**Phiên bản:** 1.0 - 19/10/2026. **Phụ trách:** Thành viên 1 (TV1). **Mốc:** M1 - phân tích yêu cầu và thiết kế hệ thống.

## 1. Cơ sở đặc tả và trách nhiệm TV1

Tài liệu đặc tả hệ thống chấm công và kiểm soát ra vào bằng QR cho Công ty Cổ phần Sản xuất TMC. Đây là đầu vào thống nhất cho các phần kiến trúc, use case và thiết kế chi tiết của nhóm; không phải báo cáo xác nhận phần mềm đã triển khai hoặc kiểm thử thành công.

Nguồn bắt buộc là đề Assignment M1, trang 1-3 [S1]. Các nội dung được phân biệt như sau: **[Đề]** là yêu cầu gốc; **[Chốt]** là lựa chọn theo yêu cầu của người đặt bài; **[Bổ sung]** là quy tắc và giả định thiết kế được chọn cho M1. Con số bổ sung không được diễn giải thành yêu cầu của giảng viên hoặc năng lực đã được kiểm chứng của hạ tầng TMC.

TV1 chịu trách nhiệm mô tả bối cảnh, mục tiêu, ranh giới hệ thống, tác nhân, FR/NFR, tích hợp, quy tắc nghiệp vụ và tiêu chí nghiệm thu; giải quyết A-01 đến A-05; quản lý liên kết yêu cầu và bàn giao đầu vào cho TV2-TV5. TV1 không thay thế phần so sánh kiến trúc và các góc nhìn của TV2, kịch bản chất lượng/ADR/SOLID của TV3, đặc tả và sơ đồ hành vi của TV4, hay thiết kế giao diện/API/ERD của TV5.

**M1** hoàn thành phân tích và thiết kế; **M2** tiếp tục hoàn thiện thiết kế, hiện thực và kiểm thử theo tài liệu được công bố ở giai đoạn đó. Bài nộp M1 là báo cáo chi tiết trên LMS. Các thuật ngữ FR, NFR, INT và UC lần lượt chỉ yêu cầu chức năng, phi chức năng, tích hợp và ca sử dụng.

## 2. Bối cảnh, vấn đề và mục tiêu

### 2.1. Bối cảnh nghiệp vụ

**[Đề]** TMC có hai nhà máy: Bình Dương khoảng **800 nhân viên**, Long An khoảng **600 nhân viên**. Công ty cần nhận diện nhân viên bằng QR, kiểm soát vào/ra nơi làm việc và tạo báo cáo chấm công tháng. Mỗi sự kiện vào hoặc ra phải có giao dịch chấm công tương ứng.

Nhân viên có smartphone truy cập ứng dụng, cổng web hoặc email công ty để hiển thị QR. Nhà máy có máy quét QR và bộ điều khiển cổng xoay (turnstile). TMC đã có HR/Payroll và hệ thống điều khiển turnstile, đều cung cấp API. Không xây lại hai hệ thống này.

Vấn đề thiết kế là phối hợp nhận diện, quyền truy cập, ghi dữ liệu và điều khiển cổng trong thời gian ngắn; bảo đảm bản ghi dùng được cho báo cáo và chuyển sang HR đúng hạn, kể cả khi có lỗi gửi lại hoặc mất kết nối. Đề không mô tả quy trình chấm công cũ; tài liệu không giả định TMC đang dùng giấy hoặc một sản phẩm cụ thể.

### 2.2. Mục tiêu và dấu hiệu hoàn thành

| Mã | Mục tiêu | Dấu hiệu đánh giá |
| --- | --- | --- |
| OBJ-01 | Nhận diện và kiểm soát ra/vào đúng quyền | QR và trạm hợp lệ mới được xử lý; kiểm tra nhà máy, trạng thái nhân viên và chiều quét. |
| OBJ-02 | Ghi chấm công đúng quy ước | Mỗi lượt quét được chấp nhận tạo một sự kiện bền vững; gửi lại không sinh bản ghi hoặc lệnh mở trùng. |
| OBJ-03 | Phản hồi kịp giờ đổi ca | Kiosk phản hồi không quá 2 giây với tải đề cho ở từng nhà máy; kiểm thử cả hai nhà máy đồng thời. |
| OBJ-04 | Bàn giao dữ liệu phục vụ HR | Dữ liệu tháng trước được HR tiếp nhận và sẵn sàng đối soát trước 12:00 ngày đầu tháng kế tiếp. |
| OBJ-05 | Quản trị và truy vết có kiểm soát | Đủ sáu nhóm tác nhân, quyền theo phạm vi dữ liệu và nhật ký hoạt động quan trọng. |
| OBJ-06 | Tạo đầu vào thiết kế có thể hiện thực | Yêu cầu có mã, quy tắc lỗi và tiêu chí đánh giá; nhóm thiết kế theo nhiều góc nhìn và nguyên tắc SOLID. |

### 2.3. Quy mô và giả định triển khai

**[Đề]** Tải cực đại được nêu là khoảng **800 giao dịch/30 phút/mỗi nhà máy**, kể cả nhà máy Long An có khoảng 600 người. Đây là số giao dịch, không phải số người duy nhất; không thay tải Long An thành 600 giao dịch.

**[Bổ sung]** Thiết kế hỗ trợ nhiều trạm trên mỗi nhà máy. Cấu hình nghiệm thu ban đầu có ít nhất một đầu đọc chiều IN và một đầu đọc chiều OUT tại mỗi nơi; mỗi đầu đọc được gán chiều cố định. Số cổng vật lý thực tế là thông số triển khai, không phải con số do đề cung cấp. Mỗi trạm có định danh thiết bị riêng; không lấy chiều hoặc nhà máy từ dữ liệu do nhân viên tự khai.

Tải trung bình trong cửa sổ đề là 800/1.800, xấp xỉ 0,444 giao dịch/giây/nhà máy. Con số này không chứng minh hệ thống chịu được lượt quét dồn và không xác định năng suất cơ khí của cổng xoay.

## 3. Phạm vi, tác nhân và ranh giới hệ thống

### 3.1. Phạm vi trong hệ thống

- **[Đề]** Quản lý người dùng và QR; quản lý trạm cổng; ghi sự kiện chấm công; báo cáo và kiểm toán; quản trị hệ thống.
- **[Đề]** Tích hợp API mở/đóng turnstile và API gửi dữ liệu chấm công sang HR/Payroll.
- **[Bổ sung]** Portal web responsive cho nhân viên và quản lý; kiosk tiếp nhận dữ liệu đầu đọc. Portal là kênh nhóm xây dựng, không bắt buộc đồng thời phát triển ứng dụng di động và tích hợp email.
- **[Bổ sung]** Gate Agent tại từng nhà máy, lưu trữ cục bộ, bản quyền truy cập có hạn, đồng bộ sau mất kết nối, theo dõi lỗi và đối soát giao dịch.
- **[Bổ sung]** Xem lịch sử cá nhân, yêu cầu điều chỉnh công, phê duyệt độc lập và gửi phiên bản điều chỉnh sang HR.

### 3.2. Ngoài phạm vi

**[Đề]** Không quản lý khách đến thăm và không tính lương. Hệ thống chỉ cung cấp dữ liệu chấm công; không tính thu nhập, thuế, thưởng/phạt hoặc thay thế phần mềm HR/Payroll.

**[Bổ sung]** Chưa quản lý nghỉ phép, xếp ca, tính tăng ca và quy đổi ngày công trả lương; chưa dùng sinh trắc học, GPS, nhận diện khuôn mặt hoặc chứng minh người thật bằng QR. Không thay bộ điều khiển cơ khí và hệ thống thoát hiểm. Không bảo đảm tự động mở cổng khi mọi kết nối, nguồn điện hoặc bộ nhớ đều hỏng.

### 3.3. Sáu nhóm tác nhân theo đề

| Tác nhân | Mục tiêu chính | Phạm vi mặc định |
| --- | --- | --- |
| Nhân viên | Hiển thị QR; xem sự kiện của mình; đề nghị sửa sai | Dữ liệu cá nhân của chính mình. |
| Giám sát sản xuất | Theo dõi nhóm, phát hiện thiếu IN/OUT và xác minh đề nghị | Nhóm hoặc bộ phận được giao tại nhà máy. |
| Nhân sự (HR) | Quản lý dữ liệu tham chiếu, đối soát, báo cáo, xử lý điều chỉnh và gửi HR | Các nhà máy/bộ phận được cấp; tách người đề nghị và người duyệt. |
| Bảo vệ | Theo dõi cổng, hỗ trợ người bị từ chối, ghi nhận sự cố | Trạm và nhà máy được giao; chỉ thông tin nhận diện tối thiểu. |
| Quản trị hệ thống | Tài khoản, quyền, thiết bị, cấu hình, cảnh báo và phục hồi | Phạm vi quản trị được cấp; không mặc nhiên được sửa chấm công. |
| Ban điều hành | Báo cáo tổng hợp và giám sát | Tổng hợp hai nhà máy; xem cá nhân cần quyền bổ sung. |

HR/Payroll và turnstile là **hệ thống ngoài**. Kiosk, Gate Agent và worker có danh tính kỹ thuật riêng, không phải nhóm người dùng thứ bảy. Một người có thể có nhiều vai trò nhưng vẫn bị ràng buộc bởi phạm vi, thời hạn cấp quyền và quy tắc không tự duyệt.

## 4. Mô tả hệ thống và các quyết định đã chốt

### 4.1. A-01 - Backend kết nối cổng và phương án triển khai

**[Chốt]** Backend phải kết nối được cổng tại cả hai nhà máy để phối hợp kiểm soát ra/vào. Phương án được chọn là **backend trung tâm kết hợp Gate Agent tại mỗi nhà máy**. Backend trung tâm quản lý tài khoản, QR, chính sách, báo cáo, dữ liệu hợp nhất và tích hợp HR; Gate Agent là thành phần backend tại biên, trực tiếp gọi API turnstile trong LAN nhà máy.

Kiosk gửi lượt quét tới Gate Agent của nhà máy. Agent kiểm tra chính sách đã đồng bộ, ghi dữ liệu cục bộ và yêu cầu cổng mở đúng một lượt. Agent chủ động mở kênh HTTPS xác thực hai chiều qua mạng riêng/VPN tới trung tâm để lấy chính sách và đẩy sự kiện. Không công khai API điều khiển cổng ra Internet. Quyền điều khiển cổng thông thường chỉ thuộc Agent được gán cho nhà máy đó.

<!-- CONTEXT_DIAGRAM -->

| Phương án | Lợi ích | Đánh đổi và quyết định |
| --- | --- | --- |
| Backend trung tâm gọi trực tiếp API cổng qua VPN | Ít phần mềm tại nhà máy; quyền cập nhật tập trung | Phụ thuộc WAN trên từng lượt quét; mất trung tâm ảnh hưởng cả hai nhà máy. Không chọn cho luồng quét chính. |
| Backend trung tâm và Gate Agent tại nhà máy | Luồng quét chạy trong LAN; lưu được dữ liệu khi WAN lỗi; tiếp tục dùng API cổng có sẵn | Thêm lưu trữ, đồng bộ, khóa thiết bị và rủi ro quyền cũ khi offline. Chọn, với giới hạn tại mục 8. |
| Hai backend nghiệp vụ độc lập hoàn toàn | Mỗi nhà máy có thể hoạt động riêng | Nhân đôi quản trị, hợp nhất quyền và báo cáo phức tạp; vượt nhu cầu hiện tại. Không chọn. |

Đây là quyết định về kết nối và vị trí xử lý. Backend trung tâm vẫn có thể tổ chức thành modular monolith với adapter HR/turnstile; không bắt buộc tách mỗi mô-đun thành microservice. TV2 trình bày so sánh kiểu kiến trúc đầy đủ; TV3 ghi quyết định trong ADR. Việc xử lý tại biên tham khảo cách hệ thống access control thương mại duy trì vận hành khi mạng lỗi [S2]; Gate Agent cụ thể là đề xuất của nhóm, không phải tính năng được xác nhận của cổng TMC.

### 4.2. A-02 - Thời điểm chấm công và ý nghĩa quét thành công

**[Chốt]** Nhân viên **hiển thị QR trên điện thoại để máy quét tại cổng đọc**. Không đổi thành điện thoại quét QR dán tại cổng.

Một lượt được coi là **quét thành công** khi: đọc được QR; xác minh chữ ký, thời hạn, trạng thái nhân viên/quyền; xác thực trạm; loại yêu cầu lặp; và **commit bền vững sự kiện chấm công tại Gate Agent**. Chỉ đọc được hình QR chưa đủ điều kiện báo thành công. Bản ghi được tạo tại thời điểm này, không chờ cảm biến xác nhận người đã đi qua cổng.

Trong một giao dịch cục bộ, Agent lưu AccessAttempt hợp lệ, AttendanceEvent, nhật ký và công việc đồng bộ/lệnh cổng. Sau commit mới gửi lệnh mở. AttendanceEvent ghi nguồn SCAN_ACCEPTED. Dữ liệu đã ghi cục bộ nhưng chưa đến trung tâm vẫn là sự kiện đã ghi, với trạng thái đồng bộ PENDING.

**Chấm công và mở cổng là hai trạng thái riêng.** Kiosk chỉ hiển thị cho phép qua khi API cổng xác nhận thực hiện lệnh theo hợp đồng; nếu cổng lỗi hoặc chưa rõ kết quả thì hiển thị “Đã ghi chấm công - cần bảo vệ hỗ trợ cổng”. Bản ghi gốc không bị xóa khi cổng lỗi; được gắn ngoại lệ để HR đối soát. Chấp nhận lệnh mở, trạng thái cổng và cảm biến người qua (nếu API có) được lưu bổ sung, không tạo thêm công.

Quy ước này dùng lượt quét được chấp nhận làm đại diện cho vào/ra. Nó không chứng minh nhân viên đã đi qua, không đo chắc chắn thời gian hiện diện và không loại bỏ việc chia sẻ ảnh QR. Báo cáo và dữ liệu gửi HR phải giữ nguồn xác nhận cùng ngoại lệ cổng.

### 4.3. A-03 - Thời gian, kỳ báo cáo và lịch gửi HR

**[Chốt]** Dùng múi giờ **Asia/Ho_Chi_Minh (UTC+07:00)** cho nghiệp vụ Việt Nam. Lưu thời điểm chuẩn theo UTC có offset; hiển thị và xác định tháng theo múi giờ trên. Giữ riêng thời điểm quét do Agent xác lập, thời điểm ghi cục bộ, thời điểm trung tâm nhận và thời điểm HR nhận. Không dùng giờ người dùng tự chỉnh trên điện thoại làm giờ chấm công.

Kỳ tháng M là khoảng từ 00:00 ngày đầu M (bao gồm) đến 00:00 ngày đầu M+1 (không bao gồm) theo giờ Việt Nam. Ví dụ, kỳ 09/2026 chứa sự kiện từ 01/09/2026 00:00 đến trước 01/10/2026 00:00; phải sẵn sàng tại HR **trước 01/10/2026 12:00**. Sự kiện đúng 00:00 ngày 01/10 thuộc kỳ tháng 10. Lượt OUT sau nửa đêm giữ ngày thực tế; không tự chuyển về ngày IN để tính lương.

Gửi tăng dần mỗi giờ. Ngày đầu tháng: 00:30 tạo lô kỳ tháng trước; đến 09:00 phải có cảnh báo nếu thiếu tiếp nhận hoặc còn Agent chưa xác nhận đủ dữ liệu; 10:30 nâng mức cảnh báo; mục tiêu nội bộ 11:30 hoàn tất tiếp nhận và đủ dữ liệu; 11:45 kiểm tra cuối. Hạn bắt buộc vẫn là **trước 12:00**, không phải đúng 12:00 và không phải HR hoàn tất đối soát trước giờ đó.

### 4.4. A-04 - Nguồn nhân viên và hợp đồng HR

**[Bổ sung, đã chốt cho thiết kế]** HR/Payroll là nguồn chuẩn của mã nhân viên bất biến, trạng thái làm việc, ngày hiệu lực, bộ phận và nhà máy chủ quản. TMC chỉ lưu bản tham chiếu tối thiểu, tài khoản ứng dụng, quyền ra/vào do HR có quyền quản lý và QR; không sửa ngược hồ sơ nhân sự gốc. Chuyển nhà máy không tạo mã nhân viên mới; không tái sử dụng mã của người đã nghỉ.

Đồng bộ thay đổi từ HR mỗi **5 phút**, đồng bộ đầy đủ lúc **00:15 hằng ngày**, lưu phiên bản và mốc cập nhật. Khi lỗi, giữ bản tốt gần nhất và cảnh báo; không biến danh sách rỗng hoặc lỗi API thành lệnh xóa toàn bộ. Mã không xác định hoặc nhân viên không hoạt động bị từ chối. Dữ liệu có hiệu lực tương lai chỉ áp dụng đúng thời điểm hiệu lực.

Hợp đồng logic được chốt tại mục 9. Đề chỉ xác nhận có API, không cung cấp endpoint hay schema thực tế; schema của báo cáo là **hợp đồng đề xuất cho adapter và mô phỏng M2**, không khẳng định HR hiện hữu đã hỗ trợ. Nếu API thật khác, adapter chuyển đổi nhưng phải giữ nguyên nhận diện nhân viên, chống trùng, phiên bản, xác nhận tiếp nhận và khả năng kiểm tra tính đầy đủ.

### 4.5. A-05 - Vai trò, hành động và phạm vi dữ liệu

**[Bổ sung, đã chốt cho thiết kế]** Áp dụng RBAC kết hợp phạm vi cá nhân/nhóm/nhà máy/toàn công ty. Mặc định từ chối; backend kiểm quyền trên mọi API và truy vấn, kể cả tải file. Phạm vi được suy ra từ danh tính và phân công có hiệu lực; không tin factory_id hoặc employee_id do client tự gửi.

Ma trận tại mục 7 là quy tắc thống nhất. Sáu nhóm tác nhân của đề được giữ đầy đủ. Trong nhóm HR, tách quyền HR_Operator và HR_Approver để thực hiện nguyên tắc bốn mắt; đây là hai tập quyền nghiệp vụ, không thêm tác nhân bắt buộc mới.

## 5. Yêu cầu chức năng

FR-01 đến FR-05 giữ nguyên năm nhóm chức năng của đề. Các mã con cụ thể hóa cách nghiệm thu; FR-06 và FR-07 là phần bổ sung đã chọn. Mức ưu tiên của tất cả yêu cầu trong bảng là **bắt buộc trong phạm vi thiết kế M1**; khả năng đã hiện thực chỉ được đánh giá ở M2.

### 5.1. Người dùng và QR - FR-01 [Đề]

| Mã | Đặc tả cần đạt | Điều kiện chấp nhận chính |
| --- | --- | --- |
| FR-01.1 | Đăng nhập, đăng xuất, khóa tài khoản; liên kết tài khoản với employee_id của HR | Tài khoản bị khóa không đăng nhập; quyền được kiểm tra tại backend; không cho tự đăng ký thành HR/admin. |
| FR-01.2 | Đồng bộ tham chiếu nhân viên và trạng thái có hiệu lực; HR quản lý quyền ra/vào | Nhân viên nghỉ việc hoặc không thuộc quyền nhà máy bị từ chối theo phiên bản chính sách đang có hiệu lực. |
| FR-01.3 | Cấp, hiển thị, làm mới và thu hồi QR có chữ ký; mỗi nhân viên có một credential đang hoạt động | Nhân viên chỉ lấy QR của mình; cấp lại thu hồi credential cũ; không lộ họ tên, lương hoặc mật khẩu trong QR. |
| FR-01.4 | Cho nhân viên xem sự kiện và trạng thái xử lý của chính mình | Không đọc được dữ liệu người khác bằng thay mã URL; phân biệt đã ghi tại nhà máy và đã đồng bộ trung tâm. |

### 5.2. Trạm cổng - FR-02 [Đề]

| Mã | Đặc tả cần đạt | Điều kiện chấp nhận chính |
| --- | --- | --- |
| FR-02.1 | Đăng ký trạm, gán nhà máy, chiều IN/OUT, controller và Agent sở hữu | Trạm chưa đăng ký, bị khóa hoặc sai danh tính không được gửi lệnh điều khiển. |
| FR-02.2 | Theo dõi heartbeat, lỗi cổng, thời điểm đồng bộ, độ đầy lưu trữ và tuổi chính sách | Bảo vệ thấy trạng thái trạm được giao; admin nhận cảnh báo, lịch sử thay đổi có audit. |
| FR-02.3 | Bật/tắt trạm và thay cấu hình có kiểm soát | Chỉ quyền quản trị phù hợp; đổi chiều khi trạm đã dừng nhận quét và hết lệnh cổng chưa giải quyết. |

### 5.3. Ghi chấm công và kiểm soát ra/vào - FR-03 [Đề]

| Mã | Đặc tả cần đạt | Điều kiện chấp nhận chính |
| --- | --- | --- |
| FR-03.1 | Nhận QR từ đầu đọc, xác thực và lưu quyết định cho từng lượt quét | QR lỗi/hết hạn/thu hồi hoặc sai quyền bị từ chối, có mã lý do, không tạo AttendanceEvent. |
| FR-03.2 | Ghi đúng một sự kiện IN/OUT sau quét thành công theo A-02 | Commit sự kiện và công việc gửi/lệnh cổng cùng transaction; không báo đã ghi khi transaction thất bại. |
| FR-03.3 | Phối hợp API mở/đóng cổng và lưu riêng trạng thái lệnh | Chỉ mở sau commit; timeout là UNKNOWN, không suy ra thành công; không tự mở lại lệnh quá hạn. |
| FR-03.4 | Xử lý gửi lại, quét lặp và yêu cầu đồng thời | Cùng request_id và nội dung trả kết quả cũ; cùng mã khác nội dung bị từ chối; khóa duy nhất ngăn đua ghi trùng. |
| FR-03.5 | Gắn ngoại lệ dữ liệu: cổng lỗi, mất IN/OUT, lặp chiều, thời gian hoặc đồng bộ bất thường | Không tự bịa lượt quét còn thiếu và không xóa sự kiện gốc để làm đẹp báo cáo. |

### 5.4. Báo cáo và kiểm toán - FR-04 [Đề]

| Mã | Đặc tả cần đạt | Điều kiện chấp nhận chính |
| --- | --- | --- |
| FR-04.1 | Báo cáo tháng, tra cứu theo ngày/nhân viên/nhóm/nhà máy và lọc ngoại lệ | Tháng tính theo giờ Việt Nam; kết quả gồm sự kiện, trạng thái cổng, trạng thái dữ liệu và mốc cập nhật. |
| FR-04.2 | Xuất CSV có kiểm soát; xem tổng hợp theo phạm vi | File chứa đúng tập dữ liệu được cấp; audit việc xuất; bảo vệ ô CSV khỏi bị diễn giải thành công thức. |
| FR-04.3 | Tra cứu audit: đăng nhập, đổi quyền/QR/cấu hình, lượt quét, điều khiển, điều chỉnh và tích hợp | Có người/thiết bị, hành động, đối tượng, thời gian, kết quả, lý do và correlation_id; không ghi nguyên token/bí mật. |
| FR-04.4 | Hiển thị độ đầy đủ báo cáo và bằng chứng HR tiếp nhận | Agent thiếu dữ liệu hoặc lô bị từ chối phải hiện PARTIAL; không gắn COMPLETE chỉ vì HTTP trả 200. |

### 5.5. Quản trị - FR-05 [Đề]

| Mã | Đặc tả cần đạt | Điều kiện chấp nhận chính |
| --- | --- | --- |
| FR-05.1 | Quản lý vai trò, phạm vi, thời hạn cấp quyền, tài khoản và danh tính thiết bị | Mặc định không quyền; cấp quyền đặc quyền phải có phê duyệt nghiệp vụ; không tự tăng quyền để tự duyệt công. |
| FR-05.2 | Quản lý khóa, tham số, lịch gửi, cảnh báo, backup và phục hồi | Bí mật được bảo vệ; thay đổi có phiên bản/audit; giảm quyền không cần sửa mã ứng dụng. |

### 5.6. Chức năng bổ sung đã chọn

| Mã | Đặc tả cần đạt | Điều kiện chấp nhận chính |
| --- | --- | --- |
| FR-06 | Đề nghị, xác minh và phê duyệt điều chỉnh chấm công | Nhân viên/HR_Operator lập đề nghị; giám sát xác minh; HR_Approver khác người đề nghị/người hưởng lợi mới duyệt. Lưu bản gốc và phiên bản điều chỉnh; tháng đã gửi HR phải có lô bổ sung. |
| FR-07 | Tiếp tục nhận quét khi mất WAN có điều kiện và đồng bộ bền vững | Chỉ dùng chính sách còn hạn; commit tại Agent; gửi lại cùng event_id; không phát lại lệnh mở trong quá trình đồng bộ lịch sử. |

## 6. Yêu cầu phi chức năng và cách đánh giá

NFR-01 đến NFR-04 là yêu cầu gốc. Các tiêu chí chi tiết và NFR-05 đến NFR-09 là bổ sung của nhóm; đây là mục tiêu thiết kế, chưa phải kết quả đo.

| Mã | Yêu cầu và ngưỡng | Cách kiểm chứng dự kiến tại M2 |
| --- | --- | --- |
| NFR-01 [Đề] | Kiosk phản hồi không quá 2 giây với khoảng 800 giao dịch/30 phút/mỗi nhà máy | Đo từ khi phần mềm kiosk nhận đủ dữ liệu QR từ đầu đọc đến khi hiển thị kết quả quyết định và trạng thái chấm công/cổng. Bao gồm mạng LAN, Agent, commit DB và chờ API cổng trong hạn; không gồm thời gian giơ điện thoại và cơ khí người qua cổng. Kiểm cả hai nhà máy đồng thời, lượt hợp lệ/từ chối và offline hợp lệ. |
| NFR-02 [Đề] | Không mất bản ghi chấm công trong vận hành bình thường | Mọi lượt đã báo ghi thành công tồn tại bền vững tại Agent hoặc trung tâm; đối chiếu event_id và số lượng sau đồng bộ. Thêm thử khởi động lại tiến trình, mất phản hồi và mất WAN; không đồng nhất với bảo đảm không mất khi ổ đĩa bị phá hủy. |
| NFR-03 [Đề] | RBAC và audit đầy đủ | Kiểm quyền dương/âm cho sáu vai trò, từng phạm vi, API và file xuất; kiểm đủ dấu vết các hành động FR-04.3. Tài khoản nghiệp vụ không sửa/xóa audit. |
| NFR-04 [Đề] | Bảo vệ dữ liệu cá nhân theo quy định áp dụng | Tối thiểu hóa dữ liệu; mã hóa truyền/lưu và backup; giới hạn mục đích, truy cập và lưu giữ; có xử lý yêu cầu dữ liệu và audit. Khi triển khai tại Việt Nam, đối chiếu Luật 91/2025/QH15 và văn bản hướng dẫn hiện hành [S6], [S7]; không tuyên bố đạt tuân thủ chỉ dựa trên thiết kế M1. |
| NFR-05 [Bổ sung] | Chịu mất WAN bằng chính sách tối đa 4 giờ còn hiệu lực; hàng đợi tối thiểu 50.000 sự kiện/nhà máy | Ngắt WAN, khởi động lại Agent, tiếp tục quét trong hạn; đến hết hạn dừng tự cấp quyền. Dung lượng là giới hạn chứa dữ liệu, không kéo dài thời hạn cấp quyền offline. |
| NFR-06 [Bổ sung] | Đồng bộ lặp an toàn và truy vết tích hợp | Gửi cùng sự kiện/lô nhiều lần hoặc mất phản hồi sau commit phải giữ một tác động nghiệp vụ. Sự kiện mới tới trung tâm trong 60 giây ở điều kiện mạng bình thường; backlog 800 sự kiện đồng bộ trong 5 phút sau phục hồi, trong khi kiosk tiếp tục đáp ứng NFR-01. |
| NFR-07 [Bổ sung] | Tách trách nhiệm và thay được adapter cổng/HR | TV2/TV3/TV5 chỉ rõ mô-đun và giao diện theo SOLID; thay adapter mô phỏng giữ hợp đồng thành công/từ chối/UNKNOWN, không sửa quy tắc chấm công. |
| NFR-08 [Bổ sung] | Phát hiện sự cố và phục hồi có mục tiêu | Heartbeat Agent 30 giây; thiếu 90 giây cảnh báo mất liên lạc. Cảnh báo lưu trữ từ 80%, nghiêm trọng 90%. DB trung tâm backup hằng ngày và lưu log phục hồi tối đa cách 5 phút; mục tiêu RPO 5 phút/RTO 4 giờ khi mất DB trung tâm, có diễn tập khôi phục. |
| NFR-09 [Bổ sung] | Thời gian đáng tin cậy, giao diện dễ hiểu | Đồng bộ NTP, sai lệch bình thường không quá 1 giây; sai lệch/độ bất định vượt 5 giây dừng nhận quét tự động. Kiosk dùng tiếng Việt, chữ và biểu tượng cùng màu; phân biệt đã ghi/chưa ghi, cổng mở/lỗi và dữ liệu chưa đồng bộ. |

**Quy tắc đánh giá hiệu năng:** tiêu chí gốc là giới hạn 2 giây, không đổi thành “p95 dưới 2 giây”. Báo cáo min/p95/p99/max và tỷ lệ lỗi; mọi mẫu trong kịch bản tải hợp lệ phải thỏa ngưỡng. Ngoài phân bố đều, bổ sung kịch bản 600 lượt trong 60 giây đầu và 200 lượt trong phần còn lại của 30 phút ở mỗi nhà máy. Tải này là đầu vào phần mềm giả lập qua nhiều trạm, không phải yêu cầu một cổng cơ khí xử lý 10 người/giây. Phản hồi lỗi nhanh không được tính thay cho giao dịch hợp lệ thành công.

**Giới hạn phục hồi:** RPO là cửa sổ dữ liệu có thể mất khi thảm họa, RTO là thời gian phục hồi mục tiêu. Bản ghi tại Agent đã commit phải tồn tại qua khởi động lại/mất điện khi đĩa còn hoạt động; dùng cơ chế flush bền vững, UPS và kiểm chứng thực tế. Hỏng đồng thời đĩa Agent trước khi gửi và mọi bản sao liên quan có thể mất dữ liệu; không có cam kết RPO=0 cho mọi thảm họa. Lưu giữ bản sao trên Agent hỗ trợ nạp lại khi trung tâm phục hồi và lấy lại watermark.

## 7. Quy tắc nghiệp vụ và phân quyền

### 7.1. QR, trạm và chống quét lặp

- **BR-01:** QR có chữ ký bất đối xứng, chứa phiên bản định dạng, credential_id, tham chiếu nhân viên giả danh, issuer, issued_at, expires_at và key_id. Không chứa dữ liệu lương, mật khẩu hoặc nguyên hồ sơ nhân viên. Khóa ký ở trung tâm; Agent chỉ giữ khóa công khai và danh sách thu hồi.
- **BR-02:** QR có hiệu lực tối đa **24 giờ từ lúc cấp**; portal cấp mới khi mã hết hạn hoặc gần hết hạn, đồng thời thu hồi mã cũ. Nhân viên lưu được QR để hiển thị khi điện thoại mất Internet. Chỉ cho xem/cấp mã của mình sau xác thực; mất điện thoại hoặc lộ mã phải thu hồi và cấp lại. Không cấp credential mới trong chế độ mất kết nối trung tâm.
- **BR-03:** QR 24 giờ được chọn để còn dùng được khi WAN/điện thoại mất mạng; đây là đánh đổi so với QR động rất ngắn hạn. Chữ ký ngăn sửa nội dung, không ngăn chụp ảnh/chia sẻ QR còn hạn. Bảo vệ có thể đối chiếu thẻ nhân viên theo quy trình hiện hữu; không bổ sung sinh trắc học. Không tuyên bố chống chấm công hộ tuyệt đối.
- **BR-04:** Tất cả lượt quét của một nhà máy đi qua một Agent ghi chủ động để kiểm tra lặp trong cùng phạm vi. Hai lượt liên tiếp của cùng nhân viên, cùng nhà máy và cùng chiều trong **10 giây**, không có lượt chiều ngược lại xen giữa, được trả về sự kiện trước, không tạo công hoặc lệnh mở mới. Lượt OUT rồi IN hợp lệ vẫn được ghi theo chiều; lặp chiều sau 10 giây được ghi và gắn ngoại lệ, không tự suy đoán chiều còn thiếu. Nếu lệnh cổng trước còn UNKNOWN thì giữ yêu cầu mới ở trạng thái cần hỗ trợ, không tự tạo thêm lệnh mở cho cùng người/trạm đến khi xác minh xong. Không dùng chống đi lặp cứng xuyên hai nhà máy khi WAN lỗi.
- **BR-05:** request_id được kiosk tạo và lưu trước lần gửi đầu; gửi lại do timeout phải giữ cùng mã. Agent đặt khóa duy nhất theo station_id và request_id, kiểm tra hash nội dung và xử lý tuần tự theo nhân viên để nhận biết lượt đổi chiều xen giữa. Khác mã nhưng trùng nghiệp vụ trong cửa sổ BR-04 cũng không tạo thêm sự kiện.
- **BR-06:** Kiosk không cung cấp bí mật API cổng cho điện thoại. Chiều IN/OUT lấy từ cấu hình trạm đã xác thực; trạm bị khóa hoặc sai nhà máy bị từ chối. Khi QR hết hạn, thiếu chính sách hoặc DB lỗi, không tạo công tự động và không gửi lệnh mở thông thường.

### 7.2. Chấm công, báo cáo và điều chỉnh

- **BR-07:** Mỗi AttendanceEvent tự động có event_id duy nhất, employee_id, factory_id, station_id, direction, thời điểm UTC, nguồn SCAN_ACCEPTED, request_id, local_seq, phiên bản quyền, chế độ online/offline và trạng thái cổng/đồng bộ. Quyết định từ chối vẫn được lưu ở AccessAttempt nhưng không trở thành công.
- **BR-08:** Sự kiện gốc bất biến. Trạng thái kỹ thuật cổng/đồng bộ được cập nhật có lịch sử; nội dung nghiệp vụ sai được sửa bằng AttendanceAdjustment tham chiếu bản gốc. Điều chỉnh thủ công có nguồn MANUAL_APPROVED, lý do, bằng chứng, người đề nghị/người duyệt và thời điểm; không giả là lượt quét thật.
- **BR-09:** Không tự ghép IN/OUT thiếu thành giờ làm được trả lương. Báo cáo tháng thể hiện danh sách vào/ra, tổng lượt, IN đầu/OUT cuối theo ngày và các ngoại lệ; giá trị đầu/cuối không tự trở thành tổng giờ công. Những sự kiện lặp chiều, không có cặp hoặc cổng lỗi phải hiện rõ để HR đối soát.
- **BR-10:** Dữ liệu đồng bộ trễ giữ thời điểm quét gốc để xác định kỳ; không dùng thời điểm trung tâm nhận để chuyển sang tháng mới. Kỳ đã gửi không được sửa lén; tạo phiên bản/lô bổ sung liên kết kỳ cũ và audit lý do.
- **BR-11:** Đề nghị điều chỉnh có thể mở trong 7 ngày từ sự kiện; ngoài thời hạn vẫn cho HR lập hồ sơ ngoại lệ có lý do và phê duyệt độc lập. Không tự từ chối quyền yêu cầu xử lý sai sót chỉ vì kỳ đã gửi. Chỉ bản duyệt mới ảnh hưởng dữ liệu đối soát.
- **BR-12:** Chỉ đánh dấu báo cáo/lô tháng COMPLETE khi mọi Agent có phạm vi dữ liệu kỳ đó đã đồng bộ đủ và HR xác nhận toàn bộ bản ghi hợp lệ sẵn sàng. Agent mất liên lạc không được hiểu là “không có giao dịch”.

### 7.3. Ma trận quyền A-05 đã chốt

Mọi vai trò khi thao tác như nhân viên vẫn chỉ xem QR và lịch sử của bản thân. Quyền quản lý trong bảng là quyền bổ sung; xuất dữ liệu có cùng phạm vi với xem dữ liệu và luôn có audit.

| Vai trò | Được thực hiện | Phạm vi và giới hạn |
| --- | --- | --- |
| Nhân viên | Xem QR/lịch sử; gửi và theo dõi đề nghị điều chỉnh | Chỉ bản thân; không đổi giờ, tự duyệt, cấp QR người khác hoặc mở cổng từ portal. |
| Giám sát sản xuất | Xem báo cáo chi tiết nhóm; xác minh đề nghị; xuất nhóm nếu được cấp quyền xuất | Chỉ nhóm/nhà máy đang phụ trách; không trực tiếp sửa bản gốc hoặc phê duyệt cuối thay HR. |
| HR_Operator | Xem/xuất dữ liệu được giao; quản lý quyền ra/vào; thu hồi/cấp lại QR; tạo đề nghị điều chỉnh và lô gửi | Không sửa hồ sơ HR gốc tại TMC, tự duyệt đề nghị hoặc cấp quyền quản trị hệ thống. |
| HR_Approver | Phê duyệt/từ chối điều chỉnh; chốt phiên bản kỳ; kiểm tra tiếp nhận và yêu cầu gửi lại | Phạm vi HR được giao; người duyệt khác người đề nghị và người hưởng lợi, kể cả khi có cả hai tập quyền HR. |
| Bảo vệ | Xem sức khỏe trạm và lượt quét tại chỗ; xem mã/tên/bộ phận cần thiết; ghi sự cố, yêu cầu hỗ trợ thủ công | Không xem báo cáo tháng toàn công ty, xuất hồ sơ nhân sự, tự sửa công hoặc cấp quyền. Mở hỗ trợ chỉ qua chức năng có quyền của controller và có lý do. |
| Quản trị hệ thống | Quản lý tài khoản/role đã được phê duyệt, trạm, khóa, cấu hình, giám sát và phục hồi | Không mặc nhiên xem/xuất chi tiết chấm công hoặc duyệt công. Không cấp quyền nghiệp vụ cho mình để vượt quy tắc không tự duyệt. |
| Ban điều hành | Dashboard và báo cáo tổng hợp; kiểm tra audit quản trị theo quyền kiểm toán được cấp | Xem cá nhân/xuất chi tiết phải có quyền riêng và lý do; không sửa công hoặc điều khiển cổng thông thường. |
| Danh tính kỹ thuật | Agent gửi sự kiện/lấy chính sách; worker gửi HR; kiosk gửi quét | Mỗi danh tính chỉ có quyền máy cần thiết; Agent chỉ thuộc một nhà máy, worker không điều khiển cổng, kiosk không quản trị. |

Audit kỹ thuật được admin xem trong phạm vi vận hành, che dữ liệu cá nhân không cần thiết. Audit nghiệp vụ đầy đủ thuộc HR_Approver được cấp quyền kiểm toán; ban điều hành xem theo phân quyền riêng. Người cấp quyền đặc quyền phải lưu yêu cầu và phê duyệt của chủ sở hữu nghiệp vụ khác người hưởng quyền. Khi không có người duyệt độc lập, đề nghị giữ trạng thái chờ và chuyển người duyệt khác đã được cấp phạm vi hợp lệ.

### 7.4. Dữ liệu cá nhân và lưu giữ

**[Bổ sung]** Lưu tại trung tâm trong **24 tháng** đối với sự kiện/điều chỉnh và audit nghiệp vụ; log vận hành tối đa **90 ngày**; bản cục bộ đã đồng bộ giữ **7 ngày** sau ACK để phát lại khi cần. Dữ liệu chưa đồng bộ không được xóa theo hạn 7 ngày. Backup quay vòng **30 ngày**, mã hóa và hạn chế quyền phục hồi. Khi có yêu cầu lưu hồ sơ phục vụ tranh chấp hợp lệ, áp dụng legal hold có lý do, phạm vi và ngày xem xét lại; không giữ vô hạn mặc định.

Các mốc trên là **chính sách giả định phục vụ thiết kế M1, không phải thời hạn do pháp luật ấn định**. Khi đưa vào vận hành thật, chủ sở hữu dữ liệu/HR rà soát mục đích, căn cứ xử lý, nghĩa vụ lưu giữ và thời hạn phù hợp theo quy định áp dụng; cấu hình chính sách đã phê duyệt thay cho giả định. Có chức năng thực thi hết hạn/xóa hoặc ẩn danh và tiếp nhận yêu cầu dữ liệu qua HR, với kiểm tra nghĩa vụ giữ hồ sơ. Không dùng đồng ý của nhân viên làm căn cứ duy nhất cho mọi hoạt động xử lý.

## 8. Thiết kế xử lý mất mạng và lỗi đã chọn

### 8.1. Điều kiện nhận quét khi không tới được trung tâm

Agent xử lý lượt quét trong LAN ở cả chế độ online và offline; online không ghi thêm một bản công khác tại trung tâm theo đường độc lập. Bản chính tại nguồn là log sự kiện Agent, trung tâm hợp nhất qua đồng bộ. Mỗi nhà máy chỉ có một Agent ghi chủ động; không cho kiosk tự chuyển sang Agent thứ hai hoặc gọi trung tâm để ghi song song khi bị phân vùng mạng.

Agent nhận bản chính sách có chữ ký mỗi **60 giây** khi kết nối tốt. Bản này chứa nhân viên/quyền/thu hồi, phiên bản, thời điểm tạo và thời điểm hết hạn tuyệt đối không quá **4 giờ**. Trung tâm chỉ gia hạn khi bản tham chiếu HR đã được đồng bộ thành công trong **15 phút gần nhất**. Agent không tự gia hạn bản cũ; thời gian lease tính từ lúc trung tâm cấp, không tính lại từ lúc phát hiện mất mạng.

Chỉ tiếp tục tự động nếu: QR còn hạn; nhân viên/quyền có trong bản chính sách còn hạn; thời gian đáng tin cậy; LAN tới kiosk và controller hoạt động; DB/hàng đợi còn ghi bền vững; trạm không bị khóa theo chính sách đang có. Nhân viên vẫn dùng QR đã lưu trên điện thoại. Người chưa có QR hợp lệ hoặc mới được thêm ở HR nhưng chưa đồng bộ phải nhờ bảo vệ xử lý, không tạo hồ sơ/QR tạm vô kiểm soát.

Thu hồi được tạo trực tiếp tại TMC đến Agent trong tối đa 60 giây ở điều kiện mạng bình thường. Thay đổi từ HR có thể cần tối đa khoảng 6 phút theo chu kỳ 5 phút cộng 60 giây; đây là độ trễ thiết kế, không phải thu hồi tức thời. Khi offline, quyền đã thu hồi ở trung tâm có thể còn được chấp nhận tới khi lease hết hạn. Chấp nhận rủi ro tồn dư này để duy trì vận hành có giới hạn; bảo vệ có thể khóa trạm hoặc ghi nhận danh sách cấm khẩn tại Agent bằng danh tính trực ca đã được cấp quyền, có audit và chỉ được thu hẹp quyền. Hạn chế cục bộ được giữ đến khi trung tâm xác nhận hợp nhất; không tự bị bản cache cũ ghi đè.

### 8.2. Lưu cục bộ và đồng bộ lại

1. Kiosk lưu request_id trước khi gửi; Agent xác thực, chống lặp và commit AccessAttempt, AttendanceEvent, AuditEntry, GateCommand cùng SyncOutbox trong một transaction cục bộ có cơ chế flush ra đĩa. Nếu dùng SQLite ở M2 thì bật WAL và synchronous=FULL hoặc chọn DB có bảo đảm tương đương; không chỉ đệm trong RAM.
2. Sau commit, Agent gọi API cổng trong ngân sách thời gian còn lại và trả kiosk trạng thái chính xác trước ngưỡng 2 giây. Cổng trả chậm thì kết quả cổng là UNKNOWN/PENDING, còn công đã ghi phải được hiển thị đúng. Nếu DB chưa commit kịp, trả “Chưa xác nhận - đang kiểm tra”, truy vấn lại cùng request_id; trạng thái này không được tính là lượt thành công trong kiểm thử hiệu năng.
3. Worker đồng bộ qua HTTPS/mTLS theo cơ chế gửi ít nhất một lần. Mỗi sự kiện có event_id cố định, agent_id, local_seq và hash nội dung; trung tâm có khóa duy nhất. Cùng ID/cùng nội dung được ACK lại; cùng ID/khác nội dung bị giữ để điều tra, không ghi đè.
4. Trung tâm chỉ ACK từng sự kiện sau khi commit dữ liệu và nhật ký nhận trong DB. Agent giữ outbox đến khi nhận ACK; phản hồi bị mất thì gửi lại. Bản sao đã ACK vẫn giữ theo chính sách 7 ngày. GateCommand không đi theo luồng đồng bộ để thực thi lại; trung tâm chỉ nhận lịch sử/kết quả cổng.
5. Khi phục hồi, đồng bộ chính sách/thu hồi trước các lượt quét mới, đẩy backlog và cập nhật phiên bản trạng thái. Giữ thời điểm quét gốc; sự kiện dựa trên quyền cũ có thể được gắn cần HR rà soát, không bị âm thầm loại bỏ. Khi trung tâm khôi phục từ backup, đối chiếu lại watermark và phát lại các bản còn giữ thay vì chỉ tin ACK cũ.

Cách ghi sự kiện và outbox trong cùng giao dịch tham khảo transactional outbox [S3]; chống lặp cần khóa duy nhất và commit dấu nhận cùng dữ liệu [S4]. Mục tiêu là một tác động nghiệp vụ dù thông điệp được gửi nhiều lần; không tuyên bố mọi API bên ngoài có bảo đảm exactly-once.

### 8.3. Chính sách đối với từng lỗi

| Tình huống | Hành vi đã chốt |
| --- | --- |
| Điện thoại mất Internet | Dùng QR đã lưu còn hạn. Nếu hết hạn/chưa có QR thì hỗ trợ thủ công; không tạo mã mới offline. |
| WAN/trung tâm/DB trung tâm không truy cập được | Agent dùng chính sách còn hạn, ghi cục bộ, điều khiển cổng trong LAN; kiosk hiện chế độ offline và trạng thái chưa đồng bộ. |
| Kiosk không tới được Agent; Agent dừng; DB cục bộ không ghi được | Không báo đã ghi, không tự mở bằng luồng QR; thử tra cứu cùng request_id sau phục hồi và chuyển bảo vệ hỗ trợ. |
| API cổng từ chối/lỗi/timeout sau khi đã ghi công | Giữ công gốc, gắn ngoại lệ; trạng thái cổng REJECTED/FAILED/UNKNOWN. Tra cứu bằng command_id nếu API có; không mở lại mù quáng. |
| Cổng đã mở nhưng Agent mất phản hồi/khởi động lại | Tìm kết quả command_id; nếu không biết thì bảo vệ xác minh. Không sinh thêm công hoặc lệnh mở mới vì quét lại trong cửa sổ lặp. |
| Lease hết hạn; QR hết hạn; đồng hồ bất định hơn 5 giây | Dừng chấp nhận QR tự động. Không nới thời hạn theo giờ điện thoại; bảo vệ hỗ trợ và HR xử lý hồ sơ ngoại lệ. |
| Hàng đợi/lưu trữ gần đầy | Cảnh báo 80%/90%; dừng nhận tự động khi không còn bảo đảm commit một giao dịch. Không xóa dữ liệu chưa ACK để lấy chỗ. |
| HR lỗi/không phản hồi/nhận một phần lô | Không làm kiosk chờ HR; giữ công việc gửi, tra cứu receipt, chỉ gửi lại phần chưa được xác nhận và cảnh báo theo mốc thời gian. |
| Mất điện hoặc thoát hiểm | UPS hỗ trợ Agent; quy tắc an toàn do controller/hệ thống hiện hữu thực thi. Thoát hiểm không phụ thuộc dịch vụ chấm công; không tự sinh công thành công từ một lần mở khẩn. |

**Ngân sách lệnh cổng:** lệnh chỉ được gửi sau commit, thời điểm hết hạn thực thi tối đa **2 giây từ khi tạo bản GateCommand** để tránh mở bất ngờ khi kết nối trở lại. Giới hạn chờ API cổng trong một lượt xử lý là **1 giây**, đồng thời phải nằm trong hạn phản hồi kiosk. Trước hết hạn chỉ gửi lại khi controller hỗ trợ command_id chống lặp hoặc tra cứu xác nhận chưa thực hiện. Nếu API không có hai khả năng này, chọn gửi lệnh một lần; mất kết quả phải hỗ trợ thủ công. Lệnh đã gửi có kết quả UNKNOWN chỉ được tra cứu, không gửi lại sau hạn.

Trước lần gọi cổng, lưu bền vững trạng thái DISPATCHING; nếu tiến trình dừng ở ranh giới gửi thì phục hồi thành UNKNOWN, không mặc định là chưa gửi để gọi lại. Nếu controller không hỗ trợ hạn thực thi, Agent chỉ bảo đảm không phát lệnh mới sau hạn; không thể bảo đảm lệnh đã rời Agent sẽ không thực thi muộn. Phải giữ ngoại lệ kết quả muộn và quy trình bảo vệ xác minh; muốn bảo đảm thời hạn tại cổng thì hợp đồng controller phải hỗ trợ hết hạn lệnh.

Đối với đồng bộ trung tâm/HR, thử lại với khoảng chờ tăng dần 1, 2, 5, 10, 15 phút, tối đa 15 phút và có nhiễu thời gian; lỗi quyền hoặc dữ liệu không hợp lệ chuyển xử lý thủ công, không lặp vô hạn. Dùng ngắt mạch khi đích lỗi liên tiếp và thăm dò phục hồi [S5]. Các lần gửi HTTP chỉ nằm trong worker, không giữ kết nối kiosk để chờ.

## 9. Tích hợp, dữ liệu và kiểm tra tính đầy đủ

### 9.1. Các yêu cầu tích hợp

| Mã | Nội dung | Kết quả bắt buộc |
| --- | --- | --- |
| INT-01 [Đề] | Dùng API turnstile hiện có để mở/đóng cổng cho từng sự kiện | Agent được xác thực chỉ điều khiển đúng cổng; phân biệt đã tiếp nhận lệnh, đã thực thi, lỗi và chưa rõ. |
| INT-02 [Đề] | Gửi dữ liệu chấm công sang HR/Payroll qua API | Dữ liệu tháng trước sẵn sàng đối soát tại HR trước 12:00 ngày đầu tháng sau, có bằng chứng tiếp nhận và tính đầy đủ. |
| INT-03 [Bổ sung] | Đọc dữ liệu tham chiếu nhân viên từ HR | Ánh xạ employee_id bất biến; đồng bộ tăng dần/đầy đủ, trạng thái hiệu lực và lỗi từng bản ghi. |
| INT-04 [Bổ sung] | Đồng bộ chính sách và sự kiện giữa trung tâm với Agent | Xác thực thiết bị, phiên bản và ACK sau commit; chống ghi trùng; biết Agent nào còn thiếu dữ liệu. |

### 9.2. Hợp đồng logic đề xuất cho turnstile

Yêu cầu lệnh gồm command_id, station_id/controller_id, chiều, thao tác mở một lượt/đóng theo năng lực API, thời điểm tạo và hết hạn; kết quả gồm trạng thái tiếp nhận/thực thi/lỗi và mã đối chiếu. Adapter ánh xạ sang API nhà cung cấp. Cổng tự đóng sau một lượt theo controller hoặc Agent yêu cầu đóng khi hợp đồng yêu cầu; không dùng lệnh đóng cưỡng bức trái quy trình an toàn. Giả định hệ thống hiện hữu có chu trình đóng an toàn; mô phỏng M2 phải thể hiện chu trình này.

API có tra cứu command_id hoặc cảm biến người qua thì lưu bằng chứng tương ứng. Nếu không có, công vẫn theo SCAN_ACCEPTED và kết quả cổng chỉ thể hiện mức bằng chứng API cung cấp. M2 phải thử trường hợp controller đã thực hiện nhưng mất phản hồi; không lấy HTTP 2xx làm bằng chứng có người qua.

### 9.3. Hợp đồng logic đề xuất cho HR/Payroll

| Luồng | Dữ liệu tối thiểu | Xử lý và bằng chứng |
| --- | --- | --- |
| HR sang TMC | employee_id, tên hiển thị tối thiểu, bộ phận, nhà máy, employment_status, effective_from/to, source_version/updated_at | Đồng bộ theo cursor/phiên bản, kiểm tra từng bản ghi, không nhận mã trùng hoặc giá trị trạng thái không hiểu. Quyền HR của ứng dụng không suy ra chỉ từ chức danh. |
| TMC sang HR | schema_version, batch_id, period, revision, generated_at, record_count, checksum; từng dòng gồm event_id/adjustment_id, employee_id, factory_id, station_id, direction, occurred_at có offset, source, gate_status, policy_version và exception_flags | Gửi dữ liệu sự kiện và bản điều chỉnh đã duyệt, không gửi số tiền lương. Ngày/tháng phải có timezone rõ; checksum trên tập dữ liệu được chuẩn hóa cố định theo phiên bản schema. |
| HR sang TMC | receipt_id, trạng thái PROCESSING/READY/PARTIAL/REJECTED, danh sách ID được nhận/từ chối cùng lý do, accepted_count và checksum đối chiếu | READY chỉ khi dữ liệu đã được lưu và có thể dùng để đối soát; HTTP 200/202 hoặc “đã gửi” chưa đủ. API không trả đủ bằng chứng phải có truy vấn trạng thái/đối soát theo lô. |

Mỗi batch_id gắn với một nội dung bất biến. Gửi lại giữ cùng ID và checksum; thay nội dung phải tạo revision/lô mới tham chiếu kỳ cũ. HR xử lý event_id/adjustment_id lặp bằng bỏ qua hoặc cập nhật có phiên bản theo hợp đồng. Khi chỉ nhận một phần, lưu kết quả từng dòng; chỉ gửi lại dòng chưa được nhận, giữ nguyên khóa sự kiện và tạo lô con có tham chiếu lô gốc nếu API cần. Nếu API không hỗ trợ chống lặp/tra cứu thì không tự gửi lại mù quáng sau timeout; HR đối soát receipt trước khi tiếp tục.

**Chốt cách xác nhận đủ tháng:** mỗi Agent gửi watermark theo kỳ sau khi đi qua mốc 00:00 giờ Việt Nam. Watermark chứa agent_id/epoch, mốc local_seq khép lại kỳ, số sự kiện và checksum của tập sự kiện trong kỳ; trung tâm kiểm không có khoảng thiếu trong luồng trước mốc, cộng với kiểm theo danh sách/hash. Các khoảng local_seq không phải sự kiện công có bản ghi loại tương ứng để không nhầm là mất dữ liệu. Tập Agent có trách nhiệm gồm cả Agent/trạm từng hoạt động trong kỳ, không chỉ thiết bị đang online. Khi thay Agent phải đóng epoch cũ và đăng ký epoch mới; không sao chép DB để tạo hai bên ghi chủ động.

Nếu một Agent chưa đồng bộ đủ, lô có thể gửi phần đã có nhưng phải gắn PARTIAL và cảnh báo; không xác nhận hoàn thành INT-02. Sự kiện/điều chỉnh đến sau watermark tạo phiên bản kỳ mới. Mất kết nối dài đến quá hạn HR là vi phạm mục tiêu cần báo cáo và khắc phục, không được che bằng một ACK giả hoặc tuyên bố offline giải quyết mọi trường hợp.

### 9.4. Các thực thể tối thiểu để bàn giao TV5

| Thực thể | Trách nhiệm dữ liệu và ràng buộc |
| --- | --- |
| EmployeeRef, UserAccount, RoleAssignment | employee_id chuẩn HR; tài khoản và quyền có phạm vi/thời hạn; tách dữ liệu nhân sự khỏi bí mật đăng nhập. |
| Factory, GateStation, AgentRegistration | Nhà máy, chiều trạm, danh tính thiết bị, Agent ghi chủ động và epoch; không chồng quyền sở hữu trạm. |
| QRCredential, PolicySnapshot | Chủ mã, thời hạn/thu hồi, phiên bản và khóa công khai; lease có chữ ký không tự kéo dài. |
| AccessAttempt, AttendanceEvent | Lượt quét và sự kiện chấp nhận; khóa station_id/request_id và event_id; thời gian nguồn, local_seq và dấu vết chính sách. |
| GateCommand, GateResult | command_id bất biến, thời hạn, số lần gửi, mức xác nhận thực thi và trạng thái UNKNOWN. |
| AttendanceAdjustment | Bản thay đổi tham chiếu sự kiện hoặc bổ sung thiếu công; lý do, bằng chứng, người đề nghị/duyệt, phiên bản. |
| SyncOutbox, InboxReceipt, AgentWatermark | Gửi bền vững, nhận chống trùng, ACK sau commit và kiểm đầy đủ kỳ. |
| ExportBatch, ExportItem, HRReceipt | Nội dung lô bất biến, revision/checksum, kết quả từng dòng và bằng chứng dữ liệu READY. |
| AuditEntry | Ai/thiết bị nào làm gì, với dữ liệu nào, khi nào và kết quả; không sửa/xóa bởi tài khoản nghiệp vụ. |

## 10. Liên kết yêu cầu, ca sử dụng và đầu ra thiết kế

UC-01 đến UC-09 giữ định danh đã có của nhóm. UC-10 và UC-11 là bổ sung để bao phủ điều chỉnh và hoạt động offline; tác vụ đồng bộ là ca sử dụng hỗ trợ kỹ thuật, không phải tác nhân con người mới.

| Yêu cầu | Ca sử dụng | Thành phần và phần nhóm cần thiết kế |
| --- | --- | --- |
| FR-01.1, FR-01.2, INT-03 | UC-01 đăng nhập; UC-02 quản lý tài khoản/tham chiếu/quyền | Identity & Access, Employee Sync; TV4/TV5 làm rõ trạng thái hiệu lực và API HR. |
| FR-01.3, BR-01..BR-03 | UC-03 cấp, xem và thu hồi QR | QR Credential; TV5 thiết kế khóa/credential, TV3 đánh giá giới hạn chống chia sẻ. |
| FR-02, INT-01 | UC-04 quản lý trạm; UC-09 giám sát | Gate Station, Agent Registration, adapter controller; TV2 thể hiện LAN/WAN và danh tính thiết bị. |
| FR-03, INT-01, A-02 | UC-05 ra/vào bằng QR và ghi công | Agent Access Control, Attendance, GateCommand; TV4 vẽ commit trước lệnh cổng, nhánh từ chối/lặp/UNKNOWN. |
| FR-01.4, FR-04.1, FR-04.2 | UC-06 xem và xuất báo cáo | Reporting; TV5 thiết kế bộ lọc/phạm vi, ngày Việt Nam và trạng thái dữ liệu thiếu. |
| FR-04.3, NFR-03 | UC-07 xem nhật ký | Audit và Authorization; TV3/TV5 quy định log tối thiểu, phân quyền và bảo vệ sửa/xóa. |
| FR-04.4, INT-02, BR-10..BR-12 | UC-08 gửi dữ liệu và kiểm tra HR nhận | HR Integration, ExportBatch, Receipt; TV4 làm rõ PARTIAL/READY và lỗi nhận một phần. |
| FR-05, A-05 | UC-09 cấu hình và giám sát | Administration, Monitoring, backup; TV5 thể hiện quyền và TV3 mô tả phục hồi. |
| FR-06, BR-08, BR-11 | UC-10 đề nghị và phê duyệt điều chỉnh | AttendanceAdjustment; TV4 thể hiện người duyệt độc lập và gửi lô điều chỉnh. |
| FR-07, INT-04, A-01 | UC-11 vận hành có điều kiện khi mất WAN và đồng bộ | PolicySnapshot, Agent DB, outbox/inbox/watermark; TV2/TV4/TV5 thể hiện hết lease và khởi động lại. |
| NFR-01, NFR-02, NFR-05, NFR-06, NFR-09 | UC-05, UC-08, UC-11 | TV3 viết kịch bản đo tải, tính bền vững, thời gian và đồng bộ; TV2/TV5 phân bổ thành phần. |
| NFR-03, NFR-04, NFR-07, NFR-08 | Tất cả UC theo quyền liên quan | TV3 mô tả bảo mật, SOLID, backup và tiêu chí; TV2/TV5 áp dụng vào cấu trúc/API/dữ liệu. |

## 11. Kịch bản kiểm chứng và bàn giao

### 11.1. Kịch bản nghiệm thu trọng tâm

| Mã | Tình huống | Kết quả cần thấy |
| --- | --- | --- |
| AC-01 | QR hợp lệ, trạm IN/OUT đúng, API cổng hoạt động | Một công đúng chiều/thời gian, commit trước mở, kiosk phản hồi trong 2 giây và truy được lệnh cổng. |
| AC-02 | QR sai/hết hạn/thu hồi, tài khoản hoặc nhân viên không hoạt động, trạm giả | Từ chối có lý do, có audit, không thêm công và không gửi lệnh mở thông thường. |
| AC-03 | Gửi lại cùng request_id 10 lần đồng thời; dùng cùng mã với nội dung khác | Một sự kiện và tối đa một tác động mở; phản hồi nhất quán; nội dung khác bị xung đột, không ghi đè. |
| AC-04 | Cổng thực thi rồi mất phản hồi; quét lại cùng chiều trong 10 giây | Công gốc giữ nguyên, cổng UNKNOWN đến khi tra cứu; không tự mở/ghi công thêm; bảo vệ có thông tin hỗ trợ. |
| AC-05 | Mất WAN trong lease còn hạn; Agent restart sau commit và trước ACK | Sự kiện vẫn còn; xử lý tiếp trong điều kiện cho phép; kết nối lại đồng bộ không trùng và không phát lại lệnh cổng. |
| AC-06 | Lease hết hạn, cục bộ hết dung lượng hoặc LAN/Agent lỗi | Không báo công thành công; dừng tự cấp quyền; bảo vệ hỗ trợ theo quy trình và có hồ sơ ngoại lệ. |
| AC-07 | Quét gần 23:59:59/00:00 ngày đầu tháng; đồng bộ trễ | Phân kỳ theo giờ Việt Nam của lượt quét; không chuyển kỳ theo received_at; giữ đúng phiên bản báo cáo. |
| AC-08 | HR nhận một phần hoặc đã nhận nhưng mất ACK | Theo dõi từng dòng; tra cứu/đối soát; không tạo trùng. Chỉ hoàn thành khi đủ Agent watermark và toàn bộ dữ liệu READY trước hạn. |
| AC-09 | Nhân viên đổi ID trên URL; giám sát xem nhóm khác; admin tự duyệt công | Backend từ chối; không lộ dữ liệu/file; audit hành động; quyền giao diện không thay kiểm quyền phía server. |
| AC-10 | Điều chỉnh công tháng đã gửi, người đề nghị tự duyệt | Tự duyệt bị từ chối; phê duyệt hợp lệ tạo bản điều chỉnh và lô bổ sung, truy lại được bản gốc. |
| AC-11 | Tải đồng thời hai nhà máy, 800 lượt/30 phút/nhà máy, có lượt dồn | Mỗi kết quả hợp lệ trong kịch bản đạt giới hạn 2 giây; số sự kiện khớp; tác vụ HR/báo cáo không làm chậm kiosk quá ngưỡng. |
| AC-12 | Trung tâm khôi phục từ backup, chứa watermark cũ | Đối chiếu Agent, phát lại dữ liệu còn giữ, chống trùng và báo thiếu nếu ngoài cửa sổ phục hồi; không tự tuyên bố đủ kỳ. |

### 11.2. Nội dung bàn giao cho các thành viên

- **TV2:** thiết kế các góc nhìn bối cảnh, logic, tương tác và vật lý có backend trung tâm, Gate Agent, LAN nhà máy, DB cục bộ, luồng đồng bộ và hai hệ thống ngoài. So sánh kiểu kiến trúc dựa trên FR/NFR; nêu Agent là điểm cần quản trị và có thể gây gián đoạn cục bộ khi hỏng.
- **TV3:** viết kịch bản chất lượng tương ứng NFR; ghi quyết định A-01/A-02, QR 24 giờ, lease 4 giờ, outbox/chống trùng, lịch HR và quyền trong ADR; giải thích SOLID ở các adapter và trách nhiệm mô-đun. Không công bố các ngưỡng là kết quả kiểm thử M1.
- **TV4:** đặc tả UC-01..UC-11, ưu tiên luồng quét, offline, điều chỉnh và gửi HR. Trình bày nhánh DB commit thành công nhưng cổng thất bại, timeout sau thực thi, lease hết hạn và HR chưa đủ dữ liệu.
- **TV5:** thiết kế API, dữ liệu, giao diện và danh tính thiết bị theo A-04/A-05; khóa duy nhất, trạng thái riêng cho công/cổng/đồng bộ, receipt/watermark, local DB và chính sách lưu giữ. Adapter/mô phỏng phải công khai các năng lực API đang giả định.

TV1 đã chốt A-01 đến A-05 và các quy tắc cần dùng làm cơ sở. Hợp đồng API thật, sơ đồ triển khai chi tiết và công nghệ được các phần sau kiểm chứng/thiết kế theo giả định đã ghi; nếu phát hiện năng lực khác thì cập nhật yêu cầu/ADR và toàn bộ liên kết bị ảnh hưởng. Việc này không thay đổi yêu cầu gốc của đề hoặc tự mở rộng sang tính lương.

## 12. Nguồn tham khảo

- **[S1]** Đề môn học, *Assignment - M1*, trang 1-3, tệp SA_CC_hk261_Assignment_M1.pdf trong dự án. Nguồn yêu cầu bắt buộc về bối cảnh, chức năng, chất lượng, tích hợp và phạm vi M1/M2.
- **[S2]** Axis Communications, *Network door controllers*, https://www.axis.com/en-us/products/network-door-controllers . Tham khảo nguyên tắc xử lý access control tại biên khi mạng gián đoạn; không giả định thiết bị TMC là Axis.
- **[S3]** AWS Prescriptive Guidance, *Transactional outbox pattern*, https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html . Tham khảo ghi dữ liệu cùng công việc gửi và xử lý thông điệp lặp.
- **[S4]** Microsoft Azure Architecture Center, *Idempotent Consumer pattern*, https://learn.microsoft.com/en-us/azure/architecture/patterns/idempotent-consumer . Tham khảo khóa chống trùng và commit dấu nhận với tác động nghiệp vụ.
- **[S5]** AWS Prescriptive Guidance, *Circuit breaker pattern*, https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/circuit-breaker.html . Tham khảo giới hạn gọi dịch vụ ngoài khi liên tục lỗi.
- **[S6]** Cổng văn bản Chính phủ, *Luật số 91/2025/QH15 - Luật Bảo vệ dữ liệu cá nhân*, ban hành 26/06/2025, hiệu lực 01/01/2026, https://vanban.chinhphu.vn/?docid=214590&pageid=27160 . Dẫn chiếu văn bản, không suy ra thời hạn lưu giữ 24 tháng từ luật.
- **[S7]** Công báo Chính phủ, *Nghị định số 356/2025/NĐ-CP*, ban hành 31/12/2025, hiệu lực 01/01/2026, https://congbao.chinhphu.vn/van-ban/nghi-dinh-so-356-2025-nd-cp-468371/61065.htm . Văn bản hướng dẫn Luật Bảo vệ dữ liệu cá nhân.

Các nguồn trực tuyến được tra cứu ngày 19/10/2026. Lựa chọn Gate Agent, thời hạn QR/lease, cơ chế đồng bộ và lịch cảnh báo là quyết định thiết kế của nhóm dựa trên bối cảnh TMC; nguồn tham khảo không quy định các con số đó.
