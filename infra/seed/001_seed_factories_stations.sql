-- Seed 001: Two Factories (Binh Duong ~800, Long An ~600), IN/OUT Stations, Sample Employees

INSERT INTO factories (factory_id, name, timezone, active)
VALUES
    ('BD', 'Nha may Binh Duong', 'Asia/Ho_Chi_Minh', TRUE),
    ('LA', 'Nha may Long An', 'Asia/Ho_Chi_Minh', TRUE)
ON CONFLICT (factory_id) DO NOTHING;

INSERT INTO factory_sequences (factory_id, next_seq)
SELECT f.factory_id, COALESCE(MAX(ae.local_seq), 0) + 1
FROM factories f
LEFT JOIN attendance_events ae ON ae.factory_id = f.factory_id
WHERE f.factory_id IN ('BD', 'LA')
GROUP BY f.factory_id
ON CONFLICT (factory_id) DO NOTHING;

INSERT INTO gate_stations (station_id, factory_id, direction, controller_id, agent_id, status)
VALUES
    ('BD-IN-01', 'BD', 'IN', 'CTRL-BD-01', 'AGENT-BD-01', 'ACTIVE'),
    ('BD-OUT-01', 'BD', 'OUT', 'CTRL-BD-01', 'AGENT-BD-01', 'ACTIVE'),
    ('LA-IN-01', 'LA', 'IN', 'CTRL-LA-01', 'AGENT-LA-01', 'ACTIVE'),
    ('LA-OUT-01', 'LA', 'OUT', 'CTRL-LA-01', 'AGENT-LA-01', 'ACTIVE')
ON CONFLICT (station_id) DO NOTHING;

INSERT INTO employee_refs (employee_id, display_name, department_id, home_factory_id, employment_status, source_version)
VALUES
    ('EMP0001', 'Nguyen Van A', 'PROD-BD-01', 'BD', 'ACTIVE', 1),
    ('EMP0002', 'Tran Thi B', 'PROD-BD-02', 'BD', 'ACTIVE', 1),
    ('EMP0003', 'Le Van C', 'PROD-LA-01', 'LA', 'ACTIVE', 1),
    ('EMP0004', 'Pham Thi D', 'PROD-LA-01', 'LA', 'INACTIVE', 1)
ON CONFLICT (employee_id) DO NOTHING;
