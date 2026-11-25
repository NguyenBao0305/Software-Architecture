# Phân công và kế hoạch làm M2 - Nhóm TMC

**Ngày chuẩn bị:** 23/11/2026. **Trạng thái:** đề xuất giao việc, chưa xác nhận tiến độ hoặc đóng góp đã hoàn thành. Cơ sở thiết kế, phạm vi P0/P1/P2 và ca kiểm thử nằm trong [hướng dẫn M2](HUONG-DAN-M2.md).

**Mục tiêu chung:** hoàn thiện tài liệu kiến trúc toàn hệ thống và hiện thực luồng **QR động → Agent ghi công → cổng mô phỏng → đồng bộ Central → xem lịch sử**, chứng minh xử lý mất kết nối và giảm rủi ro QR bị lộ.

## 1. Quy ước thành viên và cách chia việc

Giữ **TV1-TV5 theo vai trò M1 được tóm tắt ở [README](../../README.md)** để người đã làm phần nào tiếp tục dùng kiến thức phần đó. Báo cáo Phase 1 có danh sách dưới đây nhưng không ánh xạ từng tên vào TV1-TV5; vì vậy không suy đoán thứ tự tên là thứ tự vai trò.

| Thành viên theo bìa báo cáo | MSSV |
| --- | --- |
| Nguyễn Đức Anh | 2410112 |
| Nguyễn Trần Tiểu Bảo | 2410283 |
| Phạm Tuấn Duy | 2410551 |
| Võ Nguyễn Kiên Quang | 2312815 |
| Hoàng Vũ | 2233094 |

Khi giao việc, nhóm ghi tên tương ứng vào issue của từng TV. Mỗi người có cả **code + test + tài liệu**. Chủ một phần chịu trách nhiệm ghép phần đó chạy được; người rà soát là người kiểm tra chéo, không thay chủ phần làm toàn bộ kiểm thử.

| Vai trò | Cơ sở M1 | Trách nhiệm chính M2 | Sản phẩm code chính | Người rà soát |
| --- | --- | --- | --- | --- |
| **TV1** | Bối cảnh, yêu cầu và nghiệp vụ | Yêu cầu thay đổi; lõi chấm công/trạm; truy vấn lịch sử; ghép báo cáo | Attendance use case, chống lặp, transaction quét, query công | TV2 rà soát transaction; TV3 rà soát quyền/test |
| **TV2** | Kiểu kiến trúc và các view | Khung Central/Agent; sync; môi trường chạy; ba loại view | Outbox sender, Inbox receiver, policy distribution, bootstrap/infra | TV1 rà soát dữ liệu; TV3 rà soát phục hồi |
| **TV3** | Chất lượng, ADR và SOLID | IAM/audit/ports; điều phối test; SOLID/reflection; bằng chứng hiệu năng | Xác thực/phân quyền theo scope, device identity, audit và test harness | TV4 rà soát bảo mật; TV2 rà soát phụ thuộc |
| **TV4** | Use case và sơ đồ hành vi | Nâng cấp QR; đặc tả luồng mới; chống replay | Token issuer/verifier, hợp đồng sử dụng token, kiểm thử QR | TV3 rà soát threat model; TV1 rà soát transaction |
| **TV5** | Frontend/backend/database và API | Portal/kiosk; gate adapter/simulator; UX lỗi | Vue UI, scanner input, gate simulator/adapter và contract tests | TV1 rà soát trạng thái công; TV4 rà soát QR/retry |

**Điều chỉnh so với mục 7.6 báo cáo M1:** bảng cũ để chung Portal, Kiosk, Reporting, HR Integration, Administration và adapters trong một hạng mục. Ở kế hoạch này, TV5 tập trung giao diện/cổng; TV1 làm query công, TV2 làm hạ tầng/worker, TV3 làm quyền/audit. HR đầy đủ và điều chỉnh công chuyển sang phần mở rộng sau khi P0 ổn định.

## 2. Công việc chi tiết từng người

