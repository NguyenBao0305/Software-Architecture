# Hướng dẫn thực hiện Assignment M2 - Hệ thống TMC

**Ngày chuẩn bị:** 23/11/2026. **Trạng thái:** kế hoạch đề xuất để nhóm triển khai, chưa phải báo cáo kết quả kiểm thử. Đọc kèm [phân công 5 thành viên](PHAN-CONG-M2.md).

**Hướng thực hiện:** kế thừa kiến trúc trung tâm + Gate Agent của M1; chọn **Access Control / Attendance Event Recording** làm mô-đun chính, bổ sung QR động và đồng bộ tin cậy để xử lý trực tiếp hai vấn đề mới của M2. Hoàn thiện thiết kế toàn hệ thống; phần code tập trung vào một luồng chạy xuyên suốt.

## 1. Đọc đúng đề M2 và xác định sản phẩm cần nộp

### 1.1. Tài liệu làm cơ sở

| Nguồn | Vị trí cần đọc | Cách sử dụng |
| --- | --- | --- |
| [Đề M2](../../SA_CC_hk261_Assignment_M2.pdf) | Trang 2: Issues Encountered; trang 3: Tasks và Submission | Nguồn chi phối yêu cầu M2. |
| [Đề M1](../../SA_CC_hk261_Assignment_M1.pdf) | Trang 1-3 | Xác định bối cảnh và các yêu cầu được giữ lại. |
| [Báo cáo Phase 1 của nhóm](../../Report_Phase1_KTPM%20%281%29.pdf) | Chương 2-7, đặc biệt 2.3, 4.2-4.5, 5.1-5.6, 7.5-7.6 | Baseline thiết kế thực tế của nhóm; ưu tiên hơn tài liệu yêu cầu TV1 khi có khác biệt về thiết kế tích hợp. |
| [Mục lục dự án](../../README.md), [yêu cầu TV1](../requirements.md) | Vai trò TV1-TV5 kế thừa M1; mã FR/NFR/UC và quy ước | Giữ liên kết công việc và mã truy vết, kiểm tra lại với báo cáo Phase 1 trước khi dùng. |

**Cách ghi số trang:** báo cáo có 62 trang PDF; trang nội dung in trên báo cáo lệch 3 trang so với vị trí PDF. Ví dụ mục 5.1 ở trang báo cáo 21 = trang PDF 24; mục 7.6 ở trang báo cáo 45 = trang PDF 48. Các mục bên dưới tham chiếu theo số mục để tránh nhầm.

### 1.2. M2 yêu cầu thêm gì so với M1?

| Nội dung | M1 | Việc phải thể hiện ở M2 |
| --- | --- | --- |
| Bối cảnh, FR/NFR, đặc tính chất lượng, so sánh kiến trúc, quyết định và nguyên tắc | Đã yêu cầu | Kế thừa và cập nhật theo hai vấn đề mới cùng hiện thực thực tế. |
| Mất kết nối trong khi xử lý giao dịch chấm công | Nhóm đã chủ động thiết kế offline | Giải thích rõ cải tiến, điểm mất kết nối, dữ liệu được giữ ở đâu và xử lý phục hồi. |
| QR tĩnh bị lộ, truy cập trái phép hoặc chấm công gian lận | M1 chỉ ghi nhận rủi ro | Đề xuất cải tiến kiến trúc và giải thích cơ chế giảm rủi ro. |
| Các góc nhìn kiến trúc | M1 yêu cầu nhiều góc nhìn | M2 chỉ rõ **module views, component-and-connector views, allocation views**. |
| SOLID | Mục tiêu chung | Giải thích cụ thể từng nguyên tắc đã áp dụng trong thiết kế. |
| Reflection Report | Không tách thành yêu cầu riêng | Có phần phản tư ngắn: lợi ích, khó khăn và thay đổi thiết kế khi áp dụng SOLID. |
| Code | M1 tập trung phân tích/thiết kế | **Hiện thực ít nhất một mô-đun chính**, theo thiết kế và SOLID. |
| Kiểm thử | M1 nêu mục tiêu giai đoạn tiếp theo | Phần mở đầu M2 nêu hoàn thiện thiết kế, hiện thực và kiểm thử; nhóm cần bằng chứng kiểm thử phù hợp với phần đã code. |
| Nộp bài | Báo cáo trên LMS | **Báo cáo chi tiết có GitHub URL chứa source code**, nộp LMS. |

Đề không cung cấp trọng số chấm điểm, deadline, số trang, thời lượng demo, số test hay yêu cầu code toàn bộ 11 mô-đun. Kịch bản demo, lịch làm và mức ưu tiên trong bộ hướng dẫn này là đề xuất nội bộ. Nếu LMS có thông báo bổ sung, cập nhật kế hoạch theo thông báo đó.

### 1.3. Các ràng buộc vẫn giữ nguyên

