# TV3 — IAM, Audit, Core Bridges & Kiểm thử chất lượng (Milestone 2)

## 1. Phạm vi bàn giao của TV3
- `packages/core`: Clock adapters (`TV1 <-> TV4`), `TxContext`, từ vựng kết quả quét và các bridge chuyển đổi hợp đồng (`Tv4ToTv1QrVerifierBridge`, `Tv4ToTv1QrRedemptionBridge`, `Tv5ToTv1GateBridge`).
- `packages/iam-audit`: Quản lý phiên đăng nhập demo (`POST /api/v1/dev/login`, `GET /api/v1/me`), kiểm soát quyền phát QR (`mayIssue`), xác thực định danh trạm/Agent (`X-Station-Id` + `X-Device-Key`), ghi nhật ký kiểm toán (`AuditWriter` tương thích bảng `audit_entries` của TV1 + SQLite adapter) và bộ lọc che dữ liệu nhạy cảm (`redact`).
- `infra/`: Migration `002_tv3_iam_audit.sql` và dữ liệu mẫu `002_tv3_demo_identities.sql`.
- `tests/`: Bộ kiểm thử tự động cho `core` bridges, `T18` (RBAC & scope), `T19` (audit & redaction), `T23` (gate LSP/ISP) và `T21` (load harness).

## 2. Hướng dẫn cài đặt & chạy kiểm thử
1. **Cài đặt dependencies:**
   ```bash
   npm install