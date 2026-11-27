# Báo cáo Assignment M2 — Hệ thống TMC

Phần dưới đây trình bày thiết kế kiến trúc và đồng bộ của **TV2**, gồm chương 3–4, mục 5.1, đặc tả tích hợp, ADR-0008 và kế hoạch kiểm chứng. Tên thành phần và đường dẫn mã nguồn mô tả cấu trúc dự kiến. Tại thời điểm soạn phần này, repository có tài liệu M1/M2 và chưa có hiện thực để xác nhận kết quả chạy. [Phân công M2](PHAN-CONG-M2.md).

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

Một số thành phần nghiệp vụ tại Agent và Central dùng chung kiểu dữ liệu hoặc port trong `packages/`. Thư viện này được nạp trong ứng dụng tương ứng. Nơi phát QR và khóa ký riêng chỉ thuộc cấu hình Central. Điểm thay thế adapter giúp test đường quét với simulator qua cùng hợp đồng gửi lệnh và khả năng tra cứu trạng thái.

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
| Trung tâm | `apps/central-api`, Portal web từ `apps/portal`, IdP và worker HR khi triển khai phần mở rộng. | PostgreSQL trung tâm có volume riêng. Khóa ký riêng ở runtime Central. Dừng Central làm gián đoạn cấp QR và nhận sync. |
| Bình Dương | `apps/gate-agent` với `factory_id=BD`, danh tính thiết bị của Bình Dương, `apps/kiosk` và adapter cổng. | DB, volume và dữ liệu quyền riêng. Agent giữ khóa xác minh công khai. |
| Long An | Cùng ứng dụng Agent/Kiosk với `factory_id=LA` và danh tính riêng của Long An. | DB và volume độc lập với Bình Dương. Lỗi một nhà máy không làm dừng Agent nhà máy còn lại. |
| Môi trường demo P0 | Compose dự kiến đặt Central, hai Agent, ba DB, IdP và các simulator trên cùng máy. Dùng mạng riêng mô phỏng hai LAN và đường riêng cho sync. | Mỗi DB có persistent volume riêng. Khi mô phỏng mất WAN, chỉ ngắt đường Agent–Central. Kiosk–Agent, Agent–DB và Agent–simulator vẫn hoạt động. |

Kênh Portal/thiết bị dùng HTTPS. Thiết kế xác thực thiết bị bằng mTLS và ánh xạ credential tới đúng trạm/Agent. IdP xác thực người dùng qua OIDC. Việc chọn cơ chế chứng thực cho demo và kiểm tra giao thức controller thuộc giai đoạn hiện thực. Lệnh cổng nằm trong LAN tương ứng. Nếu mạng nhà máy gián đoạn hoàn toàn, nhân viên chỉ dùng được token đã nhận còn hạn và cần bảo vệ hỗ trợ khi token hết hạn. Đường Internet riêng của điện thoại có thể tiếp tục dùng để lấy token khi chỉ đường WAN của Agent bị lỗi.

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
| Agent mất WAN hoặc Central mất DB | Agent giữ Outbox bền vững. Việc nhận lượt mới phụ thuộc điều kiện xử lý tại nhà máy và snapshot. Khi Central ổn định, gửi lại các dòng chưa ACK. |
| Central đã commit rồi mất ACK | Sự kiện và `InboxReceipt` đã tồn tại. Retry nhận lại ACK từ kết quả đã commit, không ghi thêm công hay tạo hiệu ứng ở cổng. |
| Central khôi phục từ bản sao cũ | Đối soát theo Agent/epoch và chỉ phát lại dữ liệu. Có thể cần phát lại cả bản đã ACK nhưng thiếu trong bản sao Central. Agent giữ chúng trong cửa sổ phục hồi do nhóm chốt. |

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

Mỗi nhà máy có một Agent ghi chủ động và một sổ sử dụng token dùng chung cho mọi trạm của nhà máy. Khi thay Agent, phải cô lập Agent cũ khỏi kiosk và controller, giữ DB/Outbox và lập mốc chuyển giao trước khi kích hoạt Agent mới. Central kiểm epoch trên luồng hiện hành. Dữ liệu epoch cũ vẫn có thể được nhận qua quy trình phục hồi có quyền riêng sau khi kiểm nguồn, khoảng hoạt động và nội dung. Epoch ở Central chỉ kiểm soát việc tiếp nhận ở Central. Việc cô lập Agent cũ tại nhà máy ngăn hai bên điều khiển cổng đồng thời.

Persistent volume hỗ trợ phục hồi sau khi tiến trình hoặc container restart. Mất vĩnh viễn ổ đĩa nhà máy trước khi có bản sao vẫn có thể mất phần chưa đồng bộ. Cửa sổ giữ Outbox đã ACK, chính sách backup và mục tiêu RPO/RTO cần chốt và đo riêng. Khi thiếu dữ liệu sau restore, hệ thống phải thể hiện kỳ chưa đầy đủ. [Báo cáo Phase 1, mục 5.4.7–5.4.8 và 7.3](../../Report_Phase1_KTPM%20%281%29.pdf).

## 8. Kiểm chứng phần TV2

Các dòng dưới đây là tiêu chí chạy kiểm thử khi có hiện thực. Trạng thái hiện tại của các ca chạy là **chưa chạy**. Chuẩn bị hai Agent và DB riêng, seed trạm IN/OUT, tài khoản giả lập, simulator cổng, đồng hồ kiểm thử, cấu hình ngắt WAN và điểm gây lỗi trước/sau commit. Ghi lại cấu hình, phiên bản, ID giao dịch, số bản ghi và ảnh UI cho mỗi lần chạy. [Hướng dẫn M2, mục 7](HUONG-DAN-M2.md#7-kế-hoạch-kiểm-thử-và-bằng-chứng).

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

## Phụ lục. ADR-0008 — Ghi công cục bộ và đồng bộ phục hồi được

| Mục | Nội dung |
| --- | --- |
| Trạng thái | Đề xuất cho M2, 27/11/2026. Cụ thể hóa ADR-0002 và ADR-0004 của M1. |
| Bối cảnh | Mất WAN hoặc mất phản hồi trong khi xử lý có thể khiến kiosk hoặc Agent không biết thao tác đã lưu hay chưa. Việc gửi lại cần bảo toàn công và tránh tái thực hiện lệnh cổng. |
| Các lựa chọn | Ghi xuyên WAN vào Central, giữ hàng đợi trong bộ nhớ, hoặc commit cục bộ với Outbox và tiếp nhận lặp an toàn tại Central. Hai phương án đầu phụ thuộc kết nối hoặc mất backlog khi restart. |
| Quyết định | Agent ghi công và Outbox cùng giao dịch, rồi điều khiển cổng khi an toàn. Central commit sự kiện và Inbox trước ACK. Sender gửi lại thông điệp bất biến. Mỗi nhà máy có một Agent ghi chủ động, với policy hết hạn tuyệt đối. |
| Hệ quả | Kiosk có thể phản hồi từ dữ liệu đã lưu tại nhà máy. Portal trung tâm có độ trễ khi mất WAN. Cần giám sát backlog, quản lý snapshot và xử lý lệnh `UNKNOWN` bằng bằng chứng hoặc hỗ trợ. |
| Xác nhận | T09–T12, T14–T17 và T22. T21 đánh giá độ trễ thực tế theo tải đề bài. |