- Bình Dương khoảng 800 nhân viên, Long An khoảng 600; tải đánh giá là **800 giao dịch/30 phút/mỗi nhà máy**, kể cả Long An.
- Kiosk phản hồi **không quá 2 giây**; không mất bản ghi trong vận hành bình thường; có RBAC, audit và bảo vệ dữ liệu cá nhân.
- Dữ liệu tháng trước có tại HR/Payroll để đối soát **trước 12:00 ngày đầu tháng sau**. Mốc 11:30 là mục tiêu nhóm đặt trong M1.
- Giữ sáu nhóm người dùng và tích hợp turnstile, HR/Payroll. Không bổ sung quản lý khách hoặc tính lương.
- Tài liệu này hướng dẫn biện pháp kỹ thuật; chưa xác nhận tuân thủ một quy định pháp luật cụ thể. Phần quyền riêng tư của báo cáo phải ghi rõ phạm vi đã xem xét và bằng chứng thực tế.

## 2. Những gì có thể kế thừa từ báo cáo M1

| Baseline của nhóm | Quyết định cho kế hoạch M2 | Cần bổ sung hoặc kiểm chứng |
| --- | --- | --- |
| Modular monolith trung tâm + Gate Agent/DB tại từng nhà máy; Ports and Adapters | Tiếp tục phương án này; không phát sinh nhu cầu đổi sang microservices chỉ vì sang M2 | ADR-0001 trong báo cáo vẫn để phần tổ chức code/công nghệ cần nhóm phê duyệt; chốt theo hiện thực. |
| Agent là nơi ghi công ở cả online/offline | Giữ một đường ghi quét; trung tâm nhận sự kiện qua sync | Code không được đồng thời ghi cùng lượt quét trực tiếp vào Central. |
| Commit công trước khi mở cổng, nguồn `SCAN_ACCEPTED` | Giữ ADR-0002 và quy tắc nghiệp vụ | Kiểm thử crash/timeout; công đã ghi không chứng minh nhân viên đã qua cổng. |
| QR ký Ed25519, hạn tối đa 24 giờ | Dùng lại nền tảng ký/xác minh; **thay chính sách QR sử dụng tại cổng bằng token ngắn hạn, dùng một lần** | ADR mới, sửa UC03/UC05/UC11, API, schema và PWA; nêu rõ phần thay đổi ADR-0003. |
| Policy offline tối đa 4 giờ từ lúc cấp | Giữ như giới hạn của dữ liệu quyền tại Agent | Token QR và policy có hạn riêng; policy còn hạn không làm QR hết hạn trở nên hợp lệ. |
| Request idempotency và chống quét lặp cùng chiều trong 10 giây | Giữ, bổ sung chống phát lại token | Phân biệt request retry, lặp nghiệp vụ và replay QR. |
| Transactional Outbox tại Agent; Inbox và ACK sau commit tại Central | Đưa vào code của luồng chính | Phát lại thông điệp không tạo công trùng, không mở lại cổng. |
| Vue 3 + TypeScript + Vite; NestJS/Express; PostgreSQL 16 | Dùng làm phương án xuất phát vì báo cáo 5.1 đã đề xuất | Khóa phiên bản thực tế và giải thích nếu đổi; không coi công nghệ đề xuất là code đã có. |
| OIDC/Keycloak; thiết bị qua HTTPS mTLS | Giữ trong thiết kế; làm rõ mức hiện thực demo | Tách tài khoản người dùng khỏi danh tính kiosk/Agent. Thiếu mTLS trong demo phải ghi là giới hạn. |
| Kỳ giờ Việt Nam, HR tiếp nhận đủ, không chốt đủ từ HTTP 2xx | Giữ trong thiết kế toàn hệ thống | Code HR đầy đủ là phần mở rộng; không tuyên bố luồng demo tối thiểu đã đáp ứng toàn bộ tích hợp HR. |

**Điểm cần sửa đồng bộ:** trong M1, QR lưu trên điện thoại có thể dùng tới 24 giờ. Sau khi chuyển sang QR động, không tiếp tục ghi rằng nhân viên có thể dùng ảnh QR cũ cả ngày để vào cổng. Tài liệu `requirements.md` giữ nguyên cơ sở M1 để tham khảo; phần thay đổi được ghi trong báo cáo M2 và đối chiếu với báo cáo Phase 1.

## 3. Chọn phạm vi code đủ để chứng minh thiết kế

### 3.1. P0 - Phạm vi nhóm nên hoàn thành

**Mô-đun chính được chọn:** Access Control / Attendance Event Recording, tương ứng **UC05**, có phần hỗ trợ của **UC03** và **UC11**.

Luồng bàn giao: **đăng nhập → lấy QR ngắn hạn → kiosk gửi Agent → xác minh và chống lặp → commit công/outbox → gọi cổng mô phỏng → hiển thị kết quả → đồng bộ Central → xem công**.

