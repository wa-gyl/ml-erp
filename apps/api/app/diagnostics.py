import json
from collections import deque
from datetime import datetime, timezone
from typing import Literal
from uuid import UUID, uuid4

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from starlette.exceptions import HTTPException

from app.config import settings


class ClientError(BaseModel):
    trace_id: UUID
    endpoint: str = Field(pattern=r"^/[a-zA-Z0-9_./-]*$", max_length=160)
    code: Literal["JS_ERROR", "REJECTION", "NETWORK", "CLIPBOARD"]
    status: int = Field(ge=0, le=599)


def install_diagnostics(app: FastAPI):
    development = settings.APP_ENV == "development"
    recent = deque(maxlen=50)

    def record(source, endpoint, status, trace_id, code, message):
        item = dict(time=datetime.now(timezone.utc).isoformat(), source=source,
                    endpoint=endpoint, status=status, trace_id=trace_id,
                    code=code, message=message)
        print(json.dumps(item, ensure_ascii=False), flush=True)
        if development:
            recent.appendleft(item)

    def failure(request, status, message, detail=None, headers=None, code=None):
        trace_id = (headers or {}).get("X-Trace-Id") or uuid4().hex
        code = code or f"HTTP_{status}"
        record("backend", request.url.path[:160], status, trace_id, code, message)
        response = JSONResponse(
            dict(code=code, message=message, trace_id=trace_id, detail=detail),
            status_code=status, headers=headers,
        )
        response.headers["X-Trace-Id"] = trace_id
        return response

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException):
        message = exc.detail if isinstance(exc.detail, str) else "请求失败"
        return failure(request, exc.status_code, message[:160], headers=exc.headers, code=getattr(exc, "code", None))

    @app.exception_handler(RequestValidationError)
    async def invalid(request: Request, exc: RequestValidationError):
        return failure(request, 422, "请求参数无效")

    @app.middleware("http")
    async def unexpected(request: Request, call_next):
        try:
            response = await call_next(request)
        except Exception:
            return failure(request, 500, "服务器内部错误")
        if development:
            response.headers["X-Diagnostics"] = "enabled"
        return response

    @app.post("/api/v1/client-errors", status_code=204, include_in_schema=False)
    async def client_error(error: ClientError):
        reasons = {"JS_ERROR": "页面脚本异常", "REJECTION": "异步操作失败",
                   "NETWORK": "接口请求失败", "CLIPBOARD": "无法复制，请手动选择"}
        record("frontend", error.endpoint, error.status, error.trace_id.hex,
               error.code, reasons[error.code])

    if development:
        @app.get("/api/v1/_diag/errors", include_in_schema=False)
        async def errors(response: Response):
            response.headers["Cache-Control"] = "no-store"
            return list(recent)
