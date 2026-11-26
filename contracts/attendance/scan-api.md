# Hợp đồng API & Dữ liệu Attendance (Do TV1 chủ soạn)

**Phiên bản:** `1.1.0` (26/11/2026 — Đã cập nhật sau review TV2/TV3)  
**Chủ soạn:** TV1 | **Người dùng:** TV2 (Agent/Central/Sync), TV3 (IAM/Audit), TV4 (QR), TV5 (Portal/Kiosk/Gate).

---

## 1. Scan Request — `POST /agent/v1/scans`

Kiosk gửi lượt quét tới **Gate Agent** trong LAN của nhà máy. Kiosk **không** tự gửi `factory_id` hay `direction` để quyết định nghiệp vụ; hai thông tin này được suy ra từ danh tính trạm (`station_id`) trong bảng `gate_stations`.

### Request Body (`application/json`)
```json
{
  "request_id": "req-bd-in01-20261126-0001",
  "qr_token": "eyJhbGciOiJFZERTQSIsImtpZCI6ImtleS0yMDI2LTExIn0...",
  "kiosk_scanned_at": "2026-11-26T00:59:58.120Z"
}
```

| Trường | Kiểu | Bắt buộc | Ghi chú |
| --- | --- | --- | --- |
| `request_id` | string (UUID / unique key) | Có | Do kiosk sinh và lưu **trước** lần gửi đầu; giữ nguyên khi retry. |
| `qr_token` | string | Có | Token QR động do Central cấp (không log nguyên văn ra audit/HTTP log). `payload_hash` tính SHA-256 trên đúng chuỗi `qr_token` nguyên bản (khớp đầu vào `QrVerifierPort`). |
| `kiosk_scanned_at` | string (ISO-8601 UTC) | Không | Chỉ là metadata tham khảo/đối chiếu, **không** tham gia `payload_hash` và không quyết định `occurred_at` (do đồng hồ tin cậy của Agent xác lập). |

> **Xác thực trạm:** `station_id` lấy từ credential/header xác thực của kiosk (ví dụ `X-Station-Id` + device credential), đối chiếu với `gate_stations`.

---

## 2. Scan Result (Response cho `POST /agent/v1/scans` & `GET /agent/v1/scans/{requestId}`)

Phân biệt **HTTP status** và **trạng thái nghiệp vụ** (chấm công, cổng, đồng bộ luôn tách riêng — không gộp thành một cờ thành công).

### Response Body (`application/json`)
```json
{
  "request_id": "req-bd-in01-20261126-0001",
  "attempt_id": "att-01936a...",
  "event_id": "evt-01936a...",
  "command_id": "cmd-01936a...",
  "attendance": "RECORDED",
  "gate": "EXECUTED",
  "sync": "PENDING",
  "direction": "IN",
  "factory_id": "BD",
  "station_id": "BD-IN-01",
  "employee_id": "EMP0001",
  "occurred_at": "2026-11-26T00:59:58.250Z",
  "vn_period": "2026-11",
  "reason_code": "OK",
  "is_retry_replay": false
}
```

### Bảng giá trị trạng thái chuẩn
| Nhóm | Giá trị hợp lệ | Ý nghĩa |
| --- | --- | --- |
| `attendance` | `RECORDED`, `DUPLICATE_IGNORED`, `REJECTED`, `SUPPORT_REQUIRED` | Kết quả chấm công. `DUPLICATE_IGNORED` (quét lặp 10s) không tạo `AttendanceEvent` mới nhưng vẫn trả `event_id` trước đó để tham chiếu. |
| `gate` | `PENDING`, `DISPATCHING`, `EXECUTED`, `ACCEPTED`, `REJECTED`, `FAILED`, `UNKNOWN`, `NOT_APPLICABLE` | Trạng thái điều khiển cổng. `PENDING`/`DISPATCHING` có thể xuất hiện nếu retry/tra cứu diễn ra ngay khi tiến trình đang gửi lệnh hoặc vừa khởi động lại trước khi hoàn tất đối soát. |
| `sync` | `PENDING`, `SYNCED`, `NOT_APPLICABLE` | Trạng thái đồng bộ lên Central (do worker TV2 cập nhật sau khi nhận ACK). |
| `reason_code` | `OK`, `REPLAY_DETECTED`, `QR_EXPIRED`, `QR_INVALID`, `WRONG_FACTORY`, `DUPLICATE_WITHIN_10S`, `PREVIOUS_COMMAND_UNKNOWN`, `STATION_DISABLED`, `STATION_NOT_FOUND`, `EMPLOYEE_INACTIVE`, `CLOCK_UNTRUSTED`, `DB_UNAVAILABLE`, `REQUEST_CONFLICT` | Mã lý do chuẩn cho UI/Audit. |

