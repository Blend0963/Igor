"""Un faux réseau pour les essais : geo.session() remplacé par une session qui
note chaque demande et répond selon une table (aucune connexion réelle)."""
from __future__ import annotations

import json
from typing import Any, Callable


class _Content:
    def __init__(self, body: bytes) -> None:
        self.body = body

    async def iter_chunked(self, n: int):
        for i in range(0, len(self.body), n):
            yield self.body[i:i + n]


class FakeResponse:
    def __init__(self, status: int = 200, body: Any = b"", headers: dict | None = None) -> None:
        if isinstance(body, (dict, list)):
            body = json.dumps(body).encode()
        elif isinstance(body, str):
            body = body.encode()
        self.status = status
        self.headers = headers or {}
        self.content = _Content(body)

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False


class FakeSession:
    """`answer(method, url, kw)` → FakeResponse (ou lève une exception)."""

    def __init__(self, answer: Callable[[str, str, dict], FakeResponse]) -> None:
        self.answer = answer
        self.calls: list[tuple[str, str, dict]] = []

    def request(self, method: str, url: str, **kw):
        self.calls.append((method, url, kw))
        return self.answer(method, url, kw)

    def get(self, url, **kw):
        return self.request("GET", url, **kw)

    def post(self, url, **kw):
        return self.request("POST", url, **kw)


def install(geo, answer) -> FakeSession:
    s = FakeSession(answer)
    geo.session = lambda: s
    return s