| Thành phần | Mức hiện thực P0 |
| --- | --- |
| QR Credential | Phát token cho nhân viên đã xác thực; kiểm chữ ký/thời hạn/nhà máy; chống phát lại token ở Agent. |
| Gate Station | Seed hai nhà máy, trạm IN/OUT và ánh xạ credential; kiểm trạng thái trạm, cấu hình chiều từ server. |
| Access Control + Attendance | Nghiệp vụ và transaction thật trong PostgreSQL; request retry, quét lặp, công/cổng tách riêng. |
| Sync | Outbox bền vững, worker retry, Inbox khử trùng, ACK sau commit, giữ thời gian quét gốc. |
| IAM + Audit | Xác thực thật cho phạm vi demo; kiểm quyền/scope tại API; audit các hành động đã hiện thực. |
| Portal + Kiosk | Màn hình QR/countdown, trạng thái quét, lịch sử công và trạng thái đồng bộ tối thiểu. |
| Turnstile | Simulator và adapter có chế độ thành công, từ chối, tiếp nhận chưa thực thi, thực thi nhưng mất phản hồi. |
| Môi trường demo | Hai Agent và DB tách biệt về dữ liệu; Central và DB; cấu hình tái lập, seed và persistent volumes. |

Thiết kế vẫn phải mô tả đủ các nhóm chức năng và sáu vai trò của đề. Code P0 chỉ hiện thực các hành động cần cho luồng được chọn; seed sẵn tài khoản/quyền không đồng nghĩa đã làm màn hình quản trị hoàn chỉnh.

### 3.2. P1/P2 - Chỉ mở rộng sau khi P0 tích hợp ổn định

- **P1:** báo cáo tháng cơ bản; HR adapter/simulator, receipt và retry có kiểm soát; cấu hình trạm có version; hiển thị backlog/health.
- **P2:** toàn bộ quy trình điều chỉnh công UC10; HR partial acceptance và manifest đầy đủ; backup/restore toàn hệ thống, chuyển Agent; thiết bị quét/cổng thật; giải pháp cấp QR khi điện thoại hoàn toàn offline.

Nếu chưa hiện thực một phần, vẫn trình bày thiết kế và giới hạn. Không xóa yêu cầu gốc chỉ vì chọn ít mô-đun để code; không ghi một thành phần mô phỏng là tích hợp thực tế.

## 4. Hướng giải quyết hai vấn đề mới

### 4.1. Mất kết nối: xác định đúng điểm lỗi

| Điểm lỗi | Hành vi mong muốn |
| --- | --- |
| Kiosk mất kết nối với Agent trước khi gửi | Chưa xác nhận công; giữ request để thử/tra cứu, không tự sinh lượt mới. |
| Agent đã commit nhưng phản hồi tới kiosk bị mất | Gửi lại/tra cứu bằng cùng `(station_id, request_id)`; trả trạng thái đã lưu, không thêm công/lệnh. |
| Mất WAN giữa Agent và Central | Agent vẫn nhận token hợp lệ khi policy, đồng hồ, LAN và DB đủ điều kiện; giữ Outbox để gửi lại. |
| Central đã nhận nhưng ACK về Agent bị mất | Agent gửi lại cùng `message_id`; Inbox tại Central nhận biết bản đã commit. |
| Agent mất kết nối với controller sau khi gửi lệnh | Giữ công, cổng `UNKNOWN`; tra cứu theo `command_id` nếu API hỗ trợ hoặc chuyển bảo vệ xác minh. |
| DB cục bộ lỗi hoặc kết quả commit chưa rõ | Không thông báo đã ghi/không gửi lệnh mở mới; khôi phục và tra cứu cùng request. |
| Điện thoại không lấy được QR mới | QR đã phát chỉ dùng khi còn hạn; hết hạn thì dừng tự chấp nhận và nhờ hỗ trợ. |

**Ranh giới transaction:** cùng một transaction cục bộ lưu `AccessAttempt`, kết quả sử dụng token, `AttendanceEvent` nếu có, `EmployeeScanState`, `AuditEntry`, `GateCommand` nếu an toàn và `SyncOutbox`. Chỉ điều khiển cổng sau commit; không giữ transaction mở trong lúc gọi API ngoài. Central commit sự kiện và `InboxReceipt` trước khi ACK. Đây là cách áp dụng Outbox/Inbox cho TMC; tham khảo [Transactional Outbox của AWS](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html).

Outbox cần lưu bền vững và retry có giãn cách; hàng đợi trong RAM không thay thế được. Việc đồng bộ công và việc điều khiển cổng có chính sách phục hồi riêng: sync/restore dữ liệu lịch sử **không được phát lại lệnh mở cổng lịch sử**. Giữ công gốc và khả năng đối soát sau ACK theo cửa sổ phục hồi được nhóm chốt.

### 4.2. QR bị lộ: phương án đề xuất cho M2

**Chọn QR ngắn hạn có chữ ký và dùng một lần tại đúng nhà máy.** Hồ sơ QR v1 dùng **30 giây** cho demo. Khi điện thoại không tới được Central và mã hết hạn, P0 chuyển bảo vệ hỗ trợ. Xem [thiết kế và kết quả kiểm thử QR của TV4](BAO-CAO-M2.md). Chữ ký giảm giả mạo/sửa nội dung; TTL thu hẹp cửa sổ dùng ảnh chụp; sổ sử dụng token ngăn dùng lại sau khi token đã được xử lý.

