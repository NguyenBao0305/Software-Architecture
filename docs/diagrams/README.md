# Hướng dẫn sơ đồ và phân công

**Phối hợp:** TV2 phụ trách sơ đồ kiến trúc; TV4 phụ trách hành vi; TV5 phụ trách dữ liệu và giao diện. **Trạng thái:** hướng dẫn tổ chức nguồn, không phải danh sách sơ đồ bắt buộc do đề quy định.

## 1. Nguồn sơ đồ hiện tại

| Sơ đồ/mô hình | Nguồn hiện tại | Phụ trách | Mục đích |
| --- | --- | --- | --- |
| Use Case overview | [use-cases.md](../use-cases.md), PlantUML | TV4 | Actor, mục tiêu và ranh giới |
| System Context | [architecture-views.md](../architecture/architecture-views.md), V-01 | TV2 | TMC và hệ thống ngoài |
| Container | [architecture-views.md](../architecture/architecture-views.md), V-02 | TV2, TV5 | Các ứng dụng/lưu trữ và giao tiếp |
| Component đường ra/vào | [architecture-views.md](../architecture/architecture-views.md), V-02 | TV2, TV5 | Trách nhiệm các module chính |
| Sequence quét QR | [use-cases.md](../use-cases.md), UC-05 | TV4 | Thứ tự gọi và kết quả chưa biết |
| Sequence HR | TODO: bổ sung cùng UC-08 | TV4, TV5 | Lô gửi, ACK/lỗi và gửi lại |
| Activity | TODO: chọn UC-05 hoặc UC-08 đáng giải thích | TV4 | Quy trình, quyết định và nhánh lỗi |
| State Machine | [use-cases.md](../use-cases.md), QR mẫu; thay/bổ sung nếu cần | TV4 | Vòng đời một đối tượng có trạng thái |
| Deployment | [architecture-views.md](../architecture/architecture-views.md), V-04 | TV2 | Node, mạng và vị trí chạy |
| ERD khái niệm | [frontend-backend-database.md](../frontend-backend-database.md) | TV5 | Thực thể và quan hệ |
| Mockup | TODO: chỉ thêm nếu hỗ trợ giải thích use case | TV5 | Giao diện, trạng thái, quyền |

Các sơ đồ có sẵn là bản khởi đầu Proposed. Hoàn thiện theo quyết định nhóm; A-02 chưa chốt nên sequence chưa mô tả trọn đường tạo AttendanceEvent.

## 2. Cách lưu và xuất hình

- Mermaid nằm trực tiếp trong tài liệu nguồn tương ứng, GitHub có thể hiển thị block `mermaid`. Khi đưa vào báo cáo, xuất hình từ nguồn đã duyệt.
- PlantUML block là nguồn văn bản, không mặc định render trực tiếp trên GitHub. Nếu chuyển sang công cụ ngoài, lưu `.puml` hoặc file nguồn editor trong thư mục này và liên kết từ tài liệu.
- Draw.io: lưu `.drawio`, kèm `.svg`/`.png` được xuất khi cần. Giữ chữ đủ đọc ở kích thước báo cáo.
- Mỗi sơ đồ có một nguồn chuẩn; không duy trì các bản Mermaid giống nhau trong nhiều file. Bản xuất phải được cập nhật khi nguồn đổi.
- Tên nguồn ngoài có thể là `UC-05-access-sequence.puml`, `V-04-deployment.drawio`; chỉ tạo file khi thực sự dùng công cụ đó.

## 3. Phân biệt ý nghĩa

- **Use Case:** ai tương tác và mục tiêu gì; không phải trình tự các API.
- **Activity:** bước xử lý, quyết định và song song; dùng swimlane khi cần thấy trách nhiệm.
- **Sequence:** thứ tự message giữa participant theo một kịch bản; thêm `alt`/`opt` phù hợp cho lỗi/điều kiện.
- **State Machine:** một đối tượng ở trạng thái nào và sự kiện/guard nào làm chuyển; không đặt mọi màn hình thành state nghiệp vụ.
- **C4 Context/Container/Component:** các mức zoom cấu trúc; component không tự là server; container không tự là Docker.
- **Deployment:** nơi instance chạy và cách kết nối; cần cho kiến trúc vật lý.
- **ERD:** cấu trúc dữ liệu và cardinality; không thay thế luồng runtime.

Mermaid `flowchart` có thể minh họa activity hoặc cấu trúc, nhưng không gọi là sơ đồ UML chuẩn nếu không sử dụng đúng ký pháp UML. Nêu ký pháp trong chú giải. Không cần C4 Code hoặc class diagram toàn bộ hệ thống để đáp ứng đề M1.

## 4. Những luồng cần được rà soát

1. QR hợp lệ và quyền đúng: lệnh cổng, nguồn xác nhận event theo A-02, commit và phản hồi.
2. QR không hợp lệ/hết hạn/thu hồi theo policy: không tự mở cổng.
3. Gửi lại cùng request: cùng kết quả, không tạo thêm event/lệnh đã xác định hoàn tất.
4. Timeout cổng: kết quả chưa biết; không suy ra cổng chưa mở.
5. HR nhận thành công/partial success/lỗi; mất ACK sau nhận; dữ liệu có mặt trước hạn.
6. Mất mạng hoặc DB lỗi: giới hạn bản online và phương án hỗ trợ nếu nhóm chọn bổ sung.

## 5. Checklist trước khi đưa hình vào báo cáo

- [ ] Có tiêu đề, scope, ký pháp/chú giải, trạng thái và diễn giải.
- [ ] Actor/thành phần khớp requirements và các góc nhìn khác.
- [ ] Quan hệ có ý nghĩa, chiều/protocol/semantic rõ theo mức diagram.
- [ ] Không ghi API/sensor/HA/offline như đã có khi còn là giả định.
- [ ] AttendanceEvent không được coi là tất cả lượt quét hoặc ACK mở cổng chưa xác nhận.
- [ ] Có nguồn có thể chỉnh sửa, bản xuất mới nhất và người rà soát.
