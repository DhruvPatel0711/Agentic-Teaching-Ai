"""Other devices on this Wi-Fi (a phone), and the backups, for the Personalization page.

The switch is stored in `data/devices.json` and is on unless turned off; only this computer may
change it. The app's address for a phone is this computer's private IPv4 address on Vite's port.
"""

import io
import ipaddress
import json
import socket
from datetime import datetime

import segno
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import Response
from pydantic import BaseModel

from app import backup
from app.config import ROOT

router = APIRouter()
FILE = ROOT / "data" / "devices.json"
APP_PORT = 5173  # Vite, which serves the page and proxies the API


def lan_allowed() -> bool:
    try:
        return bool(json.loads(FILE.read_text(encoding="utf-8")).get("lan", True))
    except (OSError, ValueError):
        return True


def lan_addresses() -> list[str]:
    """This computer's private IPv4 addresses, as the URLs a phone on the same Wi-Fi opens."""
    try:
        infos = socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)
    except OSError:
        return []
    ips = sorted({i[4][0] for i in infos})
    private = [
        ip for ip in ips if ipaddress.ip_address(ip).is_private and not ip.startswith("127.")
    ]
    # home Wi-Fi first; 172.16/12 is often a virtual adapter (WSL, Hyper-V, Docker)
    private.sort(key=lambda ip: (not ip.startswith("192.168."), not ip.startswith("10."), ip))
    return [f"http://{ip}:{APP_PORT}" for ip in private]


class DevicesIn(BaseModel):
    lan: bool


@router.get("/api/devices")
async def devices():
    return {"lan": lan_allowed(), "addresses": lan_addresses()}


@router.put("/api/devices")
async def set_devices(body: DevicesIn, request: Request):
    from app.guard import client_address

    if not ipaddress.ip_address(client_address(request)).is_loopback:
        raise HTTPException(403, "Only the computer running the tutor can change this.")
    FILE.parent.mkdir(exist_ok=True)
    FILE.write_text(json.dumps({"lan": body.lan}), encoding="utf-8")
    return {"lan": body.lan, "addresses": lan_addresses()}


@router.get("/api/devices/qr.svg")
async def qr(url: str):
    if url not in lan_addresses():  # only this computer's own addresses become codes
        raise HTTPException(404, "not an address of this computer")
    buf = io.BytesIO()  # a whole SVG file (with xmlns), so it works as an <img>
    code = segno.make(url, error="m")
    code.save(buf, kind="svg", scale=6, dark="#141414", light="#ffffff", border=2)
    return Response(buf.getvalue(), media_type="image/svg+xml")


@router.get("/api/backups")
async def backups():
    dumps = backup._dumps()
    last = dumps[-1] if dumps else None
    return {
        "count": len(dumps),
        "last": datetime.fromtimestamp(last.stat().st_mtime).isoformat() if last else None,
        "folder": str(backup.DIR),
    }


@router.post("/api/backups")
async def back_up_now():
    name = await backup.backup_once(force=True)
    if name is None:
        raise HTTPException(503, "The backup could not be written (is pg_dump installed?).")
    return await backups()