Tên thư mục/file dưới đây là **đích bàn giao đề xuất**, chưa phải các file đã được tạo. Có thể đổi layout khi khởi tạo code nhưng phải cập nhật chủ sở hữu và tài liệu cùng lúc. Nội dung báo cáo của cả nhóm được gom vào **một file `docs/m2/BAO-CAO-M2.md`** khi bắt đầu viết; README chứa cách chạy/demo, nguồn sơ đồ và kết quả đo nằm cùng tài nguyên kiểm thử. Mỗi người phụ trách các mục trong báo cáo chung, không tạo thêm Markdown riêng cho từng phần.

### TV1 - Yêu cầu, nghiệp vụ chấm công và tổng hợp báo cáo

**Đọc lại:** báo cáo M1 chương 1-2, mục 5.4.4, UC04/UC05/UC06; hướng dẫn M2 mục 1-4 và 7.

- [ ] **TV1-01 - Yêu cầu thay đổi:** viết phần yêu cầu trong báo cáo M2; phân biệt yêu cầu đề với tham số nhóm, giữ FR/NFR/UC cũ, thêm hai vấn đề M2 và liên kết tiêu chí/test. Cập nhật checklist nghiệm thu P0 trong hướng dẫn.
- [ ] **TV1-02 - Schema nghiệp vụ:** thiết kế/migrate `GateStation`, `AccessAttempt`, `AttendanceEvent`, `EmployeeScanState`, `GateCommand`; phối hợp schema `QrRedemption` của TV4 và Outbox/Audit của TV2/TV3. Seed hai nhà máy, trạm IN/OUT và dữ liệu thử.
- [ ] **TV1-03 - Use case quét:** code `packages/attendance`; kiểm retry/hash, khóa nhân viên, chống lặp 10 giây, lấy chiều từ registry, commit nguyên tử; chuyển dispatch cổng sau commit. Nếu lệnh cũ UNKNOWN, giữ công hợp lệ và chuyển hỗ trợ theo M1.
- [ ] **TV1-04 - Query công:** API lịch sử cá nhân/tra cứu theo scope cho UI, giữ `occurred_at` và kỳ Việt Nam. Không tự tính lương hoặc tạo lượt bù.
- [ ] **TV1-05 - Test và báo cáo:** phụ trách T01, T05-T09, T20, T22 theo phân chia ở hướng dẫn; viết phần yêu cầu/nghiệp vụ/hiện thực attendance; ghép bản báo cáo cuối từ các phần đã có bằng chứng.

**Bàn giao đề xuất:** `packages/attendance/`, phần migration nghiệp vụ trong `infra/`, API/query contract; phần yêu cầu, nghiệp vụ và schema trong báo cáo M2; kết quả test liên quan.

**Hoàn thành khi:** retry sau commit không tăng số công/lệnh, ba lượt đổi chiều hợp lệ vẫn đủ, restart không mất công đã xác nhận, UI đọc được lịch sử qua API có kiểm scope. Không tự mở transaction riêng ở từng repository làm mất tính nguyên tử của lượt quét.

### TV2 - Kiến trúc, Agent/Central, đồng bộ và môi trường chạy

**Đọc lại:** báo cáo chương 3, mục 5.4.7-5.4.8, 5.5.3, UC11, ADR-0001/0004; hướng dẫn mục 4.1 và 5.

- [ ] **TV2-01 - Bootstrap và view:** tạo khung `apps/central-api`, `apps/gate-agent`, layout code và cấu hình tiến trình; vẽ module/C&C/allocation views, đánh dấu phần hiện thực và phần thiết kế. Central/Agent có profile riêng, Agent không chứa khóa ký riêng.
- [ ] **TV2-02 - Hợp đồng sync:** schema message/version/hash, danh tính Agent, `message_id`, `event_id`, epoch/seq và ACK sau commit. Phân biệt retry transport với thay đổi dữ liệu nghiệp vụ. Công bố contract sớm cho TV1/TV3.
- [ ] **TV2-03 - Code đồng bộ:** migration Outbox/Inbox; sender có retry và trạng thái bền vững; receiver ghi công/receipt nguyên tử. Same ID/same hash là gửi lại, same ID/different hash là xung đột. Không gọi cổng từ receiver.
- [ ] **TV2-04 - Policy và offline:** phát snapshot có chữ ký/thời hạn cho hai nhà máy, đồng bộ public keys và dữ liệu quyền cần thiết; Agent chuyển ONLINE/LOCAL/HALTED theo điều kiện. Không gia hạn snapshot cũ khi tải lại.
- [ ] **TV2-05 - Infra và test:** cấu hình khởi động Central + hai Agent/DB + simulator + IdP cùng TV3; persistent volumes, seed và thao tác ngắt WAN/restart có kiểm soát. Phụ trách T09-T12, T14-T17, T22; cập nhật hướng dẫn chạy và ADR-0008 cùng TV3.

