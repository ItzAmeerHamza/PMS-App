"""Production entry point for the packaged pharmacy API.

Development keeps using ``python run.py`` (reload, port 8000, no launch secret).
A frozen build or ``PHARMACARE_ENV=production`` listens only on 127.0.0.1, prints
the chosen port, and requires ``PHARMACARE_LAUNCH_SECRET``.
"""

import os
import socket
import sys

LOOPBACK = "127.0.0.1"


def refuse_non_loopback(host: str) -> None:
    if host != LOOPBACK:
        print("The pharmacy API only listens on 127.0.0.1.", file=sys.stderr)
        raise SystemExit(2)


def chosen_port(host: str, requested: int) -> int:
    refuse_non_loopback(host)
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind((host, requested))
        return sock.getsockname()[1]


def main() -> int:
    if getattr(sys, "frozen", False):
        os.environ.setdefault("PHARMACARE_ENV", "production")
    host = os.environ.get("PHARMACARE_HOST", LOOPBACK)
    refuse_non_loopback(host)
    if os.environ.get("PHARMACARE_ENV", "").lower() == "production" and not os.environ.get("PHARMACARE_LAUNCH_SECRET"):
        print("A launch secret is required.", file=sys.stderr)
        raise SystemExit(2)
    requested = int(os.environ.get("PHARMACARE_PORT", "8000"))
    port = chosen_port(host, requested)
    ready_file = os.environ.get("PHARMACARE_READY_FILE")
    if ready_file:
        with open(ready_file, "w", encoding="ascii") as handle:
            handle.write(str(port))
    try:
        print(f"PHARMACARE_READY port={port}", flush=True)
    except Exception:
        pass

    import uvicorn

    uvicorn.run("src.api.main:app", host=host, port=port, reload=False, log_level="info")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
