# TV3 — IAM, Audit, Core Bridges & Kiểm thử chất lượng (Milestone 2)

## 1. Phạm vi bàn giao của TV3
- `packages/core`: Adapter đồng hồ (`toQrClock`, `toClockPort`), ngữ cảnh giao dịch (`TxContext`) và hàm chuyển hợp đồng QR/cổng (`classifyQrFailure`, `adaptTv4Redemption`, `createGateDispatcherBridge`).
- `packages/iam-audit`: Phiên demo (`SessionService`), kiểm quyền phát QR (`createQrIssueAuth`), xác thực thiết bị (`DeviceCredentialService`), ghi audit cùng giao dịch (`SqliteAuditUnit`), truy vấn audit và che dữ liệu nhạy cảm (`redact`).
- `infra/`: Migration `002_tv3_iam_audit.sql` và dữ liệu mẫu `002_tv3_demo_identities.sql`.
- `tests/`: Bộ kiểm thử tự động cho `core` bridges, `T18` (RBAC & scope), `T19` (audit & redaction), `T23` (gate LSP/ISP) và `T21` (load harness).

## 2. Hướng dẫn cài đặt & chạy kiểm thử
```bash
npm ci
npm run test:tv3
```

`node demo-tv3.mjs` mở demo IAM TypeScript tại `127.0.0.1:4303`. Đăng nhập `nv.an` bằng mật khẩu mẫu `demo123`, dùng token Bearer trả về để thử `GET /api/v1/me` và `GET /api/v1/dev/attendance-scope?factory_id=BD`. Bộ demo này giữ phiên băm trong bộ nhớ. Phiên bền vững và báo cáo chấm công được kiểm qua Spring Boot.

Xem [báo cáo M2](docs/m2/BAO-CAO-M2.md) và [hướng dẫn chạy tích hợp](docs/m2/CHAY-VA-DEMO.md).
