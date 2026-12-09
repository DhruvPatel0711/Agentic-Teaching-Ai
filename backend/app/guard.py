"""Keep other websites out of the local tutor, and keep the tutor's own fetches off this machine.

The app listens on localhost with no accounts. Browsers do not stop a page on another site from
opening a WebSocket to it or sending it a form post, so every changing request and every socket
must come from a page served on localhost (or from no page at all: scripts and tests send no
Origin). And the model's fetch_url must not be steered into reading this machine or the LAN.
"""

import ipaddress
import socket
from urllib.parse import urlparse

from fastapi import Request
from fastapi.responses import JSONResponse

LOCAL_NAMES = {"localhost", "127.0.0.1", "::1"}
UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}


PHONE_OFF = "Phone access is off. Turn it on in Personalization, on the computer running the tutor."


def _ip(host: str | None):
    """The address, with IPv4 written as IPv6 (::ffff:127.0.0.1, as Vite forwards it) unwrapped."""
    try:
        ip = ipaddress.ip_address((host or "").strip("[]"))
    except ValueError:
        return None
    return getattr(ip, "ipv4_mapped", None) or ip


def _private_ip(host: str | None) -> bool:
    ip = _ip(host)
    return ip is not None and ip.is_private


def _this_machine(host: str | None) -> bool:
    ip = _ip(host)
    return host in LOCAL_NAMES or (ip is not None and ip.is_loopback)


def local_origin(origin: str | None) -> bool:
    """True for no Origin (not a web page), a page served from this machine, or, while phones are
    allowed, a page served from this machine's address on the Wi-Fi (a private IP)."""
    if origin is None:
        return True
    host = urlparse(origin).hostname  # "null" (a file or sandboxed page) has none
    if host is None:
        return False
    if host in LOCAL_NAMES or host.endswith(".localhost"):
        return True
    from app.devices import lan_allowed

    return lan_allowed() and _private_ip(host)


def client_address(conn) -> str:
    """Who is asking: the device Vite forwarded for (only trusted from Vite on this machine)."""
    direct = conn.client.host if conn.client else "127.0.0.1"
    forwarded = conn.headers.get("x-forwarded-for")
    if forwarded and _this_machine(direct):
        return forwarded.split(",")[0].strip()
    return direct


def device_allowed(conn) -> bool:
    """This computer always; another device only on a private network and while phones are on."""
    from app.devices import lan_allowed

    host = client_address(conn)
    if _this_machine(host) or host == "testclient":
        return True
    return lan_allowed() and _private_ip(host)


async def same_machine_only(request: Request, call_next):
    """HTTP middleware: other devices only while allowed; changes never from another website."""
    if not device_allowed(request):
        return JSONResponse({"detail": PHONE_OFF}, 403)
    if request.method in UNSAFE and (
        not local_origin(request.headers.get("origin"))
        or request.headers.get("sec-fetch-site") == "cross-site"
    ):
        return JSONResponse({"detail": "Requests from other websites are not accepted."}, 403)
    return await call_next(request)


def public_host(host: str) -> bool:
    """True when every address the name resolves to is on the public internet."""
    try:
        infos = socket.getaddrinfo(host, None)
    except OSError:
        return False
    addresses = {ipaddress.ip_address(i[4][0].split("%")[0]) for i in infos}
    return bool(addresses) and all(a.is_global for a in addresses)


def check_public_url(url: str) -> None:
    """Raise ValueError unless the URL is http(s) on a public host (used for every redirect too)."""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError("only http:// and https:// addresses can be read")
    if not public_host(parsed.hostname):
        raise ValueError(
            "addresses on this computer or a private network cannot be read by the tutor"
        )
