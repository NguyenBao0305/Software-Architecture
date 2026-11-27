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
4. [Báo cáo M2](docs/m2/BAO-CAO-M2.md): đã có phần thiết kế kiến trúc và đồng bộ của TV2.

Nhóm viết các phần M2 trong cùng file báo cáo. Cập nhật cách chạy code và demo tại README khi có hiện thực.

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

Trong `docs/` có yêu cầu M1, hai file chuẩn bị M2 và báo cáo M2 đang biên soạn. Báo cáo Phase 1 là tài liệu tham chiếu cho kiến trúc và use case của M1.
