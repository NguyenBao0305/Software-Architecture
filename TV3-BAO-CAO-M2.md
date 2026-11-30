## Phần đóng góp của TV3 — Chất lượng, IAM/Audit, SOLID, ADR-0009 & Kiểm thử

### 1. Kiểm soát chất lượng, IAM & Audit (Mục 2 & Mục 5)
- **Xác thực và phân quyền (`TV3-02`):** `SessionService` xác thực Bearer token theo hash SHA-256 trong demo TypeScript. `createQrIssueAuth` lấy danh tính từ phiên đã xác thực và kiểm nhà máy được cấp. Runtime Spring Boot lưu hash phiên vào bảng `portal_session` trong PostgreSQL.
- **Định danh thiết bị biên (`TV3-02`):** `DeviceCredentialService` đối chiếu ID và hash khóa với danh mục thiết bị. Phạm vi nhà máy, trạm và chiều `IN`/`OUT` lấy từ cấu hình máy chủ. Agent Spring Boot thực hiện cùng kiểm tra qua bảng `station`.
- **Nhật ký kiểm toán (`TV3-03`):** `SqliteAuditUnit` ghi `audit_entries` trong transaction thử nghiệm. `redact()` hỗ trợ logger TypeScript, còn `assertAuditEntrySafe()` kiểm dữ liệu trước khi ghi. Runtime Spring Boot tạo payload audit từ các trường định danh, kết quả và mã đối chiếu, rồi đồng bộ từ Agent bằng Outbox.

### 2. Áp dụng nguyên tắc SOLID trong mã nguồn (Mục 6)

| Nguyên tắc | File / Class áp dụng | Bằng chứng hiện thực & Kiểm thử |
| --- | --- | --- |
| **SRP** | `SessionService`, `AuditUnitOfWork`, `AuditQueryService`, `redact()` | Tách quản lý phiên, ghi audit, truy vấn audit theo scope và làm sạch dữ liệu (`tests/security/t19-audit.test.ts`). |
| **OCP** | `createQrIssueAuth` và `OidcAuthenticator`, adapter audit | `createQrIssueAuth` nhận cổng xác minh theo phiên. Adapter SQLite dùng cho kiểm thử transaction, còn OIDC là điểm mở rộng của triển khai thật. |
| **LSP** | `createGateDispatcherBridge` (`packages/core/src/gate-bridge.ts`) | Cùng bridge giữ ý nghĩa `EXECUTED`, `ACCEPTED`, `REJECTED` và `UNKNOWN` qua các adapter của bài T23. |
| **ISP** | `AuditWriterPort`, `AuditQueryService` và `GatePorts.statusQuery` | Use case quét chỉ cần `record()`. Adapter cổng khai báo tra cứu nếu có capability (`tests/security/t23-gate-bridge.test.ts`). |
| **DIP** | `ClockPort`, `TxContext`, `GateDispatcherPort` | Bộ thử bridge dùng đồng hồ cố định và port thay thế; phần lõi giữ độc lập với framework HTTP và driver DB (`tests/core/bridges.test.ts`). |

### 3. Phụ lục ADR-0009 — Xác thực Demo, Kiểm soát Scope và Giới hạn P0
- **Trạng thái:** Đề xuất cho M2 (30/11/2026).
- **Bối cảnh:** Portal của TV5 sử dụng luồng đăng nhập demo (`POST /api/v1/dev/login`, `dev_key` theo trạm), trong khi hạ tầng Keycloak OIDC và mTLS X.509 của M1 chưa triển khai ở P0.
- **Quyết định:** Sử dụng phiên demo, xác thực thiết bị bằng định danh và khóa lưu hash, giới hạn quyền truy vấn audit P0 cho quản trị và bảo vệ theo phạm vi, và xử lý khác biệt hợp đồng TV1/TV4/TV5 qua `packages/core`.
- **Hệ quả & Giới hạn:** Đảm bảo kiểm soát phân quyền và audit thật ở backend cho `T18`, `T19`, `T23`; ghi nhận minh bạch các giới hạn chưa làm ở P0 gồm Keycloak OIDC, mTLS X.509, quyền đọc audit cho `EXECUTIVE` và đo tải đủ 30 phút toàn luồng Kiosk → UI.

### 4. Kết quả kiểm thử phần TV3 (Mục 8)

| Mã ca | Mô tả kịch bản | Kết quả | Bằng chứng & Ghi chú |
| --- | --- | --- | --- |
| **T18** | Chặn `EMPLOYEE` xem công người khác, `HR` vượt phạm vi nhà máy, `nv.dung` (`INACTIVE`) xin QR, và trạm giả danh / sai `dev_key` | **PASS** | `tests/security/t18-scope.test.ts` |
| **T19** | Ghi đủ cột `audit_entries`, kiểm tra quyền đọc audit và che sạch `qr_token` / `access_token` / `password` | **PASS** | `tests/security/t19-audit.test.ts` |
| **T23** | Thay thế adapter cổng qua `Tv5ToTv1GateBridge`, bảo toàn trạng thái và tuân thủ ISP | **PASS** | `tests/security/t23-gate-bridge.test.ts` |
| **T21** | Kiểm thử tải 800 lượt/30 phút/nhà máy tới UI | **Chưa chạy đủ 30 phút tới UI. Đã chạy 800 lượt mỗi nhà máy tại ranh giới thành phần.** | `tests/performance/t21-harness.test.ts` và [audit tích hợp](docs/m2/AUDIT-M2.md) |
| **T13 / T20** | Rà soát nhánh `UNKNOWN` của cổng (TV5) và `CLOCK_UNTRUSTED` (TV1) qua bridge | **REVIEWED** | Đối chiếu tại `tests/core/bridges.test.ts` và `tests/security/t23-gate-bridge.test.ts` |

### 5. Reflection Report — Phần TV3 (Mục 9)
- **Tình huống 1:** TV1 và TV4 dùng kiểu đồng hồ và mã lỗi khác nhau. TV3 áp dụng DIP và Adapter qua `toQrClock`, `classifyQrFailure`, `adaptTv4Redemption` và `createGateDispatcherBridge`. Use case giữ được hợp đồng cũ và nhóm cần duy trì kiểm thử ánh xạ ở biên.
- **Tình huống 2 (Tách quyền ghi/đọc Audit và tự động hóa Redaction theo SRP & ISP):** Để ngăn nguy cơ lộ token QR động trong log lỗi hoặc bảng `audit_entries`, TV3 tách riêng cổng ghi `AuditWriterPort` (nhận `TxContext` từ use case TV1) khỏi `AuditQueryService` (áp dụng kiểm tra vai trò/nhà máy) và bọc hàm `redact()` ngay trong `AuditWriter`. Việc này giúp mọi điểm ghi audit tự động loại bỏ dữ liệu nhạy cảm mà không phụ thuộc vào kỷ luật kiểm tra thủ công ở từng caller.
