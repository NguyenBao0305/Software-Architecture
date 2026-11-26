# Báo Cáo Assignment M2 — Hệ Thống Chấm Công & Kiểm Soát Ra Vào Bằng QR (TMC)

**Trạng thái tổng hợp:** TV1 đã hoàn thành phần yêu cầu, hợp đồng, schema nghiệp vụ, lõi `packages/attendance`, query lịch sử và bộ test `T01, T05–T09, T20, T22`. Các phần thuộc TV2, TV3, TV4, TV5 đang ở trạng thái chờ tích hợp (`[CHỜ TVx]`).  
**GitHub URL:** `[CHỜ CẬP NHẬT LINK REPOSITORY & COMMIT/TAG NỘP BÀI]`

---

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
| Thời gian phản hồi | Kiosk `<= 2 giây` | Ngân sách gọi API cổng `1 giây`, `GateCommand` TTL `2 giây` |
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
| Yêu cầu | UC liên quan | Ca kiểm thử | Trạng thái hiện tại (TV1) |
| --- | --- | --- | --- |
| FR-03.1, FR-03.2, INT-01 | UC05 | T01 | **PASS** (TV1) |
| FR-01.3-M2, chống replay | UC03, UC05 | T02, T03, T04, T15, T16 | `NOT RUN` (Chờ TV4) |
| FR-03.4-M2 (retry & conflict) | UC05 | T05, T06 | **PASS** (TV1) |
| BR-04 (chống lặp 10s & đổi chiều) | UC05 | T07, T08 | **PASS** (TV1) |
| FR-03.2, FR-03.3, NFR-02 (crash/commit) | UC05, UC11 | T09 | **PASS** (TV1) |
| FR-07, INT-04 (WAN/Outbox/Inbox) | UC11 | T10, T11, T12, T14, T17 | `NOT RUN` (Chờ TV2) |
| NFR-07, INT-01 (gate simulator) | UC05 | T13, T23 | `NOT RUN` (Chờ TV5/TV3) |
| NFR-03, NFR-04, NFR-09 (RBAC/audit/clock) | UC01, UC07 | T18, T19, T20 | **T20 PASS** (TV1); T18–T19 Chờ TV3 |
| NFR-01 (tải 800/30m) | UC05 | T21 | `NOT RUN` (Chờ TV3) |
| BR-10 (kỳ giờ Việt Nam) | UC06, UC08 | T22 | **PASS** (TV1) |

---

## 3. Phương án và Tiến trình Xây dựng Kiến trúc `[CHỜ TV2]`

*(Phần này do TV2 phụ trách: so sánh kiểu kiến trúc, từng bước xây dựng logical/physical architecture cho Modular Monolith Central + Gate Agent/DB.)*

---

## 4. Các Góc Nhìn Kiến Trúc (Module, C&C, Allocation Views) `[CHỜ TV2]`

*(Phần này do TV2 phụ trách: vẽ và chú giải đủ 3 views theo SEI Views and Beyond khớp với cấu trúc `apps/` và `packages/`.)*

---

## 5. Hai Cải tiến Kiến trúc cho Vấn đề M2

### 5.1. Cải tiến 1 — Xử lý mất kết nối & ranh giới Transaction (TV1 + `[CHỜ TV2]`)
- **Ranh giới Transaction cục bộ (TV1 đã chốt & hiện thực tại [`contracts/transaction/transaction-boundary.md`](../../contracts/transaction/transaction-boundary.md)):**
  - Một lượt quét tại Agent commit **nguyên tử** trong một transaction duy nhất: `access_attempts`, `qr_redemptions`, `attendance_events`, `employee_scan_states`, `gate_commands`, `sync_outbox`, `audit_entries`.
  - **Điều khiển cổng sau commit:** Chỉ chuyển `gate_commands` sang `DISPATCHING` và gọi `GateDispatcherPort` **sau khi** transaction DB đã commit. Nếu controller timeout/lỗi (`UNKNOWN`), `AttendanceEvent` vẫn được bảo toàn; lượt quét kế tiếp của nhân viên đó được đưa về `SUPPORT_REQUIRED` (`PREVIOUS_COMMAND_UNKNOWN`) thay vì mở cổng mù quáng.
  - **Retry kỹ thuật ưu tiên trước hết hạn QR:** Kiểm tra `(station_id, request_id)` + `payload_hash` trước khi kiểm tra `exp`/`jti`. Nếu cùng hash → trả `response_snapshot` cũ (`T05`); nếu khác hash → `409 REQUEST_CONFLICT` (`T06`).
- **Phần đồng bộ Outbox/Inbox & Policy offline:** `[CHỜ TV2]`

