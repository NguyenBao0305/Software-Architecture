# Các góc nhìn kiến trúc

**Phụ trách: TV2.** Việc cần làm: trình bày từng bước tạo kiến trúc logic và vật lý, dùng các sơ đồ để giải thích cấu trúc và cách hoạt động.

Bản nháp dùng [modular monolith](style-and-rationale.md) ở trung tâm, kết hợp Gate Agent tại từng nhà máy theo [cơ sở TV1 đã chốt](../requirements.md). TV2 tiếp tục hoàn thiện cấu hình hạ tầng và lý do kiến trúc; mọi lượt quét không phải đi qua WAN.

## 1. Đi từ yêu cầu đến kiến trúc

1. Xác định người dùng, hệ thống trong phạm vi và các tích hợp ngoài.
2. Từ chức năng, chia trách nhiệm cho portal, kiosk, backend và các mô-đun.
3. Mô tả luồng quét QR/gửi HR, dữ liệu cần ghi và cách xử lý lỗi.
4. Đặt các ứng dụng và DB lên thiết bị/máy chủ, chỉ rõ kết nối hai nhà máy.
5. Giải thích cấu trúc đó hỗ trợ yêu cầu tốc độ, dữ liệu và bảo mật ra sao; nêu giới hạn còn lại.

Trong báo cáo, viết kết quả và lý do ở từng bước theo thiết kế nhóm đã chọn.

## 2. Những góc nhìn cần trình bày

Mỗi góc nhìn trả lời một câu hỏi. C4 là cách biểu diễn cấu trúc ở nhiều mức; có thể dùng kết hợp với UML và ERD.

| Mã | Góc nhìn | Cần giải thích | Nguồn nội dung |
| --- | --- | --- | --- |
| V-01 | Bối cảnh | Ai dùng TMC, TMC kết nối hệ thống nào? | Mục 3 |
| V-02 | Logic | Các ứng dụng/mô-đun làm gì, giao tiếp ra sao? | Mục 4 và thiết kế backend |
| V-03 | Khi hoạt động | Thứ tự xử lý và các lỗi chính | [use-cases.md](../use-cases.md) |
| V-04 | Vật lý/triển khai | Phần mềm chạy ở đâu và kết nối thế nào? | Mục 5 |
| V-05 | Dữ liệu | Lưu dữ liệu nào, quan hệ và ràng buộc gì? | [ERD và dữ liệu](../frontend-backend-database.md) |
| V-06 | Bảo mật | Ai được làm/xem gì, bảo vệ thông tin thế nào? | [Phân quyền](../frontend-backend-database.md), [đặc tính chất lượng](quality-attributes.md) |

## 3. V-01: Bối cảnh

```mermaid
flowchart LR
    Employee["Nhân viên"] -->|"QR và ra/vào"| TMC["TMC Attendance & Access Control"]
    Staff["Giám sát, HR, bảo vệ, quản trị, ban điều hành"] -->|"Chức năng theo vai trò"| TMC
    TMC -->|"API mở/đóng cổng"| Gate["Turnstile Control System hiện có"]
    TMC -->|"API dữ liệu chấm công"| HR["HR/Payroll hiện có"]
```

TMC là phần nhóm thiết kế. HR/Payroll và hệ thống cổng là hệ thống ngoài; mũi tên ghi mục đích tương tác.

## 4. V-02: Cấu trúc logic

```mermaid
flowchart LR
    User["Người dùng"]
    Employee["Nhân viên tại cổng"]
    subgraph TMC["Phần mềm TMC đề xuất"]
        Portal["Web Portal"]
        Kiosk["Gate Station Client"]
        Portal -->|"HTTPS API"| API["Backend API"]
        Kiosk -->|"Quét QR trong LAN"| Agent["Gate Agent tại nhà máy"]
        Agent -->|"Commit công và outbox"| LocalDB[("DB cục bộ")]
        Agent <-->|"Chính sách, sự kiện, ACK"| API
        API -->|"Ghi/đọc dữ liệu"| DB[("Database")]
        Worker["Worker - tác vụ nền"] -->|"Công việc gửi và kết quả"| DB
    end
    User --> Portal
    Employee --> Kiosk
    Agent -->|"Adapter trong LAN"| Gate["Turnstile API"]
    Worker -->|"Adapter gửi chấm công"| HR["HR/Payroll API"]
```

