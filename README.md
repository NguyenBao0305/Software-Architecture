# Software-Architecture

Hướng dẫn thực hiện M1 cho nhóm 5 người - hệ thống TMC.

Đây là bộ tài liệu khởi đầu cho **Hệ thống chấm công và kiểm soát ra vào bằng QR** của TMC. Bộ tài liệu đã điền bối cảnh và yêu cầu từ đề, kèm phân công, dàn ý, ví dụ thiết kế và việc từng thành viên cần hoàn thiện.

**Trạng thái:** Draft. Các phương án thiết kế là đề xuất để nhóm thảo luận; chưa có quyết định nào được mặc định xem là đã được nhóm chấp thuận. Thay các mục `TODO` bằng kết quả làm việc thực tế trước khi nộp.

## 1. Nguồn và cách đọc tài liệu

Nguồn yêu cầu: [Đề Assignment M1](SA_CC_hk261_Assignment_M1.pdf).

| Ký hiệu | Ý nghĩa |
| --- | --- |
| `ĐỀ` | Nội dung được nêu trực tiếp trong PDF; ghi rõ trang nguồn |
| `ĐỀ XUẤT` | Nhóm chi tiết hóa yêu cầu hoặc đề xuất giải pháp; cần giải thích lý do |
| `GIẢ ĐỊNH` | Thông tin đề chưa xác định, tạm dùng để thiết kế; phải ghi giới hạn |
| `TODO` | Công việc hoặc câu hỏi cần hoàn thiện |

M1 tập trung vào phân tích yêu cầu và thiết kế. M2 hoàn thiện thiết kế, triển khai và kiểm thử. Đề M1 yêu cầu **báo cáo chi tiết trên LMS**; bộ Markdown này là nguồn soạn báo cáo, không tự thay thế hướng dẫn nộp của giảng viên.

Use Case, Sequence, Activity, State Machine và mockup là công cụ có thể dùng để giải thích thiết kế. Đề không bắt buộc riêng từng loại sơ đồ này. Phần phải đáp ứng là bối cảnh/yêu cầu, đặc tính kiến trúc, so sánh và chọn kiểu kiến trúc, cấu trúc logic/vật lý, quyết định kiến trúc và nguyên tắc thiết kế.

## 2. Phân công

Điền tên thật vào bảng này trước khi bắt đầu. Người phụ trách soạn nội dung và xử lý góp ý; người rà soát kiểm tra phần giao với tài liệu của mình.

| Mã | Thành viên | Phần phụ trách | Tệp chính | Người rà soát |
| --- | --- | --- | --- | --- |
| TV1 | TODO: tên | Bối cảnh, phạm vi, yêu cầu, giả định và truy vết | [requirements.md](docs/requirements.md) | TV3 và TV4 |
| TV2 | TODO: tên | So sánh kiểu kiến trúc, cấu trúc tổng thể và các góc nhìn | [style-and-rationale.md](docs/architecture/style-and-rationale.md), [architecture-views.md](docs/architecture/architecture-views.md) | TV3 và TV5 |
| TV3 | TODO: tên | Đặc tính kiến trúc, ADR và nguyên tắc thiết kế | [quality-attributes.md](docs/architecture/quality-attributes.md), [ADR-0001](docs/decision/ADR-0001-architecture-style.md) | TV1 và TV2 |
| TV4 | TODO: tên | Use Case và các luồng hành vi | [use-cases.md](docs/use-cases.md), sơ đồ hành vi theo [hướng dẫn sơ đồ](docs/diagrams/README.md) | TV1 và TV5 |
| TV5 | TODO: tên | Frontend, backend, mô hình dữ liệu, giao diện tích hợp và mockup nếu cần | [frontend-backend-database.md](docs/frontend-backend-database.md) | TV2 và TV4 |

TV2 phụ trách sơ đồ kiến trúc tổng thể. TV5 cung cấp trách nhiệm mô-đun, dữ liệu và giao diện để đưa vào các sơ đồ đó. TV3 quản lý sổ quyết định; người đưa ra lựa chọn cung cấp lý do và đánh đổi. Quyết định quan trọng được cả nhóm thảo luận.

TV1 giữ bảng truy vết và kiểm tra đủ nội dung đề. TV2 kiểm tra sự nhất quán giữa các góc nhìn. TODO: chọn một người biên tập bản báo cáo cuối và một người kiểm tra bản xuất PDF.

## 3. Trình tự làm việc

