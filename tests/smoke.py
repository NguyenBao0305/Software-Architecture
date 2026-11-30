"""Exercise the M2 demo through its public HTTP interfaces on a fresh demo database."""
from base64 import b64encode
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import json
import os
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4


CENTRAL = os.getenv("TMC_TEST_CENTRAL", "http://127.0.0.1:8080")
BD = os.getenv("TMC_TEST_BD", "http://127.0.0.1:8081")
LA = os.getenv("TMC_TEST_LA", "http://127.0.0.1:8082")
PASSWORD = os.getenv("TMC_DEMO_PASSWORD", "Demo-TMC-2026")
OPS = {"X-TMC-Ops-Key": os.getenv("TMC_OPS_KEY", "demo-operator-local")}
MONTH = datetime.now(timezone(timedelta(hours=7))).strftime("%Y-%m")


def basic(name):
    return {"Authorization": "Basic " + b64encode(f"{name}:{PASSWORD}".encode()).decode()}


def station(factory, direction):
    env = f"TMC_{factory}_{direction}_KEY"
    return {"X-TMC-Station": f"{factory}-{direction}-01",
            "X-TMC-Station-Key": os.getenv(env, f"demo-{factory.lower()}-{direction.lower()}-local")}


def request(url, headers=None, payload=None, expected=200, method=None):
    encoded = json.dumps(payload).encode() if payload is not None else None
    headers = dict(headers or {})
    if encoded is not None:
        headers["Content-Type"] = "application/json"
    try:
        with urlopen(Request(url, headers=headers, data=encoded, method=method), timeout=5) as response:
            code, body = response.status, response.read()
    except HTTPError as error:
        code, body = error.code, error.read()
    assert code == expected, (url, code, expected, body[:400])
    return json.loads(body) if body else None


def token(factory="BD", user="employee1"):
    return request(CENTRAL + "/api/v1/me/qr-tokens", basic(user), {"factory_id": factory})["token"]


def scan(base, headers, qr, identity=None, expected=200):
    return request(base + "/agent/v1/scans", headers, {"request_id": identity or str(uuid4()), "qr_token": qr}, expected)


def status(base, headers):
    return request(base + "/agent/v1/status", headers)


def control(base, **payload):
    return request(base + "/agent/v1/demo", OPS, payload)


def history(user):
    return request(f"{CENTRAL}/api/v1/me/attendance?month={MONTH}", basic(user))


def session(user):
    issued = request(CENTRAL + "/api/v1/dev/login", payload={"username": user, "password": PASSWORD})
    return {"Authorization": "Bearer " + issued["access_token"]}


def until(condition, seconds=20):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if condition():
            return
        time.sleep(0.2)
    raise AssertionError("Timed out waiting for demo condition")


