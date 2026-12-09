"""A daily copy of the database, taken by the app itself while it runs.

`pg_dump` writes a compressed dump to `backups/` (git-ignored) when the newest one is more than
a day old; the seven newest are kept. Restore with
`pg_restore --clean --if-exists -d tutor backups/<file>.dump`.
"""

import asyncio
import logging
import os
import shutil
import time
from datetime import datetime
from urllib.parse import unquote, urlparse

from app.config import ROOT, settings

log = logging.getLogger(__name__)
DIR = ROOT / "backups"
KEEP = 7
DAY = 24 * 3600


def _dumps():
    return sorted(DIR.glob("tutor-2*.dump"), key=lambda p: p.stat().st_mtime)  # daily ones only


async def backup_once(force: bool = False) -> str | None:
    """A dump when the newest is over a day old (or now, with `force`); returns its name or None."""
    pg_dump = shutil.which("pg_dump")
    if pg_dump is None:
        log.warning("pg_dump is not on PATH; no daily backup")
        return None
    DIR.mkdir(exist_ok=True)
    existing = _dumps()
    if not force and existing and time.time() - existing[-1].stat().st_mtime < DAY:
        return None
    url = urlparse(settings.database_url.replace("+asyncpg", ""))
    target = DIR / f"tutor-{datetime.now():%Y%m%d-%H%M}.dump"
    proc = await asyncio.create_subprocess_exec(
        pg_dump, "-Fc", "-h", url.hostname or "127.0.0.1", "-p", str(url.port or 5432),
        "-U", unquote(url.username or ""), "-d", url.path.lstrip("/"), "-f", str(target),
        env={**os.environ, "PGPASSWORD": unquote(url.password or "")},
        stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE,
    )  # fmt: skip
    _, err = await proc.communicate()
    if proc.returncode != 0:
        target.unlink(missing_ok=True)
        log.warning("daily backup failed: %s", err.decode(errors="replace")[:300])
        return None
    for old in _dumps()[:-KEEP]:
        old.unlink(missing_ok=True)
    log.info("daily backup written", extra={"file": target.name})
    return target.name


async def daily_backups() -> None:
    """Run for the life of the server: check now, then every hour."""
    while True:
        try:
            await backup_once()
        except Exception:  # noqa: BLE001 - a failed backup must never stop the app
            log.exception("daily backup failed")
        await asyncio.sleep(3600)