1. **Chốt cơ sở chung:** cả nhóm đọc PDF; TV1 hoàn thiện phạm vi, mã yêu cầu và câu hỏi còn mở. Chốt cách hiểu thời gian phản hồi kiosk, thời điểm tạo bản ghi chấm công, nguồn xác định chiều vào/ra và hạn gửi HR.
2. **Mô tả hành vi:** TV4 đặc tả các use case; TV3 cụ thể hóa các yêu cầu chất lượng. TV2 và TV5 tham gia để phát hiện những yêu cầu ảnh hưởng kiến trúc.
3. **So sánh phương án:** TV2 so sánh các cách tổ chức hệ thống. TV3 hỗ trợ đánh giá chất lượng và ghi ADR sau khi nhóm chọn phương án.
4. **Thiết kế logic và vật lý:** TV2 vẽ các góc nhìn; TV5 chi tiết hóa mô-đun, mô hình dữ liệu, API và giao diện. TV4 cập nhật các luồng cho khớp thiết kế.
5. **Rà soát tình huống khó:** quét không hợp lệ; yêu cầu lặp; API cổng timeout; DB không ghi được; HR nhận dữ liệu nhưng phản hồi bị mất; mất mạng giữa nhà máy và backend.
6. **Ghép báo cáo:** cập nhật bảng truy vết; bổ sung nguồn; xử lý TODO quan trọng hoặc ghi rõ giới hạn; xuất báo cáo và kiểm tra trước khi nộp LMS.

Các bước có thể làm xen kẽ. Chốt một phiên bản chung sớm để những phần được làm song song dùng cùng yêu cầu và tên thành phần.

## 4. Quy ước chung