Hợp đồng token tối thiểu: `iss`, `sub` là mã tham chiếu nhân viên, `aud` ràng buộc nhà máy đích, `jti` ngẫu nhiên duy nhất, `iat`, `nbf`, `exp`, phiên bản schema; header có định danh khóa `kid`. Không chứa lương, CCCD, email hoặc hồ sơ nhân sự. Nếu dùng JWT/JWS, áp dụng nghĩa các claim theo [RFC 7519, mục 4.1](https://www.rfc-editor.org/rfc/rfc7519.html#section-4.1); việc lưu và kiểm token đã dùng là quyết định thiết kế của nhóm.

1. Nhân viên đăng nhập Portal, chọn nhà máy được phép; Portal gọi **POST** để xin token. Server lấy nhân viên từ phiên và kiểm quyền, không tin `employee_id` do client tự khai.
2. Central ký token bằng khóa riêng; Agent chỉ giữ khóa công khai tin cậy. Nếu dùng JWT, giới hạn thuật toán được chấp nhận và kiểm issuer/audience/type; tách token QR khỏi access token đăng nhập theo [RFC 8725](https://www.rfc-editor.org/rfc/rfc8725.html).
3. Portal hiển thị QR/countdown, đổi token qua POST trước khi hết hạn; không tự biến GET của M1 thành thao tác phát mã. Trong P0, có thể có nhiều token chưa hết hạn do chu kỳ đổi mã; token chỉ hợp lệ tới `exp`, không tuyên bố mã trước bị thu hồi tức thì ở Agent offline.
4. Agent xác thực trạm, kiểm chữ ký, schema, nhà máy, thời hạn và policy. Thời gian quyết định do Agent có đồng hồ tin cậy; demo đề xuất từ chối tại `now >= exp`, không cộng thêm thời gian sống ngầm.
5. Trong transaction, giữ ràng buộc duy nhất cho `(issuer, jti)` tại DB Agent của nhà máy. Hai trạm quét đồng thời cùng token chỉ có một kết quả sử dụng token được commit. Không chỉ kiểm token đã dùng trong RAM.
6. Ghi kết quả sử dụng token cùng transaction lượt quét. Token đã qua xác minh nhưng bị coi là quét lặp nghiệp vụ cũng được đánh dấu đã dùng cùng kết quả `DUPLICATE_IGNORED`; không để token đó tạo công mới sau cửa sổ 10 giây.
7. **Retry cùng request/cùng hash được tra cứu trước kiểm token đã dùng/hết hạn**: trả kết quả cũ sau commit, dù token đã hết hạn lúc gửi lại. Request mới với token đã dùng trả `REPLAY_DETECTED`, không tạo công/lệnh. Phải xác thực đúng trạm trước khi trả kết quả cũ.

Ràng buộc `UNIQUE` và khóa theo nhân viên được thực thi trong PostgreSQL, có xử lý race/rollback; tham khảo [Constraints](https://www.postgresql.org/docs/16/ddl-constraints.html) và [Explicit Locking](https://www.postgresql.org/docs/16/explicit-locking.html). Đây là đồng bộ trong DB của một nhà máy, không phải khóa xuyên hai DB.

**Đánh đổi phải ghi trong báo cáo:** ảnh chụp còn hạn bị kẻ khác sử dụng trước chủ mã vẫn có thể được chấp nhận. TTL + single use giảm rủi ro nhưng không chứng minh danh tính người cầm điện thoại. Nếu cần mức bảo vệ cao hơn, nghiên cứu bước xác nhận thứ hai hoặc challenge gắn với trạm/thiết bị, kèm phân tích trải nghiệm và độ trễ; không tuyên bố P0 đã chống chấm công hộ tuyệt đối.

### 4.3. Kết hợp QR động với chế độ offline

| Tình huống | Quy tắc P0 |
| --- | --- |
| Nhà máy mất WAN, điện thoại vẫn truy cập Central bằng mạng di động | Central có thể phát token; Agent kiểm chữ ký bằng khóa đã có và policy còn hạn. Không cần gọi Central cho từng lượt quét. |
| Điện thoại mất Internet nhưng vừa nhận token còn hạn | Có thể hiển thị và dùng token tới đúng `exp`; không phát mới từ trình duyệt offline. |
| Điện thoại và nhà máy đều không truy cập Central, token đã hết hạn | Không tự cấp QR mới; chuyển hỗ trợ. Không quay về chấp nhận QR tĩnh 24 giờ. |
| Policy hết hạn dù QR còn hạn | Dừng nhận quét mới cho đến khi có policy hợp lệ. Policy tối đa 4 giờ tính từ lúc cấp, không từ lúc mất mạng. |
| Công đã được chấp nhận khi QR/policy còn hiệu lực, nhưng đồng bộ sau khi hết hạn | Đối chiếu bằng chứng và thời điểm gốc; không loại công lịch sử chỉ vì QR hết hạn tại thời điểm sync. |

Như vậy, M2 bảo toàn giao dịch đang xử lý và hỗ trợ mất kết nối có điều kiện; P0 **không cam kết duy trì cấp QR mới trong tình huống cô lập hoàn toàn kéo dài**. Nếu nhóm cần cam kết đó, phải thiết kế thêm cơ chế ký gắn thiết bị/ủy quyền tại biên và cập nhật ADR; không cộng dồn nó vào P0.

### 4.4. Phân biệt ba cơ chế chống lặp

| Cơ chế | Khóa/điều kiện | Kết quả |
| --- | --- | --- |
| Retry kỹ thuật | `(station_id, request_id)` và hash nội dung ổn định | Cùng nội dung trả kết quả cũ; khác nội dung báo xung đột. |
| Replay token QR | `(issuer, jti)` đã dùng, nhưng request khác | Từ chối replay; không thêm công/lệnh. `aud` ngăn dùng token tại nhà máy khác. |
| Quét lặp nghiệp vụ | Cùng nhân viên/nhà máy/chiều trong 10 giây, không có chiều ngược xen giữa, kể cả dùng token mới | Ghi kết quả bỏ qua lặp; không thêm công/lệnh. IN → OUT → IN bằng ba token mới vẫn ghi đủ. |

Giữ một Agent ghi chủ động tại mỗi nhà máy. Hai Agent offline cùng ghi không có chung sổ token sẽ phá giả định chống replay; thay máy cần cô lập Agent cũ như M1 đã nêu. Thời hạn lưu khóa request/token phải bao phủ khoảng retry/replay hợp lệ đã thống nhất; restart không làm mất chúng.

## 5. Thiết kế kiến trúc cần bổ sung trong báo cáo

### 5.1. Ba loại view phải có tên và nội dung đúng

Theo cách phân loại của [SEI Views and Beyond](https://insights.sei.cmu.edu/documents/2072/2005_004_001_14498.pdf), module mô tả cấu trúc mã, C&C mô tả tương tác khi chạy, allocation mô tả ánh xạ phần mềm vào môi trường. M2 yêu cầu đủ ba nhóm này.

| View | Nội dung TMC cần vẽ | Có thể kế thừa M1 | Sản phẩm đề xuất |
| --- | --- | --- | --- |
| **Module view** | Phân rã mô-đun, tầng Domain/Application/Infrastructure/API, chiều phụ thuộc; mô-đun sở hữu dữ liệu nào | 3.4, 4.5-4.6, 5.3 | `module-view` và bảng trách nhiệm; chỉ rõ các package thực tế trong GitHub. |
| **Component-and-connector view** | Tiến trình Portal/Kiosk/Agent/Central/worker/DB/simulator; giao thức, sync/async, ranh giới transaction/trust | 3.5, các sequence A3-A6/A9 | `component-connector-view`; sequence QR mới, timeout/commit và sync mất ACK. |
| **Allocation view** | Ánh xạ tiến trình/DB tới trung tâm, Bình Dương, Long An; LAN/WAN, nơi giữ khóa và persistent volumes | 3.6 và Hình 3 | `deployment-view` cộng bảng ánh xạ mã nguồn → tiến trình → node triển khai. |

Sơ đồ use case, ERD và sequence hỗ trợ giải thích; không mặc định thay thế đủ ba view. Một hình context hoặc sơ đồ C4 riêng lẻ cũng chưa thể hiện toàn bộ yêu cầu này. Mỗi view có chú giải, phạm vi, yếu tố/quan hệ, lỗi có thể xảy ra và liên hệ đến NFR.

### 5.2. Các quyết định cần ghi lại

- Cập nhật ADR-0001 theo lựa chọn nhóm thực sự dùng; giữ lịch sử và trạng thái quyết định.
- Tạo **ADR-0007 đề xuất:** QR ngắn hạn + single use + ràng buộc nhà máy; thay phần QR 24 giờ của ADR-0003, giữ riêng quy tắc chống lặp 10 giây.
- Tạo **ADR-0008 đề xuất:** hợp đồng mất kết nối, Outbox/Inbox, ACK sau commit, retry request và chính sách `UNKNOWN` của cổng; liên kết ADR-0002/0004.
- Tạo **ADR-0009 đề xuất:** phạm vi code M2, giả định simulator, xác thực demo, tham số TTL/timeout và giới hạn chưa hiện thực.

Mỗi ADR có bối cảnh, lựa chọn đã cân nhắc, quyết định, hệ quả, trạng thái, ngày và phép thử liên quan. Ghi chung các ADR trong phụ lục báo cáo M2. Các mã 0007-0009 được đề xuất nối sau danh mục 0001-0006 của báo cáo, chưa phải các ADR đã được phê duyệt.

## 6. Khung code và bằng chứng SOLID

**Cấu trúc gợi ý, chưa phải các thư mục/code đã được tạo:**

```text
apps/
  central-api/        # tài khoản/quyền, phát QR, nhận sync, truy vấn công
  gate-agent/         # profile chạy tại mỗi nhà máy
  portal/            # Vue: nhân viên và trang tra cứu theo quyền
  kiosk/             # Vue: đầu vào scanner và trạng thái lượt quét
  turnstile-simulator/
packages/
  core/              # kiểu dữ liệu, Clock, port và kết quả nghiệp vụ tối thiểu
  attendance/        # quy tắc ghi công/chống lặp và use case quét
  qr/                # phát/xác minh token, hợp đồng sử dụng token
  sync/              # outbox sender, inbox receiver
  iam-audit/         # scope, device identity, audit ports/adapters
contracts/           # schema API, sự kiện và hợp đồng simulator
infra/               # compose, cấu hình, seed, migrations theo chủ sở hữu
tests/               # kiểm thử tích hợp, lỗi, quyền và tải
docs/m2/             # hướng dẫn, phân công; báo cáo M2 khi bắt đầu viết
```

Giữ PostgreSQL cho demo transaction/concurrency; không dùng repository trong RAM làm bằng chứng giữ dữ liệu qua restart. `core` chỉ chứa phần thực sự dùng chung, không gom toàn bộ nghiệp vụ thành một mô-đun khổng lồ. Tách bootstrap Central/Agent để không chuyển khóa ký riêng hoặc chức năng phát QR vào Agent.

| SOLID | Cách áp dụng cụ thể | Bằng chứng cần có khi nộp |
| --- | --- | --- |
| SRP | `ScanAttendanceUseCase` điều phối; `QrVerifier` xác minh; repository lưu; `GateDispatcher` gửi lệnh; `SyncSender` đồng bộ | Module/class diagram khớp code; ví dụ thay quy tắc QR không phải sửa controller/worker sync. |
| OCP | Thêm simulator hoặc HTTP gate adapter qua port đã có | Chạy cùng bộ contract tests với hai adapter khả dụng; nêu nơi đăng ký adapter. |
| LSP | Adapter thay thế giữ nghĩa `ACCEPTED`, `EXECUTED`, `UNKNOWN`, lỗi và timeout | Test cho adapter tiếp nhận chưa thực thi và adapter mất phản hồi; không ép mọi phản hồi thành thành công. |
| ISP | Tách khả năng gửi lệnh khỏi tra cứu trạng thái cổng | Adapter thiếu API tra cứu vẫn dùng được với chính sách hỗ trợ, không buộc giả vờ triển khai phương thức. |
| DIP | Application phụ thuộc `QrVerifier`, `Clock`, transaction/repository ports và gate port | Unit test dùng fake clock/fake port; lõi không import NestJS, ORM hoặc SDK cổng. |

Mỗi minh chứng SOLID cần đường dẫn file/class và test thực tế sau khi code xong. Không suy ra đã áp dụng đủ SOLID chỉ từ việc dùng NestJS hoặc có interface.

## 7. Kế hoạch kiểm thử và bằng chứng

Các ca dưới đây là **kỳ vọng**, chưa được chạy. Chủ ca kiểm thử viết dữ liệu, bước gây lỗi, kết quả mong đợi và bằng chứng; người khác trong nhóm chạy lại. Mỗi thành viên kiểm thử phần mình, TV3 điều phối kiểm thử chung.

| ID | Kịch bản | Kết quả cần kiểm chứng | Chủ ca |
| --- | --- | --- | --- |
| T01 | Token hợp lệ, trạm IN/OUT hợp lệ | Một công, đúng nhân viên/nhà máy/chiều; một lệnh khi an toàn | TV1 |
| T02 | QR sửa nội dung, hết hạn, sai issuer/audience/key/type | Từ chối, không công/lệnh; audit không chứa token thô | TV4 |
| T03 | Token đã dùng được gửi bằng request mới | `REPLAY_DETECTED`; không thêm công/lệnh | TV4 |
| T04 | Hai trạm cùng nhà máy dùng đồng thời một token | Chỉ một kết quả sử dụng token được commit; không hai công/lệnh | TV4 + TV1 |
| T05 | Mất phản hồi sau commit, retry cùng request khi token đã hết hạn | Trả công/trạng thái cũ; không bị từ chối chỉ vì token hết hạn lúc retry | TV1 |
| T06 | Cùng request ID, nội dung khác | Xung đột; không thay công gốc | TV1 |
| T07 | Cùng người/chiều trong 10 giây bằng hai token mới | Một công/lệnh; token thứ hai có kết quả đã dùng/bỏ qua lặp | TV1 |
| T08 | IN → OUT → IN bằng ba token mới | Đủ ba công; hướng lấy từ cấu hình trạm | TV1 |
| T09 | Lỗi trước commit / ngay sau commit | Trước commit không công/lệnh; sau commit công/outbox còn qua restart | TV1 + TV2 |
| T10 | Mất WAN khi đang quét với QR/policy còn hạn | Lưu cục bộ, Outbox còn; UI tách đã ghi công và chưa sync | TV2 + TV5 |
| T11 | Central commit rồi mất ACK; gửi lại cùng message | Một công tại Central; ACK sau commit, không phát lại cổng | TV2 |
| T12 | Cùng message ID/sequence nhưng khác hash | Báo xung đột/cách ly, không ghi đè dữ liệu đã nhận | TV2 |
| T13 | Cổng chỉ ACK tiếp nhận / thực thi nhưng mất phản hồi | Phân biệt `ACCEPTED`/`UNKNOWN`; giữ công, không retry mù | TV5 + TV3 |
| T14 | Restart lúc `DISPATCHING`; sync backlog sau restart | Trạng thái chưa rõ được giữ, không mở lại cổng lịch sử | TV2 + TV5 |
| T15 | QR hết hạn; policy trước/đúng/sau `expires_at` | Dừng lượt mới đúng hạn; không tự gia hạn policy offline | TV4 + TV2 |
| T16 | Điện thoại offline/cả hai phía offline, token hết hạn | UI báo cần hỗ trợ; không fallback QR tĩnh 24 giờ | TV4 + TV5 |
| T17 | Đồng bộ công sau khi token hết hạn | Giữ sự kiện đã hợp lệ lúc quét và thời điểm gốc | TV2 |
| T18 | Nhân viên xem người khác, HR vượt nhà máy, thiết bị giả | Backend từ chối đúng scope/danh tính; không chỉ ẩn nút UI | TV3 |
| T19 | Kiểm log/audit và payload QR | Có actor/device, action, time, result, correlation; không lộ token/PII không cần thiết | TV3 |
| T20 | DB Agent ngừng ghi hoặc đồng hồ không còn tin cậy | Dừng tự nhận; không công thành công giả/không mở cổng mới | TV1 + TV3 |
| T21 | Tải chuẩn đồng thời ở hai nhà máy | Đo đủ ranh giới kiosk; đối chiếu không mất/trùng công | TV3, cả nhóm hỗ trợ |
| T22 | Lượt OUT qua nửa đêm/cuối tháng, đến Central muộn | Giữ ngày/kỳ theo giờ quét Việt Nam, không theo giờ nhận | TV1 + TV2 |
| T23 | Thay adapter/cấu hình capability | Cùng nghĩa thành công/thất bại/chưa rõ, lõi không sửa theo vendor | TV3 + TV5 |
| T24 (P1) | HR nhận một phần/mất phản hồi; kỳ thiếu nhà máy | Không chốt đủ từ HTTP 2xx; giữ phần chưa xác nhận và đối soát | Chủ việc mở rộng HR |

### 7.1. Đo hiệu năng đúng với M1 và đề

- Bài chuẩn: **800 lượt/30 phút ở mỗi nhà máy**, chạy hai nhà máy đồng thời; chuẩn bị đủ token mới, tài khoản và dữ liệu hợp lệ. Retry/replay không được tính thay cho toàn bộ tải lượt hợp lệ.
- Đo từ kiosk nhận đủ QR tới khi giao diện hiển thị kết quả công và trạng thái cổng, gồm chờ khóa/commit/LAN/adapter/render. Đo riêng API Agent chỉ là một phép đo thành phần.
- Ghi số mẫu, p50/p95/p99, **max**, số lượt vượt 2 giây, lỗi và số bản ghi. Không dùng p95 hoặc trung bình để thay ngưỡng đề; phản hồi nhanh `UNKNOWN` do lỗi không chứng minh lượt bình thường đã hoàn thành đúng hạn.
- M1 đề xuất thử thêm burst 4-8 lượt/giây; đây là bài bổ sung, ghi rõ giả định. Bài rút gọn để kiểm tra nhanh không thay kết quả bài chuẩn 30 phút.
- Lưu cấu hình máy, số trạm, phiên bản, commit, dữ liệu và độ trễ simulator. Kết quả trên simulator chỉ chứng minh trong môi trường đã đo.

### 7.2. Mẫu ghi kết quả

```text
Test ID / yêu cầu / commit:
Môi trường, seed và cấu hình:
Bước chạy hoặc bước gây lỗi:
Kỳ vọng:
Kết quả thực tế:
Bằng chứng: log đã che dữ liệu, truy vấn số bản ghi, ảnh/UI, file đo tải
Kết luận: PASS / FAIL / NOT RUN / BLOCKED, nguyên nhân và giới hạn
```

## 8. Dàn ý báo cáo M2

Khi bắt đầu biên soạn, dùng **một file `docs/m2/BAO-CAO-M2.md`** để gom yêu cầu thay đổi, kiến trúc, API/dữ liệu, ADR, SOLID, kiểm thử và reflection. Hai file hướng dẫn/phân công hiện tại phục vụ quản lý công việc; hướng dẫn chạy code đặt trong README. Nguồn sơ đồ và bằng chứng thử nghiệm lưu cùng tài nguyên tương ứng, không tạo thêm Markdown riêng cho từng mô-đun hoặc từng ca kiểm thử.

| Phần | Nội dung cần viết | Cơ sở M1 / đầu vào mới |
| --- | --- | --- |
| 1. Bối cảnh, mục tiêu, phạm vi | TMC, tác nhân, phần code được chọn và hai vấn đề M2 | Chương 1, đề M2 |
| 2. FR/NFR và tiêu chí thành công | Giữ mã cũ; thêm yêu cầu giảm replay/khôi phục giao dịch; phân biệt đề và tham số nhóm | Chương 2, 4 |
| 3. Phương án và tiến trình xây dựng kiến trúc | So sánh/lý do chọn; từ yêu cầu đến ranh giới, transaction, runtime và triển khai | Chương 3 |
| 4. Các view | Module, C&C, allocation có chú giải; dữ liệu/bảo mật và sơ đồ hành vi hỗ trợ | Chương 3, 5, phụ lục |
| 5. Hai cải tiến M2 | Mỗi vấn đề có trước/sau, cơ chế, vị trí tích hợp, đánh đổi và test | Mục 4 hướng dẫn này |
| 6. Quyết định và nguyên tắc | ADR cập nhật; SOLID liên kết class/interface/test thật | Chương 4, 7 |
| 7. Hiện thực | Công nghệ/phiên bản, cấu trúc mã, API/schema, simulator, hướng dẫn chạy, ảnh minh chứng | GitHub và code đã hoàn thành |
| 8. Kiểm thử và đánh giá | Test chức năng/lỗi/quyền/tải; kỳ vọng và thực tế; NFR đạt tới đâu | Kết quả kiểm thử có bằng chứng |
| 9. Reflection Report | Những thay đổi thiết kế thực tế nhờ SOLID, khó khăn và đánh đổi | Ghi chép và diff của mỗi người |
| 10. Giới hạn, hướng phát triển, tham khảo | Phần chưa code, giới hạn QR/offline/API thật, kế hoạch bổ sung | Trạng thái thực tế cuối M2 |

Đặt **GitHub URL nguồn code** ở vị trí dễ thấy; nên ghi commit/tag nộp bài để tái lập. Hướng dẫn chạy trong repository gồm prerequisites, cấu hình mẫu, seed, tài khoản demo, lệnh khởi động/kiểm thử và cách gây lỗi có kiểm soát. Chỉ ghi lệnh đã chạy xác minh; không đưa secret hoặc khóa riêng thật vào GitHub.

**Cách viết reflection:** mỗi người ghi 1-2 tình huống đã gặp theo chuỗi *thiết kế ban đầu → vấn đề → nguyên tắc SOLID đã áp dụng → thay đổi class/port → bằng chứng → chi phí còn lại*. TV3 tổng hợp thành phần phản tư ngắn, thống nhất. Không viết như thể đã trải qua vấn đề hoặc đạt kết quả khi chưa có code/test.

## 9. Checklist trước khi nộp

- [ ] Báo cáo đối chiếu đủ Task 1, Task 2 và hai Issues Encountered của đề M2.
- [ ] Đủ module view, C&C view, allocation view; khớp tên và đường triển khai trong code.
- [ ] Mô-đun chính chạy xuyên suốt trên DB thật; scope code/simulator được ghi rõ.
- [ ] Không còn mâu thuẫn QR 24 giờ với QR động; UC03/05/11, API, schema, UI và ADR đã cập nhật.
- [ ] Test retry sau commit, replay, concurrency, restart và mất ACK có bằng chứng.
- [ ] Tách trạng thái công/cổng/sync; không mở lại cổng khi phát lại dữ liệu.
- [ ] Kết quả tải có ranh giới đo, số lượt vượt 2 giây và môi trường; không sửa tiêu chí để báo đạt.
- [ ] Có minh chứng cho từng SOLID và Reflection Report dựa trên việc thật.
- [ ] Báo cáo chứa GitHub URL; người khác chạy lại được bằng README và cấu hình mẫu.
- [ ] Có phân công/đóng góp thực tế; nêu giới hạn và test chưa chạy; kiểm tra deadline/hình thức nộp trên LMS.

## 10. Tài liệu nghiên cứu kỹ thuật

Các nguồn sau được đối chiếu ngày 23/11/2026. Chúng hỗ trợ lựa chọn kỹ thuật; **TTL 30 giây, cách chia P0/P1/P2, API và cách chia việc là đề xuất của kế hoạch này**, không phải yêu cầu được trích từ nguồn.

- [RFC 7519 - JWT, mục 4.1](https://www.rfc-editor.org/rfc/rfc7519.html#section-4.1): nghĩa các claim issuer, subject, audience, expiry và token ID.
- [RFC 8725 - JWT Best Current Practices](https://www.rfc-editor.org/rfc/rfc8725.html): xác minh thuật toán, issuer/audience và phân biệt loại token.
- [AWS - Transactional Outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html): giải quyết ghi DB và phát thông điệp; phía nhận vẫn cần xử lý lặp an toàn.
- [PostgreSQL 16 - Constraints](https://www.postgresql.org/docs/16/ddl-constraints.html), [Explicit Locking](https://www.postgresql.org/docs/16/explicit-locking.html): khóa duy nhất và kiểm soát truy cập đồng thời.
- [SEI - Comparing Architecture Documentation Approaches, mục 2.2](https://insights.sei.cmu.edu/documents/2072/2005_004_001_14498.pdf): phân biệt module, component-and-connector và allocation views.
