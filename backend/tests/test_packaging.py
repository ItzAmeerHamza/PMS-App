"""Phase 09 Part A: the packaged launcher stays on loopback and does not rewrite a newer database."""

import sqlite3

import pytest

from src.core.migrate import DatabaseTooNew, head_revision, run_migrations

from .conftest import start_client
from .legacy import build_oldest, counts


def test_launcher_refuses_a_non_loopback_address(monkeypatch):
    import launcher

    monkeypatch.setenv("PHARMACARE_HOST", "0.0.0.0")
    with pytest.raises(SystemExit) as caught:
        launcher.main()
    assert caught.value.code == 2


def test_migrations_keep_rows_in_an_already_populated_file(db_path):
    build_oldest(db_path, patched=True)
    before = counts(db_path)
    result = run_migrations()
    assert result["to"] == head_revision()
    assert counts(db_path) == before
    conn = sqlite3.connect(db_path)
    try:
        assert conn.execute("SELECT quantity FROM stock_batches WHERE id = 1").fetchone() == (50,)
    finally:
        conn.close()


def test_second_launch_reuses_the_shop_public_id(db_path):
    from .conftest import set_up_manager

    def shop_id():
        conn = sqlite3.connect(db_path)
        try:
            return conn.execute("SELECT public_id FROM pharmacies").fetchone()[0]
        finally:
            conn.close()

    with start_client() as first:
        set_up_manager(first, pharmacy_name="Synthetic Shop")
        assert first.get("/health").json()["schema_revision"] == head_revision()
        assert first.get("/health").json()["schema_version"] == 1
    original = shop_id()
    with start_client() as second:
        assert second.get("/health").status_code == 200
    assert shop_id() == original


def test_a_newer_database_revision_is_left_unchanged(db_path):
    build_oldest(db_path, patched=True)
    run_migrations()
    before = counts(db_path)
    conn = sqlite3.connect(db_path)
    try:
        conn.execute("UPDATE alembic_version SET version_num = '9999_future'")
        conn.commit()
    finally:
        conn.close()

    with pytest.raises(DatabaseTooNew):
        run_migrations()

    conn = sqlite3.connect(db_path)
    try:
        assert conn.execute("SELECT version_num FROM alembic_version").fetchone() == ("9999_future",)
    finally:
        conn.close()
    assert counts(db_path) == before


def test_launch_secret_is_required_when_set(client, monkeypatch):
    monkeypatch.setenv("PHARMACARE_LAUNCH_SECRET", "launch-secret-for-test")
    assert client.get("/health").status_code == 401
    ok = client.get("/health", headers={"X-Pharmacare-Launch": "launch-secret-for-test"})
    assert ok.status_code == 200
    assert ok.json()["app_version"] == "0.1.0"