- `FR-xx`: nhóm chức năng nêu trong đề; `INT-xx`: tích hợp nêu trong đề; `NFR-xx`: yêu cầu phi chức năng nêu trong đề.
- `D-xx`: yêu cầu chi tiết do nhóm đề xuất; `A-xx`: giả định; `Q-xx`: câu hỏi; `UC-xx`: use case; `QA-xx`: kịch bản chất lượng; `V-xx`: góc nhìn; `ADR-xxxx`: quyết định.
- Mã và thuật ngữ được định nghĩa trong [requirements.md](docs/requirements.md). Khi đổi mã hoặc tên, sửa tất cả tài liệu liên quan trong cùng một Pull Request.
- `AccessAttempt` là yêu cầu/lượt quét và trạng thái xử lý. `AttendanceEvent` là sự kiện chấm công được ghi nhận theo quy tắc đã thống nhất. Hai khái niệm không được tự động coi là một.
- Không suy ra nhân viên đã đi qua cổng chỉ từ phản hồi API rằng lệnh mở cổng đã được nhận. Khả năng xác nhận lượt đi qua chưa được đề cung cấp.
- Số liệu 800 giao dịch/30 phút/**mỗi nhà máy** là tải cần xét; số nhân viên Long An khoảng 600 không làm thay đổi con số tải đã nêu.
- Không suy ra có đúng một kiosk/cổng ở mỗi nhà máy. Số lượng thiết bị là câu hỏi mở.
- Hạn là dữ liệu **sẵn sàng ở HR để đối soát trước 12:00 ngày đầu tháng**; đề không nói việc đối soát phải hoàn tất trước giờ đó.

## 5. Workflow Git cho M1

Repo nhóm có thể để private. Tạo nhánh ngắn theo việc, ví dụ `docs/requirements`, `docs/views`, `docs/quality`, `docs/use-cases`, `docs/system-design`.

Mỗi PR ghi mục đích, yêu cầu/giả định bị ảnh hưởng và tài liệu cần cập nhật theo. Có ít nhất một người rà soát trước khi merge. Các PR sửa nội dung kiến trúc phải cập nhật sơ đồ hoặc ADR liên quan.

Ví dụ commit: `docs: specify UC-05 gate timeout behavior`. Tạo các việc nhỏ có đầu ra: "đặc tả UC-05 và các nhánh lỗi" rõ hơn "làm sơ đồ". Merge định kỳ để cả nhóm cùng thấy phiên bản mới.

Giữ nguồn sơ đồ có thể chỉnh sửa. Với Markdown/Mermaid, mã sơ đồ nằm trong tài liệu tương ứng; nếu dùng draw.io/PlantUML thì giữ nguồn trong [diagrams/](docs/diagrams/README.md), kèm ảnh xuất khi cần cho báo cáo. Mọi hình cần tiêu đề, phạm vi, chú giải và giải thích.

## 6. Kiểm tra độ đầy đủ theo đề

| Nội dung đề M1 | Tài liệu chứng minh | Điều cần kiểm tra trước khi nộp |
| --- | --- | --- |
| Mô tả bối cảnh, mục tiêu và phạm vi | requirements | Có hai nhà máy, sáu nhóm người dùng, tích hợp và ngoài phạm vi |
| Xác định yêu cầu chức năng/phi chức năng | requirements + use-cases + quality-attributes | Giữ yêu cầu gốc; đánh dấu phần chi tiết hóa |
| Architecture characteristics / tiêu chí thành công | quality-attributes | Có kịch bản, phản hồi và cách đo; không bịa số đo đã đạt |
| So sánh và chọn kiểu kiến trúc | style-and-rationale + ADR-0001 | Có lựa chọn khác, lý do, hệ quả và giới hạn |
| Từng bước tạo cấu trúc logic và vật lý | architecture-views + frontend-backend-database | Có quá trình phân rã, góc nhìn logic/runtime/triển khai và diễn giải |
| Architecture decisions | ADR-0001 và các ADR bổ sung nếu nhóm chọn | Phân biệt Proposed/Accepted; quyết định gắn yêu cầu |
| Design principles, bao gồm SOLID | quality-attributes, mục nguyên tắc | Áp dụng cụ thể vào mô-đun/interface của TMC |
| Tài liệu kiến trúc nhiều góc nhìn | architecture-views + sơ đồ hành vi/dữ liệu | Cùng tên thành phần, luồng và giả định |
| Báo cáo chi tiết nộp LMS | Bản báo cáo cuối | Nội dung khớp tài liệu đã được nhóm duyệt |

## 7. Nguồn tham khảo về cách mô tả kiến trúc

Các tài liệu dưới đây hỗ trợ phương pháp soạn tài liệu. Chúng không bổ sung yêu cầu nghiệp vụ cho TMC.

- [ISO/IEC/IEEE 42010:2022 - Architecture description](https://www.iso.org/standard/74393.html): tham khảo phạm vi mô tả kiến trúc. Bộ tài liệu này không tuyên bố đã được đánh giá tuân thủ toàn bộ tiêu chuẩn; đề không yêu cầu chứng nhận đó.
- [C4 - các loại sơ đồ](https://c4model.com/diagrams), [Container diagram](https://c4model.com/diagrams/container), [Deployment diagram](https://c4model.com/diagrams/deployment): cách biểu diễn cấu trúc ở nhiều mức và ánh xạ lên hạ tầng. Container trong C4 là đơn vị ứng dụng/lưu trữ, không đồng nghĩa Docker container.
- [SEI - Robustness, mục Quality Attribute Scenarios](https://resources.sei.cmu.edu/asset_files/TechnicalReport/2022_005_001_875746.pdf): kịch bản chất lượng gồm nguồn kích thích, kích thích, môi trường, đối tượng, phản hồi và thước đo.
- [Michael Nygard - Documenting Architecture Decisions](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions): ghi bối cảnh, trạng thái, quyết định và hệ quả trong ADR.
- [Microsoft - Transactional Outbox](https://learn.microsoft.com/en-us/azure/architecture/databases/guide/transactional-out-box-cosmos): cơ sở tham khảo cho việc ghi dữ liệu nghiệp vụ cùng công việc gửi đi; không bắt buộc dùng Azure/Cosmos DB cho TMC.
- [Microsoft - Idempotent Consumer](https://learn.microsoft.com/en-us/azure/architecture/patterns/idempotent-consumer): xử lý lặp an toàn bằng khóa ổn định và thao tác ghi nguyên tử; cần xét cả lời gọi hệ thống ngoài.

## 8. Điều kiện hoàn thành bộ tài liệu nhóm

- [ ] Đã điền tên, người rà soát và người biên tập cuối.
- [ ] Nhóm đã chọn phương án; ADR-0001 có trạng thái và lý do phù hợp.
- [ ] Các giả định quan trọng được xác nhận hoặc ghi rõ tác động nếu sai.
- [ ] Mọi FR/INT/NFR có thiết kế hoặc kế hoạch xử lý tương ứng.
- [ ] Luồng lỗi và trạng thái chưa biết của API bên ngoài được mô tả nhất quán.
- [ ] Tên mô-đun, dữ liệu, quyền và quy trình giống nhau giữa các tệp.
- [ ] Không ghi "đạt yêu cầu" khi mới có thiết kế hoặc kế hoạch kiểm tra.
- [ ] Báo cáo cuối giữ nguồn và phân biệt nội dung đề với đề xuất của nhóm.
