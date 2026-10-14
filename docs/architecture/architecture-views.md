# Các góc nhìn kiến trúc và quá trình thiết kế

**Phụ trách:** TV2. **Rà soát:** TV3, TV5; TV4 cung cấp luồng runtime. **Trạng thái:** Proposed - ví dụ cho modular monolith, topology online trung tâm.

**Cơ sở:** [requirements](../requirements.md), [style-and-rationale](style-and-rationale.md), [thiết kế thành phần/dữ liệu](../frontend-backend-database.md). Nếu nhóm chọn phương án khác, sửa đồng bộ các góc nhìn.

## 1. Viewpoint và view

Viewpoint quy định đối tượng đọc, mối quan tâm và cách biểu diễn. View là mô hình cụ thể của TMC theo viewpoint đó. Ví dụ deployment viewpoint quan tâm nơi thực thi/kết nối; deployment view của TMC chỉ ra kiosk ở hai nhà máy và API/DB ở môi trường dự kiến.

Dùng cách mô tả nhiều góc nhìn và [C4](https://c4model.com/diagrams) để tổ chức hình; không tuyên bố mọi hình flowchart là UML hoặc mọi hình nhiều hộp là C4. Những hình Mermaid dưới đây là mô hình khởi đầu theo mức trừu tượng C4, công nghệ và topology chưa được chốt.

## 2. Ma trận góc nhìn

| ID / viewpoint | Stakeholders chính | Concern | Mô hình dự kiến | Nguồn nội dung |
| --- | --- | --- | --- | --- |
| V-01 Bối cảnh | Tất cả người dùng, người tích hợp | Ranh giới và hệ thống ngoài | C4 System Context | requirements; mục 4 |
| V-02 Logic/phân rã | Nhóm phát triển, quản trị | Trách nhiệm và phụ thuộc/giao tiếp | C4 Container; Component khi cần | mục 5; frontend-backend-database |
| V-03 Runtime | Phát triển, bảo vệ, HR | Thứ tự xử lý, lỗi và trạng thái dữ liệu | Sequence/Activity của UC-05, UC-08 | use-cases; mục 6 |
| V-04 Triển khai/vật lý | Quản trị, vận hành, tích hợp | Instance ở đâu, đường mạng và sự cố | Deployment | mục 7 |
| V-05 Dữ liệu | HR, phát triển, quản trị dữ liệu | Nguồn dữ liệu, sự kiện và ràng buộc | ERD khái niệm + ownership/transaction | frontend-backend-database |
| V-06 Bảo mật | Người dùng, quản trị, HR | Trust boundary, role/scope, PII và audit | Ma trận quyền + luồng/ranh giới dữ liệu | mục 8; quality-attributes |

C4 Container không mô tả chi tiết HA/replica; những phần đó thuộc deployment. C4 container là ứng dụng hoặc nơi lưu dữ liệu, không đồng nghĩa Docker. Tham khảo [Container](https://c4model.com/diagrams/container) và [Deployment](https://c4model.com/diagrams/deployment).

## 3. Từng bước xây dựng kiến trúc logic và vật lý

1. **Ranh giới:** từ stakeholder và FR/INT, phân biệt hệ thống do nhóm thiết kế với HR/turnstile hiện có; xác định phần mềm kiosk/portal sẽ xây dựng hoặc tích hợp.
2. **Driver:** dùng NFR/QA và các luồng UC-05/UC-08 để tìm đường critical, dữ liệu cần ghi bền vững, các hệ thống ngoài có thể lỗi.
3. **Lựa chọn cấu trúc:** so sánh tổ chức backend trong style-and-rationale và ghi quyết định trong ADR-0001.
4. **Phân rã logic:** xác định Portal, Station Client, Backend API, Worker và DB; chia backend thành module có ownership/interface như TV5 mô tả.
5. **Giao tiếp/runtime:** định nghĩa sync/async, transaction DB, API ngoài, trạng thái UNKNOWN; vẽ sequence theo từng use case.
6. **Dữ liệu/quyền:** gắn event/attempt/export/audit với module sở hữu và scope; chọn policy QR, xác nhận lượt qua và quy tắc thời gian.
7. **Ánh xạ vật lý:** đặt instance kiosk tại từng nhà máy, API/worker/DB trên node dự kiến; kiểm tra đường đến turnstile/HR và phương án khi mạng lỗi.
8. **Đánh giá và cập nhật:** walkthrough yêu cầu/QA trên mỗi góc nhìn, ghi rủi ro và giả định; điều chỉnh lựa chọn khi phát hiện không đáp ứng driver.

Đây là quá trình thiết kế được đề yêu cầu trình bày. Trong báo cáo cuối, TV2 giải thích kết quả từng bước theo phương án đã chốt, không chỉ chèn danh sách này.

## 4. V-01: Bối cảnh

**Ranh giới:** một hệ thống TMC; HR/Payroll và Turnstile Control System nằm ngoài ranh giới phần mềm nhóm phát triển. Các actor dùng cùng hệ thống với quyền khác nhau. Hardware scanner được chi tiết hóa ở deployment, không coi là một backend service.

```mermaid
flowchart LR
    Employee["Nhân viên"] -->|"QR và ra/vào"| TMC["TMC Attendance & Access Control"]
    Supervisor["Giám sát sản xuất"] -->|"Báo cáo theo phạm vi"| TMC
    HRStaff["Nhân sự"] -->|"Chấm công và đối soát"| TMC
    Guard["Bảo vệ"] -->|"Giám sát trạm và hỗ trợ"| TMC
    Admin["Quản trị hệ thống"] -->|"Cấu hình và quyền"| TMC
    Executive["Ban điều hành"] -->|"Báo cáo và giám sát"| TMC
    TMC -->|"API điều khiển mở/đóng"| Turnstile["Turnstile Control System - hiện có"]
    TMC -->|"API dữ liệu chấm công"| HRSystem["HR/Payroll System - hiện có"]
```

Chú giải: các hộp actor là vai trò; TMC là phần trong phạm vi; hai hệ thống hiện có là tích hợp ngoài. Mũi tên ở mức context biểu diễn mục đích tương tác, không hàm ý protocol đã được xác định.

## 5. V-02: Cấu trúc logic

### 5.1 Các đơn vị ứng dụng/lưu trữ

```mermaid
flowchart LR
    User["Người dùng theo vai trò"] -->|"Sử dụng"| Portal
    Employee["Nhân viên tại cổng"] -->|"Quét QR"| Station
    subgraph TMC["TMC - ranh giới phần mềm đề xuất"]
        Portal["Web Portal responsive - công nghệ TODO"]
        Station["Gate Station Client - adapter máy quét TODO"]
        API["Backend API - modular monolith"]
        Worker["Background Worker - cùng codebase"]
        DB[("TMC relational database - sản phẩm TODO")]
        Portal -->|"API qua HTTPS"| API
        Station -->|"Access request qua HTTPS"| API
        API -->|"Repository và transaction"| DB
        Worker -->|"Đọc công việc, lưu kết quả"| DB
    end
    API -->|"TurnstileGateway - contract TODO"| Turnstile["Turnstile Control System - ngoài phạm vi"]
    Worker -->|"HRGateway - attendance API"| HR["HR/Payroll - ngoài phạm vi"]
```

Chú giải: Portal/Station/API/Worker là đơn vị chạy phần mềm; DB là đơn vị lưu trữ. Mũi tên có nhãn là tương tác runtime. HTTPS là đề xuất cho các giao diện do nhóm thiết kế; protocol API thiết bị ngoài cần xác nhận.

Sự kiện/công việc HR được lưu trong DB theo cơ chế đã chọn, nên không bắt buộc vẽ một broker ngoài. API và Worker cùng module/codebase không tự là các service miền độc lập.

### 5.2 Phân rã Backend API

TV5 giữ định nghĩa chi tiết trong bảng mô-đun; hình dưới tập trung đường ra/vào. Đây là quan hệ gọi runtime, không phải sơ đồ tất cả import mã nguồn.

```mermaid
flowchart TB
    Endpoint["Access API endpoint"] --> Access["Access Control - điều phối UC-05"]
    Access --> Identity["Identity & Access - danh tính và quyền"]
    Access --> QR["QR Credential - validation"]
    Access --> StationConfig["Gate Station - cấu hình trạm/chiều"]
    Access --> Attendance["Attendance - ghi theo A-02"]
    Access --> Adapter["Turnstile Adapter - implementation của port"]
    Access --> Audit["Audit - dấu vết theo policy"]
    Adapter --> External["Turnstile API - ngoài hệ thống"]
```

TODO: bổ sung đường Reporting/Administration nếu cần để giải thích quyền và ownership. Đừng vẽ mỗi module thành một server ở deployment khi lựa chọn là modular monolith.

## 6. V-03: Runtime

Nguồn đặc tả chính là [UC-05 và UC-08](../use-cases.md). TV4 sửa sơ đồ trong tệp đó; TV2 dùng lại khi ghép báo cáo để tránh hai bản sequence khác nhau.

| Luồng | Điểm cần thấy trong mô hình |
| --- | --- |
| Quét QR hợp lệ | Xác thực thiết bị/QR/quyền; ghi attempt; lệnh cổng; ghi event theo A-02; phản hồi theo Q-01 |
| QR sai/yêu cầu lặp | Không mở trái phép; khóa yêu cầu ổn định; cùng khóa khác nội dung bị phát hiện |
| Timeout cổng | UNKNOWN; không lặp lệnh không kiểm soát; query/callback/đối soát theo contract |
| Xuất HR | Công việc lưu bền vững; lịch/worker; ACK/partial failure; dữ liệu sẵn sàng trước hạn |
| HR đã nhận nhưng mất ACK | Idempotency/tra cứu/đối soát; không tự đánh dấu thất bại rồi gửi trùng mù quáng |

Ranh giới transaction phải được diễn giải bên cạnh sequence. Một transaction DB không trải xuyên HTTP và thiết bị ngoài. "Async" không có nghĩa không cần biết dữ liệu có đến HR hay không.

## 7. V-04: Triển khai vật lý khởi đầu

**Phương án giả định:** online với ứng dụng trung tâm. Trung tâm có thể on-prem hoặc cloud; vị trí chưa được đề quy định. Sơ đồ chưa biểu diễn HA; số instance chưa chốt. Mỗi khối trạm đại diện cho một nhóm trạm, không kết luận có đúng một trạm tại mỗi nhà máy.

```mermaid
flowchart TB
    Phone["Smartphone / trình duyệt nhân viên"]
    Browser["Trình duyệt người dùng quản trị/báo cáo"]
    subgraph BD["Nhà máy Bình Dương - LAN"]
        ScanBD["Máy quét QR"] --> ClientBD["Thiết bị kiosk - Station Client"]
        ControllerBD["Controller turnstile hiện có"] --> GateBD["Cổng vật lý"]
    end
    subgraph LA["Nhà máy Long An - LAN"]
        ScanLA["Máy quét QR"] --> ClientLA["Thiết bị kiosk - Station Client"]
        ControllerLA["Controller turnstile hiện có"] --> GateLA["Cổng vật lý"]
    end
    subgraph Center["Môi trường trung tâm đề xuất - nơi đặt TODO"]
        WebHost["Web hosting node - Portal"]
        AppHost["Application node - API và Worker"]
        DBHost[("Database node")]
        AppHost -->|"Kết nối DB được bảo vệ"| DBHost
    end
    Phone -->|"HTTPS"| WebHost
    Browser -->|"HTTPS"| WebHost
    Phone -->|"Portal gọi API"| AppHost
    Browser -->|"Portal gọi API"| AppHost
    ClientBD -->|"API qua đường mạng A-01"| AppHost
    ClientLA -->|"API qua đường mạng A-01"| AppHost
    AppHost -->|"API thiết bị, route cần xác nhận"| ControllerBD
    AppHost -->|"API thiết bị, route cần xác nhận"| ControllerLA
    AppHost -->|"HR API, vị trí ngoài chưa biết"| HR["HR/Payroll - hạ tầng hiện có"]
```

Chú giải: subgraph nhà máy/trung tâm biểu diễn môi trường triển khai; các hộp node mô tả nơi chạy thiết bị/phần mềm; controller/cổng/HR hiện có không phải ứng dụng nhóm viết lại. Mũi tên từ smartphone/browser tới API biểu diễn frontend chạy trên thiết bị người dùng gọi backend.

TV2/TV5 phải xác nhận khả năng route tới API turnstile. Nếu API chỉ ở LAN và backend không truy cập được, thêm connector tại nhà máy hoặc thay topology có lý do. Không giả định API controller đã mở Internet công khai. Edge/connector là đề xuất có điều kiện, cần cập nhật component/runtime và ADR.

TODO: bổ sung nơi chạy thật của Portal/API/Worker/DB, cách quản lý cấu hình/secret, đường mạng/trust boundary, clock sync và backup. Nếu nhóm đề xuất HA hoặc offline, ghi mục tiêu phục hồi, mức sao lưu/replica, đồng bộ và giới hạn; không vẽ hai instance rồi khẳng định không mất dữ liệu.

## 8. V-05 và V-06: Dữ liệu và bảo mật

V-05 dùng [ERD, ownership và ràng buộc dữ liệu](../frontend-backend-database.md). Phải giải thích dữ liệu gốc, nguồn xác nhận event, thời điểm, sự khác nhau giữa attempt/event/audit/export và cách gửi lại an toàn.

V-06 dùng [ma trận quyền](../frontend-backend-database.md) và [QA-03/QA-04](quality-attributes.md). Những ranh giới cần phân tích:

- Smartphone/browser và kiosk tới backend: danh tính người dùng khác danh tính thiết bị; mọi request cần quyền phù hợp.
- Backend/worker tới DB: quyền truy cập có giới hạn, ownership và dữ liệu cá nhân.
- TMC tới turnstile/HR: hợp đồng, xác thực, secret/key, timeout và nội dung dữ liệu gửi.
- Log/audit/backup: cũng có dữ liệu nhạy cảm và cần quyền/retention, không chỉ DB nghiệp vụ.

TODO: vẽ trust boundary nếu nó giúp giải thích lựa chọn; không tự thêm luật/chuẩn pháp lý mà chưa xác định áp dụng.

## 9. Quy tắc nhất quán giữa các góc nhìn

1. Mọi container chạy phần mềm trong V-02 được ánh xạ lên node ở V-04; không thêm một service vật lý chưa được mô tả logic.
2. Thành phần trong sequence tồn tại trong V-02 hoặc được đánh dấu hệ thống ngoài.
3. Entity do TV5 thiết kế có module sở hữu và luồng tạo/cập nhật rõ.
4. Chính sách A-02 nhất quán giữa UC-05, runtime, ERD và QA-02.
5. Quyền/scope trên frontend phải có enforcement backend tương ứng.
6. Không thay giả định bằng khả năng thiết bị đã xác nhận; giữ trạng thái TBD/UNKNOWN ở nơi cần.
7. Có title, scope, legend, trạng thái và diễn giải cho hình; đặt tên/protocol/technology rõ khi đã được chọn.

## 10. Điều kiện hoàn thành cho TV2

- [ ] Trình bày quá trình từ yêu cầu đến kiến trúc logic/vật lý theo phương án nhóm chọn.
- [ ] Có nhiều góc nhìn giải quyết các concern cụ thể, gồm triển khai.
- [ ] Sơ đồ context/container giữ đúng abstraction và ranh giới.
- [ ] Runtime và data dùng cùng tên/giả định với TV4/TV5.
- [ ] Topology có đường tích hợp cổng tại cả hai nhà máy hoặc ghi rõ điểm chưa xác nhận.
- [ ] QA/rủi ro được xem xét; không tuyên bố đã đạt hiệu năng/HA khi chưa có bằng chứng.
