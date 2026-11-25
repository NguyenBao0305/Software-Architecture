# Báo cáo M2 — Hệ thống chấm công và kiểm soát ra vào TMC

## Cải tiến QR động và chống phát lại — TV4

Đề M2 yêu cầu xử lý mất kết nối trong giao dịch chấm công và giảm rủi ro mã QR tĩnh bị lộ. Phần này cập nhật FR-01 (quản lý QR), FR-03 (ghi chấm công) và luồng mất kết nối của FR-07. Hai nhà máy vẫn ghi công qua Gate Agent tại chỗ. Central quản lý phiên, quyền cấp và khóa ký. Gate Agent xác minh bằng khóa công khai trong policy của nhà máy, ghi giao dịch cục bộ và gửi sự kiện về Central sau. Giới hạn kiosk 2 giây của đề cần được kiểm thử trong luồng tích hợp của nhóm. [Đề M2, tr. 2–3](../../SA_CC_hk261_Assignment_M2.pdf) · [Phase 1, mục 2.3.5–2.3.6, 5.4.4, 6.3/6.5/6.11 và 7.2](../../Report_Phase1_KTPM%20%281%29.pdf)

### ADR-0007 — QR ký số ngắn hạn, dùng một lần theo nhà máy

**Trạng thái.** Phương án P0 chuyển bảo vệ hỗ trợ khi hết QR và điện thoại mất kết nối Central đã chốt ngày 25/11/2026. Hồ sơ kỹ thuật do TV4 bàn giao để TV3 kiểm chéo. Thời hạn hồ sơ v1 của demo là 30 giây.

| Phương án | Đánh đổi |
| --- | --- |
| QR ký sẵn tối đa 24 giờ (M1) | Điện thoại offline lâu vẫn hiển thị được mã. Ảnh chụp có cửa sổ sử dụng dài và có thể quét lại. |
| QR ngắn hạn dùng một lần theo nhà máy | Agent tự xác minh trong LAN. Cần DB cục bộ để loại replay và điện thoại cần tới Central để lấy mã mới. |
| Tra cứu hoặc tiêu thụ token tại Central trong mỗi lượt | Kiểm tra tình trạng mới nhất ở một nơi. Kiosk phụ thuộc WAN và mất khả năng nhận lượt mới khi nhà máy bị cô lập. |

**Quyết định.** Chọn phương án thứ hai. `POST /api/v1/me/qr-tokens` phát JWS Ed25519, có `aud` là đúng một nhà máy và `jti` duy nhất cho mỗi lần phát. QR chỉ hợp lệ trong khoảng `nbf ≤ now < exp`, với `nbf = iat` và `exp = iat + 30` giây. Giữ một Agent ghi chủ động và một sổ sử dụng trên DB của mỗi nhà máy. Giữ nguyên ADR-0002 (commit công trước mở cổng) và ADR-0004 (policy tối đa 4 giờ, Outbox/Inbox). ADR này thay chính sách mã 24 giờ, mô hình một QR ACTIVE và thu hồi mã cũ khi cấp lại trong ADR-0003. Quy tắc quét lặp cùng chiều 10 giây của ADR-0003 vẫn áp dụng độc lập.

**Phân bổ.** Theo Chương 3–5 của môn học, giữ ranh giới mô-đun theo trách nhiệm và đánh giá đánh đổi bảo mật, tính sẵn sàng, độ trễ và vận hành. Mô-đun QR dùng Ports & Adapters theo thiết kế Phase 1. Trong module view, use case chấm công phụ thuộc `QrVerifier` và `QrRedemptionStore`. Trong C&C view, Portal gọi Central để cấp QR, còn Kiosk gọi Agent trong LAN và Agent đọc/ghi PostgreSQL. Trong allocation view, khóa riêng nằm trong Central, hai nhà máy giữ khóa công khai theo policy và sổ QR riêng. Các sơ đồ hành vi dưới đây bổ trợ ba view tổng thể của TV2. [Phase 1, mục 3.4–3.7 và 4.5](../../Report_Phase1_KTPM%20%281%29.pdf)

### Phân tích mối đe dọa

