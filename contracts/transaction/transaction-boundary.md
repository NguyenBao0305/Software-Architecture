# Hợp đồng Transaction & Khóa Đồng Thời (TV1 + TV2 + TV3 + TV4)

**Phiên bản:** `1.1.0` (26/11/2026 — Đã cập nhật sau review TV2/TV3)  
**Mục tiêu:** Bảo đảm tính nguyên tử của một lượt quét tại Gate Agent, không mất công khi cổng lỗi, không ghi trùng khi concurrency/retry/replay, và không giữ transaction DB mở khi gọi API ngoài.

---

## 1. Ranh giới Transaction (Atomic Local Commit)

Mọi ghi nhận của một lượt quét tại Gate Agent **phải** chạy trong **một transaction cục bộ duy nhất** qua `TransactionManagerPort` (bất đồng bộ `async/await`). Không repository nào được tự mở/commit transaction riêng lẻ.

### Các bảng được ghi theo từng nhánh quyết định
| Nhánh quyết định | `access_attempts` | `qr_redemptions` | `attendance_events` + `employee_scan_states` + `gate_commands` + `sync_outbox` | `audit_entries` |
| --- | --- | --- | --- | --- |
| `503 CLOCK_UNTRUSTED` / `DB_UNAVAILABLE` | Không | Không | Không | Không (hoặc log vận hành ngoài DB) |
| `STATION_NOT_FOUND` / `STATION_DISABLED` | Không (chưa có trạm hợp lệ) | Không | Không | Có thể ghi ở tầng HTTP |
| `409 REQUEST_CONFLICT` | Đã có bản cũ (không ghi đè) | Không | Không | Có (tùy chọn) |
| `REJECTED` (`QR_INVALID`, `QR_EXPIRED`, `WRONG_FACTORY`, `EMPLOYEE_INACTIVE`, `REPLAY_DETECTED`) | Có | Không (trừ đã tồn tại từ trước với `REPLAY_DETECTED`) | Không | Có |
| `SUPPORT_REQUIRED` (`PREVIOUS_COMMAND_UNKNOWN`) | Có | Có (đánh dấu token đã dùng) | Không | Có |
| `DUPLICATE_IGNORED` (`DUPLICATE_WITHIN_10S`) | Có | Có (đánh dấu token đã dùng) | Không | Có |
| `RECORDED` (`OK`) | Có | Có (`RECORDED`) | Có (tất cả cùng commit) | Có |

---

## 2. Thứ tự xử lý & Thứ tự khóa (PostgreSQL 16 & SQLite)

1. **Kiểm tra điều kiện hạ tầng (trước transaction):**
   - Đồng hồ hệ thống đáng tin cậy (`ClockPort.isTrusted()`). Nếu không → trả `503 CLOCK_UNTRUSTED`.
   - Đọc `gate_stations` bọc trong `try/catch`: nếu DB lỗi → trả `503 DB_UNAVAILABLE`.
2. **Mở Transaction (`runInTransaction`):**
   - **Thứ tự khóa chuẩn trên PostgreSQL 16 (Read Committed):**
     1. **Request lock / check:** Kiểm tra `(station_id, request_id)` (hoặc advisory/unique lock trước khi làm việc nặng). Nếu đã tồn tại:
        - Khác `payload_hash` → trả `409 REQUEST_CONFLICT` (T06).
        - Trùng `payload_hash` → trả `response_snapshot` đã lưu (`is_retry_replay = true`), kể cả khi QR đã hết hạn (T05).
     2. **Verify QR (`QrVerifierPort`):** Kiểm tra chữ ký, `iss`, `aud == station.factory_id`, `nbf <= now < exp` tại một mốc `now` cố định lấy đầu phiên xử lý.
     3. **Employee lock:** `INSERT INTO employee_scan_states (...) ON CONFLICT DO NOTHING` rồi `SELECT ... FOR UPDATE` trên `(employee_id, factory_id)` để khóa được cả trường hợp nhân viên quét lần đầu chưa có hàng!
     4. **Unresolved gate guard & 10s duplicate:**
        - Nếu `last_command_status` thuộc `{PENDING, DISPATCHING, UNKNOWN}` → chặn tạo lệnh mới, trả `SUPPORT_REQUIRED` (`PREVIOUS_COMMAND_UNKNOWN`), bất kể chiều quét.
        - Nếu `last_direction === station.direction` và `(now - last_occurred_at) < 10_000 ms` → `DUPLICATE_IGNORED`.
     5. **Redemption (`qr_redemptions`):** `INSERT ... ON CONFLICT (issuer, jti) DO NOTHING`. Nếu `changes == 0` → `REPLAY_DETECTED`.
     6. **Sequence & Write:** Cấp `local_seq` nguyên tử từ `factory_sequences` (`UPDATE ... SET next_seq = next_seq + 1 RETURNING next_seq - 1`), ghi `attendance_events`, `gate_commands` (`UNIQUE(event_id)`), `sync_outbox` (kèm `agent_id`, `epoch`, `schema_version`), `access_attempts`, `audit_entries`.
   - **Retry lỗi tranh chấp DB:** Với PostgreSQL deadlock (`40P01`) hoặc serialization failure (`40001`), adapter transaction được phép retry toàn bộ closure tối đa N lần; sau `unique_violation` trên `(station_id, request_id)` thì đọc lại snapshot ở transaction mới thay vì trả `503`.

