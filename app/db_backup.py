"""Daily on-disk snapshots for the single Render instance."""
import logging
import re
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile

import anyio

KEEP = 7
DAY = 24 * 3600
logger = logging.getLogger(__name__)


def backup_if_due(path: Path) -> None:
    folder = path.parent / "backups"
    folder.mkdir(mode=0o700, exist_ok=True)
    now = datetime.now(timezone.utc)
    prefix = path.name + "."
    pattern = re.compile(re.escape(prefix) + r"\d{8}T\d{12}Z\.bak")
    snapshots = sorted(p for p in folder.iterdir() if pattern.fullmatch(p.name) and p.is_file())
    if snapshots and now.timestamp() - snapshots[-1].stat().st_mtime < DAY:
        return

    target = folder / f"{prefix}{now:%Y%m%dT%H%M%S%fZ}.bak"
    with NamedTemporaryFile(dir=folder, delete=False) as tmp:
        partial = Path(tmp.name)
    try:
        # SQLite includes committed WAL pages, even with live writers.
        with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as source, \
                closing(sqlite3.connect(partial)) as dest:
            source.backup(dest, pages=128)
            dest.execute("PRAGMA journal_mode=DELETE")
            if dest.execute("PRAGMA integrity_check").fetchone() != ("ok",):
                raise sqlite3.DatabaseError("Invalid snapshot")
        partial.replace(target)
    finally:
        partial.unlink(missing_ok=True)
    for old in snapshots[:max(0, len(snapshots) + 1 - KEEP)]:
        old.unlink()


async def backup_loop(path: Path) -> None:
    while True:
        try:
            await anyio.to_thread.run_sync(backup_if_due, path)
        except (OSError, sqlite3.Error):
            logger.exception("SQLite snapshot failed, retrying in one hour")
        await anyio.sleep(3600)