| Kịch bản | Kiểm soát và giới hạn |
| --- | --- |
| Sửa QR, tự ký hoặc đưa token đăng nhập vào kiosk | Agent chỉ nhận Ed25519, đúng `typ`, `iss`, `v`, `kid` và chữ ký của khóa theo policy đã xác thực. Tách loại token QR khỏi token phiên. |
| Dùng ảnh QR ở nhà máy khác | So `aud` với nhà máy lấy từ danh tính/cấu hình trạm đã xác thực. Portal chỉ được xin mã cho nhà máy nhân viên có quyền. |
| Dùng lại QR cùng nhà máy | Khóa duy nhất `(issuer, jti)` và ghi trong transaction quét. Hai trạm cùng dùng một DB Agent. Dùng một token cho mỗi lượt IN hoặc OUT. |
| Người khác dùng ảnh còn hạn trước chủ mã | Token còn hạn, đúng nhà máy và chưa dùng vẫn có thể được chấp nhận. Thời hạn ngắn thu hẹp cửa sổ và sổ sử dụng chặn lần tiếp theo. Khi cần xác minh người, chuyển quy trình hỗ trợ của bảo vệ. |
| Mất điện thoại, khóa bị thay hoặc quyền bị thu hồi | Central ngừng cấp khi phiên/quyền bị vô hiệu. Agent áp dụng policy mới khi nhận được. Agent offline còn có thể dùng quyền và khóa cũ trong giới hạn lease. Phát khóa công khai đến Agent trước khi Central ký bằng `kid` mới trong luân chuyển thông thường. |
| Lộ QR qua kết quả API, cache, log hoặc đồng bộ | Chỉ trả token về Portal qua API cấp có `Cache-Control: no-store`. Không lưu token thô vào audit, DB nghiệp vụ hay Outbox. `sub` là tham chiếu nhân viên tối thiểu, JWT có chữ ký và đọc được payload. |

### UC03 — Cấp và hiển thị QR động

**Tác nhân.** Nhân viên chọn một nhà máy được phép trong Portal. Central suy ra `employeeRef` từ phiên đã xác thực và truy vấn quyền hiện hành. Request chỉ nhận `factory_id`.

1. Portal gửi POST. Central kiểm phiên và quyền, cấp mã mới theo hồ sơ v1 và ghi audit cấp hoặc từ chối theo actor và nhà máy. Kết quả thành công có `token` và `expires_at` UTC. [Hợp đồng OpenAPI](../../contracts/qr/issue.openapi.yaml)
2. Portal hiển thị mã và đếm ngược, gọi POST khi cần làm mới. Các token khác `jti` có thể cùng hiệu lực trong cửa sổ chồng lấn. Mã trước tự hết hạn hoặc bị tiêu thụ khi quét.
3. GET cũ nếu được giữ để tương thích chỉ đọc trạng thái. P0 hiện thực POST, bỏ lưu một QR ACTIVE và bỏ truy xuất token thô đã lưu. Quản lý khóa, đình chỉ phiên và phân phối quyền thu hồi thuộc IAM/policy của TV2–TV3.
4. Khi không tới được Central, Portal chỉ hiển thị mã đã nhận còn hạn. Khi hết hạn, người dùng nhờ bảo vệ hỗ trợ. Bảo vệ xử lý theo quy trình đã phân quyền và ghi sự cố nếu cần.

```mermaid
stateDiagram-v2
    state "QR còn hạn và chưa dùng" as Ready
    state "Đã ghi nhận sử dụng" as Consumed
    state "Hết hạn" as Expired
    [*] --> Ready: Central cấp token
    Ready --> Consumed: Transaction ACCEPTED hoặc DUPLICATE_IGNORED commit
    Ready --> Expired: Agent đến exp
    Ready --> Ready: Transaction rollback khi token còn hạn
    Consumed --> [*]
    Expired --> [*]
```

### UC05 — Quét, ghi công và phối hợp mở cổng

**Điều kiện.** Trạm đã xác thực, Agent có DB hoạt động, đồng hồ tin cậy và policy hợp lệ cho lượt quét mới. Chiều và nhà máy lấy theo cấu hình trạm.

