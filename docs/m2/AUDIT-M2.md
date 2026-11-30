# Audit dự án TMC — Milestone 2

## Đợt audit bản tích hợp năm thành viên

**Ngày:** 30/11/2026. **Nhánh:** `integration/m2`.

| Thành viên | Thành phần trong bản tích hợp |
| --- | --- |
| TV1 | Quy tắc chấm công, xác thực trạm, khóa chống lặp, transaction công/audit/lệnh/Outbox và truy vấn theo kỳ Việt Nam. |
| TV2 | Bản chạy React/Spring Boot/PostgreSQL, Central và hai Agent, signed policy, Outbox/Inbox và phục hồi checkpoint. |
| TV3 | Phiên Bearer và quyền theo vai trò/phạm vi, audit tối thiểu, bridge tương thích và kiểm thử chất lượng. |
| TV4 | Hồ sơ QR Ed25519 30 giây, giới hạn theo nhà máy và ghi nhận đã dùng trong transaction Agent. |
| TV5 | Portal/Kiosk, adapter theo dõi trạng thái cổng, simulator HTTP theo LAN và tra cứu bằng mã lệnh. |

| Phát hiện | Cách xử lý |
| --- | --- |
| Lời gọi cổng chậm có thể giữ phản hồi kiosk. | Adapter HTTP giới hạn ngân sách chờ 400 ms. Agent giữ `UNKNOWN` nếu chưa có bằng chứng. Simulator áp hạn lệnh theo `expires_at`. |
| Lệnh `UNKNOWN` hoặc `ACCEPTED` còn mở về mặt nghiệp vụ khiến lượt mới không an toàn. | Agent chặn lệnh mới của cùng nhân viên trong cả hai chiều tại nhà máy. Người vận hành chỉ truy vấn lệnh cũ. Trạng thái xác minh được cập nhật và đồng bộ. |
| Trình duyệt mất định danh lượt nếu tải lại. | Kiosk lưu `request_id` theo trạm trong phiên tab. Khi tra cứu cần nhập lại khóa trạm. |
| Mã QR Spring Boot khác header hồ sơ TV4. | Hai bản dùng `alg=Ed25519`, `typ=tmc-attendance-qr+jwt`, `kid` và các claim của v1. |
| `ONLINE` có thể xuất hiện dù Central trả lỗi. | Agent chỉ báo online sau khi hoàn tất chu kỳ policy/checkpoint/sync và chuyển về local khi phát hiện lỗi. |
| Test TV3 có đường dẫn ngoài repo và bộ đếm cổng bị cố định. | Đối chiếu trực tiếp với package TV1. Kiểm bộ đếm tại từng thời điểm sau thao tác. |
| npm audit báo lỗi trong công cụ frontend và workspace. | Cập nhật Vite 7.3.8, Vitest 4.1.12 và Vue TSC 3.3.14. Audit npm của cả hai lockfile trả 0 cảnh báo. |

