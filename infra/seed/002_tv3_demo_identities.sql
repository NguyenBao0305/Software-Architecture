-- Dữ liệu giả lập cho TV3.
-- Chỉ lưu hash SHA-256, không lưu mật khẩu hay khóa thiết bị dạng đọc được.
-- Hash mật khẩu demo là SHA-256 của chuỗi mật khẩu giả lập dùng chung với mock TV5.
-- Khóa trạm khớp seed TV5. Khóa Agent là giá trị tạm của TV3, chờ TV2 chốt.

CREATE TABLE IF NOT EXISTS iam_demo_users (
    username VARCHAR(64) PRIMARY KEY,
    password_sha256 CHAR(64) NOT NULL,
    employee_id VARCHAR(64) NOT NULL UNIQUE,
    display_name VARCHAR(128) NOT NULL,
    role VARCHAR(32) NOT NULL,
    allowed_factories TEXT NOT NULL,
    allowed_departments TEXT,
    employment_status VARCHAR(16) NOT NULL CHECK (employment_status IN ('ACTIVE', 'INACTIVE'))
);

INSERT INTO iam_demo_users (
    username, password_sha256, employee_id, display_name, role, allowed_factories, allowed_departments, employment_status
) VALUES
    ('nv.an', 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', 'EMP0001', 'Nguyễn Văn An', 'EMPLOYEE', 'BD', NULL, 'ACTIVE'),
    ('nv.binh', 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', 'EMP0002', 'Trần Thị Bình', 'EMPLOYEE', 'BD,LA', NULL, 'ACTIVE'),
    ('nv.cuong', 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', 'EMP0003', 'Lê Văn Cường', 'EMPLOYEE', 'LA', NULL, 'ACTIVE'),
    ('nv.dung', 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', 'EMP0004', 'Phạm Thị Dung', 'EMPLOYEE', 'LA', NULL, 'INACTIVE'),
    ('gs.binh', 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', 'EMP0101', 'Giám sát Bình Dương', 'SUPERVISOR', 'BD', 'PROD-BD-01', 'ACTIVE'),
    ('gs.la', 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', 'EMP0102', 'Giám sát Long An', 'SUPERVISOR', 'LA', 'PROD-LA-01', 'ACTIVE'),
    ('hr.bd', 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', 'EMP0201', 'Nhân sự Bình Dương', 'HR_OPERATOR', 'BD', NULL, 'ACTIVE'),
    ('hr.la', 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', 'EMP0202', 'Nhân sự Long An', 'HR_OPERATOR', 'LA', NULL, 'ACTIVE'),
    ('hr.duyet', 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', 'EMP0203', 'Nhân sự phê duyệt', 'HR_APPROVER', 'BD', NULL, 'ACTIVE'),
    ('bv.bd', 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', 'EMP0301', 'Bảo vệ Bình Dương', 'SECURITY_GUARD', 'BD', NULL, 'ACTIVE'),
    ('admin', 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', 'EMP0401', 'Quản trị hệ thống', 'SYSTEM_ADMIN', 'BD,LA', NULL, 'ACTIVE'),
    ('gd', 'd3ad9315b7be5dd53b31a273b3b3aba5defe700808305aa16a3062b76658a791', 'EMP0501', 'Điều hành', 'EXECUTIVE', 'BD,LA', NULL, 'ACTIVE')
ON CONFLICT (username) DO NOTHING;

INSERT INTO device_credentials (device_id, device_kind, station_id, factory_id, agent_id, secret_hash, status)
VALUES
    ('BD-IN-01', 'KIOSK', 'BD-IN-01', 'BD', 'AGENT-BD-01', '25f128c2545c213a6c6d32762b11010d6ca9964c6156aa165c12f1e320d44d54', 'ACTIVE'),
    ('BD-OUT-01', 'KIOSK', 'BD-OUT-01', 'BD', 'AGENT-BD-01', 'e49e527c9f3e508665ad720959e02186c0e2a5034db43bdac3e699120abf1b53', 'ACTIVE'),
    ('LA-IN-01', 'KIOSK', 'LA-IN-01', 'LA', 'AGENT-LA-01', '19632a22066083721397621d3ad7b0d1b10696c81a229d9a6bbd30fffd798e3b', 'ACTIVE'),
    ('LA-OUT-01', 'KIOSK', 'LA-OUT-01', 'LA', 'AGENT-LA-01', 'ff01be3b91dce2d920afd304db9ec65d43779a094dfe08ec63d0717850712715', 'ACTIVE'),
    ('BD-IN-99', 'KIOSK', 'BD-IN-99', 'BD', 'AGENT-BD-01', '9e406e0e1880d928160452fda7758030e5e9676eb5fd831fc6d100de70480949', 'DISABLED'),
    ('AGENT-BD-01', 'AGENT', NULL, 'BD', 'AGENT-BD-01', 'da6f21a2bb826f76f360ee048cf00870a3b780890978bdf71f0517ddb8b10733', 'ACTIVE'),
    ('AGENT-LA-01', 'AGENT', NULL, 'LA', 'AGENT-LA-01', '2ce3e6ef48700b6bc4ea5f89667e7e9c69c9c204b6cfe4c87b7b8533f5f91122', 'ACTIVE')
ON CONFLICT (device_id) DO NOTHING;