**Bàn giao đề xuất:** `apps/central-api/`, `apps/gate-agent/`, `packages/sync/`, `infra/`, `contracts/sync/`; phần kiến trúc và đồng bộ trong báo cáo M2, nguồn sơ đồ; cách dựng môi trường trong README.

**Hoàn thành khi:** ngắt kết nối, tạo công hợp lệ cục bộ, restart rồi nối lại vẫn đồng bộ một lần về mặt dữ liệu; ACK bị mất không tạo công trùng; dữ liệu cũ không làm cổng mở lại. Có sơ đồ thể hiện đúng tiến trình, DB và kênh chạy thực tế.

### TV3 - IAM, audit, chất lượng, SOLID và reflection

**Đọc lại:** báo cáo chương 4, ma trận quyền 5.7, chương 7; hướng dẫn mục 6-8.

- [ ] **TV3-01 - Core và ports:** cùng các chủ mô-đun chốt kết quả quét, clock, transaction context, verifier và các gate capabilities. Tạo `packages/core` tối thiểu; kiểm chiều phụ thuộc Domain/Application, tránh gom toàn bộ nghiệp vụ vào core.
- [ ] **TV3-02 - IAM:** cấu hình đăng nhập OIDC/Keycloak theo lựa chọn M1, tài khoản demo và liên kết nhân viên; kiểm session/quyền/scope tại backend. Cùng TV2 thiết lập credential kiosk/Agent; mô tả rõ cơ chế demo và phần mTLS chưa làm nếu có.
- [ ] **TV3-03 - Audit:** định nghĩa actor/device/action/result/correlation; repository/port ghi audit trong transaction nghiệp vụ. Cấu hình che token trong HTTP/access/error logs; kiểm quyền tra cứu audit.
- [ ] **TV3-04 - Test chung:** tổ chức test DB thật, fake clock và fault injection; chuẩn bị test quyền/scope, contract adapter và kiểm phụ thuộc. Chạy T18-T21, T23; gom bằng chứng các ca do người khác phụ trách, không ôm viết mọi test.
- [ ] **TV3-05 - Báo cáo chất lượng:** cập nhật kịch bản chất lượng, bảng SOLID gắn file/class/test, ADR với chủ quyết định; đo tải chuẩn cùng cả nhóm. Thu reflection từng người và biên tập phần Reflection Report, giữ nội dung dựa trên code thật.

**Bàn giao đề xuất:** `packages/core/`, `packages/iam-audit/`, `tests/security/`, `tests/performance/`; phần chất lượng, SOLID, kết quả kiểm thử, reflection và phụ lục ADR trong báo cáo M2; file kết quả đo gốc kèm bài thử.

**Hoàn thành khi:** truy cập chéo scope và giả danh thiết bị bị chặn, audit không lộ token, có số liệu tải đủ ranh giới đo, từng nguyên tắc SOLID có ví dụ cụ thể. Kết quả chưa chạy được ghi NOT RUN/BLOCKED, không điền PASS mặc định.

### TV4 - QR động, chống replay và đặc tả hành vi

**Bàn giao TV4:** API cấp QR, verifier, migration, hợp đồng, kết quả kiểm thử và audit đã có ở [báo cáo M2](BAO-CAO-M2.md). Giữ các ô dưới đây để nhóm xác nhận sau kiểm chéo và tích hợp.

**Đọc lại:** báo cáo 2.3.5-2.3.6, UC03/UC05/UC11, Hình A2-A6/A9; hướng dẫn mục 4.2-4.4.

