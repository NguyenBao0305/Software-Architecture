# Software-Architecture

Tài liệu M1 cho hệ thống **chấm công và kiểm soát ra vào bằng QR của TMC**.

Nguồn: [Đề Assignment M1](SA_CC_hk261_Assignment_M1.pdf). M1 tập trung vào phân tích yêu cầu và thiết kế; M2 hoàn thiện thiết kế, lập trình và kiểm thử. Bài nộp M1 là báo cáo chi tiết trên LMS.

## 1. Phân công 5 người

Điền tên thành viên vào bảng. TV1 đã hoàn thiện cơ sở yêu cầu phiên bản 1.0 ngày 19/10/2026, kèm [nguồn LaTeX](report-tv1/main.tex), [hướng dẫn báo cáo](report-tv1/README.md) và [PDF](output/pdf/TMC-TV1-M1.pdf). TV2-TV5 tiếp tục hoàn thiện các bản nháp theo cơ sở này.

Bản báo cáo cập nhật ngày 20/10/2026 theo mức chi tiết vừa đủ và thứ tự NFR → FR → Quy ước thiết kế; nội dung dùng để sinh LaTeX nằm tại [report-content.md](report-tv1/report-content.md). Phần trách nhiệm thành viên và các mã quy ước nội bộ không đưa vào báo cáo; [requirements.md](docs/requirements.md) vẫn giữ chi tiết để nhóm tham khảo khi thiết kế.

| Người | Tên | Công việc | File phụ trách |
| --- | --- | --- | --- |
| TV1 | TODO | Bối cảnh, mục tiêu, phạm vi, yêu cầu chức năng và phi chức năng | [requirements.md](docs/requirements.md) |
| TV2 | TODO | So sánh và chọn kiểu kiến trúc; thiết kế các góc nhìn logic, tương tác và triển khai | [style-and-rationale.md](docs/architecture/style-and-rationale.md), [architecture-views.md](docs/architecture/architecture-views.md) |
| TV3 | TODO | Đặc tính kiến trúc, tiêu chí đánh giá, quyết định và nguyên tắc thiết kế/SOLID | [quality-attributes.md](docs/architecture/quality-attributes.md), [ADR-0001](docs/decision/ADR-0001-architecture-style.md) |
| TV4 | TODO | Use Case và các sơ đồ hành vi: Sequence, Activity, State Machine khi phù hợp | [use-cases.md](docs/use-cases.md), [hướng dẫn sơ đồ](docs/diagrams/README.md) |
| TV5 | TODO | Thiết kế frontend, backend, database, API tích hợp và mockup nếu cần | [frontend-backend-database.md](docs/frontend-backend-database.md) |

TV2 mô tả bức tranh kiến trúc tổng thể; TV5 chi tiết các thành phần và dữ liệu trong bức tranh đó. TV3 ghi lại những quyết định quan trọng mà nhóm đã thống nhất.

## 2. Thứ tự làm việc

1. **Đọc đề và chốt yêu cầu:** TV1 viết bối cảnh/phạm vi; cả nhóm thống nhất những điểm đề chưa nói rõ.
2. **Mô tả cách hệ thống hoạt động:** TV4 viết use case; TV3 xác định yêu cầu về tốc độ, dữ liệu và bảo mật.
3. **Thiết kế:** TV2 chọn kiến trúc và vẽ các góc nhìn; TV5 thiết kế giao diện, mô-đun, dữ liệu và API. Các phần này có thể làm song song rồi cập nhật theo lựa chọn chung.
4. **Ghép báo cáo:** dùng cùng tên thành phần, quy tắc và sơ đồ; bổ sung lý do lựa chọn, nguồn tham khảo và xuất bản nộp LMS.

## 3. Nội dung M1 cần có

- Bối cảnh, mục tiêu, phạm vi và các nhóm người dùng.
- Yêu cầu chức năng và phi chức năng.
- Đặc tính kiến trúc và tiêu chí đánh giá thành công.
- So sánh, lựa chọn kiểu kiến trúc và giải thích lý do.
- Trình bày từng bước xây dựng kiến trúc logic và vật lý, thể hiện qua nhiều góc nhìn.
- Quyết định kiến trúc và nguyên tắc thiết kế, bao gồm SOLID.

Use Case, Sequence, Activity, State Machine và mockup hỗ trợ giải thích các phần trên. Đề không bắt buộc riêng từng loại sơ đồ này.

## 4. Cách dùng bộ tài liệu

Trong [cơ sở TV1](docs/requirements.md), **[Đề]** là yêu cầu gốc, **[Chốt]** là lựa chọn theo người đặt bài và **[Bổ sung]** là quy tắc/giả định đã chọn cho thiết kế M1. Đã chốt A-01..A-05: backend trung tâm + Gate Agent, ghi công khi quét hợp lệ đã commit tại nhà máy, giờ Việt Nam, nguồn nhân viên/hợp đồng HR và ma trận quyền. Các bản nháp TV2-TV5 đã cập nhật hướng này nhưng vẫn cần thiết kế chi tiết; `TODO` ở các phần đó không phải điểm chưa chốt của TV1.

Giữ mã `FR` (chức năng), `INT` (tích hợp), `NFR` (phi chức năng) và `UC` (use case) để dễ liên kết nội dung. Định nghĩa và các điểm cần chốt nằm trong [requirements.md](docs/requirements.md).

Mỗi người làm trên nhánh Git của mình, ví dụ `docs/requirements`, rồi đưa thay đổi vào `main` khi phần đó đã hoàn chỉnh. Giữ file nguồn sơ đồ để có thể chỉnh sửa và đưa hình vào báo cáo.

## 5. Nguồn tham khảo

- [C4](https://c4model.com/diagrams): mô tả hệ thống ở các mức bối cảnh, ứng dụng/thành phần và triển khai.
- [SEI - kịch bản chất lượng](https://resources.sei.cmu.edu/asset_files/TechnicalReport/2022_005_001_875746.pdf): viết tình huống, phản hồi và thước đo cho yêu cầu chất lượng.
- [ADR - Michael Nygard](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions): ghi bối cảnh, quyết định, trạng thái và hệ quả.
- [ISO/IEC/IEEE 42010:2022](https://www.iso.org/standard/74393.html): tham khảo về mô tả kiến trúc; bộ tài liệu này không tuyên bố tuân thủ toàn bộ tiêu chuẩn.
