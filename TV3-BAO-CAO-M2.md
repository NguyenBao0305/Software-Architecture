## Phần đóng góp của TV3 — Chất lượng, IAM/Audit, SOLID, ADR-0009 & Kiểm thử

### 1. Kiểm soát chất lượng, IAM & Audit (Mục 2 & Mục 5)
- **Xác thực & Phân quyền theo phạm vi (`TV3-02`):** `DemoSessionService` xác thực Bearer token qua bảng `auth_sessions` (chỉ lưu `token_hash` SHA-256), ánh xạ sang `ActorContext` của TV1 và cung cấp `authenticatedEmployee` + `mayIssue` cho router phát QR của TV4. Mọi yêu cầu tự khai `employee_id` từ client đều bị bỏ qua; nhân viên `INACTIVE` (`nv.dung`) hoặc yêu cầu ngoài `allowedFactories` bị chặn `403 FORBIDDEN_SCOPE`.
- **Định danh thiết bị biên (`TV3-02`):** `DeviceCredentialAuthenticator` đối chiếu `X-Station-Id` / `X-Agent-Id` với `key_hash` trong `device_credentials`, ánh xạ cứng `factory_id`, `station_id` và chiều `IN`/`OUT` từ cấu hình máy chủ, chặn dùng chéo key giữa trạm Bình Dương và Long An (`401`).
- **Nhật ký kiểm toán & Che dữ liệu nhạy cảm (`TV3-03`):** `AuditWriter` ghi trực tiếp vào bảng `audit_entries` của TV1 trong cùng `TxContext` nghiệp vụ (không tự mở commit riêng). Toàn bộ metadata và HTTP log đi qua `redact()` (`packages/iam-audit/src/audit-redaction.ts`) để loại bỏ `qr_token`, `access_token`, `password`, `authorization`, `cookie` và chữ ký JWS.

### 2. Áp dụng nguyên tắc SOLID trong mã nguồn (Mục 6)

| Nguyên tắc | File / Class áp dụng | Bằng chứng hiện thực & Kiểm thử |
| --- | --- | --- |
| **SRP** | `DemoSessionService` (`session-service.ts`), `AuditWriter` (`audit-writer.ts`), `AuditQueryService` (`audit-query.ts`), `redact()` (`audit-redaction.ts`) | Tách riêng quản lý phiên, ghi audit trong transaction, truy vấn audit theo scope và làm sạch dữ liệu nhạy cảm (`tests/security/t19-audit.test.ts`). |
| **OCP** | `SessionAuthenticator` & `OidcAuthenticator` (`oidc-authenticator.ts`), `AuditPersistence` (`audit-writer.ts`, `audit-sqlite.ts`) | Bổ sung adapter lưu trữ SQLite/PostgreSQL hoặc OIDC authenticator mà không sửa logic `createQrIssueAuthDependencies` hay `AuditWriter`. |
| **LSP** | `Tv5ToTv1GateBridge` (`packages/core/src/gate-bridge.ts`) | Các adapter cổng khác nhau của TV5 đi qua cùng bridge đều bảo toàn đúng nghĩa 5 trạng thái `EXECUTED`, `ACCEPTED`, `REJECTED`, `FAILED`, `UNKNOWN` (`tests/security/t23-gate-bridge.test.ts`). |
| **ISP** | `AuditWriterPort` vs `AuditQueryService`; `Tv5GatePorts.statusQuery?` (`gate-bridge.ts`) | Use case quét của TV1 chỉ phụ thuộc phương thức ghi `record()`; bridge cổng không ép adapter thiếu `statusQuery` phải giả lập tra cứu (`tests/security/t23-gate-bridge.test.ts`). |
| **DIP** | `Tv1ClockPort`, `TxContext`, `Tv1QrVerifierPort`, `Tv1GateDispatcherPort` (`packages/core/src/`) | Lõi và các bridge chỉ phụ thuộc interface thuần, dùng `FakeClockPort` và writer bộ nhớ trong test mà không import driver DB hay framework HTTP (`tests/core/bridges.test.ts`). |