- [ ] **TV4-01 - Thiết kế thay đổi QR:** lập threat model ngắn: giả mạo, ảnh chụp, replay, dùng trước chủ mã, offline/revocation; chọn token 30 giây cho demo và ghi đánh đổi. Soạn ADR-0007 cùng TV3; chỉ rõ thay phần nào của ADR-0003.
- [ ] **TV4-02 - Cấp/xác minh:** code `packages/qr`, API POST phát token cho nhân viên từ phiên, chữ ký/thời hạn/issuer/audience/type/key; không đưa private key vào Agent. Cung cấp fake clock và bộ token lỗi để cả nhóm dùng.
- [ ] **TV4-03 - Sổ sử dụng token:** schema và port `QrRedemption`, khóa duy nhất issuer/jti, kết quả accepted/duplicate; phối hợp TV1 để việc đánh dấu đã dùng nằm trong cùng transaction công. Không commit token trước rồi ghi công ở transaction khác.
- [ ] **TV4-04 - Cập nhật đặc tả:** sửa thiết kế UC03/UC05/UC11, state/sequence QR mới, retry sau token hết hạn và offline. Nêu rõ GET không phát mã, nhiều token trong cửa sổ refresh, ảnh QR cũ và fallback bị thay đổi thế nào.
- [ ] **TV4-05 - Test:** phụ trách T02-T04, T15-T16; hỗ trợ T05/T07/T08 và dữ liệu tải hợp lệ. Viết phần giải quyết QR bị lộ và giới hạn chống chấm công hộ.

**Bàn giao đề xuất:** `packages/qr/`, migration token/replay, `contracts/qr/`; phần bảo mật QR và use case cập nhật trong báo cáo M2; nguồn sơ đồ và kết quả test.

**Hoàn thành khi:** token giả/hết hạn/sai nhà máy bị chặn, replay request mới bị chặn, hai trạm tranh cùng token chỉ có một kết quả; retry request cũ vẫn lấy được công sau khi token hết hạn. Báo cáo không còn khẳng định QR cache 24 giờ dùng được ở chế độ mới.

### TV5 - Portal, kiosk và cổng mô phỏng

**Đọc lại:** báo cáo 5.1-5.2, 5.5.1-5.5.2, 5.6.1; hướng dẫn mục 3, 4 và 7.

- [ ] **TV5-01 - UI contract:** chốt dữ liệu hiển thị với TV1/TV4: token/expiry, attempt/event ID, attendance/gate/sync, reason code và trạng thái Agent. Dựng giao diện bằng dữ liệu mẫu trong khi backend đang làm.
- [ ] **TV5-02 - Portal:** màn hình đăng nhập, QR/countdown, thông báo mất mạng/hết hạn và lịch sử cá nhân. Refresh token bằng API POST; không cache API nhạy cảm hoặc coi PWA là nơi tự ký mã.
- [ ] **TV5-03 - Kiosk:** nhận QR qua đầu đọc mô phỏng/HID bàn phím; tạo request ID trước gửi, giữ nguyên payload khi retry; tra cứu kết quả sau mất phản hồi. Hiển thị riêng công/cổng/sync, không gộp thành một màu xanh thành công.
- [ ] **TV5-04 - Gate simulator/adapter:** chế độ executed, accepted-only, rejected, delayed/timeout, executed-but-response-lost; capability tra cứu bật/tắt được để test. Phối hợp TV3 giữ cùng nghĩa trạng thái qua port; phối hợp TV1 để dispatch sau commit.
- [ ] **TV5-05 - Tích hợp/demo:** chạy T10, T13-T14, T16, T23 với chủ backend; ghi ảnh/video nếu nhóm dùng cho báo cáo. Viết hướng dẫn UI, cách gây lỗi simulator và kịch bản demo.

**Bàn giao đề xuất:** `apps/portal/`, `apps/kiosk/`, `apps/turnstile-simulator/`, adapter cổng; hướng dẫn UI/demo trong README, phần minh chứng giao diện trong báo cáo M2 và ảnh sau khi chạy thật.

