# Hướng dẫn chạy và demo TMC M2

Hướng dẫn này dùng PowerShell từ thư mục gốc của repository. Bản chạy tập trung vào luồng **cấp QR → quét và ghi công → điều khiển cổng mô phỏng → đồng bộ Central**. Sơ đồ và vai trò từng thành phần nằm trong [README](../../README.md).

## 1. Khởi động bằng Docker Compose

Cần Docker Engine đang chạy, Docker Compose v2 và các cổng `5173`, `8080`, `8081`, `8082` còn trống. Lần đầu cần tải ảnh nền và dependency để build.

```powershell
docker compose config --quiet
docker compose up --build -d
docker compose ps -a
```

Compose tạo ba DB PostgreSQL 16 và hai simulator HTTP với volume riêng. Mỗi simulator nằm trong LAN Docker của nhà máy tương ứng. Dịch vụ `keys` sinh khóa ký cho lần chạy đầu và hoàn tất với mã `0`. Central giữ khóa ký riêng, còn Agent chỉ nhận khóa xác minh công khai. Các dịch vụ chính cần ở trạng thái `Up`. Có thể kiểm tra bằng các lệnh sau khi ứng dụng đã khởi động.

```powershell
Invoke-RestMethod http://127.0.0.1:8080/health
Invoke-RestMethod http://127.0.0.1:8081/health
Invoke-RestMethod http://127.0.0.1:8082/health
```

