from collections import deque

import pytest
from fastapi import FastAPI

from app.core.request_limit import RequestBodyLimit


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "length,chunks,status,remaining",
    [
        (b"8", [b'{"x": 1}'], 200, 0),
        (b"9", [b"not read"], 413, 1),
        (None, [b'{"x":', b" 1}"], 200, 0),
        (None, [b'{"x":', b" 1234", b"}"], 413, 1),
        (b"4", [b'{"x":', b" 123", b"}"], 413, 1),
        (b"invalid", [b"not read"], 400, 1),
    ],
)
async def test_json_body_limit(length, chunks, status, remaining):
    app = FastAPI()
    app.add_middleware(RequestBodyLimit, max_bytes=8)
    saved = []

    @app.post("/write")
    async def save(payload: dict):
        saved.append(payload)
        return payload

    incoming = deque(chunks)
    outgoing = []

    async def receive():
        data = incoming.popleft()
        return {"type": "http.request", "body": data, "more_body": bool(incoming)}

    async def send(message):
        outgoing.append(message)

    headers = [(b"content-type", b"application/json")]
    if length is not None:
        headers.append((b"content-length", length))
    await app(
        {
            "type": "http",
            "method": "POST",
            "path": "/write",
            "headers": headers,
            "query_string": b"",
        },
        receive,
        send,
    )
    assert outgoing[0]["status"] == status
    assert len(incoming) == remaining
    assert saved == ([{"x": 1}] if status == 200 else [])