**Hoàn thành khi:** người khác đăng nhập, lấy QR, quét và thấy công qua API thật; mất mạng hiển thị đúng; retry không bị gán token mới; simulator chứng minh được cổng UNKNOWN mà công vẫn được giữ. Không cần chờ đầy đủ HR/reporting/admin mới ghép P0.

## 3. Hợp đồng phải chốt trước khi code riêng

Chốt trong ngày làm việc đầu tiên và lưu vào `contracts/`; mỗi thay đổi có version và báo cho người dùng contract. Các endpoint dưới đây là **đề xuất của TMC**, không phải API có sẵn của nhà cung cấp.

| Hợp đồng | Nội dung cần thống nhất | Chủ soạn / người dùng |
| --- | --- | --- |
| QR | `POST /api/v1/me/qr-tokens`; phiên → employee, nhà máy đích, token, expiry, schema/type/key; GET cũ chỉ đọc trạng thái | TV4 / TV5, TV1, TV2 |
| Scan | `POST /agent/v1/scans`; `request_id`, `qr_token`, timestamp tham khảo; station/factory/direction từ credential + registry | TV1 / TV5, TV4, TV3 |
| Scan result | `attendance`, `gate`, `sync`, `attempt_id`, `event_id`, `occurred_at`, `reason_code`; phân biệt HTTP và kết quả nghiệp vụ | TV1 / TV5, TV2 |
| Query retry | `GET /agent/v1/scans/{requestId}`, ràng buộc chính trạm gửi; không tạo công/lệnh mới, không cần QR còn hạn để đọc kết quả cũ | TV1 / TV5, TV3 |
| Sync | `POST /sync/v1/events`; stable IDs, hash/version, ACK sau commit, xung đột/cách ly, retry/retention | TV2 / TV1, TV3 |
| Policy | `GET /sync/v1/policy`; nhà máy, phiên bản, signed payload, issued/expiry, keys và dữ liệu quyền | TV2 / TV3, TV4 |
| Gate | Send command và optional query status; command ID, expiry, capability, ACCEPTED/EXECUTED/UNKNOWN | TV5 / TV1, TV3 |
| Lịch sử | `GET /api/v1/me/attendance`; session/scope, khoảng thời gian, phân trang, dữ liệu gốc và trạng thái cập nhật | TV1 / TV5, TV3 |
| Transaction | Chủ use case và cách truyền transaction context tới Attendance/QR/Audit/Outbox; khóa duy nhất, thứ tự khóa và rollback | TV1 + TV2 + TV3 + TV4 |

TV4 phải cập nhật mô hình `QRCredential`/token cũ trước khi migrate: chính sách một QR ACTIVE/nhân viên và lưu token mã hóa để GET lại trong M1 không được sao chép nguyên xi sang luồng phát token động. Chốt rõ credential dài hạn nếu còn dùng, token ngắn hạn và `QrRedemption` là các khái niệm khác nhau.

## 4. Thứ tự tích hợp và lịch đề xuất

**Chưa có deadline trong ba PDF đã đọc.** Lịch dưới đây là **10 ngày làm việc tính từ lúc nhóm bắt đầu**, không phải hạn nộp do giảng viên công bố. Nhóm điều chỉnh theo LMS; vẫn giữ thứ tự contract → tích hợp sớm → thử lỗi → đo tải → chốt báo cáo.

```mermaid
flowchart LR
    A[Chốt scope và contracts] --> B[Khung code và DB migrations]
    B --> C[QR - ghi công - simulator chạy xuyên suốt]
    C --> D[Outbox/Inbox và UI trạng thái]
    D --> E[Thử mất mạng, restart, replay và quyền]
    E --> F[Đo tải và hoàn thiện bằng chứng]
    F --> G[Đồng bộ báo cáo, GitHub và bản nộp]
```

