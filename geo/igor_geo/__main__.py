"""python3 -m igor_geo : lance igor-geo (GEO_DATA, GEO_HOST, GEO_PORT)."""
from __future__ import annotations

import logging
import os

from aiohttp import web

from .app import build_app
from .core import Geo, GeoConfigError


def main() -> None:
    logging.basicConfig(level=os.environ.get("GEO_LOG", "INFO"), format="%(asctime)s %(levelname)s %(name)s %(message)s")
    try:
        geo = Geo(os.environ.get("GEO_DATA", "/data/geo"))
    except GeoConfigError as e:
        raise SystemExit(f"igor-geo ne démarre pas : {e}")
    web.run_app(build_app(geo), host=os.environ.get("GEO_HOST", "127.0.0.1"), port=int(os.environ.get("GEO_PORT", "8770")),
                access_log=None, print=None)


if __name__ == "__main__":
    main()