1. Xác thực trạm, kiểm `(station_id, request_id)` và hash payload ổn định theo hợp đồng quét. Cùng khóa và hash lấy kết quả đã commit trước các kiểm tra hiệu lực dành cho lượt mới. Khác hash báo xung đột. Retry/tra cứu của trạm đã xác thực chỉ trả kết quả của chính trạm.
2. Với request mới, kiểm chữ ký và các claim, quyền nhân viên, trạm, policy và thời gian. Thực hiện kiểm lại sau khi chờ khóa nghiệp vụ trong transaction. Khi snapshot đổi trong lúc xử lý, xác minh lại theo snapshot mới. Khóa thứ tự theo nhân viên/nhà máy để kiểm lượt cùng chiều 10 giây.
3. Nếu QR hợp lệ, gọi `QrRedemptionStore.consume` trong transaction của use case. Nếu trùng `(issuer, jti)`, ghi audit và attempt replay. QR được chấp nhận hoặc bị bỏ qua do lặp nghiệp vụ đều được tiêu thụ khi commit. Cả rollback và trường hợp chưa xác nhận commit đều đi theo chính sách tra cứu request của UC05.
4. Đối với lượt chấp nhận, commit attempt, dấu sử dụng QR, công, trạng thái chống lặp, audit, Outbox và lệnh cổng nếu an toàn. Lượt lặp nghiệp vụ trả tham chiếu công cũ, không thêm công/lệnh. Chỉ sau commit mới gọi cổng. Lệnh cũ UNKNOWN vẫn theo chính sách Phase 1. Nếu gặp token hết hạn, policy hết hạn hoặc đồng hồ không tin cậy, từ chối lượt mới và hiển thị hướng dẫn hỗ trợ.

```mermaid
sequenceDiagram
    actor E as Nhân viên
    participant K as Kiosk đã xác thực
    participant A as Gate Agent
    participant D as DB nhà máy
    participant G as Turnstile
    E->>K: Hiển thị QR
    K->>A: Gửi token và request_id đã lưu
    A->>D: Tra cứu theo trạm và request_id
    alt Cùng request và hash đã commit
        D-->>A: Công và trạng thái đã lưu
        A-->>K: Trả kết quả kể cả QR đã hết hạn
    else Cùng request và khác hash
        A-->>K: Xung đột request
    else Request mới
        A->>A: Kiểm QR, đồng hồ, policy và quyền
        alt Không hợp lệ
            A->>D: Ghi attempt từ chối và audit khi có thể
            A-->>K: Lý do và hướng dẫn hỗ trợ
        else Hợp lệ
            A->>D: Khóa lượt và nhân viên, kiểm lại hiệu lực
            A->>D: Ghi QrRedemption theo issuer và jti
            alt Token đã dùng
                A->>D: Commit attempt replay và audit
                A-->>K: REPLAY_DETECTED
            else Lặp nghiệp vụ
                A->>D: Commit token đã dùng và attempt
                A-->>K: DUPLICATE_IGNORED và công cũ
            else Ghi công mới
                A->>D: Commit attempt, token, công, audit và Outbox
                opt Commit đã xác nhận và có lệnh an toàn
                    A->>G: Gửi lệnh đã lưu
                end
                A-->>K: Trạng thái công, cổng và sync
            end
        end
    end
```

### UC11 — Nhận quét cục bộ và đồng bộ khi WAN phục hồi

| Tình huống | Hành vi |
| --- | --- |
| Agent mất WAN, điện thoại vẫn tới Central | Portal lấy QR mới. Agent dùng khóa công khai, policy còn hạn, LAN, DB và đồng hồ tin cậy để xử lý. |
| Điện thoại mất kết nối Central, QR còn hạn | Dùng mã đang hiển thị đến `exp`, nếu tất cả kiểm tra tại Agent đều đạt. |
| Điện thoại mất kết nối Central, QR đã hết hạn | Chuyển bảo vệ hỗ trợ theo P0. Portal không tự ký mã mới và không dùng mã tĩnh M1. |
| Policy hết hạn dù QR còn hạn | Dừng nhận lượt tự động mới. Thời hạn tối đa 4 giờ tính từ `issuedAt` của Central và không gia hạn khi tải lại bản cũ. |
| WAN trở lại sau khi QR hết hạn | Agent lấy policy mới và gửi Outbox đã commit. Central xử lý theo thời điểm quét gốc, ACK sau commit và không thực thi lại lệnh cổng. |