### 3. Phụ lục ADR-0009 — Xác thực Demo, Kiểm soát Scope và Giới hạn P0
- **Trạng thái:** Đề xuất cho M2 (30/11/2026).
- **Bối cảnh:** Portal của TV5 sử dụng luồng đăng nhập demo (`POST /api/v1/dev/login`, `dev_key` theo trạm), trong khi hạ tầng Keycloak OIDC và mTLS X.509 của M1 chưa triển khai ở P0.
- **Quyết định:** Áp dụng `DemoSessionService` sau abstraction `SessionAuthenticator`, xác thực thiết bị bằng `X-Station-Id` + `X-Device-Key` (lưu hash), giới hạn quyền truy vấn audit P0 cho `SYSTEM_ADMIN` và `SECURITY_GUARD` theo nhà máy, và cô lập các khác biệt hợp đồng TV1/TV4/TV5 vào các bridge tại `packages/core`.
- **Hệ quả & Giới hạn:** Đảm bảo kiểm soát phân quyền và audit thật ở backend cho `T18`, `T19`, `T23`; ghi nhận minh bạch các giới hạn chưa làm ở P0 gồm Keycloak OIDC, mTLS X.509, quyền đọc audit cho `EXECUTIVE` và đo tải đủ 30 phút toàn luồng Kiosk → UI.

### 4. Kết quả kiểm thử phần TV3 (Mục 8)

| Mã ca | Mô tả kịch bản | Kết quả | Bằng chứng & Ghi chú |
| --- | --- | --- | --- |
| **T18** | Chặn `EMPLOYEE` xem công người khác, `HR` vượt phạm vi nhà máy, `nv.dung` (`INACTIVE`) xin QR, và trạm giả danh / sai `dev_key` | **PASS** | `tests/security/t18-scope.test.ts` |
| **T19** | Ghi đủ cột `audit_entries`, kiểm tra quyền đọc audit và che sạch `qr_token` / `access_token` / `password` | **PASS** | `tests/security/t19-audit.test.ts` |
| **T23** | Thay thế adapter cổng qua `Tv5ToTv1GateBridge`, bảo toàn trạng thái và tuân thủ ISP | **PASS** | `tests/security/t23-gate-bridge.test.ts` |
| **T21** | Kiểm thử tải 800 lượt/30 phút/nhà máy tới UI | **NOT RUN (E2E) / PASS (Smoke component)** | `tests/performance/t21-harness.test.ts`; chờ ghép Agent TV2 + UI TV5 để đo ngưỡng 2s E2E |
| **T13 / T20** | Rà soát nhánh `UNKNOWN` của cổng (TV5) và `CLOCK_UNTRUSTED` (TV1) qua bridge | **REVIEWED** | Đối chiếu tại `tests/core/bridges.test.ts` và `tests/security/t23-gate-bridge.test.ts` |

### 5. Reflection Report — Phần TV3 (Mục 9)
- **Tình huống 1 (Cô lập lệch hợp đồng giữa TV1, TV4 và TV5 bằng Adapter & DIP):** Khi đối chiếu mã nguồn các nhóm, TV1 và TV4 định nghĩa kiểu `Clock`, mã lỗi xác minh QR (`QR_NOT_YET_VALID`, `QR_KEY_UNTRUSTED` vs `QR_INVALID`) và hợp đồng `GatePorts` khác nhau. Thay vì sửa trực tiếp vào use case đã ổn định của đồng đội, TV3 áp dụng **DIP** và mẫu Adapter để tạo `Tv4ToTv1QrVerifierBridge`, `Tv4ToTv1QrRedemptionBridge` và `Tv5ToTv1GateBridge` trong `packages/core`. Nhờ đó các mô-đun ghép nối được mà không phá vỡ bộ test sẵn có, đổi lại cần duy trì thêm lớp ánh xạ reason code ở biên.
- **Tình huống 2 (Tách quyền ghi/đọc Audit và tự động hóa Redaction theo SRP & ISP):** Để ngăn nguy cơ lộ token QR động trong log lỗi hoặc bảng `audit_entries`, TV3 tách riêng cổng ghi `AuditWriterPort` (nhận `TxContext` từ use case TV1) khỏi `AuditQueryService` (áp dụng kiểm tra vai trò/nhà máy) và bọc hàm `redact()` ngay trong `AuditWriter`. Việc này giúp mọi điểm ghi audit tự động loại bỏ dữ liệu nhạy cảm mà không phụ thuộc vào kỷ luật kiểm tra thủ công ở từng caller.