| Thành phần | Địa chỉ |
| --- | --- |
| Portal và kiosk | [http://localhost:5173](http://localhost:5173) |
| Central | [http://127.0.0.1:8080/health](http://127.0.0.1:8080/health) |
| Agent Bình Dương | [http://127.0.0.1:8081/health](http://127.0.0.1:8081/health) |
| Agent Long An | [http://127.0.0.1:8082/health](http://127.0.0.1:8082/health) |

Mỗi URL `/health` trả `status: UP` khi kết nối DB đã hoạt động. Trước khi quét lần đầu, vào **Trạm cổng → Kiểm tra trạm** và đợi hiển thị **Trực tuyến** để biết Agent đã lấy được chính sách từ Central.

## 2. Tài khoản và trạm mẫu

| Nhân viên | Tài khoản | Mật khẩu mẫu | Nhà máy được phép |
| --- | --- | --- | --- |
| Bình Dương | `employee1` | `Demo-TMC-2026` | Bình Dương |
| Long An | `employee2` | `Demo-TMC-2026` | Long An |

Các tài khoản sau dùng cùng mật khẩu mẫu.

| Tài khoản | Quyền trên portal |
| --- | --- |
| `hr.bd` | Chi tiết chấm công tại Bình Dương. |
| `supervisor.bd` | Chi tiết chấm công bộ phận sản xuất tại Bình Dương. |
| `guard.bd` | Nhật ký audit Bình Dương. |
| `admin` | Checkpoint các Agent và nhật ký theo nhà máy. |
| `executive` | Số lượt và ngoại lệ cổng tổng hợp theo nhà máy và chiều. |

| Nhà máy | Trạm | Khóa trạm mẫu |
| --- | --- | --- |
| Bình Dương | `BD-IN-01` | `demo-bd-in-local` |
| Bình Dương | `BD-OUT-01` | `demo-bd-out-local` |
| Long An | `LA-IN-01` | `demo-la-in-local` |
| Long An | `LA-OUT-01` | `demo-la-out-local` |

Các giá trị trên dùng cho demo chạy trên máy cá nhân. Lệnh điều khiển mô phỏng trong hướng dẫn dùng khóa vận hành mẫu `demo-operator-local`.

## 3. Trình tự demo trên giao diện

### A. Quét thành công và xem lịch sử

1. Mở ứng dụng, vào **Trạm cổng**, chọn **Bình Dương · Vào** và nhập `demo-bd-in-local`. Bấm **Kiểm tra trạm** để kiểm tra đã trực tuyến.
2. Chuyển sang **Nhân viên**, đăng nhập `employee1`, chọn Bình Dương và bấm **Cấp mã QR**. Bấm **Sao chép nội dung QR cho trạm mô phỏng**.
3. Trở lại **Trạm cổng**, dán nội dung và bấm **Gửi lượt quét** trong thời hạn hiển thị. Mặc định QR có hiệu lực 30 giây.
4. Quan sát ba kết quả riêng **Đã ghi công**, trạng thái cổng và trạng thái đồng bộ. Nếu còn chờ, đợi vài giây rồi bấm **Tra cứu lượt vừa gửi**. Về **Nhân viên** để xem bản ghi đã xuất hiện trong lịch sử tại Central.

### B. Phân biệt gửi lại với dùng lại QR

Ngay sau kịch bản A, bấm **Gửi lại cùng lượt**. Kiosk giữ nguyên mã lượt quét nên Agent trả lại kết quả cũ. Trong khi QR vẫn còn hạn, dán lại **cùng nội dung QR** và bấm **Gửi lượt quét** để tạo lượt mới. Agent trả **QR đã được sử dụng**, và lịch sử vẫn chỉ có một bản ghi từ lượt đầu. Nếu QR đã hết hạn, lặp lại kịch bản bằng mã mới để quan sát đúng lý do dùng lại.

### C. Ghi công khi Agent mất đường tới Central

Đoạn lệnh dưới đây tạm ngắt tác vụ đồng bộ của Agent Bình Dương. Giữ Central hoạt động để Portal vẫn cấp được QR mới.

```powershell
$agent = 'http://127.0.0.1:8081/agent/v1/demo'
$ops = @{ 'X-TMC-Ops-Key' = 'demo-operator-local' }
Invoke-RestMethod $agent -Method Post -Headers $ops -ContentType 'application/json' -Body '{"pause_wan":true}'
```

1. Cấp QR mới cho `employee1`. Nếu kịch bản A vừa quét **Vào**, chọn **Bình Dương · Ra** với khóa `demo-bd-out-local` để dễ phân biệt với lượt quét lặp.
2. Gửi lượt quét, bấm **Kiểm tra trạm** và kiểm tra kiosk hiển thị **Ghi cục bộ**, chấm công đã ghi và bản tin đang chờ. Lượt mới chưa xuất hiện trong lịch sử Central.
3. Khôi phục tác vụ đồng bộ và tra cứu lại. Kỳ vọng cùng một lượt chuyển sang **Đã đồng bộ** rồi xuất hiện đúng một lần trong lịch sử.

```powershell
Invoke-RestMethod $agent -Method Post -Headers $ops -ContentType 'application/json' -Body '{"pause_wan":false}'
```

### D. Cổng mất phản hồi sau khi thực thi

Tiếp tục với cùng `$agent` và `$ops`. Chuyển simulator sang chế độ mất phản hồi. Cấp QR mới rồi dùng chiều ngược với lượt gần nhất để tránh quy tắc chống lặp cùng chiều.

```powershell
Invoke-RestMethod $agent -Method Post -Headers $ops -ContentType 'application/json' -Body '{"gate_mode":"LOST_RESPONSE"}'
```

Kiosk hiển thị **Đã ghi công** và cổng **Chưa rõ · cần xác minh**. Công vẫn có thể đồng bộ về Central. Đưa simulator về chế độ thông thường sau khi trình bày.

```powershell
Invoke-RestMethod $agent -Method Post -Headers $ops -ContentType 'application/json' -Body '{"gate_mode":"EXECUTED"}'
```

Lệnh đưa simulator về chế độ thông thường áp dụng cho lệnh mới. Tại kết quả lượt `UNKNOWN`, nhập khóa vận hành và bấm **Xác minh lệnh cổng**. Agent truy vấn theo `command_id` và đồng bộ kết quả nếu simulator xác nhận. Trong lúc chưa xác minh, lượt mới của cùng nhân viên ở cả hai chiều tại nhà máy sẽ yêu cầu hỗ trợ. Sau khi tải lại trang, chọn đúng trạm, nhập lại khóa trạm và bấm **Tra cứu lượt vừa gửi**. Trình duyệt giữ mã lượt trong phiên tab.

## 4. Kiểm tra tự động và dừng demo

Chạy smoke test với Python 3 trên **một bộ DB demo mới** sau khi cả hai Agent trực tuyến. Bài thử tự tạo công mẫu và đổi trạng thái simulator, vì vậy dùng bộ dữ liệu riêng nếu buổi demo thủ công cần bắt đầu với lịch sử trống.

```powershell
python tests/smoke.py
```

Bài thử kiểm phiên đăng nhập/đăng xuất, quyền theo nhà máy, audit, ghi thành công khi ngắt đồng bộ, dùng lại QR, mất ACK, hai trạm quét đồng thời, trạng thái cổng và tra cứu cổng. Kiểm thử giao thức Java có thể chạy riêng bằng `mvn -f backend/pom.xml verify`. Build giao diện bằng `npm --prefix frontend ci` rồi `npm --prefix frontend run build`. Các lệnh build trực tiếp cần Java 21, Maven và Node.js 22.18 trở lên. Chạy `npm run test:all` từ thư mục gốc để xác minh các bài kiểm thử của nhóm.

Nếu Central và hai Agent đã chạy trực tiếp trên `8080–8082`, có thể dùng `npm --prefix frontend run dev` để chạy giao diện qua Vite thay cho frontend của Compose.

```powershell
docker compose logs --tail=60 central agent-bd agent-la gate-bd gate-la frontend
docker compose down
```

Xem logs khi kiosk báo thiếu chính sách hoặc dịch vụ chưa sẵn sàng. Dùng `docker compose down` khi kết thúc demo để dừng dịch vụ và giữ dữ liệu trong volume.

Phiên bản đã được build và kiểm tra trực tiếp với PostgreSQL 17.2. Cấu hình Compose dùng PostgreSQL 16 đã được kiểm tra cú pháp. Theo dõi kết quả kiểm thử, giới hạn môi trường demo và phần còn chờ trong [báo cáo M2](BAO-CAO-M2.md#81-kết-quả-kiểm-tra-bản-demo-30112026).