Build Java dùng Spring Boot 3.5.16. Bộ Node chạy 149 bài kiểm thử và test con gồm 9 TV1, 26 TV3, 19 TV4 và 95 TV5/liên mô-đun. Tất cả đều đạt khi bật `TMC_LOAD_PROFILE=standard`. Bài tải này thực hiện 800 lượt mỗi nhà máy tại ranh giới thành phần của TV3. Chỉ tiêu 800 lượt trong 30 phút cho toàn chuỗi đến giao diện kiosk ở hai nhà máy vẫn chờ chạy trên môi trường nghiệm thu. [Thông báo phát hành Spring Boot 3.5.16](https://spring.io/blog/2026/06/25/spring-boot-3-5-16-available-now/).

| Kiểm tra bản chạy tích hợp | Kết quả |
| --- | --- |
| Giao thức và tương thích QR | Maven `verify` đạt 2 bài giao thức. TV4 xác minh token ký bởi Spring Boot bằng khóa công khai. `test:qr:db` đạt 7 bài trên PostgreSQL thật. |
| Agent ở hai nhà máy | Smoke test đạt các ca xác thực, mất WAN mô phỏng, mất ACK, dùng lại QR, tranh một token ở hai trạm, báo cáo theo quyền và đăng xuất. |
| Lỗi ghi cục bộ | Ép PostgreSQL từ chối insert công. Công, sổ QR, lệnh cổng, Outbox và audit giữ nguyên số bản ghi. Gửi lại cùng request sau khi gỡ lỗi thành công. |
| Độ trễ cổng | Simulator thực thi và trì hoãn ACK 4,5 giây. API trả `UNKNOWN` sau 469 ms. Tra cứu xác nhận `EXECUTED`, bộ mô phỏng ghi đúng một lần nhận và một lần mở. Mô phỏng chỉ nhận lệnh chuyển từ `ACCEPTED` sang `EXPIRED` và giữ số lần mở ở 0. |
| Policy và checkpoint | Rút lease thử nghiệm còn 20 giây. Khi ngắt sync và lease hết hạn, Agent dừng nhận lượt mới. Khi Central quay lại checkpoint cũ, Agent phục hồi 3 công Bình Dương và giữ nguyên số bản ghi audit và hiệu ứng cổng. |
| Chrome headless | Đăng nhập, hiển thị QR, quét, tra cứu sau reload và xem báo cáo HR đều đạt. Một lượt từ thao tác gửi tới trạng thái cổng hiển thị mất 95 ms trong môi trường audit. |
| Demo TypeScript của TV3 | Đăng nhập, kiểm phạm vi nhà máy và chặn token đã đăng xuất qua HTTP localhost. |
| Migration và seed thành viên | SQL tham chiếu TV1, TV3 và TV4 chạy thành công trên DB audit riêng. Seed tạo 4 trạm, 12 tài khoản và 7 danh tính thiết bị. |

Các hạn chế của bản demo gồm trạm và cổng mô phỏng, danh tính demo thay OIDC/mTLS, dữ liệu báo cáo hiện có tại Central, và thiếu bằng chứng HR/Payroll đã nhận đủ trước 12:00. Luồng điều chỉnh công và vận hành production nằm ngoài phần code P0. Docker Engine trên máy audit chưa hoạt động, nên Compose được kiểm tra cấu hình còn các ca tích hợp chạy trực tiếp trên PostgreSQL 17.2. Tổng hợp chi tiết ở [báo cáo M2, mục 8](BAO-CAO-M2.md#8-kiểm-thử-và-đánh-giá).

## Rà soát ban đầu của TV1

**Ngày audit:** 26/11/2026
**Phạm vi audit:** Đối chiếu đề [SA_CC_hk261_Assignment_M2.pdf](../../SA_CC_hk261_Assignment_M2.pdf), [báo cáo Phase 1](../../Report_Phase1_KTPM%20%281%29.pdf), [yêu cầu TV1 M1](../requirements.md), [hướng dẫn M2](HUONG-DAN-M2.md), [phân công M2](PHAN-CONG-M2.md) và hiện trạng repository.

---

## 1. Hiện trạng Repository & Môi trường tại thời điểm bắt đầu (26/11/2026)

### 1.1. Hiện trạng mã nguồn và tài liệu trước khi TV1 triển khai
- **Chưa có source code:** Các thư mục `apps/`, `packages/`, `contracts/`, `infra/`, `tests/` đều chưa tồn tại.
- **Chưa có báo cáo M2:** File `docs/m2/BAO-CAO-M2.md` chưa được tạo.
- **Xung đột Git:** [README.md](../../README.md) đang chứa marker xung đột git (`<<<<<<< Updated upstream` / `=======` / `>>>>>>> Stashed changes`). Cần nhóm giải quyết khi ghép README hướng dẫn chạy cuối kỳ.
- **Tài liệu M1 hiện có:** `SA_CC_hk261_Assignment_M1.pdf`, `Report_Phase1_KTPM (1).pdf` (62 trang), `docs/requirements.md` (388 dòng, v1.0 ngày 19/10/2026), `docs/roadmap.md`, `docs/diagrams/tv4/`, `docs/reviewed/`.

### 1.2. Môi trường thực thi tại máy trạm
- **Node.js:** `v26.13.0` (hỗ trợ chạy trực tiếp TypeScript type-stripping, `node:test`, `node:sqlite`).
- **npm:** `11.20.0` (lưu ý: `npm.ps1` bị chặn bởi PowerShell Execution Policy; dùng `npm.cmd` hoặc `node` trực tiếp).
- **Docker:** CLI `29.9.2` đã cài, nhưng Docker daemon hiện không chạy (`docker info` trả về exit code 1).
- **PostgreSQL (`psql`):** Chưa cài cục bộ ngoài Docker.
- **Python:** `3.14.3`.

> **Lưu ý cho phiên sau (TV2/TV3):** Khi dựng PostgreSQL 16 thật qua `docker compose`, cần bật Docker Desktop trước. Trong thời gian chưa bật Docker, TV1 cung cấp đầy đủ DDL PostgreSQL 16 (`infra/migrations/001_tv1_attendance_core.sql`) **đồng thời** cung cấp adapter `node:sqlite` (WAL + `synchronous=FULL` theo đúng `docs/requirements.md` mục 8.2) để chạy và kiểm chứng toàn bộ logic transaction/lock/idempotency thật trên đĩa mà không dùng mock RAM.

---

## 2. Phân tích Đề M2 & Khoảng cách (Gap) từ M1 sang M2

### 2.1. Yêu cầu đề M2 (`SA_CC_hk261_Assignment_M2.pdf`)
1. **Task 1 — Software Architecture Design:**
   - Mô tả đầy đủ bối cảnh, FR/NFR, mục tiêu và phạm vi (giữ 2 nhà máy Bình Dương ~800 NV, Long An ~600 NV; tải đánh giá 800 giao dịch/30 phút/nhà máy; kiosk <= 2s; xuất dữ liệu HR trước 12:00 ngày 1 hằng tháng; không quản lý khách, không tính lương).
   - Kiến trúc gồm: Architecture Characteristics; Structure (so sánh & chọn kiểu kiến trúc; từng bước xây dựng logical & physical; **3 views bắt buộc: Module views, Component-and-Connector views, Allocation views**); Architecture Decisions; Design Principles.
   - Giải thích áp dụng **SOLID Principles** trong thiết kế.
   - **Reflection Report:** bài học, khó khăn và cải thiện thiết kế khi áp dụng SOLID.
2. **Task 2 — Code Implementation:**
   - Chọn **ít nhất một mô-đun chính** để hiện thực theo thiết kế và SOLID.
   - Nhóm chọn **Access Control / Attendance Event Recording (UC05, hỗ trợ UC03 & UC11)** với luồng P0 xuyên suốt.
3. **Issues Encountered (2 vấn đề mới bắt buộc giải quyết):**
   - **Vấn đề 1:** Hệ thống mất kết nối trong khi xử lý giao dịch chấm công.
   - **Vấn đề 2:** Mã QR tĩnh có thể bị lộ, tạo cơ hội cho kẻ xấu truy cập trái phép hoặc gian lận chấm công.
4. **Submission:** Báo cáo chi tiết có **GitHub URL** chứa source code nộp trên LMS.

### 2.2. Những điểm M1 cần cập nhật / sửa đồng bộ khi sang M2
| Hạng mục | Baseline M1 | Thay đổi bắt buộc ở M2 |
| --- | --- | --- |
| **Chính sách QR (ADR-0003, UC03/05/11)** | QR ký Ed25519 có hạn tối đa **24 giờ**, lưu trên điện thoại dùng cả ngày. | Chuyển sang **QR động ngắn hạn (đề xuất demo 30s), dùng một lần (`jti`), ràng buộc nhà máy (`aud`)**, phát qua `POST /api/v1/me/qr-tokens`. Không còn khẳng định dùng ảnh QR cũ 24h ở chế độ mới. |
| **Chống lặp 3 lớp** | M1 có idempotency `(station_id, request_id)` và chống quét lặp 10s cùng chiều. | Bổ sung lớp thứ 3: **chống replay token `(issuer, jti)`** trong cùng transaction DB tại Agent. Phân biệt rõ: (1) Retry kỹ thuật, (2) Replay token, (3) Quét lặp nghiệp vụ 10s. |
| **Ranh giới Transaction & Mất kết nối** | Thiết kế Outbox/Inbox trên giấy. | Hiện thực transaction nguyên tử cục bộ (Lưu `AccessAttempt`, `QrRedemption`, `AttendanceEvent`, `EmployeeScanState`, `GateCommand`, `SyncOutbox`, `AuditEntry`) **trước khi** gọi API cổng. Cổng `UNKNOWN` không xóa công. |
| **3 Views & SOLID & Reflection** | M1 có 4+1/C4 tổng quát, SOLID ở mức nguyên tắc. | M2 bắt buộc có **Module, C&C, Allocation views** khớp code thật; bảng SOLID gắn file/class/test thật; Reflection dựa trên diff/kinh nghiệm thật. |

---

## 3. Phân định ranh giới công việc (TV1 hoàn thành vs. chờ TV2–TV5)

### 3.1. Phần việc của TV1 (Hoàn thành trong phiên này)
1. **TV1-01 (Yêu cầu & Hợp đồng):**
   - Chốt bộ hợp đồng thuộc quyền soạn của TV1 trong `contracts/`:
     - `contracts/attendance/scan-api.md` (`POST /agent/v1/scans`, `GET /agent/v1/scans/{requestId}`, `GET /api/v1/me/attendance`, Scan Result).
     - `contracts/transaction/transaction-boundary.md` (Thứ tự khóa, unique constraints, transaction context, rollback).
   - Viết mục 1, mục 2, mục 5 (khía cạnh nghiệp vụ/transaction), mục 7 (attendance/schema/query), mục 8 (kết quả T01, T05–T09, T20, T22), mục 10 (giới hạn & truy vết) trong `docs/m2/BAO-CAO-M2.md`.
2. **TV1-02 (Schema nghiệp vụ & Seed):**
   - `infra/migrations/001_tv1_attendance_core.sql` (PostgreSQL 16 DDL cho `factories`, `gate_stations`, `employee_refs`, `access_attempts`, `attendance_events`, `employee_scan_states`, `gate_commands`, kèm bảng phối hợp `qr_redemptions`, `sync_outbox`, `audit_entries`).
   - `infra/seed/001_seed_factories_stations.sql` (Seed 2 nhà máy Bình Dương & Long An, trạm IN/OUT, nhân viên mẫu).
3. **TV1-03 (Use case quét — `packages/attendance`):**
   - Tuân thủ SOLID (DIP qua các port `QrVerifierPort`, `QrRedemptionPort`, `GateDispatcherPort`, `ClockPort`, `TransactionManagerPort`, `AuditWriterPort`, `OutboxWriterPort`).
   - Kiểm tra đồng hồ tin cậy & DB sẵn sàng (T20).
   - Kiểm tra retry kỹ thuật `(station_id, request_id)` + `payload_hash` **trước** kiểm tra hết hạn/replay QR (T05, T06).
   - Khóa tuần tự theo `(employee_id, factory_id)`, lấy chiều từ registry `GateStation`, chống lặp 10 giây cùng chiều không có chiều ngược xen giữa (T07, T08).
   - Đánh dấu `QrRedemption` `(issuer, jti)` trong cùng transaction; nếu lệnh cổng trước còn `UNKNOWN`, giữ trạng thái cần hỗ trợ, không tự mở thêm.
   - Commit nguyên tử rồi mới gọi `GateDispatcherPort` (T09).
4. **TV1-04 (Query công):**
   - `AttendanceQueryService` trong `packages/attendance`: `getMyAttendance()` và `queryAttendanceByScope()`.
   - Giữ nguyên `occurred_at` (UTC) và tính `vn_period` theo `Asia/Ho_Chi_Minh` (`UTC+07:00`) bất kể đến Central muộn (T22).
   - Kiểm tra scope tại backend (nhân viên chỉ xem mình; giám sát/HR chỉ xem nhà máy/nhóm được cấp). Không tính lương, không bịa lượt bù.
5. **TV1-05 (Kiểm thử TV1 & Báo cáo):**
   - Viết và chạy thật các test `T01, T05, T06, T07, T08, T09, T20, T22` trong `tests/attendance/` trên SQLite bền vững (`WAL`, `synchronous=FULL`).
   - Ghi nhận kết quả chạy thực tế vào `docs/m2/BAO-CAO-M2.md` và cập nhật trạng thái trong `docs/m2/PHAN-CONG-M2.md` & `docs/m2/HUONG-DAN-M2.md`.

### 3.2. Hướng dẫn nối tiếp cho các phiên sau (TV2, TV3, TV4, TV5)
| Thành viên | Việc cần làm tiếp theo | Điểm nối trực tiếp với TV1 |
| --- | --- | --- |
| **TV4** | Hiện thực `packages/qr/` (Ed25519 JWT/JWS TTL 30s, `POST /api/v1/me/qr-tokens`, `QrVerifierPort`, `QrRedemptionPort`), cập nhật UC03/UC05/UC11, ADR-0007, chạy T02–T04, T15–T16. | Triển khai `QrVerifierPort` và `QrRedemptionPort` đã định nghĩa trong `packages/attendance/src/ports.ts`; giữ nguyên ràng buộc `UNIQUE(issuer, jti)` trong cùng transaction. |
| **TV2** | Hiện thực `apps/central-api/`, `apps/gate-agent/`, `packages/sync/` (Outbox sender, Inbox receiver, Policy snapshot 4h, Docker Compose 2 Agent + Central + Postgres), vẽ 3 views, ADR-0008, chạy T09–T12, T14–T17, T22. | Mount HTTP routes `POST /agent/v1/scans`, `GET /agent/v1/scans/{requestId}` vào `gate-agent` và `GET /api/v1/me/attendance` vào `central-api`; nối `OutboxWriterPort` vào `sync_outbox`. |
| **TV3** | Hiện thực `packages/core/` (nếu tách chung), `packages/iam-audit/` (OIDC/Keycloak, scope enforcement, audit log che token), chạy T18–T21, T23, đo tải 800 lượt/30 phút/nhà máy, tổng hợp SOLID & Reflection. | Triển khai `AuditWriterPort` và `ActorScope` middleware; kiểm tra chéo test quyền & tải trên `AttendanceQueryService` và `ScanAttendanceUseCase`. |
| **TV5** | Hiện thực `apps/portal/`, `apps/kiosk/`, `apps/turnstile-simulator/` và HTTP Gate Adapter, chạy T10, T13–T14, T16, T23, chụp ảnh demo. | Triển khai `GateDispatcherPort` (xử lý `ACCEPTED`/`EXECUTED`/`UNKNOWN` và timeout 1s); gọi đúng payload trong `contracts/attendance/scan-api.md`. |

---

## 4. Rủi ro & Lưu ý quan trọng cho các phiên sau
1. **Không sửa lén contract đã chốt:** Nếu TV2/TV3/TV4/TV5 cần đổi tên field trong `ScanRequest` / `ScanResult` / `AttendanceQuery`, phải cập nhật `contracts/attendance/scan-api.md` và chạy lại bộ test `tests/attendance/`.
2. **Không tự mở transaction riêng ở từng repository:** Mọi bảng trong lượt quét phải đi qua một `TransactionManagerPort` duy nhất để bảo đảm nguyên tử.
3. **Không xóa dữ liệu chưa kiểm chứng:** Các mục trong `BAO-CAO-M2.md` thuộc TV2–TV5 hiện được đánh dấu `[CHỜ TVx]`; chỉ điền `PASS` sau khi có log chạy thật.
4. **Dọn xung đột `README.md`:** Nhóm cần resolve conflict trong `README.md` trước khi nộp GitHub URL.
