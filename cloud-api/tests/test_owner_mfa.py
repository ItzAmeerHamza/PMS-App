"""Owner password session, cookie, CSRF, and login rate limit."""

from .conftest import OWNER, csrf_headers, sign_in_owner


def test_password_starts_a_cookie_session(client, db_engine):
    from app.models.db import SessionLocal
    from app.services.accounts import create_owner
    from app.auth.guard import SESSION_COOKIE

    db = SessionLocal()
    try:
        create_owner(db, OWNER["email"], OWNER["password"])
    finally:
        db.close()
    started = client.post("/api/v1/owner/login", headers=csrf_headers(client), json=OWNER)
    assert started.status_code == 200
    body = started.json()
    assert body["status"] == "ok" and body["token"].startswith("pco_")
    assert "secret" not in body
    assert SESSION_COOKIE in started.headers.get("set-cookie", "")
    assert "HttpOnly" in started.headers.get("set-cookie", "")
    client.headers.clear()
    assert client.get("/api/v1/admin/shops").status_code == 200
    assert client.post("/api/v1/owner/logout").status_code == 403
    assert client.post("/api/v1/owner/logout", headers=csrf_headers(client)).status_code == 204
    assert client.get("/api/v1/admin/shops").status_code == 401


def test_second_sign_in_is_still_password_only(client):
    from app.models.db import SessionLocal
    from app.services.accounts import create_owner

    db = SessionLocal()
    try:
        create_owner(db, "again@example.test", OWNER["password"])
    finally:
        db.close()
    headers = sign_in_owner(client, "again@example.test", OWNER["password"])
    assert client.get("/api/v1/admin/overview", headers=headers).status_code == 200
    client.cookies.clear()
    started = client.post("/api/v1/owner/login", headers=csrf_headers(client),
                          json={"email": "again@example.test", "password": OWNER["password"]})
    assert started.json()["status"] == "ok" and "secret" not in started.json()


def test_login_rate_limit(client):
    from app.auth.guard import clear_login_limits
    from app.models.db import SessionLocal
    from app.services.accounts import create_owner

    clear_login_limits()
    db = SessionLocal()
    try:
        create_owner(db, "limited@example.test", OWNER["password"])
    finally:
        db.close()
    headers = csrf_headers(client)
    for _ in range(8):
        assert client.post("/api/v1/owner/login", headers=headers, json={
            "email": "limited@example.test", "password": "wrong-password!",
        }).status_code == 401
    blocked = client.post("/api/v1/owner/login", headers=headers, json={
        "email": "limited@example.test", "password": OWNER["password"],
    })
    assert blocked.status_code == 429 and blocked.headers.get("retry-after")
    clear_login_limits()
