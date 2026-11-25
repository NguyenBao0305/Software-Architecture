# TMC - Tài liệu M1 và M2

Bộ tài liệu cần dùng cho hệ thống chấm công và kiểm soát ra vào bằng QR của TMC.

## M1 - Đề bài và cơ sở đã hoàn thành

| Tài liệu | Mục đích |
| --- | --- |
| [Đề Assignment M1](SA_CC_hk261_Assignment_M1.pdf) | Yêu cầu gốc của giai đoạn M1. |
| [Báo cáo Phase 1 của nhóm](Report_Phase1_KTPM%20%281%29.pdf) | Thiết kế tích hợp làm cơ sở để tiếp tục M2. |
| [Yêu cầu chi tiết TV1](docs/requirements.md) | Tra cứu FR/NFR, quy tắc nghiệp vụ và các giả định M1. |

Khi có khác biệt về thiết kế tích hợp, đối chiếu báo cáo Phase 1. Yêu cầu TV1 được giữ như tài liệu M1; các thay đổi mới ghi trong tài liệu M2.

## M2 - Đọc theo thứ tự

1. [Đề Assignment M2](SA_CC_hk261_Assignment_M2.pdf).
2. [Hướng dẫn thực hiện M2](docs/m2/HUONG-DAN-M2.md): phần kế thừa M1, hai vấn đề mới, phạm vi code, kiến trúc, SOLID, kiểm thử và dàn ý báo cáo.
3. [Phân công M2 cho 5 thành viên](docs/m2/PHAN-CONG-M2.md): đầu việc, sản phẩm bàn giao, người kiểm chéo và lịch làm đề xuất.

Hai file hướng dẫn và phân công là kế hoạch của nhóm. Báo cáo chung đã bắt đầu với [phần QR động của TV4](docs/m2/BAO-CAO-M2.md), có trạng thái hiện thực, kiểm thử và các điểm nối với những thành viên khác.

### Build và kiểm thử QR

Cần Node.js 22 trở lên và npm. Từ thư mục gốc của repo:

```powershell
npm ci
npm test
```

Để kiểm tra migration, chống replay đồng thời và rollback, cấu hình kết nối tới một **database PostgreSQL dành cho kiểm thử** bằng PowerShell:

```powershell
$env:TMC_QR_TEST_DATABASE_URL = 'postgresql://tmc_test@127.0.0.1:5432/tmc_qr_test'
npm run test:qr:db
Remove-Item Env:TMC_QR_TEST_DATABASE_URL
```

Thay URL bằng kết nối thử nghiệm của bạn. Bộ test tự tạo và dọn một schema riêng, yêu cầu user database có quyền tạo schema. Khóa ký chỉ tạo trong bộ nhớ test. [Hợp đồng POST phát QR](contracts/qr/issue.openapi.yaml) và [ranh giới tích hợp TV4](docs/m2/BAO-CAO-M2.md#hiện-thực-và-ranh-giới-tích-hợp) mô tả các port Central, Agent và transaction cần ghép. Luồng P0 xuyên suốt sẽ có lệnh khởi động sau khi các ứng dụng Central, Agent, Portal và Kiosk được tích hợp.

## Vai trò kế thừa từ M1

| Vai trò | Phần phụ trách M1 |
| --- | --- |
| TV1 | Bối cảnh, phạm vi và yêu cầu. |
| TV2 | Lựa chọn kiến trúc và các góc nhìn. |
| TV3 | Chất lượng, quyết định kiến trúc và SOLID. |
| TV4 | Use case và sơ đồ hành vi. |
| TV5 | Frontend, backend, dữ liệu và tích hợp. |

Phân công M2 dùng các vai trò này; tên thành viên được ghép theo phân công thực tế của nhóm.

## Nguồn để chỉnh sửa báo cáo

Nguồn LaTeX phần TV1 giữ cục bộ trong `report-tv1/`; bản xuất và PDF riêng TV1 nằm trong `output/`. Hai thư mục này cùng `tmp/` được bỏ qua bởi `.gitignore`. Báo cáo Phase 1 ở thư mục gốc là bản dùng chung trên Git. Nguồn báo cáo tổng hợp, tài nguyên hình và sơ đồ của nhóm được giữ trong các thư mục làm báo cáo của workspace.

Trong `docs/` có yêu cầu M1, hướng dẫn/phân công M2 và báo cáo M2 chung. Dùng báo cáo Phase 1 để đối chiếu các quyết định và sơ đồ M1.
