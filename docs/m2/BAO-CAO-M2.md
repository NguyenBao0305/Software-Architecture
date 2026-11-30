# Báo cáo Assignment M2 — Hệ thống chấm công và kiểm soát ra vào TMC

Bản tổng hợp gồm yêu cầu, đặc tả kiến trúc, phần hiện thực và bằng chứng kiểm thử. Luồng chạy chung của bản demo dùng React, Java 21 / Spring Boot và PostgreSQL. Các module và bài kiểm thử đóng góp của thành viên được ghi theo môi trường đã kiểm chứng.

**GitHub:** [Repository Software-Architecture](https://github.com/NguyenBao0305/Software-Architecture). Cập nhật commit hoặc tag khi chốt bản nộp. [Phân công M2](PHAN-CONG-M2.md) · [Chạy và demo](CHAY-VA-DEMO.md).

## 1. Bối cảnh, Mục tiêu và Phạm vi (TV1)

### 1.1. Bối cảnh nghiệp vụ
- **[Đề]** Công ty Cổ phần Sản xuất TMC vận hành hai nhà máy: **Bình Dương (~800 nhân viên)** và **Long An (~600 nhân viên)**.
- **[Đề]** Hệ thống dùng mã QR trên smartphone (mobile app, web portal hoặc email) để nhận diện nhân viên khi qua cổng xoay (turnstile), mở cổng và ghi nhận đồng thời giao dịch chấm công (IN/OUT).
- **[Đề]** Tích hợp với hai hệ thống có sẵn: **HR/Payroll System** (dữ liệu chấm công tháng trước phải sẵn sàng đối soát **trước 12:00 ngày đầu tháng sau**) và **Turnstile Control System** (API đóng/mở cổng).

### 1.2. Hai vấn đề mới phát sinh ở M2 (`Issues Encountered`)
1. **Mất kết nối trong khi xử lý giao dịch chấm công:** Cần bảo đảm giao dịch không mất bản ghi, không mở cổng lặp hoặc tạo công trùng khi mất kết nối giữa kiosk–Agent, Agent–Central hoặc Agent–controller.
2. **Mã QR tĩnh có thể bị lộ:** QR tĩnh 24 giờ tạo rủi ro kẻ xấu chụp ảnh để vào cổng trái phép hoặc chấm công gian lận.

### 1.3. Phạm vi hệ thống & Phạm vi code P0
- **Phạm vi thiết kế toàn hệ thống (giữ nguyên M1):** 5 nhóm chức năng đề bài (Quản lý người dùng & QR; Quản lý trạm cổng; Ghi sự kiện chấm công; Báo cáo & kiểm toán; Quản trị hệ thống), 6 nhóm tác nhân (Nhân viên, Giám sát sản xuất, HR, Bảo vệ, Quản trị hệ thống, Ban điều hành).
- **Ngoài phạm vi:** Quản lý khách đến thăm (visitor management) và tính lương (payroll calculation).
- **Phạm vi code P0 được chọn (Task 2):** Mô-đun chính **Access Control / Attendance Event Recording (UC05)**, kết hợp **UC03 (QR động)** và **UC11 (hoạt động offline & đồng bộ)** theo luồng: `Đăng nhập → Xin QR ngắn hạn → Quét tại kiosk → Agent xác minh & commit nguyên tử → Gọi cổng mô phỏng → Đồng bộ Central → Xem lịch sử công`.

---

## 2. Yêu cầu Chức năng (FR), Phi Chức năng (NFR) và Tiêu chí Thành công (TV1)

### 2.1. Phân biệt Yêu cầu Đề vs. Tham số Nhóm Đề xuất
| Hạng mục | Nguồn `[Đề]` | Tham số `[Nhóm đề xuất M1/M2]` |
| --- | --- | --- |
| Tải đánh giá | ~800 giao dịch / 30 phút / mỗi nhà máy | Giữ cả Bình Dương & Long An ở mức 800/30 phút; thêm kịch bản burst |
| Thời gian phản hồi | Kiosk `<= 2 giây` | Prototype TV1 dùng ngân sách gọi cổng 1 giây và TTL lệnh 2 giây. Thông số thực tế của demo Java cần đọc từ mã nguồn. |
| Hạn bàn giao HR | Trước `12:00` ngày 1 hằng tháng | Mục tiêu nội bộ `11:30`, múi giờ `Asia/Ho_Chi_Minh (UTC+07:00)` |
| Chính sách QR | Chống lộ QR tĩnh | Token động ký Ed25519, **TTL 30 giây**, **dùng một lần (`jti`)**, ràng buộc `aud` |
| Chính sách offline | Chống mất dữ liệu khi mất mạng | Policy snapshot tối đa **4 giờ** tại Agent; Outbox/Inbox bền vững |
| Chống quét lặp | Không ghi công trùng | Cửa sổ **10 giây** cùng nhân viên/nhà máy/chiều (BR-04) |

### 2.2. Danh mục FR/NFR kế thừa và cập nhật cho M2
- **Kế thừa M1 ([`docs/requirements.md`](../requirements.md)):** `FR-01`..`FR-07`, `INT-01`..`INT-04`, `NFR-01`..`NFR-09`, `BR-01`..`BR-12` (trừ phần QR 24 giờ ở `BR-02/BR-03` được thay thế bởi chính sách QR động M2).
- **Cập nhật M2:**
  - `FR-01.3-M2`: Phát QR động ngắn hạn qua `POST /api/v1/me/qr-tokens`; không phát mã qua `GET`.
  - `FR-03.4-M2`: Phân biệt 3 cơ chế chống lặp: (1) Retry kỹ thuật `(station_id, request_id)` + `payload_hash`, (2) Replay token `(issuer, jti)`, (3) Quét lặp nghiệp vụ 10 giây.
  - `FR-07-M2`: Giao dịch cục bộ nguyên tử qua `TransactionManagerPort`; điều khiển cổng chỉ chạy sau commit; trạng thái `UNKNOWN` không xóa công gốc.

### 2.3. Bảng truy vết Yêu cầu — Use Case — Ca kiểm thử
| Yêu cầu | UC liên quan | Ca kiểm thử | Phạm vi bằng chứng của TV1 |
| --- | --- | --- | --- |
| FR-03.1, FR-03.2, INT-01 | UC05 | T01 | **PASS** (TV1) |
| FR-01.3-M2, chống replay | UC03, UC05 | T02, T03, T04, T15, T16 | TV4 có kiểm thử riêng. Xem mục 5.2 cho kết quả và phần còn chờ. |
| FR-03.4-M2 (retry & conflict) | UC05 | T05, T06 | **PASS** (TV1) |
| BR-04 (chống lặp 10s & đổi chiều) | UC05 | T07, T08 | **PASS** (TV1) |
| FR-03.2, FR-03.3, NFR-02 (crash/commit) | UC05, UC11 | T09 | **PASS** (TV1) |
| FR-07, INT-04 (WAN/Outbox/Inbox) | UC11 | T10, T11, T12, T14, T17 | Chưa kiểm trong bộ test TV1. Xem mục 8 cho kết quả demo. |
| NFR-07, INT-01 (gate simulator) | UC05 | T13, T23 | Đã kiểm tra với simulator TV5 và adapter TV3. Xem mục 8. |
| NFR-03, NFR-04, NFR-09 (RBAC/audit/clock) | UC01, UC07 | T18, T19, T20 | Đã kiểm tra scope/audit qua API. Ca đồng hồ của TV1 chạy bằng clock thử nghiệm. |
| NFR-01 (tải 800/30m) | UC05 | T21 | Có bài tải thành phần của TV3. Tải kiosk đủ 30 phút chưa được xác nhận. |
| BR-10 (kỳ giờ Việt Nam) | UC06, UC08 | T22 | **PASS** (TV1) |

## 3. Lựa chọn và xây dựng kiến trúc

### 3.1. So sánh phương án

TMC cần ghi công tại hai nhà máy với tải khoảng 800 giao dịch trong 30 phút **tại mỗi nhà máy**. Kiosk phải phản hồi trong 2 giây theo ranh giới đo từ khi nhận đủ QR tới khi hiển thị kết quả công và trạng thái cổng. Luồng này cần tiếp tục có điều kiện khi mất đường truyền về trung tâm. Trung tâm chịu trách nhiệm quản lý quyền, cấp QR, hợp nhất dữ liệu và làm việc với HR/Payroll. [Đề M2, tr. 1–3](../../SA_CC_hk261_Assignment_M2.pdf) · [Báo cáo Phase 1, mục 2.3, 3 và 4.2](../../Report_Phase1_KTPM%20%281%29.pdf).

| Phương án | Áp dụng vào TMC | Đánh đổi |
| --- | --- | --- |
| Monolith phân lớp, quét qua trung tâm | Kiosk gửi lượt quét lên backend dùng chung. Dễ vận hành một nơi và dùng transaction trên DB trung tâm. | Mỗi lượt quét phụ thuộc WAN. Khi WAN gián đoạn, kiosk mất đường ghi công. Tách lớp theo kỹ thuật cũng cần thêm ranh giới giữa các nghiệp vụ để chia việc. |
| Modular monolith trung tâm kết hợp Gate Agent | Tổ chức backend trung tâm theo mô-đun. Mỗi nhà máy có một Agent ghi công vào DB cục bộ và điều khiển cổng qua LAN. Central nhận dữ liệu bất đồng bộ. | Hỗ trợ ghi công khi WAN mất nếu quyền, QR, đồng hồ và lưu trữ còn đủ điều kiện. Đổi lại cần quản lý snapshot, backlog, khử trùng và đối soát dữ liệu đến muộn. |
| Microservices theo nghiệp vụ | Có thể triển khai và mở rộng độc lập từng dịch vụ, chẳng hạn Reporting hay HR Integration. | Thêm giao tiếp mạng, quản lý phiên bản API và lỗi giữa dịch vụ. Cần xử lý riêng tính nguyên tử của lượt quét. Với hai nhà máy và phạm vi M2, lợi ích triển khai độc lập chưa có bằng chứng đủ lớn để bù chi phí này. |

Thiết kế M2 kế thừa **modular monolith tại trung tâm, một Gate Agent ghi chủ động trên mỗi nhà máy và Ports and Adapters tại các ranh giới tích hợp**. API và worker HR có thể chạy thành hai tiến trình từ cùng codebase. Gate Agent là cấu hình triển khai ở nhà máy. Outbox chuyển sự kiện bất đồng bộ lên trung tâm, còn quyết định quét và việc hiển thị kết quả diễn ra tại nhà máy. Có thể xem xét tách dịch vụ khi số đo tải hoặc nhu cầu triển khai độc lập của một mô-đun cho thấy lợi ích cụ thể. [Báo cáo Phase 1, mục 3, 5.1 và 7.1](../../Report_Phase1_KTPM%20%281%29.pdf).

### 3.2. Các bước xây dựng từ logic đến vật lý

1. **Xác định ranh giới.** TMC gồm Portal, Kiosk, Central và Gate Agent. Turnstile nhận lệnh từ Agent. HR/Payroll cung cấp dữ liệu nhân viên và tiếp nhận dữ liệu chấm công qua adapter ở trung tâm.
2. **Phân rã theo nghiệp vụ.** Xác định 11 mô-đun, chủ sở hữu dữ liệu và hợp đồng giữa các mô-đun. Use case quét điều phối phần đọc quyền, kiểm QR, ghi công, audit và Outbox trong một đơn vị giao dịch.
3. **Tách hai đường xử lý.** Kiosk → Agent → DB/cổng là đường phản hồi tại trạm. Agent → Central → HR/Payroll là đường đồng bộ và tích hợp nền. Central phát token QR ngắn hạn và snapshot quyền. Agent kiểm chúng bằng khóa công khai và dữ liệu đã lưu cục bộ.
4. **Đặt ranh giới nhất quán.** Agent commit công và Outbox trước khi điều khiển cổng. Central commit sự kiện và Inbox trước khi xác nhận. Tách ba kết quả công, lệnh cổng và đồng bộ để lỗi mạng ở một đường không làm sai trạng thái của đường khác.
5. **Ánh xạ sang hạ tầng.** Bố trí ba DB logic có lưu trữ độc lập, gồm một DB trung tâm và một DB tại mỗi nhà máy. Hai Agent chạy cùng bản phần mềm với cấu hình và danh tính riêng. Hai LAN nối trung tâm qua WAN bằng kênh được xác thực.
6. **Gắn quyết định với phép thử.** Đo trọn đường kiosk, đối chiếu dữ liệu trước/sau sự cố và kiểm tra quyền ở các ranh giới. Dùng simulator để gây lỗi có kiểm soát trước khi đối chiếu hợp đồng thiết bị thực tế.

| Tiêu chí dẫn dắt thiết kế | Biện pháp kiến trúc | Bằng chứng cần thu |
| --- | --- | --- |
| Phản hồi kiosk ≤ 2 giây | Quét và kiểm quyền tại LAN. Chạy đồng bộ/HR ngoài đường phản hồi. Giới hạn thời gian chờ cổng trong ngân sách kiosk. | T21 đo đến khi UI hiển thị ở cả hai nhà máy, lưu số lượt vượt hạn và đối chiếu số công. |
| Bảo toàn công đã commit | Transaction công + Outbox, Inbox + sự kiện tại Central, gửi lại theo định danh bất biến. | T09–T12 đối chiếu hàng công, Outbox, Inbox theo ID sau crash, mất WAN và mất ACK. |
| Kiểm soát QR và quyền | QR ngắn hạn ràng buộc nhà máy, kiểm chữ ký, sổ sử dụng token và policy có hạn. | T02–T04 kiểm QR, T15–T17 kiểm hết hạn/đến muộn, T18–T19 kiểm scope và dấu vết. |
| HR có dữ liệu đủ kỳ trước 12:00 | Giữ giờ gốc, đối soát độ đầy đủ theo nhà máy và bằng chứng tiếp nhận HR. | T22 kiểm ranh giới tháng. T24 mở rộng kiểm tiếp nhận một phần và đối soát kỳ. |

## 4. Các góc nhìn kiến trúc

Ba góc nhìn lần lượt mô tả cấu trúc mã, các thành phần giao tiếp khi chạy và vị trí triển khai. Cấu trúc mô-đun là cơ sở để phân việc, còn sơ đồ triển khai thể hiện nơi dữ liệu và tiến trình thật sự tồn tại. [SEI Views and Beyond, mục 2.2](https://www.sei.cmu.edu/documents/2072/2005_004_001_14498.pdf).

### 4.1. Module view

```mermaid
flowchart LR
    BOOT[Central và Agent] --> API[API và tác vụ nền]
    BOOT --> INFRA[Infrastructure]
    API --> APP[Application]
    APP --> CORE[Domain và ports]
    INFRA -->|Hiện thực port| CORE
```

Mũi tên biểu thị phụ thuộc mã nguồn. Composition root của mỗi ứng dụng chọn adapter và nối vào use case. Lõi nghiệp vụ khai báo giao diện lưu công, xác minh QR, phát sự kiện và gửi lệnh. Adapter PostgreSQL, HTTP và simulator hiện thực giao diện đó. Application sở hữu ranh giới giao dịch. Repository của các mô-đun dùng chung transaction context khi thao tác phải commit cùng nhau. Mỗi mô-đun ghi dữ liệu của mình qua giao diện nội bộ. [Báo cáo Phase 1, mục 3.4 và 5.3](../../Report_Phase1_KTPM%20%281%29.pdf).

| Mô-đun | Vị trí và dữ liệu chịu trách nhiệm | Phạm vi dự kiến |
| --- | --- | --- |
| Identity & Access | Central quản lý danh tính và quyền. Agent đọc quyền đã chuyển thành snapshot và danh tính thiết bị. | P0 xác thực, kiểm scope và ánh xạ thiết bị. |
| QR Credential | Central phát token. Agent xác minh token và quản lý việc sử dụng `jti` trong giao dịch quét. | P0 QR động. |
| Gate Station | Central quản lý cấu hình. Agent giữ cấu hình đã áp dụng, gồm trạm, nhà máy, chiều và cổng. | P0 cấu hình seed. P1 quản trị và xác nhận phiên bản cấu hình. |
| Access Control | Agent xử lý `AccessAttempt`, chống lặp và vòng đời `GateCommand`. | P0 quét và điều khiển qua simulator. |
| Attendance | Agent sở hữu sự kiện công gốc. Central sở hữu bản hợp nhất dùng để truy vấn. | P0 ghi công và lịch sử cá nhân. |
| Sync | Agent giữ Outbox. Central giữ Inbox, dấu ACK và tiến độ theo Agent/epoch. | P0 đồng bộ sự kiện và snapshot. P2 đối soát đủ kỳ bằng manifest. |
| Audit | Agent và Central lưu dấu vết tại nơi thực hiện hành động. | P0 audit cho thao tác được hiện thực. |
| Reporting | Central đọc dữ liệu đã hợp nhất và độ đầy đủ từ Sync. | P1 báo cáo tháng. |
| HR Integration | Worker Central quản lý lô gửi, bằng chứng tiếp nhận và đồng bộ nguồn HR. | P1 mô phỏng tích hợp cơ bản. P2 tiếp nhận một phần và đối soát đầy đủ. |
| Adjustment | Central lưu yêu cầu, phê duyệt và phiên bản điều chỉnh. | P2 UC10. |
| Administration | Central quản lý cấu hình và giám sát thông qua mô-đun sở hữu dữ liệu. | P0 seed cấu hình. P1 màn hình vận hành và trạng thái đồng bộ. |

Trong hiện thực Spring Boot, package `shared` chứa định dạng đồng bộ, kiểm chữ ký và ghi audit dùng chung. Nơi phát QR và khóa ký riêng chỉ thuộc profile Central. Adapter cổng mô phỏng dùng cùng hợp đồng gửi lệnh của Agent. Khả năng tra cứu cổng thật phụ thuộc giao diện của nhà cung cấp.

Các phụ thuộc chính của đường quét nằm trong package `agent`. `AgentApi` gọi `ScanStore` và `GateDispatch`. `ScanStore` xác thực Gate Station, dùng `AgentPolicy` để lấy quyền và kiểm QR, rồi ghi scan, sổ QR đã dùng, chấm công, audit và `Outbox` trong một transaction. Sau commit, `GateDispatch` dùng `GateTransactions` để quản lý lệnh và gọi `GatePort`. `GateSimulator` hiện thực port này. `SyncWorker` chuyển Outbox đến `InboxReceiver` trong package `central`. Hai profile dùng chung định dạng sự kiện và xác minh chữ ký từ package `shared`.

### 4.2. Component-and-connector view

```mermaid
flowchart LR
    PORTAL[Portal] -->|HTTPS| CENTRAL[Central API]
    PORTAL <-->|OIDC| IDP[Nhà cung cấp danh tính]
    KIOSK[Kiosk] -->|HTTPS LAN| AGENT[Gate Agent]
    AGENT -->|Ghi công| EDGE_DB[(Agent DB)]
    AGENT -->|Lệnh qua LAN| GATE[Turnstile hoặc simulator]
    SYNC[Tác vụ sync] -->|Outbox và policy| EDGE_DB
    SYNC -->|HTTPS WAN| CENTRAL
    CENTRAL -->|Sự kiện và Inbox| CENTRAL_DB[(Central DB)]
    HR_WORKER[Worker HR - mở rộng] -->|Lô gửi và receipt| CENTRAL_DB
    HR_WORKER <-->|API HR| HR[HR và Payroll]
```

Mũi tên một chiều biểu thị bên khởi tạo thao tác. Portal yêu cầu QR và đọc lịch sử qua Central API. Kiosk gửi lượt quét và tra cứu qua LAN. Tác vụ sync đọc Outbox, gửi sự kiện và lấy snapshot qua WAN do Agent khởi tạo, rồi lưu ACK hoặc snapshot vào Agent DB. Mỗi POST/GET có phản hồi HTTP. Nghiệp vụ đồng bộ chạy bất đồng bộ so với lượt quét và có thể là tác vụ nền trong tiến trình Gate Agent ở P0. Quản trị viên, bảo vệ và các vai trò khác truy cập chức năng theo quyền qua Portal hoặc giao diện trạm. IAM tại backend kiểm phạm vi dữ liệu. Người vận hành cổng xem kết quả điều khiển riêng với trạng thái ghi công.

### 4.3. Allocation view

```mermaid
flowchart TB
    PHONE[Điện thoại nhân viên]
    subgraph CENTER[Trung tâm]
        PORTAL[Portal web]
        CENTRAL[Central API]
        IDP[IdP - OIDC]
        CDB[(Central DB)]
        WORKER[Worker HR - mở rộng]
        PORTAL --> CENTRAL
        PORTAL --> IDP
        CENTRAL --> CDB
        WORKER --> CDB
    end
    subgraph BD[Bình Dương - LAN]
        BK[Kiosk và đầu đọc]
        BA[Gate Agent BD]
        BDB[(DB Bình Dương)]
        BG[Cổng hoặc simulator BD]
        BK --> BA
        BA --> BDB
        BA --> BG
    end
    subgraph LA[Long An - LAN]
        LK[Kiosk và đầu đọc]
        LAG[Gate Agent LA]
        LDB[(DB Long An)]
        LG[Cổng hoặc simulator LA]
        LK --> LAG
        LAG --> LDB
        LAG --> LG
    end
    PHONE -->|HTTPS qua Internet| PORTAL
    BA -->|HTTPS qua WAN| CENTRAL
    LAG -->|HTTPS qua WAN| CENTRAL
    WORKER -->|API tích hợp| HR[HR và Payroll]
```

| Vị trí | Tiến trình và cấu hình dự kiến | Lưu trữ, quyền và điểm lỗi |
| --- | --- | --- |
| Trung tâm | `backend/` với profile `central` và màn hình Portal trong `frontend/`. IdP và worker HR thuộc thiết kế triển khai toàn hệ thống. | PostgreSQL trung tâm có volume riêng. Khóa ký riêng ở runtime Central. Dừng Central làm gián đoạn cấp QR và nhận sync. |
| Bình Dương | `backend/` với profile `agent`, `factory_id=BD`, danh tính thiết bị riêng và màn hình kiosk trong `frontend/`. | DB, volume và dữ liệu quyền riêng. Agent giữ khóa xác minh công khai. |
| Long An | Cùng ứng dụng Agent/Kiosk với `factory_id=LA` và danh tính riêng của Long An. | DB và volume độc lập với Bình Dương. Lỗi một nhà máy không làm dừng Agent nhà máy còn lại. |
| Môi trường demo P0 | Compose đặt Central, hai Agent, ba DB và frontend trên cùng máy. Turnstile simulator nằm sau port tại mỗi Agent. Demo xác thực người dùng bằng tài khoản Basic, mật khẩu lưu dạng BCrypt. | Mỗi DB có persistent volume riêng. Khi mô phỏng mất WAN, tác vụ Agent–Central dừng gọi Central. Kiosk–Agent, Agent–DB và simulator vẫn hoạt động. |

Thiết kế triển khai thật dùng HTTPS, mTLS cho thiết bị và OIDC cho người dùng. Demo dùng HTTP trên loopback và khóa xác thực riêng cho mỗi kiosk/Agent. Khi chỉ WAN bị mất, lượt quét vẫn có thể được ghi nếu QR/policy còn hạn, đồng hồ tin cậy và LAN, Agent, DB hoạt động. Nếu kiosk mất đường tới Agent, kiosk tra cứu lại bằng cùng `request_id` khi kết nối phục hồi hoặc báo cần hỗ trợ. Điện thoại có đường Internet riêng vẫn có thể lấy QR khi chỉ đường WAN phía Agent bị lỗi.

## 5. Cải tiến kiến trúc M2

### 5.1. Bảo toàn giao dịch và phục hồi sau sự cố

Thiết kế M1 đã đặt Agent và DB tại nhà máy. M2 cụ thể hóa các thời điểm có thể mất kết nối và cách xác định giao dịch đã commit. Kiosk giữ nguyên `request_id` và nội dung gửi để tra cứu hoặc gửi lại bằng chính danh tính trạm. Agent ghi `AccessAttempt`, kết quả sử dụng QR, audit và, với lượt được chấp nhận, sự kiện công, trạng thái chống lặp, lệnh nếu an toàn và Outbox. Các ghi liên quan dùng chung một transaction. Kiosk chỉ báo đã ghi công khi xác nhận được commit. Gọi controller sau commit, lưu `DISPATCHING` trước khi gửi và lưu kết quả cổng riêng. [Báo cáo Phase 1, mục 3.5, 5.4.4–5.4.5 và UC11](../../Report_Phase1_KTPM%20%281%29.pdf) · [AWS Transactional Outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html).

```mermaid
sequenceDiagram
    participant K as Kiosk
    participant A as Gate Agent
    participant D as Agent DB
    participant G as Cổng hoặc simulator
    participant S as Tác vụ đồng bộ
    participant C as Central API
    participant E as Central DB
    K->>A: Gửi QR và request_id
    A->>D: Commit lượt quét và Outbox
    D-->>A: Commit thành công
    opt Có lệnh được phép gửi
        A->>D: Lưu DISPATCHING
        A->>G: Gửi command_id
        G-->>A: Kết quả hoặc timeout
        A->>D: Lưu trạng thái cổng và Outbox
    end
    A-->>K: Trả kết quả công, cổng và sync
    S->>D: Đọc Outbox đã commit
    S->>C: Gửi thông điệp theo message_id
    C->>E: Commit sự kiện và InboxReceipt
    E-->>C: Commit thành công
    alt ACK đến Agent
        C-->>S: ACK COMMITTED
    else ACK bị mất
        S->>C: Gửi lại đúng message_id và hash
        C->>E: Đọc InboxReceipt đã commit
        C-->>S: ACK DUPLICATE
    end
    S->>D: Lưu ACK
```

Sơ đồ minh họa một lượt hợp lệ. Tác vụ đồng bộ chạy độc lập sau khi đọc được Outbox đã commit, kể cả khi adapter cổng còn đang chờ phản hồi. Trạng thái cổng cập nhật là thông điệp riêng, có `message_id` riêng và tham chiếu công gốc. Khi chỉ có bằng chứng controller nhận lệnh, trạng thái là `ACCEPTED`. `EXECUTED` chỉ có khi hợp đồng thiết bị xác nhận thực thi. Chỉ số công theo `SCAN_ACCEPTED` phản ánh lượt quét được chấp nhận. Việc xác nhận người đã đi qua cần tín hiệu riêng nếu thiết bị hỗ trợ.

| Điểm lỗi | Kết quả cần giữ |
| --- | --- |
| Kiosk mất phản hồi | Tra cứu hoặc retry cùng `(station_id, request_id)`. Cùng nội dung trả kết quả đã lưu khi có, kể cả QR đã hết hạn sau lúc xử lý. Nội dung khác trả xung đột. |
| Agent chưa commit hoặc chưa xác định được kết quả commit | Kiosk hiển thị chưa xác nhận và tra cứu lại. Agent chỉ chuyển sang điều khiển cổng sau khi có bằng chứng commit và trong thời hạn lệnh. |
| Controller timeout hoặc Agent restart khi lệnh đang `DISPATCHING` | Giữ công, coi kết quả lệnh là `UNKNOWN` khi thiếu bằng chứng. Tra cứu bằng `command_id` nếu thiết bị hỗ trợ hoặc chuyển bảo vệ xác minh. Không tự phát lại lệnh khi phục hồi. |
| Có lượt mới hợp lệ và lệnh cũ `UNKNOWN` của cùng nhân viên tại cùng trạm | Ghi công mới kèm `NEEDS_ASSISTANCE`. Agent giữ lệnh cũ và chặn tạo lệnh mở mới tại trạm đó. |
| Agent mất WAN hoặc Central mất DB | Agent giữ Outbox bền vững. Việc nhận lượt mới phụ thuộc điều kiện xử lý tại nhà máy và snapshot. Khi Central ổn định, gửi lại các dòng chưa ACK. |
| Central đã commit rồi mất ACK | Sự kiện và `InboxReceipt` đã tồn tại. Retry nhận lại ACK từ kết quả đã commit, không ghi thêm công hay tạo hiệu ứng ở cổng. |
| Central khôi phục từ bản sao cũ | Agent đọc `GET /sync/v1/checkpoint` để nhận epoch, seq liên tục cuối và hash. Sau khi kiểm hash tại điểm khớp, Agent đưa phần Outbox sau điểm đó về chờ gửi, giữ nguyên ID/hash kể cả khi từng ACK. Khi điểm kiểm tra xung đột, hệ thống giữ dữ liệu và báo lỗi đối soát. |

### 5.2. Cải tiến QR động và chống phát lại (TV4)

Đề M2 yêu cầu xử lý mất kết nối trong giao dịch chấm công và giảm rủi ro mã QR tĩnh bị lộ. Phần này cập nhật FR-01 (quản lý QR), FR-03 (ghi chấm công) và luồng mất kết nối của FR-07. Hai nhà máy vẫn ghi công qua Gate Agent tại chỗ. Central quản lý phiên, quyền cấp và khóa ký. Gate Agent xác minh bằng khóa công khai trong policy của nhà máy, ghi giao dịch cục bộ và gửi sự kiện về Central sau. Giới hạn kiosk 2 giây của đề cần được kiểm thử trong luồng tích hợp của nhóm. [Đề M2, tr. 2-3](../../SA_CC_hk261_Assignment_M2.pdf); [Phase 1, mục 2.3.5-2.3.6, 5.4.4, 6.3/6.5/6.11 và 7.2](../../Report_Phase1_KTPM%20%281%29.pdf)

#### ADR-0007 - QR ký số ngắn hạn, dùng một lần theo nhà máy

**Trạng thái:** Phương án P0 chuyển bảo vệ hỗ trợ khi hết QR và điện thoại mất kết nối Central đã chốt ngày 25/11/2026. Hồ sơ kỹ thuật do TV4 bàn giao để TV3 kiểm chéo. Thời hạn hồ sơ v1 của demo là 30 giây.

| Phương án | Đánh đổi |
| --- | --- |
| QR ký sẵn tối đa 24 giờ (M1) | Điện thoại offline lâu vẫn hiển thị được mã. Ảnh chụp có cửa sổ sử dụng dài và có thể quét lại. |
| QR ngắn hạn dùng một lần theo nhà máy | Agent tự xác minh trong LAN. Cần DB cục bộ để loại replay và điện thoại cần tới Central để lấy mã mới. |
| Tra cứu hoặc tiêu thụ token tại Central trong mỗi lượt | Kiểm tra tình trạng mới nhất ở một nơi. Kiosk phụ thuộc WAN và mất khả năng nhận lượt mới khi nhà máy bị cô lập. |

**Quyết định:** Chọn phương án thứ hai. `POST /api/v1/me/qr-tokens` phát JWS Ed25519, có `aud` là đúng một nhà máy và `jti` duy nhất cho mỗi lần phát. QR chỉ hợp lệ trong khoảng `nbf <= now < exp`, với `nbf = iat` và `exp = iat + 30` giây. Giữ một Agent ghi chủ động và một sổ sử dụng trên DB của mỗi nhà máy. Giữ nguyên ADR-0002 (commit công trước mở cổng) và ADR-0004 (policy tối đa 4 giờ, Outbox/Inbox). ADR này thay chính sách mã 24 giờ, mô hình một QR ACTIVE và thu hồi mã cũ khi cấp lại trong ADR-0003. Quy tắc quét lặp cùng chiều 10 giây của ADR-0003 vẫn áp dụng độc lập.

**Phân bổ:** Theo Chương 3-5 của môn học, giữ ranh giới mô-đun theo trách nhiệm và đánh giá đánh đổi bảo mật, tính sẵn sàng, độ trễ và vận hành. Mô-đun QR dùng Ports & Adapters theo thiết kế Phase 1. Trong module view, use case chấm công phụ thuộc `QrVerifier` và `QrRedemptionStore`. Trong C&C view, Portal gọi Central để cấp QR, còn Kiosk gọi Agent trong LAN và Agent đọc/ghi PostgreSQL. Trong allocation view, khóa riêng nằm trong Central, hai nhà máy giữ khóa công khai theo policy và sổ QR riêng. Các sơ đồ hành vi dưới đây bổ trợ ba view tổng thể của TV2. [Phase 1, mục 3.4-3.7 và 4.5](../../Report_Phase1_KTPM%20%281%29.pdf)

#### Phân tích mối đe dọa

| Kịch bản | Kiểm soát và giới hạn |
| --- | --- |
| Sửa QR, tự ký hoặc đưa token đăng nhập vào kiosk | Agent chỉ nhận Ed25519, đúng `typ`, `iss`, `v`, `kid` và chữ ký của khóa theo policy đã xác thực. Tách loại token QR khỏi token phiên. |
| Dùng ảnh QR ở nhà máy khác | So `aud` với nhà máy lấy từ danh tính/cấu hình trạm đã xác thực. Portal chỉ được xin mã cho nhà máy nhân viên có quyền. |
| Dùng lại QR cùng nhà máy | Khóa duy nhất `(issuer, jti)` và ghi trong transaction quét. Hai trạm cùng dùng một DB Agent. Dùng một token cho mỗi lượt IN hoặc OUT. |
| Người khác dùng ảnh còn hạn trước chủ mã | Token còn hạn, đúng nhà máy và chưa dùng vẫn có thể được chấp nhận. Thời hạn ngắn thu hẹp cửa sổ và sổ sử dụng chặn lần tiếp theo. Khi cần xác minh người, chuyển quy trình hỗ trợ của bảo vệ. |
| Mất điện thoại, khóa bị thay hoặc quyền bị thu hồi | Central ngừng cấp khi phiên/quyền bị vô hiệu. Agent áp dụng policy mới khi nhận được. Agent offline còn có thể dùng quyền và khóa cũ trong giới hạn lease. Phát khóa công khai đến Agent trước khi Central ký bằng `kid` mới trong luân chuyển thông thường. |
| Lộ QR qua kết quả API, cache, log hoặc đồng bộ | Chỉ trả token về Portal qua API cấp có `Cache-Control: no-store`. Không lưu token thô vào audit, DB nghiệp vụ hay Outbox. `sub` là tham chiếu nhân viên tối thiểu, JWT có chữ ký và đọc được payload. |

#### UC03 - Cấp và hiển thị QR động

**Tác nhân:** Nhân viên chọn một nhà máy được phép trong Portal. Central suy ra `employeeRef` từ phiên đã xác thực và truy vấn quyền hiện hành. Request chỉ nhận `factory_id`.

1. Portal gửi POST. Central kiểm phiên và quyền, cấp mã mới theo hồ sơ v1 và ghi audit cấp hoặc từ chối theo actor và nhà máy. Kết quả thành công có `token` và `expires_at` UTC. [Hợp đồng OpenAPI](../../contracts/qr/issue.openapi.yaml)
2. Portal hiển thị mã và đếm ngược, gọi POST khi cần làm mới. Các token khác `jti` có thể cùng hiệu lực trong cửa sổ chồng lấn. Mã trước tự hết hạn hoặc bị tiêu thụ khi quét.
3. GET cũ nếu được giữ để tương thích chỉ đọc trạng thái. P0 hiện thực POST, bỏ lưu một QR ACTIVE và bỏ truy xuất token thô đã lưu. Quản lý khóa, đình chỉ phiên và phân phối quyền thu hồi thuộc IAM/policy của TV2-TV3.
4. Khi không tới được Central, Portal chỉ hiển thị mã đã nhận còn hạn. Khi hết hạn, người dùng nhờ bảo vệ hỗ trợ. Bảo vệ xử lý theo quy trình đã phân quyền và ghi sự cố nếu cần.

```mermaid
stateDiagram-v2
    state "QR còn hạn và chưa dùng" as Ready
    state "Đã ghi nhận sử dụng" as Consumed
    state "Hết hạn" as Expired
    [*] --> Ready: Central cấp token
    Ready --> Consumed: Transaction ACCEPTED hoặc DUPLICATE_IGNORED commit
    Ready --> Expired: Agent đến exp
    Ready --> Ready: Transaction rollback khi token còn hạn
    Consumed --> [*]
    Expired --> [*]
```

#### UC05 - Quét, ghi công và phối hợp mở cổng

**Điều kiện:** Trạm đã xác thực, Agent có DB hoạt động, đồng hồ tin cậy và policy hợp lệ cho lượt quét mới. Chiều và nhà máy lấy theo cấu hình trạm.

1. Xác thực trạm, kiểm `(station_id, request_id)` và hash payload ổn định theo hợp đồng quét. Cùng khóa và hash lấy kết quả đã commit trước các kiểm tra hiệu lực dành cho lượt mới. Khác hash báo xung đột. Retry/tra cứu của trạm đã xác thực chỉ trả kết quả của chính trạm.
2. Với request mới, kiểm chữ ký và các claim, quyền nhân viên, trạm, policy và thời gian. Thực hiện kiểm lại sau khi chờ khóa nghiệp vụ trong transaction. Khi snapshot đổi trong lúc xử lý, xác minh lại theo snapshot mới. Khóa thứ tự theo nhân viên/nhà máy để kiểm lượt cùng chiều 10 giây.
3. Nếu QR hợp lệ, gọi `QrRedemptionStore.consume` trong transaction của use case. Nếu trùng `(issuer, jti)`, ghi audit và attempt replay. QR được chấp nhận hoặc bị bỏ qua do lặp nghiệp vụ đều được tiêu thụ khi commit. Cả rollback và trường hợp chưa xác nhận commit đều đi theo chính sách tra cứu request của UC05.
4. Đối với lượt chấp nhận, commit attempt, dấu sử dụng QR, công, trạng thái chống lặp, audit, Outbox và lệnh cổng nếu an toàn. Lượt lặp nghiệp vụ trả tham chiếu công cũ, không thêm công/lệnh. Chỉ sau commit mới gọi cổng. Lệnh cũ UNKNOWN vẫn theo chính sách Phase 1. Nếu gặp token hết hạn, policy hết hạn hoặc đồng hồ không tin cậy, từ chối lượt mới và hiển thị hướng dẫn hỗ trợ.

```mermaid
sequenceDiagram
    actor E as Nhân viên
    participant K as Kiosk đã xác thực
    participant A as Gate Agent
    participant D as DB nhà máy
    participant G as Turnstile
    E->>K: Hiển thị QR
    K->>A: Gửi token và request_id đã lưu
    A->>D: Tra cứu theo trạm và request_id
    alt Cùng request và hash đã commit
        D-->>A: Công và trạng thái đã lưu
        A-->>K: Trả kết quả kể cả QR đã hết hạn
    else Cùng request và khác hash
        A-->>K: Xung đột request
    else Request mới
        A->>A: Kiểm QR, đồng hồ, policy và quyền
        alt Không hợp lệ
            A->>D: Ghi attempt từ chối và audit khi có thể
            A-->>K: Lý do và hướng dẫn hỗ trợ
        else Hợp lệ
            A->>D: Khóa lượt và nhân viên, kiểm lại hiệu lực
            A->>D: Ghi QrRedemption theo issuer và jti
            alt Token đã dùng
                A->>D: Commit attempt replay và audit
                A-->>K: REPLAY_DETECTED
            else Lặp nghiệp vụ
                A->>D: Commit token đã dùng và attempt
                A-->>K: DUPLICATE_IGNORED và công cũ
            else Ghi công mới
                A->>D: Commit attempt, token, công, audit và Outbox
                opt Commit đã xác nhận và có lệnh an toàn
                    A->>G: Gửi lệnh đã lưu
                end
                A-->>K: Trạng thái công, cổng và sync
            end
        end
    end
```

#### UC11 - Nhận quét cục bộ và đồng bộ khi WAN phục hồi

| Tình huống | Hành vi |
| --- | --- |
| Agent mất WAN, điện thoại vẫn tới Central | Portal lấy QR mới. Agent dùng khóa công khai, policy còn hạn, LAN, DB và đồng hồ tin cậy để xử lý. |
| Điện thoại mất kết nối Central, QR còn hạn | Dùng mã đang hiển thị đến `exp`, nếu tất cả kiểm tra tại Agent đều đạt. |
| Điện thoại mất kết nối Central, QR đã hết hạn | Chuyển bảo vệ hỗ trợ theo P0. Portal không tự ký mã mới và không dùng mã tĩnh M1. |
| Policy hết hạn dù QR còn hạn | Dừng nhận lượt tự động mới. Thời hạn tối đa 4 giờ tính từ `issuedAt` của Central và không gia hạn khi tải lại bản cũ. |
| WAN trở lại sau khi QR hết hạn | Agent lấy policy mới và gửi Outbox đã commit. Central xử lý theo thời điểm quét gốc, ACK sau commit và không thực thi lại lệnh cổng. |

```mermaid
sequenceDiagram
    participant P as Portal
    participant C as Central
    participant A as Gate Agent
    participant D as DB nhà máy
    Note over A,D: WAN nhà máy mất, LAN và DB vẫn hoạt động
    alt Điện thoại tới được Central
        P->>C: POST xin QR mới qua kết nối di động
        C-->>P: QR và exp
    else Điện thoại không tới được Central
        Note over P: Giữ QR hiện có đến exp, sau đó nhờ bảo vệ
    end
    alt Có QR và policy hợp lệ khi quét
        A->>D: Commit UC05 và Outbox
    else QR hoặc policy hết hạn
        Note over A: Dừng nhận lượt quét tự động mới
    end
    Note over A,C: WAN phục hồi
    A->>C: Tải policy và gửi sự kiện đã commit
    C-->>A: ACK sau commit, giữ thời điểm công gốc
```

#### Hiện thực và ranh giới tích hợp của mô-đun TypeScript

- **Central:** `@tmc/qr/central` cung cấp `CentralQrIssuer` và `createQrIssueRouter`. Router dành cho Central dùng Express trong hướng triển khai TypeScript. TV3 cấp bộ nối phiên đã xác thực, kiểm quyền và audit; log trên đường đi chỉ giữ mã lý do và định danh đối chiếu. Khi mount router, dùng kiểm soát phiên/CSRF/rate limit của Central và tránh parser có giới hạn lớn hơn chạy trước router.
- **Agent:** `@tmc/qr` cung cấp verifier và các port. Adapter Agent TypeScript cần chuyển snapshot đã kiểm chữ ký và phạm vi thành `TrustedQrPolicy`, với `publicKeys` là khóa Ed25519 công khai và `kid` ổn định. TV1 vẫn kiểm quyền nhân viên và trạm trong use case. TV2/TV3 cung cấp `Clock` đáng tin cậy; hồ sơ v1 không có dung sai thời gian nên lệch đồng hồ có thể khiến token vừa cấp bị từ chối tạm thời.
- **PostgreSQL:** `@tmc/qr/postgres` cung cấp `PostgresQrRedemptions`. Migration `infra/migrations/agent/0001_qr_redemption.sql` chạy trên DB từng Agent. Adapter chỉ chạy câu lệnh trên `PoolClient` đã ở trong transaction của TV1. Dữ liệu gồm issuer, jti, attempt_id, thời điểm, hạn token và kết quả. `attempt_id` là khóa tham chiếu logic để ghép với schema của TV1. Khi thống nhất lưu giữ, QR ledger phải tồn tại ít nhất đến hết thời gian token còn hợp lệ; sổ request riêng phải giữ đủ cửa sổ retry. Chuyển Agent cần giữ sổ còn hiệu lực và cô lập máy cũ.
- **TV5:** Portal đọc `expires_at` UTC và ẩn mã khi hết hạn. Kiosk dùng `QR_EXPIRED`, `POLICY_UNAVAILABLE` và `CLOCK_UNTRUSTED` để hướng dẫn nhờ bảo vệ khi phù hợp. Khi timeout, gửi lại nguyên payload hoặc tra cứu đúng request, kể cả khi Portal đã hiển thị token khác. Các trạng thái công, cổng và sync hiển thị riêng.

**SOLID:** Issuer, verifier và adapter ghi token có trách nhiệm riêng. TV1 có thể nhận `QrVerifier`, `QrRedemptionStore` và `Clock` qua port. Test thay đồng hồ và bộ nối phiên để kiểm đúng thời điểm hết hạn và API bind chủ mã. Lần triển khai này cần tách hiệu lực chữ ký/thời gian khỏi hiệu lực sử dụng trong DB, vì token còn hạn có thể đã dùng và một QR hết hạn vẫn có thể đi kèm truy vấn retry hợp lệ. Chi phí là hợp đồng giữa lớp QR và transaction chấm công cần quy định rõ thứ tự xử lý. Cơ sở môn học dùng Chương 2 (SRP, ISP, DIP), Chương 3 (cohesion/coupling), Chương 4 (đặc tính chất lượng), Chương 5 (đánh đổi của kiến trúc phân tán) và Chương 6 (module, C&C, allocation).

#### Kết quả kiểm thử và audit TV4

Đã build và chạy trên Windows, Node.js 22.23.5 và 26.13.0, PostgreSQL 17.11 (DB tạm). Đã đạt 19 kiểm thử và kiểm thử con trên bộ QR/API cùng 7 kiểm thử PostgreSQL. Bộ kiểm thử API dùng HTTP cục bộ và adapter phiên/audit thử nghiệm. Bộ DB chạy migration QR thực, dùng các bảng và luồng chấm công thử nghiệm để kiểm transaction. [Ca kiểm thử QR](../../tests/qr/qr.test.mjs); [Ca kiểm thử PostgreSQL](../../tests/qr/qr-postgres.test.mjs)

| Mã | Kết quả đã quan sát | Phần tích hợp cần xác nhận |
| --- | --- | --- |
| T02 | PASS. Từ chối QR sửa payload/chữ ký, sai issuer/audience/kid/typ/alg/v, mã hết hạn và token ngoài hồ sơ. Audit thử nghiệm chỉ có metadata, không có QR. | Soát log thực tế ở reverse proxy, Central, Agent và audit TV3. |
| T03-T04 | PASS. Request mới với token đã dùng bị từ chối. Hai trạm tranh một token chỉ thêm một công, lệnh và Outbox trong fixture. Hai transaction tranh khóa duy nhất chỉ một bên tiêu thụ. | Kiểm luồng chính trên Agent và simulator sau khi ghép TV1/TV2/TV5. |
| T05, T07, T08 | PASS ở fixture DB. Retry sau hết hạn trả công gốc; mã bị bỏ qua do lặp đã được tiêu thụ; IN → OUT → IN ghi đủ ba lượt. | Chạy lại với API kiosk và transaction TV1. |
| T15 | PASS ở verifier trước, đúng và sau hạn policy. QR bị chặn tại exp, policy trên 4 giờ và đồng hồ không tin cậy bị chặn. | Chạy lại khi Agent nhận policy ký thật và bị cắt WAN. |
| T16 | PASS ở verifier cho token còn hạn, hết hạn và từ chối QR M1. | Chưa chạy UI Portal/Kiosk và fallback bảo vệ. |
| Rollback | PASS ở PostgreSQL. Lỗi trước commit để lại 0 dấu dùng, công, lệnh, Outbox và attempt. Gửi lại hợp lệ thành công. | Chạy fault injection của Agent khi có luồng tích hợp. |

**Kết luận audit theo phân công:** TV4-01 và TV4-04 đã có thiết kế, phân tích đe dọa, ADR đề xuất và sơ đồ nguồn. TV4-02 và TV4-03 đã có code, hợp đồng, kiểm thử API và kiểm thử transaction. TV4-05 đã chạy bộ thử thuộc TV4. Trạng thái tích hợp và kiểm chéo của cả nhóm theo các điểm phụ thuộc bên dưới.

**Điểm cần theo dõi khi ghép:** TV1 phải kiểm retry trước điều kiện hiệu lực của lượt mới, sử dụng cùng transaction cho QR và công, rồi mới điều khiển cổng. TV2 phải giữ thời hạn tuyệt đối của policy và bảo vệ ranh giới khóa ký trung tâm. TV3 cần kiểm chéo ADR, phiên, quyền và log. TV5 cần chạy ca hết QR và nhờ bảo vệ trên UI thật. Bài đo tải 800 lượt/30 phút/nhà máy và ngưỡng 2 giây thuộc luồng P0 hoàn chỉnh. Khi chuẩn bị tải, cấp QR ngay trước từng lượt và dùng dữ liệu nhân viên phủ đủ hai nhà máy để các lượt hợp lệ không bị quy tắc chống lặp loại nhầm.

**Nguồn kỹ thuật:** [RFC 7519 mục 4.1 - JWT claims](https://www.rfc-editor.org/rfc/rfc7519.html#section-4.1); [RFC 8725 mục 3 - kiểm tra thuật toán, issuer, audience và kiểu token](https://www.rfc-editor.org/rfc/rfc8725.html#section-3); [RFC 9864 mục 2.2 - mã thuật toán Ed25519](https://www.rfc-editor.org/rfc/rfc9864.html#section-2.2); [PostgreSQL 16 - INSERT ON CONFLICT](https://www.postgresql.org/docs/16/sql-insert.html#SQL-ON-CONFLICT)

#### Ranh giới ghi nhận của lõi TV1

- **Phân biệt 3 lớp chống lặp tại lõi Attendance (TV1 đã hiện thực):**
  1. *Retry kỹ thuật:* Khóa `UNIQUE(station_id, request_id)` + `payload_hash`.
  2. *Replay token:* Khóa `PRIMARY KEY(issuer, jti)` trong `qr_redemptions` được ghi **cùng transaction** với `attendance_events`. Kể cả token rơi vào nhánh `DUPLICATE_IGNORED` (quét lặp 10s) vẫn bị đánh dấu đã dùng để không thể tái sử dụng sau cửa sổ 10s (`T07`).
  3. *Quét lặp nghiệp vụ:* Khóa tuần tự theo `(employee_id, factory_id)` trong `employee_scan_states`; chặn quét lặp cùng chiều trong 10 giây nhưng vẫn cho phép `IN → OUT → IN` hợp lệ (`T08`).

## 6. Đặc tả tích hợp Central và Gate Agent

### 6.1. Đồng bộ sự kiện

Giữ đường dẫn `POST /sync/v1/events` theo M1. Đề xuất P0 gửi **một thông điệp mỗi request** để xác nhận và xử lý lỗi theo từng dòng. Endpoint dựa vào danh tính đã xác thực và registry của Central để xác định Agent, nhà máy và epoch được phép gửi, rồi so khớp nội dung. Đây là API nội bộ của TMC.

| Trường | Quy ước P0 |
| --- | --- |
| `schema_version`, `type` | Phiên bản `1`. Dùng `attendance.recorded` cho sự kiện công và `gate.result.updated` cho cập nhật cổng. |
| `message_id` | Định danh toàn cục do Agent cấp một lần cho một bản ghi Outbox. Giữ nguyên ở mọi lần gửi lại. |
| `agent_id`, `factory_id`, `epoch`, `seq` | Nguồn và thứ tự. `epoch` do đăng ký/cấp lại Agent xác lập. `seq` tăng từ 1 theo cặp `(agent_id, epoch)` bằng bộ đếm cập nhật trong cùng transaction tạo Outbox. Restart thường giữ epoch và bộ đếm cũ. |
| `payload` | `attendance.recorded` chứa `event_id`, `station_id`, `employee_ref`, `direction`, `occurred_at`, `source` và `command_id` (null nếu không có lệnh). Bản cập nhật cổng chứa `event_id`, `command_id`, `status`, `updated_at`. Thời gian truyền ở UTC, dùng định dạng như ví dụ. |
| `hash` | SHA-256 dạng hex viết thường trên byte UTF-8 của JSON chuẩn hóa theo JCS, gồm toàn bộ envelope trừ `hash`. Agent giữ nguyên envelope đã ghi, Central tự tính lại. Hash hỗ trợ đối chiếu nội dung và danh tính nguồn được xác thực qua kênh truyền. |

`seq` dùng số nguyên dương trong giới hạn số nguyên an toàn của JavaScript cho v1. Bộ đếm giao dịch tránh sinh số thứ tự từ một transaction rollback. Hai giá trị khác nhau phải được phân biệt rõ: `event_id` nhận diện một công và `message_id` nhận diện một thông điệp. Sự kiện công và bản cập nhật cổng có thể cùng `event_id` nhưng luôn khác `message_id` và `seq`. Payload không mang token QR, mật khẩu hoặc khóa riêng. [Báo cáo Phase 1, mục 5.4.7 và 5.5.3](../../Report_Phase1_KTPM%20%281%29.pdf) · [RFC 8785 về JCS](https://www.rfc-editor.org/rfc/rfc8785.html).

Ví dụ request với dữ liệu giả lập. Giá trị `hash` áp dụng cho đúng nội dung còn lại của ví dụ.

```json
{
  "schema_version": 1,
  "type": "attendance.recorded",
  "message_id": "8e623ed1-5174-4522-9b98-e508bd6ce3e2",
  "agent_id": "BD-01",
  "factory_id": "BD",
  "epoch": 1,
  "seq": 1,
  "payload": {
    "event_id": "540e91a6-e14d-4e38-8e3a-79efaf5063ec",
    "station_id": "BD-IN-01",
    "employee_ref": "EMP-DEMO-01",
    "direction": "IN",
    "occurred_at": "2026-11-26T23:30:00Z",
    "source": "SCAN_ACCEPTED",
    "command_id": "e110d66a-4d4f-4c2c-b786-8b857f3dbc43"
  },
  "hash": "c86ec34c8f18714a7cde879aef5163fd6f9206df1aade4da7fd3fef3643f4110"
}
```

Ví dụ ACK sau khi Central commit thành công.

```json
{
  "status": "COMMITTED",
  "message_id": "8e623ed1-5174-4522-9b98-e508bd6ce3e2",
  "agent_id": "BD-01",
  "epoch": 1,
  "seq": 1,
  "hash": "c86ec34c8f18714a7cde879aef5163fd6f9206df1aade4da7fd3fef3643f4110"
}
```

| Kết quả | Central và Agent xử lý |
| --- | --- |
| `200 COMMITTED` | Central commit nghiệp vụ và `InboxReceipt` trong cùng transaction trước khi trả ACK. Agent chỉ đánh dấu `ACKED` nếu ID nguồn, epoch, seq và hash đều khớp thông điệp đang chờ. |
| `200 DUPLICATE` | Trùng cả `message_id`, nguồn, epoch, seq và hash của biên nhận đã commit. Central trả ACK tương đương. |
| `409 SYNC_CONFLICT` | Dùng lại `message_id` hoặc khóa `(agent_id, epoch, seq)` với định danh khác hoặc nội dung khác. Tương tự với `attendance.recorded` dùng lại `event_id` qua thông điệp khác. Giữ dữ liệu gốc, cách ly và cảnh báo. Không trả ACK. |
| `409 DEPENDENCY_PENDING` | Thiếu công gốc cho `gate.result.updated` hoặc thiếu bản tham chiếu nghiệp vụ có thể đến sau. Giữ chưa ACK, thử lại sau khi phụ thuộc được xử lý. Các lỗi được phân biệt bằng mã nghiệp vụ. |
| `401`, `403`, `422` | Lỗi danh tính, phạm vi hoặc schema/hash. Giữ thông điệp và báo vận hành sửa cấu hình/dữ liệu. |
| Timeout, mất mạng hoặc lỗi tạm thời `5xx` | Giữ bản ghi và retry có giãn cách, nhiễu ngẫu nhiên và giới hạn khoảng nghỉ. Sau restart đọc lại các thông điệp chưa ACK từ DB. |

Ràng buộc DB bảo vệ `message_id` và `(agent_id, epoch, seq)` tại Outbox/Inbox, cùng `event_id` tại bảng công ở Central. Nếu hai lần gửi cùng lúc cạnh tranh khóa duy nhất, Central đọc lại biên nhận đã commit để phân biệt retry với xung đột. Cập nhật cổng phải tham chiếu đúng công gốc, thuộc cùng nguồn và có `command_id` khớp giá trị đã nhận cùng công gốc. Cập nhật chỉ ghi trạng thái hiển thị tại Central.

Agent gửi tuần tự theo `seq` trong từng epoch ở P0. Các cập nhật cổng chỉ theo sau công gốc và không phát sinh thao tác vật lý ở Central. Nếu gặp bản tin xung đột hoặc lỗi cấu hình kéo dài, sender dừng dải bị lỗi để đối soát, giữ nguyên backlog và tiếp tục ghi cục bộ trong giới hạn lưu trữ. Luồng nhà máy còn lại chạy riêng. Central ghi nhận dải liên tục đã commit để theo dõi thiếu hụt. Heartbeat, `max(seq)` hoặc một ACK riêng lẻ chỉ cung cấp trạng thái đồng bộ, còn kết luận đủ kỳ cần manifest của mọi Agent/epoch liên quan và bằng chứng tiếp nhận HR. Bản P0 chưa triển khai kết luận đủ kỳ. [Báo cáo Phase 1, mục 5.4.7–5.4.8](../../Report_Phase1_KTPM%20%281%29.pdf).

### 6.2. Phân phối policy và chế độ tại nhà máy

`GET /sync/v1/policy?since_version=<version>` trả snapshot cho đúng nhà máy đã đăng ký. Central tạo snapshot ký số chứa `schema_version`, `factory_id`, `issuer`, `version`, `issued_at`, `expires_at`, quyền tối thiểu theo `employee_ref` và các khóa công khai cần để kiểm QR. Quyền trong snapshot áp dụng cho trạm/nhà máy và chiều phù hợp với cấu hình đã áp dụng. Cơ chế đề xuất trả `200` với snapshot đầy đủ đã ký hoặc `204` khi không có bản mới. Agent xác minh chữ ký bằng khóa policy tin cậy được cấu hình khi triển khai rồi kiểm schema, issuer, nhà máy, thời hạn, giới hạn 4 giờ và phiên bản. Khóa xác minh QR được cấp qua snapshot đã xác thực. Agent áp dụng bản mới bằng thao tác ghi nguyên tử và từ chối phiên bản lùi hoặc cùng phiên bản khác nội dung.

Central phát phiên bản mới nếu cần gia hạn policy, kể cả khi danh sách quyền giữ nguyên. `expires_at` tối đa 4 giờ từ `issued_at` theo M1. Trả `204`, lỗi mạng hoặc đọc lại cùng snapshot không làm đổi hạn đã ký. Khi Central chưa cấp được snapshot mới, Agent dùng bản cuối còn hạn và kiểm đồng hồ trước khi chấp nhận lượt mới. Khi quay vòng khóa, Central phân phối khóa xác minh mới trước lúc phát QR dựa vào khóa đó. Dữ liệu quyền thay đổi trong lúc mất WAN có thể chưa cập nhật tại Agent. Hạn tuyệt đối của policy giới hạn khoảng thời gian dùng quyền cũ. [Báo cáo Phase 1, mục 2.3.6, 5.4.7 và 5.5.3](../../Report_Phase1_KTPM%20%281%29.pdf).

| Chế độ | Điều kiện và hành vi |
| --- | --- |
| `ONLINE` | Đường tới Central hoạt động và điều kiện quét cục bộ đạt. Agent nhận lượt mới và đồng bộ nền. |
| `LOCAL` | Central tạm không tới được, nhưng snapshot còn hạn, đồng hồ tin cậy, LAN và DB đủ điều kiện. Agent xác minh từng QR còn hạn và lưu Outbox. |
| `HALTED` | Snapshot thiếu/hết hạn, đồng hồ không tin cậy hoặc hạ tầng quét cục bộ không an toàn. Agent dừng tự chấp nhận lượt mới. Kiosk báo cần hỗ trợ. Tra cứu dữ liệu đã lưu và đồng bộ backlog vẫn có thể tiếp tục nếu DB và kết nối cần thiết hoạt động. |

Chế độ phản ánh khả năng xử lý của Agent hoặc trạm. Một token hết hạn bị từ chối theo lượt, kể cả khi Agent đang `ONLINE` hoặc `LOCAL`. Khi cả điện thoại và nhà máy không tới được Central, token đã phát chỉ dùng đến `exp`. TTL QR demo dự kiến 30 giây theo kế hoạch M2. Hai thời hạn của token và snapshot độc lập. Incoming sync bảo toàn `occurred_at` ghi ở Agent và đánh giá thông tin lịch sử theo nguồn, thời điểm và phạm vi lúc ghi. TTL của QR tại thời điểm đồng bộ không làm mất công đã chấp nhận. Kỳ tháng dùng `Asia/Ho_Chi_Minh`, còn `received_at` do Central ghi để theo dõi trễ. [Hướng dẫn M2, mục 4.2–4.3](HUONG-DAN-M2.md).

### 6.3. Thay Agent và giới hạn phục hồi

Mỗi nhà máy có một Agent ghi chủ động và một sổ sử dụng token dùng chung cho mọi trạm của nhà máy. Khi thay Agent trong triển khai thật, cô lập Agent cũ khỏi kiosk và controller, bảo toàn Outbox, sổ QR đã dùng, lịch sử quét gần nhất và lệnh chưa xác định. Giữ trạm ở chế độ hỗ trợ đến khi phục hồi trạng thái cần thiết và xác lập mốc chuyển giao. Demo hỗ trợ restart với DB cũ và phục hồi dữ liệu trong cùng epoch. Quy trình tiếp nhận dữ liệu từ epoch cũ thuộc phần mở rộng.

Persistent volume hỗ trợ phục hồi sau khi tiến trình hoặc container restart. Mất vĩnh viễn ổ đĩa nhà máy trước khi có bản sao vẫn có thể mất phần chưa đồng bộ. Cửa sổ giữ Outbox đã ACK, chính sách backup và mục tiêu RPO/RTO cần chốt và đo riêng. Khi thiếu dữ liệu sau restore, hệ thống phải thể hiện kỳ chưa đầy đủ. [Báo cáo Phase 1, mục 5.4.7–5.4.8 và 7.3](../../Report_Phase1_KTPM%20%281%29.pdf).

## 7. Hiện thực mô-đun chính

Mô-đun ghi nhận chấm công hiện thực UC05 với hai phần hỗ trợ UC03 và UC11. React cung cấp màn hình nhân viên và trạm quét. Một bản build Spring Boot chạy profile `central` hoặc `agent`. PostgreSQL lưu giao dịch và dữ liệu giữa các lần khởi động. [Hướng dẫn chạy dự án](CHAY-VA-DEMO.md).

| Luồng | Mã nguồn chính | Hành vi đã hiện thực |
| --- | --- | --- |
| Nhân viên cấp QR | `CentralApi`, `CentralStore`, `SignedDocuments` | Kiểm người dùng và nhà máy được cấp quyền. Ký token Ed25519 có nhà máy đích, thời hạn và định danh dùng một lần. |
| Agent nhận quét | `AgentApi`, `AgentPolicy`, `ScanStore` | Xác thực trạm, lấy chiều từ cấu hình. Dùng transaction PostgreSQL để kiểm retry, đánh dấu QR đã dùng và ghi công/Outbox. |
| Điều khiển cổng | `GateDispatch`, `GateTransactions`, `GatePort` | Gửi lệnh sau commit. Simulator phân biệt tiếp nhận, đã thực thi, từ chối và mất phản hồi. Giữ trạng thái cần hỗ trợ khi còn lệnh chưa xác định. |
| Đồng bộ | `Outbox`, `SyncWorker`, `InboxReceiver` | Giữ công ở Agent khi mất WAN. Central commit trước ACK. Agent giữ thông điệp để gửi lại theo checkpoint khi phục hồi. |
| Lịch sử cá nhân | `CentralStore`, `frontend/src/main.jsx` | API truy vấn theo danh tính đã xác thực, lọc tháng theo giờ Việt Nam và hiển thị trạng thái cổng. |
| Phiên, báo cáo và audit | `PortalSessions`, `CentralSecurity`, `OperationsApi` | Phiên Bearer được thu hồi khi đăng xuất. API kiểm quyền theo chủ tài khoản, vai trò, nhà máy và bộ phận. Audit giữ mã đối chiếu và kết quả. |

### 7.1. Nguyên tắc SOLID và phản tư

| Nguyên tắc | Áp dụng trong hiện thực | Giới hạn hoặc hệ quả |
| --- | --- | --- |
| SRP | `ScanStore` sở hữu ranh giới ghi lượt quét, `GateDispatch` gọi cổng, `SyncWorker` gửi dữ liệu. | Một lượt có nhiều giao dịch ngắn. Cần chuyển trạng thái rõ giữa commit công, phát lệnh và ACK. |
| OCP | Có thể thay simulator bằng adapter khác thông qua `GatePort` và cấu hình bean của profile Agent. | Năng lực thiết bị mới cần được xác minh trước khi sử dụng. |
| LSP | `GatePort.Result` phân biệt `ACCEPTED`, `EXECUTED` và `UNKNOWN` để mọi adapter giữ cùng ý nghĩa nghiệp vụ. | Thiết bị chỉ xác nhận nhận lệnh phải trả `ACCEPTED`. Bằng chứng thực thi là điều kiện để trả `EXECUTED`. |
| ISP | Tách truy vấn kết quả khỏi quyền gửi lệnh ở API kiosk. Bridge TypeScript của TV3 cho phép adapter khai báo năng lực tra cứu tùy thiết bị. | Khi simulator không cung cấp bằng chứng, Agent giữ trạng thái cần xác minh. |
| DIP | `GateDispatch` nhận `GatePort` từ cấu hình Spring. Dữ liệu thời điểm được lấy qua `Clock`. | `ScanStore` và `InboxReceiver` vẫn dùng JDBC trong từng profile để giữ ranh giới transaction rõ trong bài tập. |

Khó khăn chính là mỗi lượt quét có ba kết quả có thể thay đổi ở các thời điểm khác nhau. Tách giao dịch công khỏi lời gọi cổng và đồng bộ giúp mô phỏng lỗi cổng hoặc mất ACK mà phần ghi công vẫn dùng cùng quy tắc. Giao diện cổng nhỏ giúp thay nguồn kết quả trong lúc kiểm thử. Chi phí của cách tách này là cần lưu thêm trạng thái và kiểm thử kỹ các lần chuyển tiếp sau restart hoặc mất kết nối.

### 7.2. Lõi chấm công TypeScript và đặc tả TV1

Phần này ghi đóng góp và cấu hình kiểm chứng riêng của TV1. Mô-đun TypeScript, migration và adapter SQLite dưới đây được giữ để tham chiếu và chạy kiểm thử. Luồng React/Spring Boot dùng ứng dụng và schema trong `backend/`.
- **PostgreSQL 16 Migration & Seed:**
  - [`infra/migrations/001_tv1_attendance_core.sql`](../../infra/migrations/001_tv1_attendance_core.sql): `factories`, `factory_sequences`, `gate_stations`, `employee_refs`, `access_attempts`, `attendance_events` (`UNIQUE(factory_id, local_seq)`), `employee_scan_states`, `gate_commands` (`UNIQUE(event_id)`), cùng bảng phối hợp `qr_redemptions` (`DEFERRABLE INITIALLY DEFERRED`), `sync_outbox` (kèm `agent_id`, `epoch`, `schema_version`), `audit_entries`.
  - [`infra/seed/001_seed_factories_stations.sql`](../../infra/seed/001_seed_factories_stations.sql): Seed 2 nhà máy (`BD`, `LA`), `factory_sequences`, 4 trạm (`BD-IN-01`, `BD-OUT-01`, `LA-IN-01`, `LA-OUT-01`) và nhân viên mẫu.
- **Hợp đồng API & Transaction:**
  - [`contracts/attendance/scan-api.md`](../../contracts/attendance/scan-api.md) (v1.1.0): `POST /agent/v1/scans`, `GET /agent/v1/scans/{requestId}`, `GET /api/v1/me/attendance`.
  - [`contracts/transaction/transaction-boundary.md`](../../contracts/transaction/transaction-boundary.md) (v1.1.0).
- **Mô-đun `packages/attendance/`:**
  - [`packages/attendance/src/types.ts`](../../packages/attendance/src/types.ts) & [`ports.ts`](../../packages/attendance/src/ports.ts): Các port bất đồng bộ (`async`) tách biệt theo ISP/DIP (`ClockPort`, `TransactionManagerPort`, `QrVerifierPort`, `QrRedemptionPort`, `GateDispatcherPort`, `GateStatusQueryPort`, `AttendanceHistoryReaderPort`, v.v.).
  - [`packages/attendance/src/scan-attendance.usecase.ts`](../../packages/attendance/src/scan-attendance.usecase.ts): `ScanAttendanceUseCase` (chặn mọi lệnh cổng chưa kết thúc `PENDING`/`DISPATCHING`/`UNKNOWN` kể cả ngược chiều, chuyển trạng thái `claimForDispatch` có điều kiện, kiểm tra `expiresAt` & ngân sách 1s, cập nhật đồng thời command/scan state/snapshot trong transaction ngắn), `QueryScanRetryUseCase`, và `RecoverGateCommandsUseCase`.
  - [`packages/attendance/src/attendance-query.service.ts`](../../packages/attendance/src/attendance-query.service.ts): `AttendanceQueryService` áp dụng chính sách quyền fail-closed nhất quán trên cả `/me/attendance` và `queryByScope` (`SYSTEM_ADMIN`, `SECURITY_GUARD`, `EXECUTIVE` bị chặn mặc định; `SUPERVISOR` bắt buộc có `allowedDepartments` khác rỗng; chuẩn hóa UTC cho `from`/`to`).
  - [`packages/attendance/src/vn-time.ts`](../../packages/attendance/src/vn-time.ts): Tính `vn_period` (`YYYY-MM`) theo `Asia/Ho_Chi_Minh (UTC+07:00)`.
  - [`packages/attendance/src/sqlite-adapter.ts`](../../packages/attendance/src/sqlite-adapter.ts): Adapter SQLite bền vững (`WAL`, `synchronous=FULL`, `foreign_keys=ON`) dùng chạy kiểm thử thật trên đĩa.

### 7.3. Giao diện, adapter cổng và luồng tương thích của TV5

TV5 đóng góp ứng dụng [Portal Vue](../../apps/portal/), [Kiosk Vue](../../apps/kiosk/), [cổng xoay mô phỏng](../../apps/turnstile-simulator/) và [API mẫu](../../apps/dev-mock-api/). Portal trình bày QR, thời hạn và lịch sử. Kiosk nhận dữ liệu từ đầu đọc dạng bàn phím, giữ định danh lượt khi gửi lại và hiển thị riêng trạng thái công, cổng và đồng bộ. Ảnh minh chứng có các tình huống [QR đang hiệu lực](assets/tv5/portal-qr.jpg), [quét thành công](assets/tv5/kiosk-thanh-cong.jpg), [mất WAN](assets/tv5/kiosk-mat-wan.jpg) và [cổng chưa xác nhận](assets/tv5/kiosk-cong-chua-xac-nhan.jpg).

[Gói `gate`](../../packages/gate/) cung cấp port, adapter HTTP và bộ xử lý kết quả cổng. [Gói `agent-wiring`](../../packages/agent-wiring/) nối verifier TV4 với các port dùng tại Agent trong hướng triển khai TypeScript. Bản chạy Spring Boot dùng `HttpGate` để gọi trực tiếp simulator TV5 trong từng LAN. Kiosk React giữ `request_id` theo trạm trong `sessionStorage`. QR và khóa trạm chỉ ở bộ nhớ trang. Bộ [test tương thích](../../tests/cross-team/) kiểm giao điểm giữa lõi chấm công TV1, QR TV4 và cổng TV5.

### 7.4. IAM, audit và adapter tương thích của TV3

ADR-0009 của TV3 chọn phiên demo, kiểm quyền phía máy chủ và lưu hash khóa thiết bị cho P0. Spring Boot lưu hash phiên Bearer, kiểm trạng thái tài khoản trên từng yêu cầu và cấp QR theo nhân viên đã đăng nhập. Nhân viên chỉ xem công của mình. HR và giám sát bị ràng buộc bởi nhà máy được cấp, giám sát còn phải đúng bộ phận. Bảo vệ đọc nhật ký nhà máy, điều hành chỉ đọc số liệu tổng hợp. Agent đưa kết quả audit vào Outbox cùng giao dịch xử lý lượt quét. Dữ liệu audit là định danh tác nhân, thao tác, kết quả và mã đối chiếu.

TV3 hiện thực [các bridge QR, đồng hồ và cổng](../../packages/core/) và [mô-đun IAM/Audit](../../packages/iam-audit/). Adapter giúp giữ đúng ý nghĩa `ACCEPTED`, `EXECUTED` và `UNKNOWN` dù hợp đồng TypeScript của TV1 và TV5 khác nhau. Cổng ghi audit tham gia transaction nghiệp vụ, còn quyền đọc do dịch vụ truy vấn kiểm tra. Ban đầu hai bộ test tham chiếu workspace tạm và đóng băng bộ đếm mở cổng. Sau khi ghép, chúng dùng trực tiếp mã TV1 trong repo và kiểm bộ đếm sau từng thao tác. [Phần bàn giao và reflection của TV3](../../TV3-BAO-CAO-M2.md).

## 8. Kiểm thử và đánh giá

Các dòng dưới đây mô tả tiêu chí nghiệm thu đầy đủ. Kết quả đã thu cho bản demo nằm dưới bảng. Các ca còn lại cần chạy với hai Agent và DB riêng, seed trạm IN/OUT, tài khoản giả lập, simulator cổng, đồng hồ kiểm thử và điểm gây lỗi trước/sau commit. Ghi lại cấu hình, phiên bản, ID giao dịch và số bản ghi cho mỗi lần chạy. [Hướng dẫn M2, mục 7](HUONG-DAN-M2.md#7-kế-hoạch-kiểm-thử-và-bằng-chứng).

| Mã ca | Thao tác | Bằng chứng và điều kiện đạt |
| --- | --- | --- |
| T09 | Dừng Agent trước commit và ngay sau commit. Khởi động lại với volume cũ. | Trước commit không có công, Outbox hay lệnh được gửi. Sau commit còn đúng một công và bản Outbox tương ứng. |
| T10 | Ngắt Agent–Central trong lúc quét với QR và policy còn hạn. | Một công được xác nhận tại Agent, UI phân biệt công/cổng/sync. Central chưa có công đó và Agent giữ backlog. |
| T11 | Cắt phản hồi sau khi Central đã commit. Cho sender retry. | Một sự kiện và một Inbox tại Central, ACK `DUPLICATE`, Agent cập nhật `ACKED`. Số lần cổng thực thi không tăng. |
| T12 | Giữ `message_id` hoặc bộ Agent/epoch/seq, đổi payload và tính lại hash hợp lệ. | `SYNC_CONFLICT`, bản gốc giữ nguyên, không có ACK và có cảnh báo đối soát. Hash sai được kiểm riêng bằng nhánh `422`. |
| T14 | Dừng Agent lúc lệnh đang `DISPATCHING`. Restart rồi gửi backlog. | Lệnh thiếu bằng chứng chuyển `UNKNOWN`. Công đã ghi vẫn có thể đồng bộ. Số lần thực thi tại simulator không tăng do restart/sync. |
| T15–T16 | Thử trước, đúng và sau `exp`/`expires_at`. Ngắt WAN rồi thử tải lại snapshot cũ. | Lượt mới chỉ được ghi khi cả hai còn hạn và hạ tầng đủ điều kiện. `204` hoặc snapshot lặp không gia hạn. Hết QR, điện thoại không tự phát mã mới. |
| T17 | Để QR hết hạn sau khi Agent đã commit. Khôi phục đường sync. | Central nhận đúng một công theo giờ gốc. ACK đồng bộ không phụ thuộc TTL QR tại thời điểm gửi. |
| T22 | Ghi hai lượt OUT hợp lệ từ hai nhân viên vào `2026-11-30T16:59:59Z` và `2026-11-30T17:00:00Z`, rồi gửi muộn. | SQL/Portal xếp lượt đầu vào tháng 11, lượt sau vào tháng 12 theo `occurred_at` giờ Việt Nam, dù Central nhận cả hai trong tháng 12. |

Rà soát khi tích hợp gồm đối chiếu ACK với bản ghi đã commit, giữ riêng trạng thái công/cổng/sync và kiểm đường lỗi chỉ đi qua thành phần có trách nhiệm. TV1 kiểm transaction ghi công và lịch sử. TV3 kiểm danh tính thiết bị, vòng đời policy và phục hồi. TV5 kiểm hành vi simulator và giao diện kiosk. Kiểm thử tải T21 dùng đường phản hồi thật của kiosk trong môi trường demo. Thời gian API riêng chỉ phản ánh một phần ngân sách 2 giây.

### 8.1. Kết quả kiểm tra bản demo 30/11/2026

Môi trường xác minh chạy Java 21, Spring Boot, React/Vite và PostgreSQL **17.2 cục bộ** với ba DB riêng. Compose dùng ảnh PostgreSQL 16. Cấu hình Compose đã được phân tích bằng `docker compose config`, còn kết quả thực thi dưới đây lấy từ môi trường chạy trực tiếp vì Docker Engine chưa hoạt động.

| Phép kiểm | Kết quả quan sát |
| --- | --- |
| Build và kiểm giao thức | Maven đóng gói thành công. Hai kiểm thử xác nhận hash/định danh ACK khớp đặc tả, chữ ký đúng được chấp nhận và chữ ký sai khóa, sai loại hoặc nội dung bị sửa bị từ chối. Vite build frontend thành công. |
| Luồng API trên hai nhà máy (`tests/smoke.py`) | Kiosk ghi công khi tạm ngắt đường đồng bộ. Central nhận đúng một công sau mất ACK. Cùng request trả công cũ, replay bị từ chối, hai trạm cùng dùng một token chỉ tạo một công. Kiểm tra scope tài khoản và danh tính trạm đạt trong các trường hợp đã thử. |
| Lỗi cổng | Simulator thực thi nhưng mất phản hồi. Công vẫn ghi, cổng báo `UNKNOWN`. Yêu cầu mới của cùng nhân viên tại cả hai chiều trả `SUPPORT_REQUIRED` và dẫn tới mã lệnh cần tra cứu. Sau khi xác minh lệnh cũ, Agent đồng bộ `EXECUTED`. |
| Phân quyền và audit | Phiên bị vô hiệu sau đăng xuất. HR và bảo vệ bị chặn ngoài nhà máy. Ban điều hành chỉ xem tổng hợp. Audit chứa mã đối chiếu của lượt quét và không lưu QR thô. |
| Độ trễ cổng và giao diện | API trả `UNKNOWN` sau 469 ms khi simulator trì hoãn ACK 4,5 giây. Một lượt Chrome hiển thị kết quả cổng sau 95 ms. Hai phép đo dùng môi trường audit cục bộ. |
| Lỗi ghi, policy và phục hồi | PostgreSQL rollback đồng thời công, quyền dùng token, lệnh, audit và Outbox khi bị ép lỗi. Lease hết hạn chuyển Agent sang `HALTED`. Sau khi giả lập Central quay lại checkpoint cũ, Agent phục hồi 3 công Bình Dương mà không tăng số lần mở cổng. |

Tải chuẩn 30 phút tới giao diện kiosk, thử nghiệm phần cứng và nghiệm thu HR/Payroll còn chờ. [Kết quả audit chi tiết](AUDIT-M2.md#đợt-audit-bản-tích-hợp-năm-thành-viên).

### 8.2. Bằng chứng kiểm thử của TV1 trên lõi TypeScript
- **Lệnh chạy:** `node --test tests/attendance/*.test.ts` (Node.js `v26.13.0`, SQLite WAL + `synchronous=FULL` trên ổ đĩa tạm, fake clock kiểm soát thời gian).
- **Kết quả TV1 báo cáo trên nhánh đóng góp:** **9/9 test PASS, 0 FAIL, 0 SKIPPED** (`tests/attendance/tv1-attendance.test.ts`).

| Test ID | Kịch bản & Phạm vi đã chứng minh | Kết quả thực tế quan sát được | Phần còn chờ (Chưa chạy) | Kết luận |
| --- | --- | --- | --- | --- |
| **T01** | Lõi use case với SQLite WAL + adapter cổng giả lập | `httpStatus=200`, `attendance=RECORDED`, `gate=EXECUTED`, `sync=PENDING`, 1 bản ghi ở mỗi bảng. | Chạy qua HTTP & PostgreSQL 16 thật (TV2/TV5). | **PASS** (phạm vi lõi) |
| **T05** | Retry đồng thời & tuần tự cùng `request_id` (kể cả sau khi QR hết hạn +60s) | Trả `is_retry_replay=true`, giữ `event_id` cũ, `gateCalls` chỉ tăng 1 cho cặp trùng; `QueryScanRetryUseCase` khóa đúng `station_id`. | Hai session PostgreSQL 16 gửi đồng thời & HTTP 404. | **PASS** (phạm vi lõi) |
| **T06** | Cùng `request_id`, khác `qr_token` | Trả `httpStatus=409`, `reason_code=REQUEST_CONFLICT`, giữ nguyên 1 `attendance_events`. | Hai session PostgreSQL tranh chấp cùng lúc. | **PASS** (phạm vi lõi) |
| **T07** | Biên `9999ms` vs `10000ms` cùng chiều bằng token mới | `9999ms` → `DUPLICATE_IGNORED` (token 2 bị đánh dấu đã dùng, dùng lại bị `REPLAY_DETECTED`); `10000ms` → `RECORDED`. | Hai trạm quét đồng thời trên PostgreSQL 16. | **PASS** (phạm vi lõi) |
| **T08** | `IN → OUT → IN` bằng 3 token mới trong < 10s | Ghi đủ 3 `attendance_events` với chiều `IN`, `OUT`, `IN` lấy từ `gate_stations`. | Tích hợp đầu đọc/cổng mô phỏng TV5. | **PASS** (phạm vi lõi) |
| **T09** | Lỗi Outbox trước commit; giữ tiến trình ở trạng thái `DISPATCHING` thực tế khi quét ngược chiều & phục hồi sau restart; `PENDING` chưa hết hạn khi restart | Lỗi trước commit rollback sạch cả 7 bảng (0 hàng); trạng thái `DISPATCHING` thực tế ở cả 3 bảng chặn cổng ngược chiều (`BD-OUT-01`); `recover()` chuyển `DISPATCHING` → `UNKNOWN` và `PENDING` chưa hết hạn → `FAILED`. | Dừng tiến trình OS đột ngột giữa HTTP & DB (phần `PENDING` chưa hết hạn dùng fixture cập nhật DB trước khi gọi `recover()`). | **PASS** (phạm vi lõi) |
| **T20** | Đồng hồ không tin cậy & lỗi đọc registry DB | Cả hai trả `503` (`CLOCK_UNTRUSTED` / `DB_UNAVAILABLE`), `gateCalls=0`, không tạo công mới. | DB PostgreSQL mất kết nối giữa chừng. | **PASS** (phạm vi lõi) |
| **T22** | Biên `23:59:59.999` vs `00:00:00.000+07:00` & RBAC fail-closed trên 2 entry point | Phân kỳ đúng `2026-11` / `2026-12`; `SYSTEM_ADMIN`, `SECURITY_GUARD`, `EXECUTIVE`, `SUPERVISOR` rỗng dept và `employeeId` rỗng đều bị chặn. | Đồng bộ trễ lên Central sau nửa đêm (TV2). | **PASS** (phạm vi lõi) |

### 8.3. Kiểm tra sau khi ghép năm thành viên

Trên nhánh `integration/m2`, `npm run test:all` chạy lõi TV1, bộ IAM/Audit và bridge TV3, QR TV4 và bộ UI/cổng TV5. Smoke test HTTP chạy riêng trên Central và hai Agent của TV2. [Audit bản tích hợp và giới hạn từng bằng chứng](AUDIT-M2.md#đợt-audit-bản-tích-hợp-năm-thành-viên).

### 8.4. Minh chứng giao diện của bản tích hợp

Ảnh chụp ngày 30/11/2026 từ commit `b213933` trên Chrome, với frontend React, Central, hai Gate Agent, ba DB PostgreSQL 17.2 và bộ mô phỏng cổng TV5. Bộ dữ liệu dùng trong ảnh là dữ liệu demo. Lần chạy lại đạt 149 bài kiểm thử Node, 7 bài QR trên PostgreSQL và 2 bài giao thức Java. Các kịch bản HTTP và trình duyệt xác nhận chấm công, đồng bộ sau khi mất WAN, tra cứu lượt sau khi tải lại trang và giới hạn báo cáo theo quyền. Một lượt đo trên Chrome hiển thị trạng thái cổng sau 129 ms. Kịch bản tải 800 lượt trong 30 phút tại mỗi nhà máy qua giao diện kiosk vẫn chờ kiểm thử.

**Hình 8.1. Portal nhận QR dùng một lần (UC03).** Nhân viên đã đăng nhập thấy nhà máy được phép, thời hạn còn lại của mã và lịch sử do Central tiếp nhận.

![Portal nhân viên hiển thị mã QR có thời hạn cùng lịch sử chấm công](assets/integration/01-portal-qr.png)

**Hình 8.2. Kiosk ghi công và đồng bộ thành công (UC05).** Kiosk hiển thị riêng kết quả ghi công, xác nhận mở từ bộ mô phỏng và trạng thái đã đồng bộ với Central.

![Kiosk ghi công thành công, cổng đã xác nhận mở và Central đã nhận dữ liệu](assets/integration/02-kiosk-da-dong-bo.png)

**Hình 8.3. Kiosk ghi cục bộ khi mô phỏng mất WAN (UC11, T10).** Agent Bình Dương ghi công và xử lý cổng trong LAN. Kiosk báo bản tin đang chờ. Khi kết nối được khôi phục, Central nhận đúng một bản ghi công của lượt này.

![Kiosk Bình Dương đang hoạt động cục bộ và chờ đồng bộ](assets/integration/03-kiosk-mat-wan.png)

**Hình 8.4. Cổng cần xác minh dù công đã đồng bộ (T13).** Bộ mô phỏng Long An thực thi lệnh nhưng làm mất phản hồi. Kiosk báo cần xác minh. Bài thử tra cứu cùng mã lệnh và đối chiếu bộ đếm xác nhận cổng chỉ mở một lần.

![Kiosk Long An báo kết quả cổng chưa rõ và cho phép xác minh lệnh](assets/integration/04-kiosk-can-xac-minh-cong.png)

**Hình 8.5. HR xem báo cáo trong phạm vi được cấp (T18).** Tài khoản HR Bình Dương xem dữ liệu theo tháng giờ Việt Nam. API trả `403` khi tài khoản này truy vấn Long An.

![Báo cáo chấm công theo tháng của tài khoản HR Bình Dương](assets/integration/05-bao-cao-thang-hr.png)

## 9. Reflection Report

Tách ghi công khỏi điều khiển cổng giúp giữ được công ngay cả khi thiết bị mất phản hồi. Khi chạy thử, việc chặn lệnh chưa rõ theo một trạm vẫn cho phép nhân viên phát sinh lệnh tại trạm chiều ngược. Nhóm chuyển kiểm tra sang phạm vi nhân viên và nhà máy, giữ mã lệnh cũ để bảo vệ xác minh. Đổi lại, giao diện phải thể hiện trạng thái lệnh trước cùng kết quả lượt hiện tại.

Khi ghép các mô-đun, Spring Boot từng ký bằng cùng khóa Ed25519 nhưng đặt header khác hồ sơ QR của TV4. Nhóm đồng bộ header và kiểm chéo token Spring Boot bằng verifier TypeScript của TV4. Adapter cổng cũng giữ nguyên nghĩa `ACCEPTED`, `EXECUTED` và `UNKNOWN` theo hợp đồng HTTP của simulator. Hai ví dụ cho thấy test qua hợp đồng giúp phát hiện chỗ lệch mà bài kiểm riêng từng thành phần có thể bỏ sót. [Reflection IAM/Audit và adapter của TV3](../../TV3-BAO-CAO-M2.md#5-reflection-report--phần-tv3).

## 10. Giới hạn, hướng phát triển và tham khảo

Các kết quả ở mục 8 được gắn với từng môi trường kiểm thử. Schema Spring Boot và migration TV1 có tên bảng và mô hình triển khai khác nhau. Khi dùng schema TV1 cho một runtime khác, áp migration vào DB phát triển riêng và chốt phương án nâng cấp cho dữ liệu cũ. Kiểm thử tải chuẩn, kết nối cổng/HR thật và các ca phục hồi tiến trình còn cần xác nhận. Phạm vi bài tập loại trừ tính lương, quản lý khách và tự cấp QR khi cả thiết bị người dùng và nhà máy cùng cô lập kéo dài.

- [Đề Assignment M2](../../SA_CC_hk261_Assignment_M2.pdf) và [đề Assignment M1](../../SA_CC_hk261_Assignment_M1.pdf).
- [Báo cáo Phase 1](../../Report_Phase1_KTPM%20%281%29.pdf) và [yêu cầu chi tiết TV1](../requirements.md).
- [Audit và lịch sử rà soát M2](AUDIT-M2.md).

## Phụ lục. ADR-0008 — Ghi công cục bộ và đồng bộ phục hồi được

| Mục | Nội dung |
| --- | --- |
| Trạng thái | Đề xuất cho M2, 27/11/2026. Cụ thể hóa ADR-0002 và ADR-0004 của M1. |
| Bối cảnh | Mất WAN hoặc mất phản hồi trong khi xử lý có thể khiến kiosk hoặc Agent không biết thao tác đã lưu hay chưa. Việc gửi lại cần bảo toàn công và tránh tái thực hiện lệnh cổng. |
| Các lựa chọn | Ghi xuyên WAN vào Central, giữ hàng đợi trong bộ nhớ, hoặc commit cục bộ với Outbox và tiếp nhận lặp an toàn tại Central. Hai phương án đầu phụ thuộc kết nối hoặc mất backlog khi restart. |
| Quyết định | Agent ghi công và Outbox cùng giao dịch, rồi điều khiển cổng khi an toàn. Central commit sự kiện và Inbox trước ACK. Sender gửi lại thông điệp bất biến. Mỗi nhà máy có một Agent ghi chủ động, với policy hết hạn tuyệt đối. |
| Hệ quả | Kiosk có thể phản hồi từ dữ liệu đã lưu tại nhà máy. Portal trung tâm có độ trễ khi mất WAN. Cần giám sát backlog, quản lý snapshot và xử lý lệnh `UNKNOWN` bằng bằng chứng hoặc hỗ trợ. |
| Xác nhận | T09–T12, T14–T17 và T22. T21 đánh giá độ trễ thực tế theo tải đề bài. |
