import os
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import accounts, db_backup, main


def test_blueprint_storage():
    blueprint = (Path(__file__).parents[1] / "render.yaml").read_text()
    assert "plan: starter" in blueprint
    assert "    disk:\n      name: campus-data\n      mountPath: /var/data\n      sizeGB: 1" in blueprint
    assert "key: CAMPUS_DB_PATH\n        value: /var/data/campus.sqlite3" in blueprint
    assert "/tmp/" not in blueprint


def test_startup_creates_database(tmp_path, monkeypatch):
    path = tmp_path / "new" / "data" / "campus.sqlite3"
    monkeypatch.setenv("CAMPUS_DB_PATH", str(path))
    with TestClient(main.app):
        assert path.is_file()
        with accounts._connection() as db:
            assert db.execute("PRAGMA journal_mode").fetchone()[0] == "wal"
            assert Path(db.execute("PRAGMA database_list").fetchone()[2]) == path
            assert db.execute("SELECT count(*) FROM accounts").fetchone()[0] == 0


def test_online_backup_and_rotation(tmp_path, monkeypatch):
    path = tmp_path / "live.db"
    monkeypatch.setenv("CAMPUS_DB_PATH", str(path))
    folder = tmp_path / "backups"
    folder.mkdir()
    other = folder / "live.db.manual.bak"
    other.touch()
    with accounts._connection() as db:
        db.execute("CREATE TABLE sample (n INTEGER)")
        for i in range(9):
            db.execute("INSERT INTO sample VALUES (?)", (i,))
            db.commit()
            assert Path(str(path) + "-wal").exists()
            db_backup.backup_if_due(path)
            files = sorted(folder.glob("live.db.*Z.bak"))
            assert len(files) == min(i + 1, 7)
            db_backup.backup_if_due(path)
            assert sorted(folder.glob("live.db.*Z.bak")) == files
            os.utime(files[-1], (1, 1))
    assert other.exists()
    for n, file in enumerate(files, 3):
        with closing(sqlite3.connect(file)) as copy:
            assert copy.execute("SELECT count(*) FROM sample").fetchone()[0] == n
            assert copy.execute("PRAGMA journal_mode").fetchone()[0] == "delete"


def test_failed_backup_keeps_previous_snapshot(tmp_path):
    path = tmp_path / "live.db"
    folder = tmp_path / "backups"
    folder.mkdir()
    old = folder / "live.db.20260101T000000000000Z.bak"
    old.touch()
    os.utime(old, (1, 1))
    path.write_bytes(b"corrupt database")
    with pytest.raises(sqlite3.DatabaseError):
        db_backup.backup_if_due(path)
    assert list(folder.iterdir()) == [old]