| Mốc | TV1 | TV2 | TV3 | TV4 | TV5 | Điều kiện qua mốc |
| --- | --- | --- | --- | --- | --- | --- |
| Ngày 1 | Chốt P0/yêu cầu, transaction | Layout, runtime, sync contract | IAM/ports, test strategy | QR policy/API, threat model | UI/gate contract | Có contract, chủ schema và tiêu chí chung; điền tên vào issue. |
| Ngày 2 | Migration/seed, use case đầu | Central/Agent/DB chạy | IdP, audit, clock/test setup | Issuer/verifier, token fixtures | Portal/kiosk khung, simulator | Một người khác dựng được môi trường; schema/contract dùng được. |
| Ngày 3-4 | Ghi công/chống lặp/query | Outbox/Inbox/policy | Auth/scope/audit tích hợp | Replay ledger + test QR | Nối UI và adapter | Luồng QR → công → cổng chạy trước khi đủ mọi màn hình. |
| Ngày 5 | Sửa lỗi transaction | Ghép sync hai nhà máy | Chạy kiểm quyền/contract | Ghép refresh/expiry/retry | UI dùng API thật | **P0 lần đầu chạy xuyên suốt**, mọi người bắt đầu lưu bằng chứng. |
| Ngày 6-7 | Test retry/crash/dữ liệu | Test WAN/ACK/restart | Điều phối failure/security, rà phụ thuộc | Test replay/concurrency/offline | Test UI lỗi/cổng UNKNOWN | Hai vấn đề M2 có demo và bằng chứng; đóng lỗi P0. |
| Ngày 8 | Đối chiếu số công/kỳ | Ổn định môi trường đo | Chạy tải chuẩn và phân tích | Cấp dữ liệu/token hợp lệ | Đo từ kiosk/render | Có báo cáo phép đo và giới hạn; chốt phạm vi mở rộng còn làm được. |
| Ngày 9 | Ghép báo cáo, traceability | Kiểm view/README/infra | Chốt SOLID/reflection/test | Kiểm UC/ADR/QR nhất quán | Chốt demo/ảnh/hướng dẫn | Báo cáo khớp code và không chứa kết quả suy đoán. |
| Ngày 10 | Kiểm file nộp/GitHub URL | Chạy lại từ checkout sạch | Rà checklist cuối | Rà QR và vấn đề M2 | Chạy demo toàn luồng | Dự phòng sửa lỗi, khóa commit/tag và chuẩn bị nộp LMS. |

Tài liệu và test được viết cùng code từ đầu; ngày 9 dành để ghép và rà soát. Nếu thời gian ngắn, giảm P1/P2 hoặc số màn hình hỗ trợ trước; giữ phần chứng minh hai vấn đề M2, ba view, SOLID, reflection và một mô-đun chính chạy được.

## 5. Kịch bản demo nội bộ đề xuất

Đây là kịch bản để tự kiểm tra và lấy bằng chứng; đề PDF không bắt buộc nộp video hay quy định thời lượng.

1. Dựng môi trường/seed, chỉ ra Central và hai Agent/DB tách biệt; đăng nhập nhân viên.
2. Lấy QR mới, quét IN; xem một công tại Agent, một lệnh simulator và lịch sử sau sync.
3. Dùng lại token bằng request mới: bị từ chối replay; chụp số công/lệnh không tăng.
4. Mất phản hồi sau commit, đợi QR hết hạn rồi retry **request cũ**: vẫn lấy được kết quả đã ghi, không mở thêm.
5. Ngắt đường Agent → Central; dùng token còn hạn và policy hợp lệ để quét. UI báo công đã ghi, sync còn chờ. Nếu xin QR mới, điện thoại phải có đường tới Central riêng.
6. Restart Agent bằng cách giữ persistent volume, nối lại WAN; công lên Central một lần, backlog được xác nhận, cổng không mở lại.
7. Cho simulator thực thi nhưng mất phản hồi hoặc chỉ ACK tiếp nhận; công còn, UI không tự báo đã qua cổng; thể hiện chính sách xác minh/hỗ trợ.
8. Thử hết hạn QR/policy và truy cập chéo scope; trình bày kết quả tải đã đo riêng cùng giới hạn demo.

Ghi cố định test hook/cách tạo lỗi để người khác tái lập; hook chỉ bật trong profile kiểm thử. Không phá hủy volume/DB để mô phỏng restart thông thường.

## 6. Chia phần báo cáo, kiểm thử và ghép bài

