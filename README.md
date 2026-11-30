# TMC — Chấm công và kiểm soát ra vào bằng QR

TMC ghi nhận lượt vào và ra tại hai nhà máy Bình Dương và Long An. Nhân viên lấy QR từ cổng thông tin, quét tại kiosk và xem lịch sử sau khi dữ liệu được đồng bộ. M2 triển khai mô-đun **ghi nhận chấm công** cùng các chức năng cấp QR, xử lý cổng mô phỏng và đồng bộ từ nhà máy về trung tâm.

Để khởi động dự án hoặc trình bày các tình huống quét thành công, QR bị dùng lại và mất kết nối, mở [hướng dẫn chạy và demo](docs/m2/CHAY-VA-DEMO.md).

## Hệ thống được tổ chức thế nào

| Thành phần | Trách nhiệm |
| --- | --- |
| React + Vite | Portal lấy QR, xem lịch sử, báo cáo và nhật ký theo vai trò. Kiosk gửi lượt quét, hiển thị kết quả và tra cứu lại sau khi tải trang. |
| Central API | Java 21 / Spring Boot với profile `central`. Quản lý phiên, phân quyền, cấp QR, phát chính sách và tiếp nhận công từ hai nhà máy. |
| Gate Agent | Cùng ứng dụng Spring Boot với profile `agent`, chạy một bản tại mỗi nhà máy. Xác thực trạm, kiểm QR và quyền, ghi công rồi gửi lệnh tới cổng mô phỏng. Tác vụ đồng bộ chạy nền. |
| PostgreSQL | Mỗi nhà máy có DB riêng để ghi công và lưu hàng đợi gửi. Central có DB riêng để tiếp nhận công và phục vụ tra cứu. |
| Turnstile simulator | Bộ mô phỏng HTTP của TV5 chạy riêng trong LAN mỗi nhà máy. Cho phép tra cứu kết quả bằng cùng mã lệnh. |

```mermaid
flowchart LR
    P[Portal nhân viên] --> C[Central API]
    P -. Nhân viên đưa QR tới trạm .-> K[Kiosk tại nhà máy]
    K --> A[Gate Agent tại nhà máy]
    A --> DB[(PostgreSQL nhà máy)]
    A --> G[Cổng mô phỏng]
    A -. Đồng bộ nền qua WAN .-> C
    C --> CD[(PostgreSQL trung tâm)]
```

Sơ đồ minh họa một nhà máy. Bình Dương và Long An dùng cùng mã nguồn Agent với danh tính, cấu hình trạm và DB riêng.

## Một lượt quét được xử lý ra sao

1. Nhân viên đã đăng nhập lấy QR dùng một lần cho đúng nhà máy. Central ký QR bằng Ed25519. Thời hạn mặc định của mã demo là 30 giây.
2. Kiosk gửi QR và mã lượt quét đến Agent. Agent lấy chiều vào hoặc ra từ cấu hình trạm, kiểm QR, chính sách quyền và tình trạng sử dụng mã.
3. Agent lưu công, audit và thông điệp chờ đồng bộ trong cùng giao dịch PostgreSQL. Sau khi commit, Agent mới gọi cổng. Khi cổng chưa xác nhận thực thi, người vận hành tra cứu theo mã lệnh. Kiosk hiển thị riêng **chấm công**, **cổng** và **đồng bộ**.
4. Tác vụ nền gửi thông điệp đã ghi đến Central. Central lưu công và biên nhận trong cùng giao dịch rồi xác nhận. Khi mất phản hồi, Agent gửi lại cùng định danh để Central nhận ra thông điệp đã xử lý.
5. Portal đọc lịch sử tại Central và lọc tháng theo giờ Việt Nam. Công đồng bộ muộn vẫn thuộc kỳ của thời điểm quét tại nhà máy.

QR ngắn hạn giới hạn thời gian sử dụng ảnh chụp mã. Agent kiểm danh sách mã đã dùng ngay tại nhà máy. Khi chỉ mất kết nối từ Agent đến Central, Agent vẫn có thể nhận lượt mới nếu QR và chính sách quyền còn hạn, đồng hồ tin cậy, mạng nội bộ và DB hoạt động. Lượt công được giữ tại DB nhà máy đến khi Central nhận được.

## Phạm vi hiện tại

Demo P0 có sáu nhóm vai trò, bốn trạm vào/ra và hai cổng mô phỏng. Portal dùng phiên Bearer có hạn và có thể đăng xuất. PostgreSQL chỉ lưu hash của token phiên và hash BCrypt của mật khẩu. API giữ hỗ trợ Basic cho các lệnh thử trên loopback. Mỗi trạm và Agent có danh tính thiết bị được xác thực riêng. Báo cáo tháng hiển thị dữ liệu đã tới Central. Xem các giới hạn về OIDC/mTLS, HR/Payroll, cổng thật và tải chuẩn trong [audit M2](docs/m2/AUDIT-M2.md#đợt-audit-bản-tích-hợp-năm-thành-viên).

## Kiểm thử các mô-đun thành viên

Từ thư mục gốc, dùng Node.js 22.18 trở lên và npm. TV1 cung cấp lõi chấm công và test SQLite. TV2 cung cấp triển khai Spring Boot tại trung tâm và hai nhà máy. TV3 cung cấp IAM, audit, adapter tương thích và bộ test chất lượng. TV4 cung cấp hồ sơ và mô-đun QR. TV5 cung cấp simulator HTTP được dùng trực tiếp trong Compose, cùng Portal/Kiosk Vue và các bài kiểm thử hợp đồng. [Đặc tả QR](contracts/qr/issue.openapi.yaml) · [Kết quả kiểm thử](docs/m2/BAO-CAO-M2.md).

```powershell
npm ci
npm run test:all
npm run typecheck
npm run build:ui
```

Có thể đặt `TMC_QR_TEST_DATABASE_URL` trỏ tới PostgreSQL thử nghiệm và chạy `npm run test:qr:db`. User của DB cần quyền tạo schema để bộ test dựng dữ liệu riêng.

Để mở UI Vue với API mẫu và cổng mô phỏng, dừng demo React trước rồi chạy `npm run dev:ui-demo`. Hai portal cùng dùng cổng `5173`.

## Tìm mã nguồn và tài liệu

| Đường dẫn | Nội dung |
| --- | --- |
| [`backend/`](backend/) | Ứng dụng Spring Boot, cấu hình Central/Agent, SQL và kiểm thử giao thức. |
| [`frontend/`](frontend/) | Portal và kiosk React. |
| [`compose.yaml`](compose.yaml) | Môi trường demo gồm frontend, Central, hai Agent, ba DB và hai simulator theo LAN nhà máy. |
| [`tests/smoke.py`](tests/smoke.py) | Kiểm tra API trên môi trường demo mới. |

- **M1:** [Đề Assignment M1](SA_CC_hk261_Assignment_M1.pdf), [báo cáo Phase 1 của nhóm](Report_Phase1_KTPM%20%281%29.pdf), [yêu cầu chi tiết TV1](docs/requirements.md).
- **M2:** [Đề Assignment M2](SA_CC_hk261_Assignment_M2.pdf), [báo cáo M2](docs/m2/BAO-CAO-M2.md), [hướng dẫn thực hiện](docs/m2/HUONG-DAN-M2.md), [phân công nhóm](docs/m2/PHAN-CONG-M2.md), [chạy và demo](docs/m2/CHAY-VA-DEMO.md).
