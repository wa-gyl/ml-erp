import json
import traceback
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException


# Exception details may contain third-party responses or database errors.
DEFAULTS = {
    400: "请求无效，请检查填写内容后重试",
    401: "登录已失效，请重新登录",
    403: "没有操作权限，请联系管理员",
    404: "未找到所需内容，请刷新页面后重试",
    405: "该操作不可用，请刷新页面后重试",
    409: "数据已变化，请刷新后重试",
    422: "填写内容有误，请检查后重新提交",
    429: "操作过于频繁，请稍后重试",
    501: "此功能暂未开放，请联系管理员",
    503: "服务暂不可用，请稍后重试或联系管理员",
}
PUBLIC = {
    "账号或密码错误": "账号或密码错误，请核对后重新登录",
    "尚未录入成本": "请先录入商品成本",
    "SKU 编码已存在": "SKU 编码已存在，请更换编码",
    "未映射": "请先完成商品配对",
    "库存源未接入": "库存来源未配置，请联系管理员",
    "授权链接过期或已使用": "授权链接已失效，请重新授权",
    "授权状态不匹配": "授权未完成，请重新授权",
    "挂牌价与尾程费档位未收敛": "无法确定运费档位，请核对成本与运费",
    "首次保存必须填写密钥或令牌": "请填写密钥或令牌后再保存",
    "API Base URL 不能包含认证信息、查询参数或片段": "请填写不含账号、查询参数或片段的服务地址",
}
SAFE = {
    "模拟连接超时，请检查 API 地址", "模拟凭证无效，请核对授权信息",
    "授权已过期，请重新授权", "A1 证书已过期，请重新上传", "请先完成 OAuth 授权",
    "超出尾程表范围", "目标净利与费用合计必须低于 100%", "请先保存配置", "请上传 A1 证书",
    "A1 证书或密码无效，请选择包含私钥的 PFX / P12 文件", "请先授权店铺",
    "刷新结果不确定，请重新授权", "ML 授权或刷新失败，请核对店铺并重新授权",
    "库存已过期，请重新同步", "库存快照已变化，请重新审批", "库存规则已变化，请重新同步",
    "平台库存已人工修改，需要再次确认", "链接或平台库存已变化，请重新同步并确认",
    "推送未生效，请重新同步", "库存同步失败，请稍后重新同步", "库存更新失败，请联系管理员核对库存",
}


def install_diagnostics(app: FastAPI):
    def failure(request, status, reason=None, *, trace_id=None, stack=None):
        fallback = DEFAULTS.get(status, "操作未完成，请稍后重试或联系管理员")
        message = reason if reason in SAFE else PUBLIC.get(reason, fallback)
        body = {"code": f"HTTP_{status}", "message": message}
        route = request.scope.get("route")
        print(json.dumps({
            "time": datetime.now(timezone.utc).isoformat(), "service": "api",
            "level": "ERROR" if status >= 500 else "WARN",
            "endpoint": getattr(route, "path", "unknown"), "method": request.method,
            "status": status, "trace_id": trace_id or uuid4().hex, "stack": stack, **body,
        }, ensure_ascii=False), flush=True)
        return JSONResponse(body, status_code=status, headers={"Cache-Control": "no-store"})

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException):
        reason = exc.detail if isinstance(exc.detail, str) else None
        return failure(request, exc.status_code, reason, trace_id=getattr(exc, "trace_id", None))

    @app.exception_handler(RequestValidationError)
    async def invalid(request: Request, exc: RequestValidationError):
        return failure(request, 422)

    @app.middleware("http")
    async def unexpected(request: Request, call_next):
        try:
            return await call_next(request)
        except Exception as exc:
            # Frame locations only. Never log locals, submitted values or raw exception text.
            frames = traceback.extract_tb(exc.__traceback__)
            return failure(request, 500, stack=[f"{f.filename}:{f.lineno} {f.name}" for f in frames])