```mermaid
sequenceDiagram
    participant P as Portal
    participant C as Central
    participant A as Gate Agent
    participant D as DB nhà máy
    Note over A,D: WAN nhà máy mất, LAN và DB vẫn hoạt động
    alt Điện thoại tới được Central
        P->>C: POST xin QR mới qua kết nối di động
        C-->>P: QR và exp
    else Điện thoại không tới được Central
        Note over P: Giữ QR hiện có đến exp, sau đó nhờ bảo vệ
    end
    alt Có QR và policy hợp lệ khi quét
        A->>D: Commit UC05 và Outbox
    else QR hoặc policy hết hạn
        Note over A: Dừng nhận lượt quét tự động mới
    end
    Note over A,C: WAN phục hồi
    A->>C: Tải policy và gửi sự kiện đã commit
    C-->>A: ACK sau commit, giữ thời điểm công gốc
```

### Hiện thực và ranh giới tích hợp

- **Central.** `@tmc/qr/central` cung cấp `CentralQrIssuer` và `createQrIssueRouter`. TV2 mount router vào Express adapter của Central. TV3 cấp bộ nối phiên đã xác thực, kiểm quyền và audit; log trên đường đi chỉ giữ mã lý do và định danh đối chiếu. Khi mount router, dùng kiểm soát phiên/CSRF/rate limit của Central và tránh parser có giới hạn lớn hơn chạy trước router.
- **Agent.** `@tmc/qr` cung cấp verifier và các port. TV2 chuyển snapshot đã kiểm chữ ký và phạm vi thành `TrustedQrPolicy`, với `publicKeys` là khóa Ed25519 công khai và `kid` ổn định. TV1 vẫn kiểm quyền nhân viên và trạm trong use case. TV2/TV3 cung cấp `Clock` đáng tin cậy; hồ sơ v1 không có dung sai thời gian nên lệch đồng hồ có thể khiến token vừa cấp bị từ chối tạm thời.
- **PostgreSQL.** `@tmc/qr/postgres` cung cấp `PostgresQrRedemptions`. Migration `infra/migrations/agent/0001_qr_redemption.sql` chạy trên DB từng Agent. Adapter chỉ chạy câu lệnh trên `PoolClient` đã ở trong transaction của TV1. Dữ liệu gồm issuer, jti, attempt_id, thời điểm, hạn token và kết quả. `attempt_id` là khóa tham chiếu logic để ghép với schema của TV1. Khi thống nhất lưu giữ, QR ledger phải tồn tại ít nhất đến hết thời gian token còn hợp lệ; sổ request riêng phải giữ đủ cửa sổ retry. Chuyển Agent cần giữ sổ còn hiệu lực và cô lập máy cũ.
- **TV5.** Portal đọc `expires_at` UTC và ẩn mã khi hết hạn. Kiosk dùng `QR_EXPIRED`, `POLICY_UNAVAILABLE` và `CLOCK_UNTRUSTED` để hướng dẫn nhờ bảo vệ khi phù hợp. Khi timeout, gửi lại nguyên payload hoặc tra cứu đúng request, kể cả khi Portal đã hiển thị token khác. Các trạng thái công, cổng và sync hiển thị riêng.

**SOLID.** Issuer, verifier và adapter ghi token có trách nhiệm riêng. TV1 có thể nhận `QrVerifier`, `QrRedemptionStore` và `Clock` qua port. Test thay đồng hồ và bộ nối phiên để kiểm đúng thời điểm hết hạn và API bind chủ mã. Lần triển khai này cần tách hiệu lực chữ ký/thời gian khỏi hiệu lực sử dụng trong DB, vì token còn hạn có thể đã dùng và một QR hết hạn vẫn có thể đi kèm truy vấn retry hợp lệ. Chi phí là hợp đồng giữa lớp QR và transaction chấm công cần quy định rõ thứ tự xử lý. Cơ sở môn học dùng Chương 2 (SRP, ISP, DIP), Chương 3 (cohesion/coupling), Chương 4 (đặc tính chất lượng), Chương 5 (đánh đổi của kiến trúc phân tán) và Chương 6 (module, C&C, allocation).

### Kết quả kiểm thử và audit TV4