| Phần cần nộp | Chủ viết | Người cung cấp bằng chứng | Người kiểm chéo |
| --- | --- | --- | --- |
| Bối cảnh, FR/NFR, phạm vi, tiêu chí | TV1 | Cả nhóm | TV3 |
| So sánh kiến trúc, bước xây dựng, ba loại view | TV2 | Chủ từng mô-đun | TV1 + TV3 |
| Mất kết nối, Outbox/Inbox, phục hồi | TV2 | TV1, TV5 | TV3 |
| QR bị lộ, giải pháp, UC/sequence và đánh đổi | TV4 | TV1, TV5 | TV3 |
| Dữ liệu/API/hiện thực | Mỗi người viết phần mình; TV1 ghép | Cả nhóm | TV2 |
| UI, adapter/simulator, hướng dẫn demo | TV5 | TV1, TV4 | TV2 |
| Chất lượng, SOLID, kết quả test | TV3 | Mỗi người gửi test phần mình | TV2 + TV4 |
| Reflection Report | TV3 biên tập; mỗi người gửi tình huống thật | Cả nhóm | TV1 |
| Giới hạn, truy vết, GitHub URL, file nộp | TV1 | Cả nhóm | Một thành viên chạy lại độc lập |

**HR mở rộng nếu còn thời gian:** TV1 phụ trách mapping dữ liệu/kỳ và query báo cáo; TV2 phụ trách worker/receipt/retry; TV3 rà quyền/kiểm thử; TV5 chỉ thêm màn hình sau khi API ổn định. UC10 điều chỉnh công chỉ nhận làm thêm sau khi cả luồng P0 đã qua các ca lỗi chính.

## 7. Quy tắc làm việc và Definition of Done

- Mỗi việc có issue với chủ, phần phụ thuộc, tiêu chí hoàn thành, ca test và PR. Có thể dùng nhánh `feat/m2-attendance`, `feat/m2-sync`, `feat/m2-iam-audit`, `feat/m2-dynamic-qr`, `feat/m2-ui-gate`.
- Merge từng phần chạy được vào nhánh tích hợp chung từ sớm; không đợi mỗi người hoàn thành toàn bộ mới ghép. Người đổi contract chịu trách nhiệm sửa tài liệu và báo các bên đang dùng.
- Schema core do TV1 điều phối, schema sync do TV2, schema QR/replay do TV4, audit/IAM do TV3. Mọi migration dùng cùng công cụ và thứ tự chung; không có hai người sửa cùng migration đã được dùng.
- Mỗi người gửi kèm phần mô tả thay đổi, cách chạy, test thực tế và giới hạn. Các lệnh build/test trong README chỉ được chốt sau khi đã chạy được.
- Xong một việc nghĩa là code đã tích hợp, test liên quan chạy được, lỗi quan trọng được xử lý, tài liệu khớp và người rà soát chạy lại. Không tính chỉ có giao diện mẫu, sơ đồ hoặc code chưa nối DB là xong luồng chính.
- Không lưu private key thật, mật khẩu hoặc token trong GitHub/log. Dùng cấu hình mẫu, khóa demo tạo cục bộ và dữ liệu nhân viên giả lập.
- Trước khi nộp, giữ một commit/tag xác định; báo cáo có GitHub URL và người khác dựng được theo README. Người nộp kiểm thông báo LMS về deadline/định dạng, không coi lịch 10 ngày này là lịch chính thức.

### Mẫu issue dùng ngay

```markdown
## [TVx-0y] Tên đầu việc

- Chủ việc / người rà soát:
- Mốc nội bộ:
- Phụ thuộc: contract, PR hoặc schema cần có
- Phạm vi code và tài liệu:
- Tiêu chí nghiệm thu quan sát được:
- Ca kiểm thử liên quan: Txx
- Bằng chứng sau khi làm: commit, log đã che dữ liệu, kết quả DB/UI
- Trạng thái: TODO / DOING / REVIEW / DONE / BLOCKED
```

Các checkbox trong tài liệu này chỉ được đánh dấu sau khi có sản phẩm và bằng chứng tương ứng. Hiện tại bộ tài liệu mới hoàn thành bước nghiên cứu và chuẩn bị giao việc.
