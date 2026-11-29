"""Offline manager authentication: hashed sessions, recovery, and no cloud."""

import os
import sqlite3
from datetime import datetime, timedelta, timezone

from src.auth.service import clear_login_limits

from .conftest import MANAGER, auth, set_up_manager, start_client


def _setup(client):
    return set_up_manager(client, pharmacy_name="Synthetic Pharmacy")


def test_setup_login_and_duplicate_setup(client):
    clear_login_limits()
    created = client.post("/api/v1/auth/setup", json={**MANAGER, "pharmacy_name": "Synthetic Pharmacy"})
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["token"] and body["recovery_code"]
    assert "password" not in body
    again = client.post("/api/v1/auth/setup", json={**MANAGER, "username": "other", "pharmacy_name": "Other"})
    assert again.status_code == 409
    unknown = client.post("/api/v1/auth/login", json={"username": "nobody", "password": MANAGER["password"]})
    wrong = client.post("/api/v1/auth/login", json={"username": MANAGER["username"], "password": "wrong password"})
    assert unknown.status_code == 401 and wrong.status_code == 401
    assert unknown.json()["detail"] == wrong.json()["detail"]


def test_session_is_hashed_and_logout_revokes_it(client, db_path):
    clear_login_limits()
    headers = _setup(client)
    token = headers["Authorization"].split(" ", 1)[1]
    conn = sqlite3.connect(db_path)
    try:
        stored = conn.execute("SELECT token_hash, revoked_at FROM staff_sessions").fetchone()
        columns = [row[1] for row in conn.execute("PRAGMA table_info(staff_sessions)")]
    finally:
        conn.close()
    assert "token" not in columns
    assert stored[0] != token and stored[1] is None
    assert client.get("/api/v1/patients/?pharmacy_id=1").status_code == 401
    me = client.get("/api/v1/auth/me", headers=auth(headers))
    assert me.status_code == 200 and "password_hash" not in me.text
    assert client.post("/api/v1/auth/logout", headers=auth(headers)).status_code == 204
    assert client.get("/api/v1/auth/me", headers=auth(headers)).status_code == 401


def test_expired_and_idle_sessions_are_rejected(client, db_path):
    clear_login_limits()
    headers = _setup(client)
    past = (datetime.now(timezone.utc) - timedelta(hours=13)).isoformat()
    conn = sqlite3.connect(db_path)
    try:
        conn.execute("UPDATE staff_sessions SET expires_at = ?", (past,))
        conn.commit()
    finally:
        conn.close()
    assert client.get("/api/v1/auth/me", headers=auth(headers)).status_code == 401

    signed = client.post("/api/v1/auth/login", json={"username": MANAGER["username"], "password": MANAGER["password"]})
    assert signed.status_code == 200
    token = signed.json()["token"]
    idle = (datetime.now(timezone.utc) - timedelta(hours=9)).isoformat()
    conn = sqlite3.connect(db_path)
    try:
        conn.execute("UPDATE staff_sessions SET last_used_at = ?, expires_at = ?", (idle, (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()))
        conn.commit()
    finally:
        conn.close()
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_password_change_and_recovery_rotation(client):
    clear_login_limits()
    created = client.post("/api/v1/auth/setup", json={**MANAGER, "pharmacy_name": "Synthetic Pharmacy"}).json()
    headers = {"Authorization": f"Bearer {created['token']}"}
    changed = client.post("/api/v1/auth/change-password", headers=headers, json={
        "current_password": "wrong password", "new_password": "another horse 99",
    })
    assert changed.status_code == 400
    changed = client.post("/api/v1/auth/change-password", headers=headers, json={
        "current_password": MANAGER["password"], "new_password": "another horse 99",
    })
    assert changed.status_code == 200 and changed.json()["recovery_code"] != created["recovery_code"]
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401
    recovered = client.post("/api/v1/auth/recover", json={
        "username": MANAGER["username"],
        "recovery_code": changed.json()["recovery_code"],
        "new_password": "third horse 77",
    })
    assert recovered.status_code == 200
    reused = client.post("/api/v1/auth/recover", json={
        "username": MANAGER["username"],
        "recovery_code": changed.json()["recovery_code"],
        "new_password": "fourth horse 11",
    })
    assert reused.status_code == 401
    good = client.post("/api/v1/auth/login", json={"username": MANAGER["username"], "password": "third horse 77"})
    assert good.status_code == 200


def test_login_rate_limit(client):
    clear_login_limits()
    _setup(client)
    for _ in range(8):
        assert client.post("/api/v1/auth/login", json={"username": "rate-user", "password": "wrong password"}).status_code == 401
    blocked = client.post("/api/v1/auth/login", json={"username": "rate-user", "password": "wrong password"})
    assert blocked.status_code == 429
    clear_login_limits()


def test_login_does_not_require_cloud(client, monkeypatch):
    clear_login_limits()
    monkeypatch.delenv("CLOUD_API_URL", raising=False)
    monkeypatch.delenv("PHARMACARE_CLOUD_API_URL", raising=False)
    assert os.environ.get("CLOUD_API_URL") is None
    _setup(client)
    again = client.post("/api/v1/auth/login", json={"username": MANAGER["username"], "password": MANAGER["password"]})
    assert again.status_code == 200


def test_restart_keeps_a_session_that_the_process_still_holds(db_path):
    clear_login_limits()
    with start_client() as first:
        created = first.post("/api/v1/auth/setup", json={**MANAGER, "pharmacy_name": "Synthetic Pharmacy"})
        token = created.json()["token"]
    with start_client() as second:
        assert second.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 200
    conn = sqlite3.connect(db_path)
    try:
        assert conn.execute("SELECT password_hash FROM staff").fetchone()[0].startswith("$argon2id$")
    finally:
        conn.close()