Đã build và chạy trên Windows, Node.js 22.23.5 và 26.13.0, PostgreSQL 17.11 (DB tạm). Đã đạt 19 kiểm thử và kiểm thử con trên bộ QR/API cùng 7 kiểm thử PostgreSQL. Bộ kiểm thử API dùng HTTP cục bộ và adapter phiên/audit thử nghiệm. Bộ DB chạy migration QR thực, dùng các bảng và luồng chấm công thử nghiệm để kiểm transaction. [Ca kiểm thử QR](../../tests/qr/qr.test.mjs) · [Ca kiểm thử PostgreSQL](../../tests/qr/qr-postgres.test.mjs)

| Mã | Kết quả đã quan sát | Phần tích hợp cần xác nhận |
| --- | --- | --- |
| T02 | PASS. Từ chối QR sửa payload/chữ ký, sai issuer/audience/kid/typ/alg/v, mã hết hạn và token ngoài hồ sơ. Audit thử nghiệm chỉ có metadata, không có QR. | Soát log thực tế ở reverse proxy, Central, Agent và audit TV3. |
| T03–T04 | PASS. Request mới với token đã dùng bị từ chối. Hai trạm tranh một token chỉ thêm một công, lệnh và Outbox trong fixture. Hai transaction tranh khóa duy nhất chỉ một bên tiêu thụ. | Kiểm luồng chính trên Agent và simulator sau khi ghép TV1/TV2/TV5. |
| T05, T07, T08 | PASS ở fixture DB. Retry sau hết hạn trả công gốc; mã bị bỏ qua do lặp đã được tiêu thụ; IN → OUT → IN ghi đủ ba lượt. | Chạy lại với API kiosk và transaction TV1. |
| T15 | PASS ở verifier trước, đúng và sau hạn policy. QR bị chặn tại exp, policy trên 4 giờ và đồng hồ không tin cậy bị chặn. | Chạy lại khi Agent nhận policy ký thật và bị cắt WAN. |
| T16 | PASS ở verifier cho token còn hạn, hết hạn và từ chối QR M1. | Chưa chạy UI Portal/Kiosk và fallback bảo vệ. |
| Rollback | PASS ở PostgreSQL. Lỗi trước commit để lại 0 dấu dùng, công, lệnh, Outbox và attempt. Gửi lại hợp lệ thành công. | Chạy fault injection của Agent khi có luồng tích hợp. |

**Kết luận audit theo phân công.** TV4-01 và TV4-04 đã có thiết kế, phân tích đe dọa, ADR đề xuất và sơ đồ nguồn. TV4-02 và TV4-03 đã có code, hợp đồng, kiểm thử API và kiểm thử transaction. TV4-05 đã chạy bộ thử thuộc TV4. Trạng thái tích hợp và kiểm chéo của cả nhóm theo các điểm phụ thuộc bên dưới.

**Điểm cần theo dõi khi ghép.** TV1 phải kiểm retry trước điều kiện hiệu lực của lượt mới, sử dụng cùng transaction cho QR và công, rồi mới điều khiển cổng. TV2 phải giữ thời hạn tuyệt đối của policy và bảo vệ ranh giới khóa ký trung tâm. TV3 cần kiểm chéo ADR, phiên, quyền và log. TV5 cần chạy ca hết QR và nhờ bảo vệ trên UI thật. Bài đo tải 800 lượt/30 phút/nhà máy và ngưỡng 2 giây thuộc luồng P0 hoàn chỉnh. Khi chuẩn bị tải, cấp QR ngay trước từng lượt và dùng dữ liệu nhân viên phủ đủ hai nhà máy để các lượt hợp lệ không bị quy tắc chống lặp loại nhầm.

**Nguồn kỹ thuật.** [RFC 7519 mục 4.1 — JWT claims](https://www.rfc-editor.org/rfc/rfc7519.html#section-4.1) · [RFC 8725 mục 3 — kiểm tra thuật toán, issuer, audience và kiểu token](https://www.rfc-editor.org/rfc/rfc8725.html#section-3) · [RFC 9864 mục 2.2 — mã thuật toán Ed25519](https://www.rfc-editor.org/rfc/rfc9864.html#section-2.2) · [PostgreSQL 16 — INSERT ON CONFLICT](https://www.postgresql.org/docs/16/sql-insert.html#SQL-ON-CONFLICT)