### Quy tắc HTTP Status
- `200 OK`: Lượt quét đã xử lý (kể cả `RECORDED`, `DUPLICATE_IGNORED`, `REJECTED`, `SUPPORT_REQUIRED` — phân biệt bằng body) hoặc trả kết quả cũ khi retry hợp lệ.
- `409 Conflict`: `REQUEST_CONFLICT` — cùng `(station_id, request_id)` nhưng khác `payload_hash` (T06).
- `503 Service Unavailable`: `CLOCK_UNTRUSTED` hoặc `DB_UNAVAILABLE` — Agent dừng tự nhận quét (T20).

---

## 3. Query Retry — `GET /agent/v1/scans/{requestId}`

Dùng khi kiosk mất kết nối hoặc timeout sau khi đã gửi `POST /agent/v1/scans`.

- **Ràng buộc:** Phải xác thực đúng `station_id` đã gửi request đó.
- **Hành vi:**
  - Tra cứu `(station_id, request_id)` trong `access_attempts`.
  - Trả về đúng `response_snapshot` đã commit trước đó (kể cả khi `qr_token` hiện tại **đã hết hạn** — T05).
  - **Không** tạo thêm `AttendanceEvent` hay `GateCommand` mới.
  - Nếu chưa từng tồn tại `(station_id, request_id)` → `404 Not Found` (`ATTEMPT_NOT_FOUND`).

---

## 4. Lịch sử chấm công — `GET /api/v1/me/attendance` & Scoped Query

Dùng cho Portal (nhân viên xem lịch sử cá nhân, giám sát/HR tra cứu theo phạm vi).

### Quy tắc phân quyền bắt buộc (Fail-Closed)
- `EMPLOYEE`: Chỉ xem dữ liệu của chính `actor.employee_id` (và thuộc `actor.allowed_factories` nếu truyền `factory_id`). Truyền `employee_id` khác → `403 FORBIDDEN_SCOPE`.
- `SUPERVISOR`: Bắt buộc có `allowed_factories` và `allowed_departments` khác rỗng; chỉ xem trong phạm vi được cấp.
- `HR_OPERATOR` / `HR_APPROVER`: Bắt buộc có `allowed_factories` khác rỗng; chỉ xem trong nhà máy được cấp.
- `SYSTEM_ADMIN`, `SECURITY_GUARD`, `EXECUTIVE`: Bị từ chối mặc định đối với API chi tiết chấm công cá nhân/nhân viên (`403 FORBIDDEN_SCOPE`), trừ khi có quyền kiểm toán chuyên biệt ngoài phạm vi P0.

### Query Parameters
| Tham số | Kiểu | Ghi chú |
| --- | --- | --- |
| `period` | string (`YYYY-MM`) | Tùy chọn; lọc theo `vn_period` tính theo `Asia/Ho_Chi_Minh` (`UTC+07:00`). |
| `from` / `to` | ISO-8601 (có offset/UTC) | Tùy chọn; chuẩn hóa về UTC trước khi truy vấn; biên bao gồm (`>= from` và `<= to`). |
| `employee_id` | string | Chỉ có hiệu lực với `SUPERVISOR`/`HR` trong phạm vi được cấp. |
| `factory_id` | string | Nếu truyền, phải nằm trong `actor.allowed_factories` (áp dụng cho cả `/me/attendance`). |
| `page` / `limit` | number | Mặc định `page=1`, `limit=20` (tối đa `100`). |

### Response Body (`application/json`)
```json
{
  "items": [
    {
      "event_id": "evt-01936a...",
      "employee_id": "EMP0001",
      "factory_id": "BD",
      "station_id": "BD-IN-01",
      "direction": "IN",
      "occurred_at": "2026-11-26T00:59:58.250Z",
      "occurred_at_vn": "2026-11-26T07:59:58.250+07:00",
      "vn_period": "2026-11",
      "source": "SCAN_ACCEPTED",
      "mode": "ONLINE",
      "gate_status": "EXECUTED",
      "sync_status": "PENDING",
      "exception_flags": []
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 1
  }
}
```
> **Quy tắc bất biến:** Không tính tổng giờ công/tiền lương và không tự động chèn lượt IN/OUT bị thiếu.
