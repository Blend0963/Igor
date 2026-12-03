"""Un faux client HTTP pour les essais : aucune requête ne sort, chaque adresse
demandée est notée, et la réponse vient d'une petite fonction de l'essai."""
from __future__ import annotations

import json


class FakeResp:
    def __init__(self, status: int = 200, body: bytes | str = b"", headers: dict | None = None) -> None:
        self.status = status
        self.body = body.encode() if isinstance(body, str) else body
        self.headers = headers or {}
        self.content = self  # comme aiohttp : resp.content.iter_chunked(n)

    async def iter_chunked(self, n: int):
        for i in range(0, len(self.body), n):
            yield self.body[i:i + n]

    async def read(self) -> bytes:
        return self.body

    async def text(self) -> str:
        return self.body.decode("utf-8", "replace")

    async def json(self, content_type=None):
        return json.loads(self.body)

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False


class FakeSession:
    """`handler(url, kwargs)` → FakeResp (ou lève une erreur, comme le vrai client)."""

    def __init__(self, handler) -> None:
        self.handler = handler
        self.urls: list[str] = []
        self.kwargs: list[dict] = []

    def get(self, url, **kw):
        self.urls.append(str(url))
        self.kwargs.append(kw)
        return self.handler(str(url), kw)

    async def close(self) -> None:
        pass


def ranged(data: bytes, kw: dict) -> FakeResp:
    """Un serveur qui sait répondre aux demandes « Range: bytes=a-b »."""
    rng = (kw.get("headers") or {}).get("Range")
    if not rng:
        return FakeResp(200, data)
    a, b = rng.split("=")[1].split("-")
    return FakeResp(206, data[int(a):int(b) + 1])