Portal, kiosk client, Gate Agent, API và worker là các ứng dụng/tiến trình; có DB cục bộ và DB hợp nhất trung tâm. API và worker trung tâm dùng cùng codebase theo phương án đề xuất. C4 gọi các đơn vị này là container; từ này không đồng nghĩa Docker. Agent ghi công của nhà máy ở cả online/offline; trung tâm không ghi song song qua một đường quét thứ hai.

Backend chia các mô-đun theo [bảng trách nhiệm](../frontend-backend-database.md): người dùng/quyền, QR, trạm, ra vào, chấm công, báo cáo, audit, HR và quản trị. Có thể thêm component diagram cho luồng ra/vào nếu cần giải thích sâu hơn.

V-03 dùng Sequence/Activity của UC-05 và UC-08. Thể hiện rõ xác thực, thời điểm ghi dữ liệu, API cổng, gửi HR nền và trường hợp chưa biết kết quả.

## 5. V-04: Triển khai vật lý mẫu

```mermaid
flowchart TB
    Browser["Smartphone / trình duyệt người dùng"]
    subgraph BD["Nhà máy Bình Dương"]
        KioskBD["Thiết bị kiosk chạy Station Client"]
        AgentBD["Gate Agent Bình Dương"]
        DBBD[("DB cục bộ/outbox")]
        GateBD["Controller turnstile hiện có"]
        KioskBD --> AgentBD
        AgentBD --> DBBD
        AgentBD -->|"API LAN"| GateBD
    end
    subgraph LA["Nhà máy Long An"]
        KioskLA["Thiết bị kiosk chạy Station Client"]
        AgentLA["Gate Agent Long An"]
        DBLA[("DB cục bộ/outbox")]
        GateLA["Controller turnstile hiện có"]
        KioskLA --> AgentLA
        AgentLA --> DBLA
        AgentLA -->|"API LAN"| GateLA
    end
    subgraph Center["Môi trường trung tâm đề xuất"]
        WebHost["Web server phục vụ Portal"]
        AppHost["Máy chủ chạy API và Worker"]
        DBHost[("Máy chủ Database")]
        AppHost --> DBHost
    end
    Browser -->|"Tải Portal"| WebHost
    Browser -->|"Gọi API"| AppHost
    AgentBD <-->|"HTTPS/mTLS qua VPN"| AppHost
    AgentLA <-->|"HTTPS/mTLS qua VPN"| AppHost
    AppHost -->|"API gửi dữ liệu"| HR["HR/Payroll - hạ tầng hiện có"]
```

Các khối nhà máy/trung tâm là nơi triển khai; hộp bên trong là thiết bị hoặc máy chủ. Mỗi khối kiosk có thể đại diện nhiều trạm, không khẳng định mỗi nhà máy chỉ có một kiosk. Hình chưa chốt số máy chủ hoặc phương án dự phòng.

TV2 lựa chọn hạ tầng trung tâm nội bộ/cloud và giải thích. Kết nối cổng đã chốt qua Gate Agent trong LAN; Agent chủ động kết nối trung tâm, không công khai controller ra Internet. Mất WAN tiếp tục có điều kiện theo lease tối đa 4 giờ, QR còn hạn và DB/LAN/thời gian hợp lệ; công được commit trước lệnh cổng, đồng bộ lại không trùng. Xem mục 8 của TV1.

## 6. Việc TV2 cần hoàn thiện

- Chốt công nghệ/nơi chạy, kết nối và giải thích các giả định trong từng hình.
- Dùng cùng tên mô-đun, dữ liệu và quy tắc với TV4/TV5; mỗi thành phần logic có nơi triển khai phù hợp.
- Giữ tiêu đề, nhãn mũi tên và lời giải thích cho sơ đồ; khi vẽ dự phòng/offline, nêu cơ chế và giới hạn.