### 5.2. Cải tiến 2 — Giảm rủi ro lộ QR tĩnh (TV1 phối hợp + `[CHỜ TV4]`)
- **Phân biệt 3 lớp chống lặp tại lõi Attendance (TV1 đã hiện thực):**
  1. *Retry kỹ thuật:* Khóa `UNIQUE(station_id, request_id)` + `payload_hash`.
  2. *Replay token:* Khóa `PRIMARY KEY(issuer, jti)` trong `qr_redemptions` được ghi **cùng transaction** với `attendance_events`. Kể cả token rơi vào nhánh `DUPLICATE_IGNORED` (quét lặp 10s) vẫn bị đánh dấu đã dùng để không thể tái sử dụng sau cửa sổ 10s (`T07`).
  3. *Quét lặp nghiệp vụ:* Khóa tuần tự theo `(employee_id, factory_id)` trong `employee_scan_states`; chặn quét lặp cùng chiều trong 10 giây nhưng vẫn cho phép `IN → OUT → IN` hợp lệ (`T08`).
- **Phần phát/xác minh token Ed25519 30s & Threat Model:** `[CHỜ TV4]`

---

## 6. Quyết định Kiến trúc (ADR) và Nguyên tắc SOLID `[CHỜ TV3 & TV4]`

*(Phần này do TV3 chủ biên cùng TV2/TV4: ADR-0001..0009, bảng SOLID gắn với class/file/test thực tế. Lưu ý: `packages/attendance` đã áp dụng SRP, OCP, LSP, ISP, DIP qua `packages/attendance/src/ports.ts`.)*

---

## 7. Hiện thực (Implementation)

### 7.1. Phần đã hiện thực bởi TV1 (Schema, Hợp đồng, Core Attendance & Query)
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

### 7.2. Phần chờ hiện thực bởi các thành viên khác
- `packages/qr/` & `POST /api/v1/me/qr-tokens`: `[CHỜ TV4]`
- `apps/central-api/`, `apps/gate-agent/`, `packages/sync/`, Docker Compose: `[CHỜ TV2]`
- `packages/iam-audit/`, `packages/core/`: `[CHỜ TV3]`
- `apps/portal/`, `apps/kiosk/`, `apps/turnstile-simulator/`: `[CHỜ TV5]`

---

## 8. Kiểm thử và Đánh giá

### 8.1. Kết quả kiểm thử đã chạy thật của TV1
- **Lệnh chạy:** `node --test tests/attendance/*.test.ts` (Node.js `v26.13.0`, SQLite WAL + `synchronous=FULL` trên ổ đĩa tạm, fake clock kiểm soát thời gian).
- **Tổng hợp:** **9/9 test PASS, 0 FAIL, 0 SKIPPED** (`tests/attendance/tv1-attendance.test.ts`).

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

### 8.2. Các ca kiểm thử chờ TV2–TV5
- `T02–T04, T15–T16` (TV4): `NOT RUN`
- `T10–T12, T14, T17` (TV2): `NOT RUN`
- `T18–T19, T21` (TV3): `NOT RUN`
- `T13, T23` (TV5/TV3): `NOT RUN`

---

## 9. Reflection Report `[CHỜ TV3 TỔNG HỢP]`

*(Mỗi thành viên gửi 1–2 tình huống thật theo chuỗi: thiết kế ban đầu → vấn đề → SOLID → thay đổi → bằng chứng → chi phí còn lại. TV3 tổng hợp sau khi cả nhóm hoàn thành code.)*

---

## 10. Giới hạn, Hướng phát triển và Tham khảo (TV1)

### 10.1. Giới hạn đã ghi nhận
1. Bộ test TV1 hiện chạy trên **SQLite (`WAL`, `synchronous=FULL`)** để kiểm chứng transaction bền vững trên đĩa vì Docker daemon chưa chạy PostgreSQL 16 tại thời điểm kiểm thử; cần TV2 chạy lại trên PostgreSQL 16 khi dựng `docker compose`. Migration `001_tv1_attendance_core.sql` là bản khởi tạo cho DB mới của M2 (nếu nâng cấp DB đã có dữ liệu cũ cần viết script `ALTER TABLE` riêng).
2. Phần HTTP server (`central-api`, `gate-agent`), Ed25519 QR issuer/verifier thật, đồng bộ Outbox/Inbox và UI Portal/Kiosk/Simulator chưa ghép xong ở phiên này (thuộc phạm vi TV2–TV5).
3. Không bao gồm tính lương, quản lý khách, hay cấp QR mới khi cả điện thoại và nhà máy cô lập hoàn toàn kéo dài.

### 10.2. Tài liệu tham khảo
- [Đề Assignment M2](../../SA_CC_hk261_Assignment_M2.pdf) & [Đề Assignment M1](../../SA_CC_hk261_Assignment_M1.pdf)
- [Báo cáo Phase 1 của nhóm](../../Report_Phase1_KTPM%20%281%29.pdf)
- [Yêu cầu chi tiết TV1 M1](../requirements.md)
- [Audit dẫn đường M2](AUDIT-M2.md)
