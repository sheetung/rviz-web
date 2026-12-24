"""Limit incoming JSON before FastAPI builds the body and Pydantic models."""

from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send


class RequestBodyLimit:
    def __init__(self, app: ASGIApp, max_bytes: int):
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] not in {"POST", "PUT", "PATCH"}:
            await self.app(scope, receive, send)
            return

        detail = "请求内容超过大小限制"
        for header, value in scope["headers"]:
            if header != b"content-length":
                continue
            if not value.isdigit() or len(value) > 20:
                await JSONResponse({"detail": "无效请求长度"}, 400)(scope, receive, send)
                return
            if int(value) > self.max_bytes:
                await JSONResponse({"detail": detail}, 413)(scope, receive, send)
                return

        remaining = self.max_bytes

        async def limited_receive() -> Message:
            nonlocal remaining
            message = await receive()
            if message["type"] == "http.request":
                remaining -= len(message.get("body", b""))
                if remaining < 0:
                    # Raised inside the route's body reader, under ExceptionMiddleware.
                    raise HTTPException(status_code=413, detail=detail)
            return message

        await self.app(scope, limited_receive, send)