def main():
    bd_in, bd_out, la_in = station("BD", "IN"), station("BD", "OUT"), station("LA", "IN")
    until(lambda: status(BD, bd_in)["mode"] == "ONLINE" and status(LA, la_in)["mode"] == "ONLINE")
    request(CENTRAL + "/api/v1/me", expected=401)
    request(CENTRAL + "/api/v1/admin/agents", basic("employee1"), expected=403)
    request(CENTRAL + "/api/v1/me/qr-tokens", basic("employee1"), {"factory_id": "LA"}, 403)
    request(CENTRAL + "/api/v1/me/qr-tokens", basic("employee.inactive"), {"factory_id": "BD"}, 403)
    request(CENTRAL + "/api/v1/me/attendance?employee_id=EMP-DEMO-02", basic("employee1"), expected=403)
    request(BD + "/agent/v1/status", {**bd_in, "X-TMC-Station-Key": "wrong"}, expected=401)
    request(LA + "/agent/v1/status", bd_in, expected=401)
    assert scan(LA, la_in, token())["reason_code"] == "QR_INVALID"

    control(BD, pause_wan=True, gate_mode="EXECUTED")
    try:
        initial = token()
        req_id = str(uuid4())
        first = scan(BD, bd_in, initial, req_id)
        assert first["attendance"] == "RECORDED" and first["gate"] == "EXECUTED", first
        assert first["sync"] == "PENDING" and status(BD, bd_in)["mode"] == "LOCAL"
        assert scan(BD, bd_in, initial, req_id)["event_id"] == first["event_id"]
        assert scan(BD, bd_in, token(), req_id, 409)["error"] == "REQUEST_CONFLICT"
        assert scan(BD, bd_in, initial)["reason_code"] == "REPLAY_DETECTED"
        assert scan(BD, bd_in, token())["attendance"] == "DUPLICATE_IGNORED"
        assert all(row["event_id"] != first["event_id"] for row in history("employee1"))
        control(BD, drop_next_ack=True)
    finally:
        control(BD, pause_wan=False)
    until(lambda: status(BD, bd_in)["backlog"] == 0)
    assert sum(row["event_id"] == first["event_id"] for row in history("employee1")) == 1
    assert all(row["event_id"] != first["event_id"] for row in history("employee2"))
    print("PASS: scope, offline write, retry, replay, same-direction duplicate, lost ACK", flush=True)

    hr = session("hr.bd")
    guard = session("guard.bd")
    supervisor = session("supervisor.bd")
    executive = session("executive")
    report = f"{CENTRAL}/api/v1/reports/attendance?month={MONTH}&factory_id="
    audit = CENTRAL + "/api/v1/audit?factory_id="
    assert any(row["event_id"] == first["event_id"] for row in request(report + "BD", hr))
    assert any(row["event_id"] == first["event_id"] for row in request(report + "BD", supervisor))
    request(report + "LA", hr, expected=403)
    request(report + "BD", executive, expected=403)
    summary = request(f"{CENTRAL}/api/v1/reports/summary?month={MONTH}&factory_id=BD", executive)
    assert any(row["direction"] == "IN" and row["total"] >= 1 for row in summary), summary
    entries = request(audit + "BD", guard)
    assert any(row["action"] == "SCAN" and row["correlation_id"] == req_id for row in entries), entries
    assert initial not in json.dumps(entries) and req_id in json.dumps(entries)
    request(audit + "LA", guard, expected=403)
    request(audit + "BD", hr, expected=403)
    request(CENTRAL + "/api/v1/dev/logout", hr, method="POST")
    request(report + "BD", hr, expected=401)
    print("PASS: TV3 Bearer, logout, RBAC, factory audit and redaction, aggregate-only executive", flush=True)

    other_token = token("LA", "employee2")
    with ThreadPoolExecutor(max_workers=2) as pool:
        one = pool.submit(scan, LA, la_in, other_token)
        two = pool.submit(scan, LA, station("LA", "OUT"), other_token)
        outcomes = [one.result(), two.result()]
    assert sorted(row["reason_code"] for row in outcomes) == ["OK", "REPLAY_DETECTED"], outcomes
    until(lambda: status(LA, la_in)["backlog"] == 0)
    assert len(history("employee2")) == 1

    control(BD, gate_mode="LOST_RESPONSE")
    missed = scan(BD, bd_out, token())
    assert missed["attendance"] == "RECORDED" and missed["gate"] == "UNKNOWN", missed
    control(BD, gate_mode="EXECUTED")
    opposite = scan(BD, bd_in, token())
    assert opposite["attendance"] == "SUPPORT_REQUIRED" and opposite["event_id"] is None, opposite
    assert opposite["command_id"] == missed["command_id"] and opposite["gate"] == "UNKNOWN", opposite
    blocked = scan(BD, bd_out, token())
    assert blocked["attendance"] == "SUPPORT_REQUIRED" and blocked["event_id"] is None, blocked
    verify = f"{BD}/agent/v1/gate-commands/{missed['command_id']}/reconcile"
    request(verify, bd_out, expected=403, method="POST")
    assert request(verify, OPS, method="POST")["status"] == "EXECUTED"
    assert request(verify, OPS, method="POST")["status"] == "EXECUTED"
    assert scan(BD, bd_in, token())["gate"] == "EXECUTED"
    until(lambda: status(BD, bd_out)["backlog"] == 0)
    assert sum(row["event_id"] == missed["event_id"] and row["gate_status"] == "EXECUTED" for row in history("employee1")) == 1
    print("PASS: two factories, concurrent token redemption, IN/OUT, controller uncertainty and lookup", flush=True)


if __name__ == "__main__":
    main()