---

## 3. Điều khiển cổng sau Commit & Phục hồi khi Restart

- **Tuyệt đối không** gọi API turnstile bên trong transaction DB.
- Sau khi transaction Bước 6 commit thành công:
  1. Trong transaction ngắn, lấy mốc thời gian `now` **sau khi vào transaction và sau khi có khóa hàng** (trên PostgreSQL dùng `clock_timestamp()` thay cho `NOW()` để không bị mốc cũ từ lúc chờ khóa) và chuyển trạng thái có điều kiện `UPDATE gate_commands SET status = 'DISPATCHING', dispatched_at = ? WHERE command_id = ? AND status = 'PENDING' AND expires_at > ?`. Nếu không claim được vì đã quá hạn `expires_at <= now`, chuyển có điều kiện từ `'PENDING'` sang `'FAILED'` (`COMMAND_EXPIRED_BEFORE_DISPATCH`) và cập nhật đồng thời 3 bảng (`gate_commands`, `employee_scan_states`, `access_attempts`).
  2. Nếu **lỗi DB ngay tại bước claim**: tuyệt đối không gọi `GateDispatcherPort`; hàm quét vẫn trả `200 OK` với `attendance: RECORDED`, `event_id` đã commit và `gate: PENDING` (khớp snapshot mà `GET /agent/v1/scans/{requestId}` đọc được).
  3. Tính lại `deadlineMs = min(1000, expires_at - now)` ngay trước khi gọi `GateDispatcherPort.dispatch(command, { deadlineMs })`.
  4. Trong **một transaction ngắn**, chỉ cập nhật đồng thời `gate_commands`, `employee_scan_states.last_command_status`, và `access_attempts.response_snapshot` **khi `gate_commands.status` vẫn đang là `'DISPATCHING'`**. Trường `gate` trong response của `POST /agent/v1/scans` luôn phản ánh **trạng thái đã lưu trong DB** (khớp với `GET /agent/v1/scans/{requestId}`): nếu conditional resolve thua vì tiến trình khác/recovery đã cập nhật trước thì đọc và trả trạng thái hiện tại trong DB; nếu **lỗi DB ngay tại bước resolve** thì vẫn trả `200 OK` giữ nguyên `attendance: RECORDED`, `event_id` và `gate: 'DISPATCHING'`.
- **Trạng thái `ACCEPTED` và phục hồi (`RecoverGateCommandsUseCase`):**
  - `ACCEPTED` nghĩa là controller đã tiếp nhận lệnh bất đồng bộ; không nằm trong nhóm chặn lượt quét kế tiếp (`PENDING`, `DISPATCHING`, `UNKNOWN`) và không bị `RecoverGateCommandsUseCase` quét lại.
  - **Chế độ `startup` (chạy khi khởi động Agent, trước khi nhận traffic HTTP):** chuyển có điều kiện mọi `PENDING` sang `FAILED` (`COMMAND_EXPIRED_BEFORE_DISPATCH` hoặc `COMMAND_ABORTED_ON_RESTART`), và đối soát mọi `DISPATCHING` (tra cứu `command_id` hoặc chuyển `UNKNOWN`).
  - **Chế độ `live` (đối soát nền khi Agent đang chạy mà không cần restart):** chỉ xử lý lệnh đã hết hạn/quá ngân sách để không tranh chấp với dispatcher đang hoạt động: `PENDING` khi `expires_at <= now`, và `DISPATCHING` khi `dispatched_at + 2000ms <= now`. Không bao giờ phát lại lệnh mở cổng cũ.
